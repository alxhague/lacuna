/* The computer player (src/ai.js) against the rules engine (src/logic.js).
     node test/ai.test.js */
const assert = require('assert');
const { L } = require('./setup.js');
const AI = require('../src/ai.js');
let passed = 0;
function test(name, fn) { const t0 = Date.now(); try { const note = fn(); passed++; console.log('  ok   ' + name + (note ? '\n       (' + note + ')' : '') + (process.env.TIMES ? '  [' + (Date.now() - t0) + ' ms]' : '')); } catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; } }
const clone = g => JSON.parse(JSON.stringify(g));
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, what + ': ' + a + ' vs ' + b);
// a game with the opening flower taken, ready for the first pawn
function opened(seed) { const g = L.newGame(seed, seed % 2); L.takeBonus(g, L.chooseBonus(g, L.mulberry32(seed))); return g; }
// plays pawns at the given level until `left` are still to come (or no line is clear)
function playTo(g, left, level, rng) {
  while (g.phase === 'place' && 12 - g.pawns.length > left) { const m = AI.chooseMove(g, level, rng); L.place(g, m.i, m.j, m.t); }
  return g;
}
const spots = (b, dense) => { const buf = new AI.Buf(4096), D = dense ? AI.DENSE : AI.SPARSE; b.genMoves(D[0], D[1], buf); return buf; };

console.log('the board');
test('lists the same clear lines, with the same room on each, as the rules engine all game long', () => {
  let positions = 0, lines = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const g = opened(seed), rng = L.mulberry32(seed * 31 + 7);
    while (g.phase === 'place') {
      const want = L.legalPairs(g), got = AI.boardFor(g).legalPairs();
      assert.strictEqual(got.length, want.length, 'seed ' + seed + ' pawn ' + g.pawns.length + ': ' + got.length + ' lines, rules engine ' + want.length);
      want.forEach((w, k) => {
        const h = got[k];
        assert.ok(h.i === w.i && h.j === w.j, 'same pair'); near(h.len, w.len, 1e-9, 'length');
        assert.strictEqual(h.spans.length, w.spans.length, 'stretches');
        w.spans.forEach((s, n) => { near(h.spans[n][0], s[0], 1e-12, 'stretch start'); near(h.spans[n][1], s[1], 1e-12, 'stretch end'); });
      });
      positions++; lines += want.length;
      const m = AI.chooseMove(g, 1 + (seed + g.pawns.length) % 4, rng); L.place(g, m.i, m.j, m.t);
    }
  }
  return positions + ' positions, ' + lines + ' lines';
});
test('every spot it lists is one the rules engine accepts, and the pawn lands where the board says', () => {
  let n = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const g = opened(seed), rng = L.mulberry32(seed + 400);
    while (g.phase === 'place') {
      const b = AI.boardFor(g), buf = spots(b, g.pawns.length % 2 === 0);
      for (let k = seed % 3; k < buf.n; k += 3) {
        const c = clone(g), q = buf.q[k];
        L.place(c, b.pi[q], b.pj[q], buf.t[k]);
        const p = c.pawns[c.pawns.length - 1];
        near(p.x, buf.x[k], 1e-9, 'x'); near(p.y, buf.y[k], 1e-9, 'y'); n++;
      }
      const m = AI.chooseMove(g, 3, rng); L.place(g, m.i, m.j, m.t);
    }
  }
  return n + ' placements';
});
test('taking up a game in progress gives the same board as following it move by move', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = L.newGame(seed, seed % 2), rng = L.mulberry32(seed + 80), k = L.chooseBonus(g, rng);
    const order = []; for (let n = 0; n < 12; n++) order.push((g.start + n) & 1);
    const inc = new AI.Board(g.flowers, order);
    L.takeBonus(g, k); inc.giveFlower(k, g.start);
    while (g.phase === 'place') {
      const b = AI.boardFor(g);
      assert.deepStrictEqual(Array.from(b.own), Array.from(inc.own)); assert.deepStrictEqual(Array.from(b.held), Array.from(inc.held));
      assert.strictEqual(b.np, inc.np); assert.strictEqual(b.mover(), g.turn); assert.strictEqual(inc.mover(), g.turn);
      for (let q = 0; q < 147; q++) assert.strictEqual(b.clear(q), inc.clear(q), 'line ' + q);
      const mv = AI.choose(inc, 2, rng);
      L.place(g, inc.pi[mv[0]], inc.pj[mv[0]], mv[1]); inc.make(mv[0], mv[1]);
    }
  }
});
test('placing a pawn and taking it back leaves no trace', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const b = AI.boardFor(playTo(opened(seed), 8, 2, L.mulberry32(seed))), rng = L.mulberry32(seed + 9);
    const snap = () => JSON.stringify([Array.from(b.own), Array.from(b.held), Array.from(b.pawnBlock), b.np, Array.from(b.px.slice(0, b.np)), Array.from(b.py.slice(0, b.np))]);
    const before = snap(), buf = new AI.Buf(4096);
    for (let r = 0; r < 20; r++) {
      let depth = 0;
      while (depth < 4) { const n = b.genMoves(5, 24, buf); if (!n) break; const k = Math.floor(rng() * n); b.make(buf.q[k], buf.t[k]); depth++; }
      while (depth-- > 0) b.unmake();
      assert.strictEqual(snap(), before, 'seed ' + seed);
    }
  }
});

