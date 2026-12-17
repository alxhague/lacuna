const assert = require('assert');
const { L, V, polys } = require('./setup.js');
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ok   ' + name); } catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; } }
const flower = (x, y, c, rot = 0) => ({ x, y, c, rot, owner: -1, how: '' });
const mk = (flowers, pawns = [], extra = {}) => Object.assign({ v: 1, seed: 1, flowers, pawns, start: 0, turn: 0, phase: 'place', stuck: false }, extra);

console.log('shapes');
test('seven outlines, each inside a 7.5 mm circle and reaching it', () => {
  assert.strictEqual(polys.length, 7);
  polys.forEach((p, c) => {
    const rs = p.map(q => Math.hypot(q[0], q[1]));
    assert.ok(Math.max(...rs) <= 7.6 && Math.max(...rs) > 7.3, V.flowers[c].name + ' outer ' + Math.max(...rs));
    assert.ok(p.length > 40, 'enough vertices');
  });
});

console.log('setup');
test('scatter: 49 flowers, 7 of each color, on the pond, never touching', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const g = L.newGame(seed, seed % 2);
    assert.strictEqual(g.flowers.length, 49);
    const n = [0, 0, 0, 0, 0, 0, 0];
    g.flowers.forEach(f => { n[f.c]++; assert.ok(Math.hypot(f.x, f.y) <= L.SCATTER_R + 0.01); });
    assert.deepStrictEqual(n, [7, 7, 7, 7, 7, 7, 7]);
    let min = Infinity;
    for (let i = 0; i < 49; i++) for (let j = i + 1; j < 49; j++) min = Math.min(min, Math.hypot(g.flowers[i].x - g.flowers[j].x, g.flowers[i].y - g.flowers[j].y));
    assert.ok(min >= 2 * L.FLOWER_R + 7.9, 'seed ' + seed + ' closest pair ' + min.toFixed(1));
  }
});
test('same seed gives the same pond', () => {
  assert.deepStrictEqual(L.newGame(42, 0).flowers, L.newGame(42, 0).flowers);
  assert.notDeepStrictEqual(L.newGame(42, 0).flowers, L.newGame(43, 0).flowers);
});
test('the starting player takes one flower, then places first', () => {
  const g = L.newGame(7, 1);
  assert.strictEqual(g.phase, 'bonus'); assert.strictEqual(g.turn, 1);
  assert.throws(() => L.place(g, 0, 1, 0.5));
  L.takeBonus(g, 3);
  assert.strictEqual(g.flowers[3].owner, 1); assert.strictEqual(g.phase, 'place'); assert.strictEqual(g.turn, 1);
  assert.strictEqual(L.score(g).counts[1][g.flowers[3].c], 1);
  assert.throws(() => L.takeBonus(g, 4));
});
test('that flower is taken before the pour: a color is chosen, and the scatter settles which flower leaves', () => {
  const seen = [0, 0, 0, 0, 0, 0, 0], where = new Set();
  for (let seed = 1; seed <= 400; seed++) {
    const g = L.newGame(seed, seed % 2), c = seed % 7, i = L.bonusFlower(g, c);
    assert.strictEqual(g.flowers[i].c, c, 'the color asked for');
    assert.strictEqual(L.bonusFlower(L.newGame(seed, 0), c), i, 'the same flower every time for one scatter');
    const rank = g.flowers.slice(0, i).filter(f => f.c === c).length; seen[rank]++; where.add(i);
    L.takeBonus(g, i);
    assert.strictEqual(g.flowers.filter(f => f.owner === -1).length, 48); assert.strictEqual(g.flowers.filter(f => f.owner === -1 && f.c === c).length, 6);
    // the computer's pick: any color, nothing on the pond to go by
    const h = L.newGame(seed, 0), k = L.chooseBonus(h, L.mulberry32(seed)); assert.strictEqual(k, L.bonusFlower(h, h.flowers[k].c));
  }
  assert.ok(Math.min(...seen) > 25, 'any of the seven can be the one: ' + seen.join(' ')); assert.ok(where.size > 40, 'from anywhere in the scatter');
});

