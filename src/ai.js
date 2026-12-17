/* Lacuna's computer player.

   A Board is built once per scatter from the rules engine (which flowers' outlines cross which lines). After that,
   listing the spots a pawn can take, placing one, taking it back and counting the flowers are table lookups, so it
   is cheap to try every spot, to test the replies and, at the top level, to play out the last pawns exactly.

   There are six levels. They were set apart by playing them against each other with the seats swapped
   (test/ladder.js prints the table): each wins about seven games in ten against the one below it.
   test/ai.test.js checks this file against the rules engine in logic.js. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.LacunaAI = factory(root.LacunaLogic);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  var NC = L.NCOL, NF = L.NCOL * L.PER, NPAIR = L.NCOL * L.PER * (L.PER - 1) / 2, MAXP = 2 * L.NPAWN;
  var FR = L.FLOWER_R, PR = L.PAWN_R, EPS = 1e-9;
  var R_FLOWER = PR + FR - 1e-6, R_PAWN = 2 * PR - 1e-6, BLOCK2 = (PR - EPS) * (PR - EPS);
  var CAP = 4096;          // most spots ever listed for one position; a full pond has a few hundred

  // a list of spots: the line, how far along it (0 to 1), where that is on the mat, and a score
  function Buf(n) {
    this.q = new Int16Array(n); this.t = new Float64Array(n); this.x = new Float64Array(n); this.y = new Float64Array(n);
    this.s = new Float64Array(n); this.idx = new Int32Array(n); this.n = 0;
  }

  // ---- the board ------------------------------------------------------------------------------------------
  // flowers: the whole scatter, as in a game state ({x, y, c, rot}; who holds them is ignored here: see load).
  // order: who places the n-th pawn. Left out, the two sides alternate, side 0 first.
  function Board(flowers, order) {
    var F = flowers, st = { flowers: F.map(function (f) { return { x: f.x, y: f.y, c: f.c, rot: f.rot, owner: -1, how: '' }; }), pawns: [] };
    var by = [], c, k, i, j, q = 0;
    if (F.length !== NF) throw new Error('expected ' + NF + ' flowers');
    this.order = new Int8Array(MAXP);
    for (k = 0; k < MAXP; k++) this.order[k] = order ? order[k] : k & 1;
    this.fx = new Float64Array(NF); this.fy = new Float64Array(NF); this.fc = new Int8Array(NF);
    for (k = 0; k < NF; k++) { this.fx[k] = F[k].x; this.fy[k] = F[k].y; this.fc[k] = F[k].c; }
    this.pi = new Int8Array(NPAIR); this.pj = new Int8Array(NPAIR);
    this.pax = new Float64Array(NPAIR); this.pay = new Float64Array(NPAIR); this.pdx = new Float64Array(NPAIR); this.pdy = new Float64Array(NPAIR);
    this.pl2 = new Float64Array(NPAIR); this.plen = new Float64Array(NPAIR);
    this.blk = []; this.cutK = []; this.cutT0 = []; this.cutT1 = [];
    for (c = 0; c < NC; c++) by.push([]);
    for (k = 0; k < NF; k++) by[F[k].c].push(k);
    for (c = 0; c < NC; c++) {
      var Lc = by[c];
      for (i = 0; i < Lc.length; i++) for (j = i + 1; j < Lc.length; j++) {
        var a = Lc[i], b = Lc[j], r = L.lineCheck(st, a, b), bl = [], m;
        var ax = F[a].x, ay = F[a].y, dx = F[b].x - ax, dy = F[b].y - ay, l2 = dx * dx + dy * dy;
        this.pi[q] = a; this.pj[q] = b;
        this.pax[q] = ax; this.pay[q] = ay; this.pdx[q] = dx; this.pdy[q] = dy; this.pl2[q] = l2; this.plen[q] = Math.hypot(dx, dy);
        // flowers whose outline crosses this line: straight from the rules engine, which lists every one
        if (!r.ok && r.reason === 'blocked') for (m = 0; m < r.blockers.length; m++) if (r.blockers[m].kind === 'flower') bl.push(r.blockers[m].index);
        this.blk.push(bl);
        // stretches of the line a pawn cannot stand on because of each flower, the line's own two included: a pawn
        // has to fit between them (the same arithmetic as pawnSpans in logic.js)
        var K = [], T0 = [], T1 = [];
        for (k = 0; k < NF; k++) {
          var ex = ax - F[k].x, ey = ay - F[k].y;
          var B = 2 * (ex * dx + ey * dy), C = ex * ex + ey * ey - R_FLOWER * R_FLOWER, disc = B * B - 4 * l2 * C;
          if (disc <= 0) continue;
          var s = Math.sqrt(disc), t0 = (-B - s) / (2 * l2), t1 = (-B + s) / (2 * l2);
          if (t1 <= 0 || t0 >= 1) continue;
          K.push(k); T0.push(t0); T1.push(t1);
        }
        this.cutK.push(Int8Array.from(K)); this.cutT0.push(Float64Array.from(T0)); this.cutT1.push(Float64Array.from(T1));
        q++;
      }
    }
    if (q !== NPAIR) throw new Error('expected ' + NPAIR + ' same-color pairs, got ' + q);
    this.own = new Int8Array(NF).fill(-1);
    this.np = 0; this.px = new Float64Array(MAXP); this.py = new Float64Array(MAXP); this.pp = new Int8Array(MAXP); this.pq = new Int16Array(MAXP);
    this.held = new Int8Array(2 * NC);
    this.pawnBlock = new Int16Array(NPAIR);
    this.nLegalPairs = 0;
    // scratch
    this._c0 = new Float64Array(96); this._c1 = new Float64Array(96); this.S0 = new Float64Array(96); this.S1 = new Float64Array(96);
    this.live = new Int8Array(NF); this.nlive = 0; this.m0 = new Float64Array(NF); this.m1 = new Float64Array(NF);
    this._E = new Float64Array(2 * NC); this._dp = new Float64Array(NC + 1);
    this.exactLeaves = true;      // on the last pawn, judge by the real count (false: the plain estimate, as logic.js has it)
  }
  var BP = Board.prototype;

  // Take up a game as it stands: who holds which flower, the pawns down, and whose turn each pawn is.
  BP.load = function (state) {
    var F = state.flowers, P = state.pawns, k;
    if (P.length > MAXP) throw new Error('too many pawns');
    this.own.fill(-1); this.held.fill(0); this.pawnBlock.fill(0); this.np = 0;
    for (k = 0; k < NF; k++) if (F[k].owner >= 0) { this.own[k] = F[k].owner; this.held[F[k].owner * NC + F[k].c]++; }
    for (k = 0; k < MAXP; k++) this.order[k] = (state.start + k) & 1;
    for (k = 0; k < P.length; k++) { this.px[k] = P[k].x; this.py[k] = P[k].y; this.pp[k] = P[k].p; this.pq[k] = -1; this._markPawn(P[k].x, P[k].y, 1); }
    this.np = P.length;
    return this;
  };
  BP.mover = function () { return this.order[this.np]; };
  BP.left = function () { return MAXP - this.np; };
  BP.giveFlower = function (k, p) { if (this.own[k] !== -1) throw new Error('flower already taken'); this.own[k] = p; this.held[p * NC + this.fc[k]]++; };

  // ---- lines ----
  BP.clear = function (q) {
    var own = this.own, b, m;
    if (own[this.pi[q]] !== -1 || own[this.pj[q]] !== -1 || this.pawnBlock[q] !== 0) return false;
    b = this.blk[q];
    for (m = 0; m < b.length; m++) if (own[b[m]] === -1) return false;
    return true;
  };
  // where on line q a pawn fits: fills S0/S1 and returns how many stretches
  BP.spans = function (q) {
    var c0 = this._c0, c1 = this._c1, own = this.own, K = this.cutK[q], T0 = this.cutT0[q], T1 = this.cutT1[q];
    var n = 0, m, p, i, j, k;
    for (m = 0; m < K.length; m++) if (own[K[m]] === -1) { c0[n] = T0[m]; c1[n] = T1[m]; n++; }
    var ax = this.pax[q], ay = this.pay[q], dx = this.pdx[q], dy = this.pdy[q], l2 = this.pl2[q];
    for (p = 0; p < this.np; p++) {
      var ex = ax - this.px[p], ey = ay - this.py[p];
      var B = 2 * (ex * dx + ey * dy), C = ex * ex + ey * ey - R_PAWN * R_PAWN, disc = B * B - 4 * l2 * C;
      if (disc <= 0) continue;
      var s = Math.sqrt(disc), t0 = (-B - s) / (2 * l2), t1 = (-B + s) / (2 * l2);
      if (t1 <= 0 || t0 >= 1) continue;
      c0[n] = t0; c1[n] = t1; n++;
    }
    for (i = 1; i < n; i++) {                                     // insertion sort by start
      var a0 = c0[i], a1 = c1[i]; j = i - 1;
      while (j >= 0 && c0[j] > a0) { c0[j + 1] = c0[j]; c1[j + 1] = c1[j]; j--; }
      c0[j + 1] = a0; c1[j + 1] = a1;
    }
    var S0 = this.S0, S1 = this.S1, at = 0, ns = 0;
    for (k = 0; k < n; k++) {
      if (c0[k] > at) { S0[ns] = at; S1[ns] = Math.min(1, c0[k]); ns++; }
      if (c1[k] > at) at = c1[k];
      if (at >= 1) break;
    }
    if (at < 1) { S0[ns] = at; S1[ns] = 1; ns++; }
    return ns;
  };
  // every clear line with room for a pawn, as the rules engine lists them
  BP.legalPairs = function () {
    var out = [], q, ns, s, sp;
    for (q = 0; q < NPAIR; q++) {
      if (!this.clear(q)) continue;
      ns = this.spans(q); if (!ns) continue;
      sp = []; for (s = 0; s < ns; s++) sp.push([this.S0[s], this.S1[s]]);
      out.push({ q: q, i: this.pi[q], j: this.pj[q], spans: sp, len: this.plen[q] });
    }
    return out;
  };
  // the spots to consider: up to maxPts + 1 of them evenly along each stretch, no closer together than stepMm
  BP.genMoves = function (maxPts, stepMm, buf) {
    var n = 0, q, ns, s, j, cap = buf.q.length - maxPts - 1;
    this.nLegalPairs = 0;
    for (q = 0; q < NPAIR; q++) {
      if (!this.clear(q)) continue;
      ns = this.spans(q); if (!ns) continue;
      this.nLegalPairs++;
      var len = this.plen[q], ax = this.pax[q], ay = this.pay[q], dx = this.pdx[q], dy = this.pdy[q];
      for (s = 0; s < ns && n < cap; s++) {
        var t0 = this.S0[s], t1 = this.S1[s], mm = (t1 - t0) * len;
        var cnt = Math.max(1, Math.min(maxPts, Math.ceil(mm / stepMm)));
        for (j = 0; j <= cnt; j++) {
          var t = t0 + (t1 - t0) * j / cnt;
          if (t > t1) t = t1; else if (t < t0) t = t0;            // rounding must not carry a spot off its stretch
          buf.q[n] = q; buf.t[n] = t; buf.x[n] = ax + dx * t; buf.y[n] = ay + dy * t; n++;
        }
      }
    }
    buf.n = n; return n;
  };

  // ---- placing a pawn and taking it back ----
  BP._markPawn = function (x, y, delta) {
    var own = this.own, pb = this.pawnBlock, pi = this.pi, pj = this.pj, q;
    for (q = 0; q < NPAIR; q++) {
      if (own[pi[q]] !== -1 || own[pj[q]] !== -1) continue;
      var ax = this.pax[q], ay = this.pay[q], dx = this.pdx[q], dy = this.pdy[q], l2 = this.pl2[q];
      var t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      var ux = x - (ax + t * dx), uy = y - (ay + t * dy);
      if (ux * ux + uy * uy < BLOCK2) pb[q] += delta;
    }
  };
  BP.make = function (q, t) {
    var p = this.order[this.np], a = this.pi[q], b = this.pj[q];
    var x = this.pax[q] + this.pdx[q] * t, y = this.pay[q] + this.pdy[q] * t;
    this.px[this.np] = x; this.py[this.np] = y; this.pp[this.np] = p; this.pq[this.np] = q; this.np++;
    this.own[a] = p; this.own[b] = p; this.held[p * NC + this.fc[a]] += 2;
    this._markPawn(x, y, 1);
  };
  BP.unmake = function () {
    var n = this.np - 1, q = this.pq[n], p = this.pp[n], a = this.pi[q], b = this.pj[q];
    this._markPawn(this.px[n], this.py[n], -1);
    this.own[a] = -1; this.own[b] = -1; this.held[p * NC + this.fc[a]] -= 2; this.np = n;
  };

  // ---- judging a position ----
  // for every flower still on the pond: how far each side's closest pawn is
  BP.prep = function () {
    var n = 0, own = this.own, m0 = this.m0, m1 = this.m1, k, p;
    for (k = 0; k < NF; k++) {
      if (own[k] !== -1) continue;
      this.live[n++] = k;
      var d0 = Infinity, d1 = Infinity, fx = this.fx[k], fy = this.fy[k];
      for (p = 0; p < this.np; p++) {
        var ux = this.px[p] - fx, uy = this.py[p] - fy, d = Math.sqrt(ux * ux + uy * uy);
        if (this.pp[p] === 0) { if (d < d0) d0 = d; } else if (d < d1) d1 = d;
      }
      m0[k] = d0; m1[k] = d1;
    }
    this.nlive = n;
  };
  // The one-move estimate: the chance that `me` ends up winning once the side to move has placed on line q at (x, y).
  // Each flower still out leans toward whoever stands closer, less firmly the more pawns are still to come; each
  // color leans toward whoever expects more of it; the answer is the chance of four colors. Call prep() first.
  // The same formula as evaluate() in logic.js.
  BP.evalAfter = function (q, x, y, me) {
    var mv = this.order[this.np], a = this.pi[q], b = this.pj[q], left = MAXP - this.np - 1, i, k, c;
    if (left === 0 && this.exactLeaves) return this.exactAfter(q, x, y, me);
    var E = this._E, held = this.held, fc = this.fc, m0 = this.m0, m1 = this.m1, live = this.live;
    for (i = 0; i < 2 * NC; i++) E[i] = held[i];
    var cq = fc[a]; E[mv * NC + cq] += 2;
    var tau = left === 0 ? 0 : 5 + 4.5 * left;
    for (i = 0; i < this.nlive; i++) {
      k = live[i]; if (k === a || k === b) continue;
      var ux = x - this.fx[k], uy = y - this.fy[k], dm = Math.sqrt(ux * ux + uy * uy);
      var d0 = m0[k], d1 = m1[k], s0;
      if (mv === 0) { if (dm < d0) d0 = dm; } else if (dm < d1) d1 = dm;
      if (d0 === Infinity && d1 === Infinity) s0 = 0.5;
      else if (tau === 0) s0 = d0 < d1 ? 1 : 0;
      else if (d1 === Infinity) s0 = 0.5 + 0.5 * Math.exp(-d0 / (tau * 4));
      else if (d0 === Infinity) s0 = 0.5 - 0.5 * Math.exp(-d1 / (tau * 4));
      else s0 = 1 / (1 + Math.exp(-(d1 - d0) / tau));
      E[fc[k]] += s0; E[NC + fc[k]] += 1 - s0;
    }
    var kappa = left === 0 ? 0 : 0.45 + 0.3 * left, dp = this._dp, op = 1 - me, sum = 0, win = 0;
    dp[0] = 1; for (k = 1; k <= NC; k++) dp[k] = 0;
    for (c = 0; c < NC; c++) {
      var hm = held[me * NC + c] + (mv === me && c === cq ? 2 : 0), ho = held[op * NC + c] + (mv === op && c === cq ? 2 : 0), v;
      if (hm >= 4) v = 1; else if (ho >= 4) v = 0;
      else if (kappa === 0) v = E[me * NC + c] > E[op * NC + c] ? 1 : 0;
      else v = 1 / (1 + Math.exp(-(E[me * NC + c] - E[op * NC + c]) / kappa));
      sum += v;
      for (k = c + 1; k >= 0; k--) dp[k] = dp[k] * (1 - v) + (k > 0 ? dp[k - 1] * v : 0);
    }
    for (k = 4; k <= NC; k++) win += dp[k];
    return win + 0.02 * sum / NC;
  };
  // The real count for the position after the side to move places on line q at (x, y). Call prep() first.
  // 1 or more if `me` wins the game, less than 1 if not; the fraction is a sliver per color won.
  BP.exactAfter = function (q, x, y, me) {
    var mv = this.order[this.np], a = this.pi[q], b = this.pj[q], E = this._E, held = this.held, fc = this.fc, i, k, c, o;
    for (i = 0; i < 2 * NC; i++) E[i] = held[i];
    E[mv * NC + fc[a]] += 2;
    for (i = 0; i < this.nlive; i++) {
      k = this.live[i]; if (k === a || k === b) continue;
      var ux = x - this.fx[k], uy = y - this.fy[k], dm = Math.sqrt(ux * ux + uy * uy);
      var d0 = this.m0[k], d1 = this.m1[k];
      if (mv === 0) { if (dm < d0) d0 = dm; } else if (dm < d1) d1 = dm;
      if (d0 - d1 > EPS) o = 1; else if (d1 - d0 > EPS) o = 0;
      else o = this._tieOwner(k, x, y, mv);
      if (o >= 0) E[o * NC + fc[k]]++;
    }
    var w = 0;
    for (c = 0; c < NC; c++) if (E[me * NC + c] >= 4) w++;
    return (w >= 4 ? 1 : 0) + 0.02 * w / NC;
  };
  // dead level between the two closest pawns: each side's next-closest decides, and so on down (x, y, mv: one more
  // pawn, not yet placed; mv -1 for none)
  BP._tieOwner = function (k, x, y, mv) {
    var d = [[], []], fx = this.fx[k], fy = this.fy[k], p, i, n;
    function up(u, v) { return u - v; }
    for (p = 0; p < this.np; p++) d[this.pp[p]].push(Math.hypot(this.px[p] - fx, this.py[p] - fy));
    if (mv >= 0) d[mv].push(Math.hypot(x - fx, y - fy));
    d[0].sort(up); d[1].sort(up);
    if (!d[0].length && !d[1].length) return -1;
    if (!d[1].length) return 0;
    if (!d[0].length) return 1;
    n = Math.min(d[0].length, d[1].length);
    for (i = 0; i < n; i++) if (Math.abs(d[0][i] - d[1][i]) > EPS) return d[0][i] < d[1][i] ? 0 : 1;
    if (d[0].length !== d[1].length) return d[0].length > d[1].length ? 0 : 1;
    return -1;
  };
  // The count for the position as it stands: flowers and colors for each side, and the winner (-1: nobody has four colors).
  BP.count = function () {
    var cnt = new Int8Array(2 * NC), colors = [0, 0], flowers = [0, 0], i, c, k, o;
    this.prep();
    for (i = 0; i < 2 * NC; i++) cnt[i] = this.held[i];
    for (i = 0; i < this.nlive; i++) {
      k = this.live[i]; var d0 = this.m0[k], d1 = this.m1[k];
      if (d0 === Infinity && d1 === Infinity) o = -1;
      else if (d0 - d1 > EPS) o = 1; else if (d1 - d0 > EPS) o = 0;
      else o = this._tieOwner(k, 0, 0, -1);
      if (o >= 0) cnt[o * NC + this.fc[k]]++;
    }
    for (c = 0; c < NC; c++) { flowers[0] += cnt[c]; flowers[1] += cnt[NC + c]; if (cnt[c] >= 4) colors[0]++; else if (cnt[NC + c] >= 4) colors[1]++; }
    return { cnt: cnt, colors: colors, flowers: flowers, winner: colors[0] >= 4 ? 0 : colors[1] >= 4 ? 1 : -1 };
  };

  // ---- ways of choosing a spot ----------------------------------------------------------------------------
  // Each returns [line, t] for the side to move, or null when no line is clear.
  var SPARSE = [5, 24], DENSE = [8, 14];      // spots tried on a clear stretch: [at most this many steps, no finer than this many mm]
  var B0 = new Buf(CAP), B1 = new Buf(CAP), ROOT = null, BS = [];

  function scoreAll(b, buf, me) { b.prep(); for (var i = 0; i < buf.n; i++) buf.s[i] = b.evalAfter(buf.q[i], buf.x[i], buf.y[i], me); }
  function orderDesc(buf) {                                          // best first; equal scores keep the order they were listed in
    var idx = new Array(buf.n), i;
    for (i = 0; i < buf.n; i++) idx[i] = i;
    idx.sort(function (u, v) { return buf.s[v] - buf.s[u]; });
    for (i = 0; i < buf.n; i++) buf.idx[i] = idx[i];
  }
  function pick(buf, i) { return [buf.q[i], buf.t[i]]; }

  // Looks at k spots picked at random and takes the best of them by the one-move estimate. One spot is no thought
  // at all; a few dozen is close to seeing them all.
  function look(b, rng, k) {
    var buf = B0, n = b.genMoves(SPARSE[0], SPARSE[1], buf), me = b.mover(), bi = -1, bv = -Infinity, j, i, v;
    if (!n) return null;
    b.prep();
    for (j = 0; j < k; j++) { i = Math.floor(rng() * n); v = b.evalAfter(buf.q[i], buf.x[i], buf.y[i], me); if (v > bv) { bv = v; bi = i; } }
    return pick(buf, bi);
  }
  // The best spot on the pond by the one-move estimate.
  function best(b) {
    var buf = B0, n = b.genMoves(SPARSE[0], SPARSE[1], buf), bi = 0, i;
    if (!n) return null;
    scoreAll(b, buf, b.mover());
    for (i = 1; i < n; i++) if (buf.s[i] > buf.s[bi]) bi = i;
    return pick(buf, bi);
  }
  // Its K best spots, each tested against the other side's best answer.
  function answer(b, K) {
    var me = b.mover(), b0 = B0, b1 = B1, n = b.genMoves(DENSE[0], DENSE[1], b0), k, r, v;
    if (!n) return null;
    scoreAll(b, b0, me); orderDesc(b0);
    if (b.left() <= 1) return pick(b0, b0.idx[0]);
    var bestI = -1, bestDeep = -Infinity, bestScore = -Infinity;
    for (k = 0; k < Math.min(K, n); k++) {
      var i = b0.idx[k], sc = b0.s[i], deep;
      b.make(b0.q[i], b0.t[i]);
      var m = b.genMoves(SPARSE[0], SPARSE[1], b1), mine = b.left() > 0 && b.mover() === me;
      if (!m) deep = sc;
      else {
        b.prep();
        if (mine) { deep = -Infinity; for (r = 0; r < m; r++) { v = b.evalAfter(b1.q[r], b1.x[r], b1.y[r], me); if (v > deep) deep = v; } }
        else { deep = Infinity; for (r = 0; r < m; r++) { v = b.evalAfter(b1.q[r], b1.x[r], b1.y[r], me); if (v < deep) { deep = v; if (bestI >= 0 && deep <= bestDeep) break; } } }
      }
      b.unmake();
      if (bestI < 0 || deep > bestDeep || (deep === bestDeep && sc > bestScore)) { bestI = i; bestDeep = deep; bestScore = sc; }
    }
    return pick(b0, bestI);
  }

  // ---- the last pawns, exactly ----------------------------------------------------------------------------
  // Can `me` force a win from here? Every spot on the dense list, the real count at the end. 1 yes, 0 no, -1 ran out
  // of time. The spot that settled the last position looked at is tried first: it very often settles the next one too.
  var stats = { leaves: 0, nodes: 0, searches: 0, gaveUp: 0, forced: 0 };
  var clock = typeof performance !== 'undefined' && performance.now ? function () { return performance.now(); } : Date.now;
  var deadline = Infinity, workMax = Infinity;
  var killQ = new Int16Array(8).fill(-1), killT = new Float64Array(8);
  function scratch(depth) { while (BS.length <= depth) BS.push(new Buf(CAP)); return BS[depth]; }
  function killerIndex(buf, n, depth) {
    var kq = killQ[depth], kt = killT[depth], i;
    if (kq < 0) return -1;
    for (i = 0; i < n; i++) if (buf.q[i] === kq && Math.abs(buf.t[i] - kt) < 1e-7) return i;
    return -1;
  }
  function solve(b, me, depth) {
    var left = b.left(), buf = scratch(depth), i, k;
    if (left === 0) return b.count().winner === me ? 1 : 0;
    var mv = b.mover(), n = b.genMoves(DENSE[0], DENSE[1], buf);
    if (!n) return b.count().winner === me ? 1 : 0;                  // no clear line left: the count happens now
    stats.nodes++;
    b.prep();
    var ki = killerIndex(buf, n, depth);
    if (left === 1) {
      var want = mv === me;                                           // the mover wants a spot where `me` wins (or, on the other side, loses)
      if (ki >= 0) { stats.leaves++; if ((b.exactAfter(buf.q[ki], buf.x[ki], buf.y[ki], me) >= 1) === want) return want ? 1 : 0; }
      stats.leaves += n;
      for (i = 0; i < n; i++) if ((b.exactAfter(buf.q[i], buf.x[i], buf.y[i], me) >= 1) === want) { killQ[depth] = buf.q[i]; killT[depth] = buf.t[i]; return want ? 1 : 0; }
      return want ? 0 : 1;
    }
    if (stats.leaves + 40 * stats.nodes > workMax || (deadline !== Infinity && clock() > deadline)) return -1;
    for (i = 0; i < n; i++) buf.s[i] = b.evalAfter(buf.q[i], buf.x[i], buf.y[i], mv);      // the mover's likeliest spots first
    orderDesc(buf);
    var goal = mv === me ? 1 : 0, unknown = false;
    for (k = -1; k < n; k++) {
      if (k < 0) { if (ki < 0) continue; i = ki; } else { i = buf.idx[k]; if (i === ki) continue; }
      var q = buf.q[i], t = buf.t[i];
      b.make(q, t);
      var v = solve(b, me, depth + 1);
      b.unmake();
      if (v < 0) { unknown = true; continue; }
      if (v === goal) { killQ[depth] = q; killT[depth] = t; return v; }
    }
    return unknown ? -1 : 1 - goal;
  }
  // Can the side `me` force a win from here? opts.work caps the effort (in spots counted); 1, 0, or -1 for gave up.
  function canWin(b, me, opts) {
    workMax = opts && opts.work ? stats.leaves + 40 * stats.nodes + opts.work : Infinity; deadline = Infinity;
    return solve(b, me, 0);
  }
  // The very last pawn: a spot that wins the count if there is one, and either way the one that takes most colors.
  function lastPawn(b) {
    var buf = scratch(0), n = b.genMoves(DENSE[0], DENSE[1], buf), me = b.mover(), bi = 0, bv = -1, i, v;
    if (!n) return null;
    b.prep();
    for (i = 0; i < n; i++) { v = b.exactAfter(buf.q[i], buf.x[i], buf.y[i], me); if (v > bv) { bv = v; bi = i; } }
    return pick(buf, bi);
  }
  // With the other side's last pawn still to come: a spot that leaves them no winning answer. Failing that, the spot
  // that leaves them the fewest, since a winning answer still has to be found.
  function lastButOne(b, root) {
    var me = b.mover(), buf = scratch(0), n = root.n, bestI = root.idx[0], fewest = Infinity, k, r;
    for (k = 0; k < n; k++) {
      var i = root.idx[k], wins = 0;
      b.make(root.q[i], root.t[i]);
      var m = b.genMoves(DENSE[0], DENSE[1], buf);
      if (!m) wins = b.count().winner === me ? 0 : Infinity;
      else {
        b.prep(); stats.leaves += m;
        for (r = 0; r < m && wins < fewest; r++) if (b.exactAfter(buf.q[r], buf.x[r], buf.y[r], me) < 1) wins++;
      }
      b.unmake();
      if (wins < fewest) { fewest = wins; bestI = i; if (!wins) break; }
    }
    if (!fewest) stats.forced++;
    return { move: pick(root, bestI), answers: fewest };
  }

  // ---- the six levels ---------------------------------------------------------------------------------------
  // look: how many spots it weighs up (0: all of them). reply: how many of its best spots it tests against the other
  // side's answer. exact: how many pawns from the end it starts working the game out exactly.
  var LEVELS = [
    { look: 2 },
    { look: 6 },
    { look: 16 },
    { look: 0 },
    { look: 0, reply: 14 },
    { look: 0, reply: 14, exact: 4 }
  ];
  function below(b, spec, rng) { return spec.reply ? answer(b, spec.reply) : spec.look ? look(b, rng, spec.look) : best(b); }

  // One decision. Call step(ms) until it returns true; .move is then [line, t], or null if no line is clear.
  // Only the top level, near the end, ever needs more than one step. One Thought at a time: they share scratch space.
  // opts.ms: the longest the exact search may run before settling for what the level below would do.
  // opts.work: the same limit counted in spots, for runs that must come out the same every time.
  function Thought(b, level, rng, opts) {
    var spec = typeof level === 'number' ? LEVELS[Math.max(1, Math.min(LEVELS.length, Math.round(level))) - 1] : level;
    this.b = b; this.spec = spec; this.rng = rng || Math.random; this.opts = opts || {};
    this.move = null; this.done = false; this.stage = 0; this.me = b.mover();
    this.forced = false;        // true when the move chosen wins against anything
    this.answers = -1;          // with two pawns to go: how many winning answers the move leaves the other side
    this.gaveUp = false;        // true when the exact search ran out of time
  }
  Thought.prototype.step = function (ms) {
    if (this.done) return true;
    var b = this.b, spec = this.spec, me = this.me, left = b.left(), root, n, i, q, t, v, end;
    if (this.stage === 0) {
      if (!spec.exact || left > spec.exact) { this.move = below(b, spec, this.rng); return (this.done = true); }
      if (left === 1) { this.move = lastPawn(b); return (this.done = true); }
      this.fallback = below(b, spec, this.rng);
      if (!this.fallback) return (this.done = true);
      root = ROOT || (ROOT = new Buf(CAP));
      n = b.genMoves(DENSE[0], DENSE[1], root); scoreAll(b, root, me); orderDesc(root);
      stats.searches++;
      if (left === 2 && b.order[b.np + 1] !== me) {
        v = lastButOne(b, root); this.move = v.move; this.answers = v.answers; this.forced = v.answers === 0;
        return (this.done = true);
      }
      this.k = 0; this.stage = 1;
      this.t0 = clock(); this.w0 = stats.leaves + 40 * stats.nodes;
    }
    root = ROOT; n = root.n; end = clock() + (ms == null ? Infinity : ms);
    deadline = this.opts.ms != null ? this.t0 + this.opts.ms : Infinity;
    workMax = this.opts.work != null ? this.w0 + this.opts.work : Infinity;
    while (this.k < n) {
      i = root.idx[this.k]; q = root.q[i]; t = root.t[i];
      b.make(q, t); v = solve(b, me, 0); b.unmake();
      if (v === 1) { this.move = [q, t]; this.forced = true; stats.forced++; return (this.done = true); }
      if (v < 0) { this.gaveUp = true; stats.gaveUp++; break; }
      this.k++;
      if (this.k < n && clock() >= end) return false;
    }
    this.move = this.fallback;
    return (this.done = true);
  };
  function think(b, level, rng, opts) { return new Thought(b, level, rng, opts); }
  function choose(b, level, rng, opts) { var th = new Thought(b, level, rng, opts); while (!th.step(Infinity)) { /* keep going */ } return th.move; }

  // ---- for the page: straight from a game state ---------------------------------------------------------------
  // The scatter's geometry is worked out once and kept from turn to turn.
  var kept = null;
  function boardFor(state) {
    var F = state.flowers, key = state.seed + '/' + F[0].x + '/' + F[0].y + '/' + F[NF - 1].x + '/' + F[NF - 1].y;
    if (!kept || kept.key !== key) kept = { key: key, board: new Board(F) };
    return kept.board.load(state);
  }
  function asMove(b, mv) { return mv ? { i: b.pi[mv[0]], j: b.pj[mv[0]], t: mv[1] } : null; }
  // Thinks about the side to move's next pawn in `state` (phase 'place'). step(ms) as above; .move is {i, j, t} or null.
  function thinkAbout(state, level, rng, opts) {
    var b = boardFor(state), th = new Thought(b, level, rng, opts);
    return { thought: th, move: null, step: function (ms) { if (!th.step(ms)) return false; this.move = asMove(b, th.move); return true; } };
  }
  function chooseMove(state, level, rng, opts) { var b = boardFor(state); return asMove(b, choose(b, level, rng, opts)); }

  return {
    Board: Board, Buf: Buf, LEVELS: LEVELS, NLEVELS: LEVELS.length, SPARSE: SPARSE, DENSE: DENSE,
    look: look, best: best, answer: answer, lastPawn: lastPawn, canWin: canWin, stats: stats,
    think: think, choose: choose, boardFor: boardFor, thinkAbout: thinkAbout, chooseMove: chooseMove
  };
});
