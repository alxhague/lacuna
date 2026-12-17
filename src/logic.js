/* Lacuna rules engine. Pure functions over a plain-JSON state, shared by the page and the Node tests.
   Units are millimetres on the real mat, origin at the center of the pond, x right, y down. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LacunaLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FLOWER_R = 7.5;      // 15 mm wooden tokens (the print file draws them at 400%)
  var PAWN_R = 9.435;      // pawn base radius, from the sculpt
  var SCATTER_R = 232;     // flower centers land within this radius: the dark pool plus the first ripple
  var NCOL = 7, PER = 7, NPAWN = 6;
  var EPS = 1e-9;

  // ---- flower outlines (set once from the token art) ----------------------------------------
  var SHAPES = null;       // SHAPES[color] = {pts: Float64Array [x0,y0,x1,y1,...] in mm, inner: mm, outer: mm}

  function setShapes(polys) {
    SHAPES = polys.map(function (poly) {
      var n = poly.length, pts = new Float64Array(n * 2), inner = Infinity, outer = 0, i;
      for (i = 0; i < n; i++) { pts[2 * i] = poly[i][0]; pts[2 * i + 1] = poly[i][1]; }
      for (i = 0; i < n; i++) {
        var j = (i + 1) % n;
        var d = distPointSeg(0, 0, pts[2 * i], pts[2 * i + 1], pts[2 * j], pts[2 * j + 1]).d;
        if (d < inner) inner = d;
        var r = Math.hypot(pts[2 * i], pts[2 * i + 1]);
        if (r > outer) outer = r;
      }
      return { pts: pts, inner: inner, outer: outer };
    });
  }

  // ---- small helpers -----------------------------------------------------------------------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function distPointSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    var qx = ax + t * dx, qy = ay + t * dy;
    return { d: Math.hypot(px - qx, py - qy), t: t };
  }

  // First crossing of segment A->B with flower f's outline. Returns t in [0,1] or -1.
  function segHitsFlower(ax, ay, bx, by, f) {
    var sh = SHAPES[f.c], pts = sh.pts, n = pts.length / 2;
    var co = Math.cos(f.rot), si = Math.sin(f.rot);
    // into the flower's own frame
    var ux = ax - f.x, uy = ay - f.y, vx = bx - f.x, vy = by - f.y;
    var lax = ux * co + uy * si, lay = -ux * si + uy * co;
    var lbx = vx * co + vy * si, lby = -vx * si + vy * co;
    var rx = lbx - lax, ry = lby - lay, best = -1;
    for (var i = 0; i < n; i++) {
      var j = i + 1 === n ? 0 : i + 1;
      var px = pts[2 * i], py = pts[2 * i + 1];
      var sx = pts[2 * j] - px, sy = pts[2 * j + 1] - py;
      var den = rx * sy - ry * sx;
      if (den > -1e-12 && den < 1e-12) continue;
      var qx = px - lax, qy = py - lay;
      var t = (qx * sy - qy * sx) / den;
      var u = (qx * ry - qy * rx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (best < 0 || t < best)) best = t;
    }
    return best;
  }

  // ---- setup -------------------------------------------------------------------------------
  // Even but irregular spread, the way the rulebook asks you to tidy the pour: no clumps, no grid.
  function scatter(rng) {
    var pts = [], N = NCOL * PER, target = 36 + rng() * 6, tries = 0, i, j;
    while (pts.length < N) {
      var r = SCATTER_R * Math.sqrt(rng()), a = rng() * Math.PI * 2;
      var x = r * Math.cos(a), y = r * Math.sin(a), ok = true;
      for (i = 0; i < pts.length; i++) {
        if (Math.hypot(pts[i].x - x, pts[i].y - y) < target) { ok = false; break; }
      }
      if (ok) pts.push({ x: x, y: y });
      if (++tries > 4000) { target *= 0.96; tries = 0; }
    }
    // loosen it: nudge every flower a little, keeping a visible gap between tokens
    var MIN = 2 * FLOWER_R + 8;
    for (i = 0; i < N; i++) {
      for (var k = 0; k < 12; k++) {
        var nx = pts[i].x + (rng() - 0.5) * 22, ny = pts[i].y + (rng() - 0.5) * 22;
        if (Math.hypot(nx, ny) > SCATTER_R) continue;
        var clear = true;
        for (j = 0; j < N; j++) {
          if (j !== i && Math.hypot(pts[j].x - nx, pts[j].y - ny) < MIN) { clear = false; break; }
        }
        if (clear) { pts[i].x = nx; pts[i].y = ny; break; }
      }
    }
    var colors = [];
    for (i = 0; i < N; i++) colors.push(i % NCOL);
    for (i = N - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); var tmp = colors[i]; colors[i] = colors[j]; colors[j] = tmp; }
    return pts.map(function (p, idx) {
      return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, c: colors[idx],
               rot: Math.round(rng() * Math.PI * 2 * 1000) / 1000, owner: -1, how: '' };
    });
  }

  function newGame(seed, startPlayer) {
    var rng = mulberry32(seed);
    return { v: 1, seed: seed, flowers: scatter(rng), pawns: [], start: startPlayer, turn: startPlayer,
             phase: 'bonus', stuck: false };
  }

  // ---- lines -------------------------------------------------------------------------------
  // Is the straight line between flowers i and j clear, and where on it can a pawn stand?
  function lineCheck(state, i, j) {
    var F = state.flowers, a = F[i], b = F[j];
    if (i === j || !a || !b || a.owner !== -1 || b.owner !== -1) return { ok: false, reason: 'gone', blockers: [] };
    if (a.c !== b.c) return { ok: false, reason: 'color', blockers: [] };
    var len = Math.hypot(b.x - a.x, b.y - a.y), blockers = [], k, r;
    for (k = 0; k < F.length; k++) {
      var f = F[k];
      if (k === i || k === j || f.owner !== -1) continue;
      r = distPointSeg(f.x, f.y, a.x, a.y, b.x, b.y);
      if (r.d >= FLOWER_R) continue;
      var sh = SHAPES[f.c];
      if (r.d >= sh.outer) continue;
      if (r.d < sh.inner) {
        var back = Math.sqrt(Math.max(0, sh.inner * sh.inner - r.d * r.d)) / len;
        blockers.push({ kind: 'flower', index: k, t: Math.max(0, r.t - back) });
      } else {
        var th = segHitsFlower(a.x, a.y, b.x, b.y, f);
        if (th >= 0) blockers.push({ kind: 'flower', index: k, t: th });
      }
    }
    for (k = 0; k < state.pawns.length; k++) {
      var p = state.pawns[k];
      r = distPointSeg(p.x, p.y, a.x, a.y, b.x, b.y);
      if (r.d < PAWN_R - EPS) {
        var bk = Math.sqrt(Math.max(0, PAWN_R * PAWN_R - r.d * r.d)) / len;
        blockers.push({ kind: 'pawn', index: k, t: Math.max(0, r.t - bk) });
      }
    }
    if (blockers.length) {
      blockers.sort(function (u, v) { return u.t - v.t; });
      return { ok: false, reason: 'blocked', blockers: blockers };
    }
    var spans = pawnSpans(state, i, j);
    if (!spans.length) return { ok: false, reason: 'noroom', blockers: [] };
    return { ok: true, spans: spans, len: len };
  }

  // Stretches of the line (as t from 0 at flower i to 1 at flower j) where a pawn fits without
  // overlapping any flower or pawn. That includes the two flowers being collected: the pawn goes
  // down before they are picked up, so it has to fit between them. Distances at the count are
  // still measured from the pawn's center.
  function pawnSpans(state, i, j) {
    var F = state.flowers, a = F[i], b = F[j];
    var dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, cut = [], k;
    function forbid(cx, cy, rad) {
      // |a + t d - c|^2 < rad^2
      var ex = a.x - cx, ey = a.y - cy;
      var B = 2 * (ex * dx + ey * dy), C = ex * ex + ey * ey - rad * rad;
      var disc = B * B - 4 * l2 * C;
      if (disc <= 0) return;
      var s = Math.sqrt(disc), t0 = (-B - s) / (2 * l2), t1 = (-B + s) / (2 * l2);
      if (t1 <= 0 || t0 >= 1) return;
      cut.push([t0, t1]);
    }
    for (k = 0; k < F.length; k++) {
      if (F[k].owner !== -1) continue;
      forbid(F[k].x, F[k].y, PAWN_R + FLOWER_R - 1e-6);
    }
    for (k = 0; k < state.pawns.length; k++) forbid(state.pawns[k].x, state.pawns[k].y, 2 * PAWN_R - 1e-6);
    cut.sort(function (u, v) { return u[0] - v[0]; });
    var spans = [], at = 0;
    for (k = 0; k < cut.length; k++) {
      if (cut[k][0] > at) spans.push([at, Math.min(1, cut[k][0])]);
      if (cut[k][1] > at) at = cut[k][1];
      if (at >= 1) break;
    }
    if (at < 1) spans.push([at, 1]);
    return spans.filter(function (s) { return s[1] - s[0] >= 0; });
  }

  function snapToSpans(spans, t) {
    var best = null, bd = Infinity;
    for (var k = 0; k < spans.length; k++) {
      var c = Math.min(spans[k][1], Math.max(spans[k][0], t)), d = Math.abs(c - t);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  function legalPairs(state) {
    var F = state.flowers, by = [], out = [], c, i, j;
    for (c = 0; c < NCOL; c++) by.push([]);
    for (i = 0; i < F.length; i++) if (F[i].owner === -1) by[F[i].c].push(i);
    for (c = 0; c < NCOL; c++) {
      var L = by[c];
      for (i = 0; i < L.length; i++) for (j = i + 1; j < L.length; j++) {
        var r = lineCheck(state, L[i], L[j]);
        if (r.ok) out.push({ i: L[i], j: L[j], spans: r.spans, len: r.len });
      }
    }
    return out;
  }

  // ---- moves -------------------------------------------------------------------------------
  // The starting player takes a flower before the rest are poured, so only its color is a choice. Which of the
  // seven flowers of that color leaves the scatter is settled here, by the game's own seed: it never reaches the pond.
  function bonusFlower(state, color) {
    var F = state.flowers, idx = [], k;
    for (k = 0; k < F.length; k++) if (F[k].c === color && F[k].owner === -1) idx.push(k);
    if (!idx.length) return -1;
    return idx[Math.floor(mulberry32(((state.seed >>> 0) ^ 0x9E3779B9) >>> 0)() * idx.length)];
  }
  function takeBonus(state, i) {
    if (state.phase !== 'bonus') throw new Error('not the opening flower step');
    var f = state.flowers[i];
    if (!f || f.owner !== -1) throw new Error('that flower is not on the mat');
    f.owner = state.start; f.how = 'bonus';
    state.phase = 'place'; state.turn = state.start;
    return state;
  }

  function place(state, i, j, t) {
    if (state.phase !== 'place') throw new Error('not placing pawns now');
    var r = lineCheck(state, i, j);
    if (!r.ok) throw new Error('illegal line: ' + r.reason);
    var ts = snapToSpans(r.spans, t);
    if (ts === null || Math.abs(ts - t) > 1e-6) throw new Error('no room for a pawn there');
    var a = state.flowers[i], b = state.flowers[j], p = state.turn;
    state.pawns.push({ x: a.x + (b.x - a.x) * ts, y: a.y + (b.y - a.y) * ts, p: p });
    a.owner = p; a.how = 'pair'; b.owner = p; b.how = 'pair';
    state.turn = 1 - p;
    if (state.pawns.length >= 2 * NPAWN) { state.phase = 'resolve'; }
    else if (!legalPairs(state).length) { state.phase = 'resolve'; state.stuck = true; }
    return state;
  }

  // ---- the automatic second half ------------------------------------------------------------
  // Closest pawn wins the flower; exact ties fall through to each side's next-closest pawn.
  function nearest(state, f) {
    var d = [[], []], k;
    for (k = 0; k < state.pawns.length; k++) {
      var p = state.pawns[k];
      d[p.p].push({ d: Math.hypot(p.x - f.x, p.y - f.y), pawn: k });
    }
    d[0].sort(function (u, v) { return u.d - v.d; });
    d[1].sort(function (u, v) { return u.d - v.d; });
    var owner = -1, depth = 0;
    if (!d[0].length && !d[1].length) owner = -1;
    else if (!d[1].length) owner = 0;
    else if (!d[0].length) owner = 1;
    else {
      var n = Math.min(d[0].length, d[1].length);
      for (k = 0; k < n; k++) {
        if (Math.abs(d[0][k].d - d[1][k].d) > 1e-9) { owner = d[0][k].d < d[1][k].d ? 0 : 1; depth = k; break; }
      }
      if (owner === -1 && d[0].length !== d[1].length) owner = d[0].length > d[1].length ? 0 : 1;
    }
    return { owner: owner, depth: depth,
             mine: owner >= 0 && d[owner].length ? d[owner][0] : null,
             rival: owner >= 0 && d[1 - owner].length ? d[1 - owner][0] : null };
  }

  function resolveAll(state) {
    if (state.phase !== 'resolve') throw new Error('pawns are still being placed');
    var out = [];
    for (var k = 0; k < state.flowers.length; k++) {
      var f = state.flowers[k];
      if (f.owner !== -1) continue;
      var r = nearest(state, f);
      out.push({ flower: k, c: f.c, owner: r.owner, depth: r.depth,
                 pawn: r.mine ? r.mine.pawn : -1, d: r.mine ? r.mine.d : Infinity,
                 rivalPawn: r.rival ? r.rival.pawn : -1, rivalD: r.rival ? r.rival.d : Infinity });
    }
    out.forEach(function (o) { if (o.owner >= 0) { state.flowers[o.flower].owner = o.owner; state.flowers[o.flower].how = 'near'; } });
    state.phase = 'over'; state.turn = -1;
    return out;
  }

  function score(state) {
    var counts = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]], k, c;
    for (k = 0; k < state.flowers.length; k++) { var f = state.flowers[k]; if (f.owner >= 0) counts[f.owner][f.c]++; }
    var need = Math.floor(PER / 2) + 1, colorWinner = [], won = [0, 0];
    for (c = 0; c < NCOL; c++) {
      var w = counts[0][c] >= need ? 0 : counts[1][c] >= need ? 1 : -1;
      colorWinner.push(w); if (w >= 0) won[w]++;
    }
    var needC = Math.floor(NCOL / 2) + 1;
    return { counts: counts, colorWinner: colorWinner, colorsWon: won,
             winner: won[0] >= needC ? 0 : won[1] >= needC ? 1 : -1 };
  }

  // ---- a plain computer player ---------------------------------------------------------------
  // The page's computer is in ai.js. This one is the same thinking written the obvious way, state by state: the tests
  // use it to play games out, and ai.js is checked against it.
  function candidates(state, dense) {
    var pairs = legalPairs(state), out = [];
    for (var k = 0; k < pairs.length; k++) {
      var p = pairs[k];
      for (var s = 0; s < p.spans.length; s++) {
        var t0 = p.spans[s][0], t1 = p.spans[s][1], mm = (t1 - t0) * p.len;
        var n = Math.max(1, Math.min(dense ? 8 : 5, Math.ceil(mm / (dense ? 14 : 24))));
        for (var q = 0; q <= n; q++) out.push({ i: p.i, j: p.j, t: t0 + (t1 - t0) * q / n });
      }
    }
    return out;
  }

  function applyMove(state, m) {      // light-weight copy + place, no legality re-check
    var a = state.flowers[m.i], b = state.flowers[m.j], p = state.turn;
    var F = state.flowers.slice();
    F[m.i] = { x: a.x, y: a.y, c: a.c, rot: a.rot, owner: p, how: 'pair' };
    F[m.j] = { x: b.x, y: b.y, c: b.c, rot: b.rot, owner: p, how: 'pair' };
    var P = state.pawns.slice();
    P.push({ x: a.x + (b.x - a.x) * m.t, y: a.y + (b.y - a.y) * m.t, p: p });
    return { v: 1, seed: state.seed, flowers: F, pawns: P, start: state.start, turn: 1 - p, phase: 'place', stuck: false };
  }

  // Estimated chance that `me` ends up winning, from who holds what and who stands closest.
  function evaluate(state, me) {
    var F = state.flowers, P = state.pawns, left = 2 * NPAWN - P.length;
    var E = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]], held = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    var tau = left === 0 ? 0 : 5 + 4.5 * left, k, c;
    for (k = 0; k < F.length; k++) {
      var f = F[k];
      if (f.owner >= 0) { E[f.owner][f.c]++; held[f.owner][f.c]++; continue; }
      var d0 = Infinity, d1 = Infinity;
      for (var q = 0; q < P.length; q++) {
        var d = Math.hypot(P[q].x - f.x, P[q].y - f.y);
        if (P[q].p === 0) { if (d < d0) d0 = d; } else if (d < d1) d1 = d;
      }
      var s0;
      if (d0 === Infinity && d1 === Infinity) s0 = 0.5;
      else if (tau === 0) s0 = d0 < d1 ? 1 : 0;
      else if (d1 === Infinity) s0 = 0.5 + 0.5 * Math.exp(-d0 / (tau * 4));
      else if (d0 === Infinity) s0 = 0.5 - 0.5 * Math.exp(-d1 / (tau * 4));
      else s0 = 1 / (1 + Math.exp(-(d1 - d0) / tau));
      E[0][f.c] += s0; E[1][f.c] += 1 - s0;
    }
    var kappa = left === 0 ? 0 : 0.45 + 0.3 * left, v = [], need = Math.floor(PER / 2) + 1, sum = 0;
    for (c = 0; c < NCOL; c++) {
      var x;
      if (held[me][c] >= need) x = 1;
      else if (held[1 - me][c] >= need) x = 0;
      else if (kappa === 0) x = E[me][c] > E[1 - me][c] ? 1 : 0;
      else x = 1 / (1 + Math.exp(-(E[me][c] - E[1 - me][c]) / kappa));
      v.push(x); sum += x;
    }
    // chance of taking at least 4 of the 7 colors, treating colors as independent
    var dp = [1, 0, 0, 0, 0, 0, 0, 0];
    for (c = 0; c < NCOL; c++) for (k = c + 1; k >= 0; k--) dp[k] = dp[k] * (1 - v[c]) + (k > 0 ? dp[k - 1] * v[c] : 0);
    var win = 0, needC = Math.floor(NCOL / 2) + 1;
    for (k = needC; k <= NCOL; k++) win += dp[k];
    return win + 0.02 * sum / NCOL;
  }

  // level 0: any move from the better half, so it wanders. level 1: best one-move look. level 2: also weighs the reply.
  function chooseMove(state, level, rng) {
    var me = state.turn, cands = candidates(state, level >= 2), k;
    if (!cands.length) return null;
    for (k = 0; k < cands.length; k++) { cands[k].next = applyMove(state, cands[k]); cands[k].score = evaluate(cands[k].next, me); }
    cands.sort(function (a, b) { return b.score - a.score; });
    if (level <= 0) {
      var pool = cands.slice(0, Math.max(3, Math.ceil(cands.length * 0.45)));
      return strip(pool[Math.floor(rng() * pool.length)]);
    }
    var left = 2 * NPAWN - state.pawns.length;         // pawns still to come, including this one
    if (level === 1 || left <= 1) return strip(cands[0]);
    var top = cands.slice(0, 14), best = null;
    for (k = 0; k < top.length; k++) {
      var replies = candidates(top[k].next, false), worst = Infinity;
      if (!replies.length) worst = top[k].score;
      for (var r = 0; r < replies.length; r++) {
        var sc = evaluate(applyMove(top[k].next, replies[r]), me);
        if (sc < worst) { worst = sc; if (best && worst <= best.deep) break; }
      }
      top[k].deep = worst;
      if (!best || worst > best.deep || (worst === best.deep && top[k].score > best.score)) best = top[k];
    }
    return strip(best);
  }
  function strip(m) { return { i: m.i, j: m.j, t: m.t }; }

  // Opening flower: nothing is on the pond yet to go by, so any color.
  function chooseBonus(state, rng) { return bonusFlower(state, Math.floor(rng() * NCOL)); }

  return {
    FLOWER_R: FLOWER_R, PAWN_R: PAWN_R, SCATTER_R: SCATTER_R, NCOL: NCOL, PER: PER, NPAWN: NPAWN,
    setShapes: setShapes, mulberry32: mulberry32, distPointSeg: distPointSeg,
    scatter: scatter, newGame: newGame, lineCheck: lineCheck, pawnSpans: pawnSpans, snapToSpans: snapToSpans,
    legalPairs: legalPairs, bonusFlower: bonusFlower, takeBonus: takeBonus, place: place, nearest: nearest, resolveAll: resolveAll,
    score: score, candidates: candidates, evaluate: evaluate, chooseMove: chooseMove, chooseBonus: chooseBonus,
    applyMove: applyMove
  };
});