console.log('lines (the rulebook\'s placement examples)');
test('two matching flowers with nothing between: clear, and the pawn fits anywhere between them but not on them', () => {
  const s = mk([flower(0, 0, 1), flower(100, 0, 1)]);
  const r = L.lineCheck(s, 0, 1), edge = (L.PAWN_R + L.FLOWER_R) / 100;      // pawn and flower edge to edge
  assert.ok(r.ok); assert.strictEqual(r.spans.length, 1);
  assert.ok(Math.abs(r.spans[0][0] - edge) < 1e-6 && Math.abs(r.spans[0][1] - (1 - edge)) < 1e-6);
});
test('two matching flowers too close together for a pawn to stand between them: clear line, no room', () => {
  const gap = 2 * (L.PAWN_R + L.FLOWER_R);                                       // centers this far apart: the pawn just fits
  assert.strictEqual(L.lineCheck(mk([flower(0, 0, 1), flower(gap - 0.5, 0, 1)]), 0, 1).reason, 'noroom');
  const r = L.lineCheck(mk([flower(0, 0, 1), flower(gap + 0.5, 0, 1)]), 0, 1);
  assert.ok(r.ok); assert.ok(r.spans[0][1] - r.spans[0][0] < 0.02);
});
test('C: different colors never connect', () => {
  const s = mk([flower(0, 0, 6), flower(100, 0, 3)]);
  assert.strictEqual(L.lineCheck(s, 0, 1).reason, 'color');
});
test('D: a flower sitting on the line blocks it', () => {
  const s = mk([flower(0, 0, 5), flower(100, 0, 5), flower(50, 0, 4)]);
  const r = L.lineCheck(s, 0, 1);
  assert.strictEqual(r.reason, 'blocked'); assert.strictEqual(r.blockers[0].kind, 'flower'); assert.strictEqual(r.blockers[0].index, 2);
});
test('E: a pawn placed earlier blocks the line', () => {
  const s = mk([flower(0, 0, 6), flower(100, 0, 6)], [{ x: 40, y: 5, p: 1 }]);
  const r = L.lineCheck(s, 0, 1);
  assert.strictEqual(r.reason, 'blocked'); assert.strictEqual(r.blockers[0].kind, 'pawn');
});
test('B: a flower beside the line does not block it', () => {
  const s = mk([flower(0, 0, 6), flower(0, 100, 6), flower(-9, 50, 2)]);
  const r = L.lineCheck(s, 0, 1);
  assert.ok(r.ok, 'clear');
  // ...but the pawn cannot stand where it would push that flower
  assert.strictEqual(r.spans.length, 2);
  assert.ok(r.spans[0][1] < 0.5 && r.spans[1][0] > 0.5);
});
test('a pawn just clear of the line (edge touching) does not block', () => {
  const s = mk([flower(0, 0, 0), flower(100, 0, 0)], [{ x: 50, y: L.PAWN_R + 0.01, p: 0 }]);
  assert.ok(L.lineCheck(s, 0, 1).ok);
  const s2 = mk([flower(0, 0, 0), flower(100, 0, 0)], [{ x: 50, y: L.PAWN_R - 0.2, p: 0 }]);
  assert.strictEqual(L.lineCheck(s2, 0, 1).reason, 'blocked');
});
test('petal gaps: the true outline decides, not a circle', () => {
  // the orange flower has the deepest notches: a line grazing it clears some rotations and clips a petal on others
  let clear = 0, blocked = 0;
  for (let k = 0; k < 360; k++) {
    const s = mk([flower(-80, 7.2, 1), flower(80, 7.2, 1), flower(0, 0, 3, k * Math.PI / 180)]);
    L.lineCheck(s, 0, 1).ok ? clear++ : blocked++;
  }
  assert.ok(clear > 30 && blocked > 30, 'clear ' + clear + ' blocked ' + blocked);
  // through the body: always blocked. outside the petal tips: always clear. For every color.
  for (let c = 0; c < 7; c++) for (let k = 0; k < 360; k += 7) {
    assert.ok(!L.lineCheck(mk([flower(-80, 4, (c + 1) % 7), flower(80, 4, (c + 1) % 7), flower(0, 0, c, k * Math.PI / 180)]), 0, 1).ok);
    assert.ok(L.lineCheck(mk([flower(-80, 7.6, (c + 1) % 7), flower(80, 7.6, (c + 1) % 7), flower(0, 0, c, k * Math.PI / 180)]), 0, 1).ok);
  }
});
test('flowers already collected neither block nor connect', () => {
  const s = mk([flower(0, 0, 5), flower(100, 0, 5), flower(50, 0, 4), flower(50, 40, 5)]);
  s.flowers[2].owner = 0;
  assert.ok(L.lineCheck(s, 0, 1).ok);
  s.flowers[3].owner = 1;
  assert.strictEqual(L.lineCheck(s, 0, 3).reason, 'gone');
});
test('no room: line is clear but a pawn cannot fit anywhere on it', () => {
  // two flowers 30 mm apart with neighbours hugging the line on both sides
  const s = mk([flower(0, 0, 0), flower(30, 0, 0), flower(15, 12, 2), flower(-2, -14, 3), flower(32, -14, 3)]);
  const r = L.lineCheck(s, 0, 1);
  assert.strictEqual(r.reason, 'noroom');
});