console.log('judging a position');
test('its one-move estimate is the rules engine\'s, spot for spot', () => {
  let n = 0, worst = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const g = opened(seed), rng = L.mulberry32(seed + 5);
    while (g.phase === 'place') {
      const b = AI.boardFor(g), buf = spots(b, false), me = g.turn; b.exactLeaves = false; b.prep();
      for (let k = 0; k < buf.n; k++) {
        const q = buf.q[k], want = L.evaluate(L.applyMove(g, { i: b.pi[q], j: b.pj[q], t: buf.t[k] }), me), got = b.evalAfter(q, buf.x[k], buf.y[k], me);
        worst = Math.max(worst, Math.abs(want - got)); n++;
      }
      b.exactLeaves = true;
      const m = AI.chooseMove(g, 4, rng); L.place(g, m.i, m.j, m.t);
    }
  }
  assert.ok(worst < 1e-9, 'largest difference ' + worst);
  return n + ' spots, largest difference ' + worst.toExponential(1);
});
test('its count is the rules engine\'s: every flower to the same side, the same winner', () => {
  let games = 0, last = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const g = playTo(opened(seed), 1, 1 + seed % 3, L.mulberry32(seed + 17));
    if (g.phase !== 'place') continue;
    // each spot for the last pawn, counted both ways
    const b = AI.boardFor(g), buf = spots(b, true), me = g.turn; b.prep();
    for (let k = seed % 7; k < buf.n; k += 7) {
      const q = buf.q[k], c = clone(g); L.place(c, b.pi[q], b.pj[q], buf.t[k]); L.resolveAll(c);
      assert.strictEqual(b.exactAfter(q, buf.x[k], buf.y[k], me) >= 1, L.score(c).winner === me, 'seed ' + seed + ' spot ' + k); last++;
    }
    const m = AI.chooseMove(g, 4, Math.random); L.place(g, m.i, m.j, m.t);
    const mine = AI.boardFor(g).count(); L.resolveAll(g); const sc = L.score(g);
    for (let c = 0; c < 7; c++) { assert.strictEqual(mine.cnt[c], sc.counts[0][c]); assert.strictEqual(mine.cnt[7 + c], sc.counts[1][c]); }
    assert.strictEqual(mine.winner, sc.winner); games++;
  }
  return games + ' finished games, ' + last + ' last-pawn spots';
});
test('pawns exactly as far from a flower: the next-closest pawns decide, as in the rules engine', () => {
  // two pawns touching the same flower from either side are dead level on it
  const F = L.newGame(5, 0).flowers.map(f => Object.assign({}, f));
  const b = new AI.Board(F), k = 10, fx = F[k].x, fy = F[k].y, R = L.PAWN_R + L.FLOWER_R;
  const g = { v: 1, seed: 5, flowers: F, pawns: [{ x: fx + R, y: fy, p: 0 }, { x: fx - R, y: fy, p: 1 }, { x: fx + 60, y: fy + 20, p: 0 }, { x: fx - 60, y: fy - 45, p: 1 }], start: 0, turn: 0, phase: 'resolve', stuck: false };
  b.load(g); b.prep();
  const want = L.nearest(g, F[k]);
  assert.strictEqual(want.depth, 1, 'the rules engine went to the second-closest pawns');
  assert.strictEqual(b._tieOwner(k, 0, 0, -1), want.owner);
  const mine = b.count(); L.resolveAll(g); const sc = L.score(g);
  for (let c = 0; c < 7; c++) { assert.strictEqual(mine.cnt[c], sc.counts[0][c]); assert.strictEqual(mine.cnt[7 + c], sc.counts[1][c]); }
});

console.log('the last pawns, exactly');
// can `me` force a win? plain search, no shortcuts, every leaf counted by the rules engine
function bruteRules(g, me) {
  if (g.phase !== 'place') { const c = clone(g); L.resolveAll(c); return L.score(c).winner === me; }
  const b = AI.boardFor(g), buf = spots(b, true), list = [];
  for (let k = 0; k < buf.n; k++) list.push({ i: b.pi[buf.q[k]], j: b.pj[buf.q[k]], t: buf.t[k] });
  const mine = g.turn === me;
  for (const m of list) { const c = clone(g); L.place(c, m.i, m.j, m.t); const v = bruteRules(c, me); if (v === mine) return mine; }
  return !mine;
}
// the same on the board alone: no move ordering, no early exits beyond the logical ones
function bruteBoard(b, me) {
  const buf = new AI.Buf(4096), n = b.genMoves(AI.DENSE[0], AI.DENSE[1], buf);
  if (!n || b.left() === 0) return b.count().winner === me;
  const mine = b.mover() === me;
  for (let k = 0; k < n; k++) { b.make(buf.q[k], buf.t[k]); const v = bruteBoard(b, me); b.unmake(); if (v === mine) return mine; }
  return !mine;
}
test('two pawns to go: the same verdict as a plain search through the rules engine', () => {
  let yes = 0, no = 0;
  for (const seed of [3, 8, 11, 14, 21, 26]) {
    const g = playTo(opened(seed), 2, 4, L.mulberry32(seed));
    if (g.phase !== 'place') continue;
    const want = bruteRules(g, g.turn), got = AI.canWin(AI.boardFor(g), g.turn);
    assert.strictEqual(got, want ? 1 : 0, 'seed ' + seed); if (want) yes++; else no++;
  }
  assert.ok(yes && no, 'the sample should hold both verdicts (' + yes + ' won, ' + no + ' lost)');
  return yes + ' forced wins, ' + no + ' without one';
});
test('three pawns to go: the same verdict as a plain search', () => {
  let yes = 0, no = 0;
  for (const seed of [1, 2, 7, 8, 11, 12, 27]) {
    const g = playTo(opened(seed), 3, 5, L.mulberry32(seed));
    if (g.phase !== 'place') continue;
    const b = AI.boardFor(g), want = bruteBoard(b, g.turn), got = AI.canWin(b, g.turn);
    assert.strictEqual(got, want ? 1 : 0, 'seed ' + seed); if (want) yes++; else no++;
  }
  assert.ok(yes && no, 'the sample should hold both verdicts (' + yes + ' won, ' + no + ' lost)');
  return yes + ' forced wins, ' + no + ' without one';
});
test('level 6 takes a forced win when there is one, and it holds against every reply', () => {
  let forced = 0, replies = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const g = playTo(opened(seed), 3, 5, L.mulberry32(seed * 3));
    if (g.phase !== 'place') continue;
    const b = AI.boardFor(g), me = g.turn;
    if (AI.canWin(b, me) !== 1) continue;
    const th = AI.think(b, 6, Math.random); while (!th.step(Infinity)) { /* keep going */ }
    assert.ok(th.forced, 'seed ' + seed + ': a forced win was there to take');
    b.make(th.move[0], th.move[1]);
    const buf = spots(b, true);                                   // every answer the other side has
    for (let k = 0; k < buf.n; k++) {
      b.make(buf.q[k], buf.t[k]);
      const end = AI.lastPawn(b); b.make(end[0], end[1]);
      assert.strictEqual(b.count().winner, me, 'seed ' + seed + ' reply ' + k);
      b.unmake(); b.unmake(); replies++;
    }
    b.unmake(); forced++;
  }
  assert.ok(forced >= 10, 'only ' + forced + ' forced wins in the sample');
  return forced + ' forced wins, ' + replies + ' replies tried against them';
});
test('with the other side\'s last pawn to come and no forced win, it leaves them the fewest winning answers', () => {
  let n = 0;
  for (let seed = 1; seed <= 60 && n < 12; seed++) {
    const g = playTo(opened(seed), 2, 4, L.mulberry32(seed * 5));
    if (g.phase !== 'place') continue;
    const b = AI.boardFor(g), me = g.turn;
    if (AI.canWin(b, me) === 1) continue;
    const th = AI.think(b, 6, Math.random); while (!th.step(Infinity)) { /* keep going */ }
    const mine = spots(b, true); let fewest = Infinity;
    for (let k = 0; k < mine.n; k++) {
      b.make(mine.q[k], mine.t[k]);
      const theirs = spots(b, true); let wins = 0; b.prep();
      for (let r = 0; r < theirs.n; r++) if (b.exactAfter(theirs.q[r], theirs.x[r], theirs.y[r], me) < 1) wins++;
      b.unmake(); fewest = Math.min(fewest, wins);
    }
    assert.ok(fewest > 0 && !th.forced); assert.strictEqual(th.answers, fewest, 'seed ' + seed); n++;
  }
  return n + ' positions';
});
test('a thought taken a step at a time comes to the same move; out of time, it plays what level 5 would', () => {
  let stepped = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const g = playTo(opened(seed), 4, 5, L.mulberry32(seed));
    if (g.phase !== 'place') continue;
    const b = AI.boardFor(g);
    const whole = AI.choose(b, 6, Math.random, { work: 3e5 });
    const th = AI.think(b, 6, Math.random, { work: 3e5 }); let steps = 0; while (!th.step(0)) steps++;
    assert.deepStrictEqual(th.move, whole, 'seed ' + seed); stepped += steps;
    assert.deepStrictEqual(AI.choose(b, 6, Math.random, { work: 1 }), AI.answer(b, 14), 'seed ' + seed + ': no time at all');
  }
  assert.ok(stepped > 0, 'at least one decision should have needed several steps');
});