console.log('placing');
test('A: one pawn collects one pair only, even on a crossing of two clear lines', () => {
  const s = mk([flower(-50, 0, 0), flower(50, 0, 0), flower(0, -50, 3), flower(0, 50, 3)]);
  L.place(s, 0, 1, 0.5);
  assert.strictEqual(s.pawns.length, 1); assert.deepStrictEqual([s.pawns[0].x, s.pawns[0].y], [0, 0]);
  assert.deepStrictEqual(s.flowers.map(f => f.owner), [0, 0, -1, -1]);
  // and that pawn now blocks the crossing line for everyone
  assert.strictEqual(L.lineCheck(s, 2, 3).reason, 'blocked');
});
test('the pawn may stand anywhere between the two flowers, off the middle too, but never over either of them; turn passes', () => {
  const s = mk([flower(0, 0, 2), flower(80, 60, 2), flower(200, 0, 1), flower(200, 60, 1)]);
  L.place(s, 0, 1, 0.25);
  assert.ok(Math.abs(s.pawns[0].x - 20) < 1e-9 && Math.abs(s.pawns[0].y - 15) < 1e-9);
  assert.strictEqual(s.turn, 1);
  assert.throws(() => L.place(s, 2, 3, 1), /no room/);        // on top of the far flower
  assert.throws(() => L.place(s, 2, 3, 0.1), /no room/);      // overlapping the near one
  const edge = L.snapToSpans(L.lineCheck(s, 2, 3).spans, 1);  // as far along as it can go: touching the far flower
  L.place(s, 2, 3, edge);
  assert.strictEqual(s.pawns[1].p, 1);
  assert.ok(Math.abs((60 - s.pawns[1].y) - (L.PAWN_R + L.FLOWER_R)) < 1e-5 && s.pawns[1].x === 200);
});
test('cannot place where the pawn would displace a flower or pawn', () => {
  const s = mk([flower(0, 0, 6), flower(0, 100, 6), flower(-9, 50, 2)]);
  assert.throws(() => L.place(s, 0, 1, 0.5), /no room/);
  const s2 = mk([flower(0, 0, 6), flower(0, 100, 6)], [{ x: 12, y: 50, p: 1 }]);
  assert.ok(L.lineCheck(s2, 0, 1).ok);
  assert.throws(() => L.place(s2, 0, 1, 0.5), /no room/);
  L.place(s2, 0, 1, 0.2);
});
test('blocked and mismatched lines are refused', () => {
  const s = mk([flower(0, 0, 5), flower(100, 0, 5), flower(50, 0, 4), flower(0, 60, 1)]);
  assert.throws(() => L.place(s, 0, 1, 0.5), /blocked/);
  assert.throws(() => L.place(s, 0, 3, 0.5), /color/);
});

console.log('the second half');
test('each leftover flower goes to the closest pawn', () => {
  const s = mk([flower(10, 0, 0), flower(60, 0, 1), flower(-90, 5, 2)], [{ x: 0, y: 0, p: 0 }, { x: 100, y: 0, p: 1 }], { phase: 'resolve' });
  const out = L.resolveAll(s);
  assert.deepStrictEqual(s.flowers.map(f => f.owner), [0, 1, 0]);
  assert.strictEqual(s.phase, 'over');
  const o = out.find(o => o.flower === 1);
  assert.strictEqual(o.d, 40); assert.strictEqual(o.rivalD, 60);
});
test('exact tie: each side\'s second-closest pawn decides, then third', () => {
  const pawns = [{ x: -50, y: 0, p: 0 }, { x: 50, y: 0, p: 1 }, { x: 0, y: 80, p: 0 }, { x: 0, y: -70, p: 1 }];
  const s = mk([flower(0, 0, 3)], pawns, { phase: 'resolve' });
  const out = L.resolveAll(s);
  assert.strictEqual(out[0].owner, 1); assert.strictEqual(out[0].depth, 1);
  const pawns2 = [{ x: -50, y: 0, p: 0 }, { x: 50, y: 0, p: 1 }, { x: 0, y: 80, p: 0 }, { x: 0, y: -80, p: 1 }, { x: 90, y: 0, p: 0 }, { x: -95, y: 0, p: 1 }];
  const s2 = mk([flower(0, 0, 3)], pawns2, { phase: 'resolve' });
  const out2 = L.resolveAll(s2);
  assert.strictEqual(out2[0].owner, 0); assert.strictEqual(out2[0].depth, 2);
});
test('scoring: 4+ flowers wins a color, 4+ colors wins the game (the rulebook\'s example)', () => {
  // top player: blue 4, purple 6, pink 4, orange 3, olive 1, teal 3, red 5  -> wins red, pink, purple, blue
  const top = { blue: 4, purple: 6, pink: 4, orange: 3, olive: 1, teal: 3, red: 5 };
  const names = V.flowers.map(f => f.name), F = [];
  names.forEach((nm, c) => { for (let k = 0; k < 7; k++) { const f = flower(k, c, c); f.owner = k < top[nm] ? 0 : 1; F.push(f); } });
  const sc = L.score(mk(F, [], { phase: 'over' }));
  assert.strictEqual(sc.winner, 0); assert.deepStrictEqual(sc.colorsWon, [4, 3]);
  names.forEach((nm, c) => assert.strictEqual(sc.colorWinner[c], top[nm] >= 4 ? 0 : 1, nm));
});
test('no winner is declared before a side holds 4 colors', () => {
  const g = L.newGame(3, 0); L.takeBonus(g, 0);
  assert.strictEqual(L.score(g).winner, -1);
});

console.log('whole games');
test('500 random games: 12 pawns, never set down over a flower, every flower claimed, exactly one winner, counts add up', () => {
  let firstWins = 0, stuck = 0, minPairs = Infinity;
  for (let seed = 1; seed <= 500; seed++) {
    const rng = L.mulberry32(seed * 7919), g = L.newGame(seed, seed % 2);
    const on = g.flowers.map((f, i) => i);
    L.takeBonus(g, on[Math.floor(rng() * on.length)]);
    while (g.phase === 'place') {
      const pairs = L.legalPairs(g); minPairs = Math.min(minPairs, pairs.length);
      const p = pairs[Math.floor(rng() * pairs.length)], sp = p.spans[Math.floor(rng() * p.spans.length)];
      const before = g.turn, onMat = g.flowers.filter(f => f.owner === -1);      // every flower there when the pawn goes down, its own two included
      L.place(g, p.i, p.j, sp[0] + (sp[1] - sp[0]) * rng());
      assert.strictEqual(g.flowers[p.i].owner, before);
      const pw = g.pawns[g.pawns.length - 1];
      onMat.forEach(f => assert.ok(Math.hypot(pw.x - f.x, pw.y - f.y) >= L.PAWN_R + L.FLOWER_R - 1e-4, 'a pawn was set down over a flower'));
    }
    if (g.stuck) { stuck++; continue; }
    assert.strictEqual(g.pawns.length, 12);
    assert.strictEqual(g.pawns.filter(p => p.p === 0).length, 6);
    // no pawn overlaps a remaining flower or another pawn
    g.pawns.forEach((p, a) => { g.pawns.forEach((q, b) => { if (a < b) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 2 * L.PAWN_R - 1e-4); });
      g.flowers.forEach(f => { if (f.owner === -1) assert.ok(Math.hypot(p.x - f.x, p.y - f.y) >= L.PAWN_R + L.FLOWER_R - 1e-4); }); });
    assert.strictEqual(g.flowers.filter(f => f.owner === -1).length, 24);
    const res = L.resolveAll(g);
    assert.strictEqual(res.length, 24);
    // brute-force check of nearest-pawn ownership
    res.forEach(o => { const f = g.flowers[o.flower]; let best = -1, bd = Infinity; g.pawns.forEach((p, k) => { const d = Math.hypot(p.x - f.x, p.y - f.y); if (d < bd) { bd = d; best = k; } }); assert.strictEqual(g.pawns[best].p, o.owner); assert.strictEqual(best, o.pawn); });
    const sc = L.score(g);
    for (let c = 0; c < 7; c++) { assert.strictEqual(sc.counts[0][c] + sc.counts[1][c], 7); assert.ok(sc.colorWinner[c] >= 0); }
    assert.strictEqual(sc.colorsWon[0] + sc.colorsWon[1], 7);
    assert.ok(sc.winner === 0 || sc.winner === 1);
    if (sc.winner === g.start) firstWins++;
  }
  console.log('       (random play: starting player won ' + firstWins + '/500, fewest clear lines seen on any turn: ' + minPairs + ', ran out of lines: ' + stuck + ')');
});
console.log('\n' + passed + ' passed');