console.log('the levels');
// level a against level b: every scatter is played twice, each level starting once; returns a's share of the wins
function match(a, b, games, opts) {
  let wins = 0;
  for (let n = 0; n < games; n++) {
    const g = L.newGame(1000 + (n >> 1), 0), rng = L.mulberry32(n * 7 + a * 31 + b), lv = n & 1 ? [b, a] : [a, b];       // side 0 starts: `a` in even games, `b` in odd ones
    L.takeBonus(g, L.chooseBonus(g, rng));
    while (g.phase === 'place') { const m = AI.chooseMove(g, lv[g.turn], rng, opts); L.place(g, m.i, m.j, m.t); }
    L.resolveAll(g);
    if (lv[L.score(g).winner] === a) wins++;
  }
  return wins / games;
}
test('every level plays legal games from a game state, start to finish', () => {
  for (let level = 1; level <= AI.NLEVELS; level++) for (let seed = 1; seed <= 6; seed++) {
    const g = opened(seed * 13 + level), rng = L.mulberry32(seed);
    while (g.phase === 'place') { const m = AI.chooseMove(g, level, rng, { work: 2e5 }); assert.ok(m, 'a move'); L.place(g, m.i, m.j, m.t); }
    assert.strictEqual(g.pawns.length, 12);
  }
});
test('each level beats the one below it', () => {
  const out = [];
  for (let a = 2; a <= AI.NLEVELS; a++) {
    const share = match(a, a - 1, a === 6 ? 100 : 240, { work: 6e5 });
    out.push(a + ' over ' + (a - 1) + ': ' + Math.round(share * 100) + '%');
    assert.ok(share > 0.55, 'level ' + a + ' won only ' + Math.round(share * 100) + '% against level ' + (a - 1));
  }
  return out.join(', ');
});
console.log('\n' + passed + ' passed');
