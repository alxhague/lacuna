/* The order of the end count (countPlan in src/logic.js): the ruler last of all, the game-winning flower as late as
   that allows, by the ruler where a close one can be it; and what a counted game came down to (verdict).
     node test/count.test.js [games, default 400] */
const assert = require('assert');
const { L } = require('./setup.js');
const AI = require('../src/ai.js');
const GAMES = +(process.argv[2] || 400), CLOSE_MM = 6, CLOSE_MAX = 3;
let passed = 0;
function test(name, fn) { try { const note = fn(); passed++; console.log('  ok   ' + name + (note ? '\n       (' + note + ')' : '')); } catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; } }

// finished games at a mix of levels, each with what the count has to hand out
function finished(seed) {
  const g = L.newGame(seed, seed % 2), rng = L.mulberry32(seed * 17 + 3), level = [1, 2, 3, 4, 4, 5][seed % 6];
  L.takeBonus(g, L.chooseBonus(g, rng));
  while (g.phase === 'place') { const m = AI.chooseMove(g, level, rng); L.place(g, m.i, m.j, m.t); }
  const before = JSON.parse(JSON.stringify(g)), results = L.resolveAll(g);
  return { g, before, results, score: L.score(g), by: new Map(results.map(r => [r.flower, r])) };
}
const games = []; for (let s = 1; s <= GAMES; s++) games.push(finished(s));
const plans = games.map(x => L.countPlan(x.g, x.results, { closeMm: CLOSE_MM, closeMax: CLOSE_MAX }));

// Plays a list of acts out flower by flower from what each side held before the count, the plain way.
// Returns when the winner's fourth color arrived, what came after, and a record of every flower.
function playOut(x, acts) {
  const have = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]], W = x.score.winner, log = [];
  x.before.flowers.forEach(f => { if (f.owner >= 0) have[f.owner][f.c]++; });
  let n = 0, decAt = 0, decFlower = -1, decRuler = false;
  const wonBy = p => have[p].filter(v => v >= 4).length;
  for (const act of acts) for (const i of (act.ruler || act.flowers)) {
    const r = x.by.get(i), open = have[0][r.c] < 4 && have[1][r.c] < 4, clinch = open && have[r.owner][r.c] === 3;
    have[r.owner][r.c]++; n++;
    log.push({ flower: i, ruler: !!act.ruler, pawn: act.ruler ? -1 : act.pawn, open, clinch, owner: r.owner, c: r.c });
    if (W >= 0 && !decAt && wonBy(W) >= 4) { decAt = n; decFlower = i; decRuler = !!act.ruler; }
  }
  return { n, decAt, decFlower, decRuler, after: decAt ? n - decAt : 0, have, log };
}
// The count as it used to run: pawns in the order they were placed, each taking its flowers nearest first, then the
// three tightest calls by ruler.
function oldActs(x) {
  const close = x.results.filter(r => r.owner >= 0 && r.rivalPawn >= 0 && isFinite(r.rivalD) && r.rivalD - r.d < CLOSE_MM).sort((a, b) => (a.rivalD - a.d) - (b.rivalD - b.d)).slice(0, CLOSE_MAX);
  const held = new Set(close.map(r => r.flower)), acts = [];
  x.g.pawns.forEach((p, k) => acts.push({ pawn: k, flowers: x.results.filter(r => r.pawn === k && r.owner >= 0 && !held.has(r.flower)).sort((a, b) => a.d - b.d).map(r => r.flower) }));
  if (close.length) acts.push({ ruler: close.slice().sort((a, b) => (b.rivalD - b.d) - (a.rivalD - a.d)).map(r => r.flower) });
  return acts;
}

console.log('a plan is a whole count');
test('every pawn has one turn, and every flower left on the pond is scored exactly once, by the pawn closest to it', () => {
  games.forEach((x, n) => {
    const plan = plans[n], turns = plan.acts.filter(a => !a.ruler), seen = new Set();
    assert.deepStrictEqual(turns.map(a => a.pawn).sort((a, b) => a - b), x.g.pawns.map((p, k) => k), 'game ' + n + ': the turns');
    assert.ok(plan.acts.filter(a => a.ruler).length <= 1, 'the ruler comes out once');
    plan.acts.forEach(a => (a.ruler || a.flowers).forEach(i => {
      assert.ok(!seen.has(i), 'flower ' + i + ' twice'); seen.add(i);
      const r = x.by.get(i); assert.ok(r && r.owner >= 0, 'a flower of the count');
      if (!a.ruler) assert.strictEqual(r.pawn, a.pawn, 'scored on its own pawn\'s turn');
    }));
    assert.strictEqual(seen.size, x.results.filter(r => r.owner >= 0).length, 'game ' + n + ': all of them');
    const end = playOut(x, plan.acts);
    for (let p = 0; p < 2; p++) assert.deepStrictEqual(end.have[p], x.score.counts[p], 'the same final tally');
  });
  return games.length + ' games';
});
test('the ruler takes only close calls: the three tightest, and at most one more', () => {
  let four = 0;
  games.forEach((x, n) => {
    const plan = plans[n], close = x.results.filter(r => r.owner >= 0 && r.rivalPawn >= 0 && r.rivalD - r.d < CLOSE_MM).sort((a, b) => (a.rivalD - a.d) - (b.rivalD - b.d));
    plan.ruler.forEach(i => assert.ok(x.by.get(i).rivalD - x.by.get(i).d < CLOSE_MM, 'game ' + n + ': a ruler for a flower ' + (x.by.get(i).rivalD - x.by.get(i).d).toFixed(1) + ' mm apart'));
    close.slice(0, CLOSE_MAX).forEach(r => assert.ok(plan.ruler.includes(r.flower), 'game ' + n + ': one of the three tightest is not measured'));
    assert.ok(plan.ruler.length <= Math.min(close.length, CLOSE_MAX + 1));
    if (plan.ruler.length > CLOSE_MAX) { four++; assert.ok(plan.rulerFinish && plan.ruler.includes(plan.decider), 'game ' + n + ': a fourth only where the ruler then settles the game'); }
  });
  return four + ' games with a fourth';
});
test('what the plan says about itself is what happens when it is played out', () => {
  games.forEach((x, n) => {
    const plan = plans[n], end = playOut(x, plan.acts);
    assert.strictEqual(plan.winner, x.score.winner);
    assert.strictEqual(plan.decider, end.decFlower, 'game ' + n + ': the flower that wins it');
    assert.strictEqual(plan.after, end.after, 'game ' + n + ': flowers after it'); assert.strictEqual(plan.rulerFinish, end.decRuler);
  });
});

console.log('the order');
// The best any order of this kind can do, worked out another way: every set of acts that could come before the act
// the game is won in, and for that act a count of the flowers that cannot help coming after the winning one. The
// ruler's act is the last: no pawn's turn may follow it.
function oracle(x, rulerList) {
  const W = x.score.winner, held = new Set(rulerList), acts = [];
  x.g.pawns.forEach((p, k) => { const fl = x.results.filter(r => r.pawn === k && r.owner >= 0 && !held.has(r.flower)); if (fl.length) acts.push({ list: fl }); });
  if (rulerList.length) acts.push({ list: rulerList.map(i => x.by.get(i)), ruler: true });
  const pre = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]]; x.before.flowers.forEach(f => { if (f.owner >= 0) pre[f.owner][f.c]++; });
  const m = acts.length, N = acts.reduce((s, a) => s + a.list.length, 0); let best = null;
  for (let mask = 0; mask < (1 << m); mask++) {
    const have = [pre[0].slice(), pre[1].slice()]; let size = 0;
    for (let a = 0; a < m; a++) if (mask & (1 << a)) { size += acts[a].list.length; acts[a].list.forEach(r => have[r.owner][r.c]++); }
    const w0 = have[W].filter(v => v >= 4).length; if (w0 >= 4) continue;
    const R = rulerList.length ? m - 1 : -1;
    if (R >= 0 && (mask & (1 << R))) continue;                           // the ruler before a pawn's turn: not allowed
    for (let a = 0; a < m; a++) {
      if (mask & (1 << a)) continue;
      if (a === R && mask !== (1 << R) - 1) continue;                    // the ruler before every pawn has had its turn: nor that
      const add = [0, 0, 0, 0, 0, 0, 0]; acts[a].list.forEach(r => { if (r.owner === W) add[r.c]++; });
      const Q = []; for (let c = 0; c < 7; c++) if (have[W][c] < 4 && have[W][c] + add[c] >= 4) Q.push({ c, excess: have[W][c] + add[c] - 4 });
      const needed = 4 - w0; if (Q.length < needed) continue;
      for (const q of Q) {                                             // q: the color whose fourth flower wins the game
        const later = Q.filter(o => o !== q).map(o => 1 + o.excess).sort((u, v) => u - v).slice(0, Q.length - needed);
        const after = N - size - acts[a].list.length + q.excess + later.reduce((s, v) => s + v, 0);
        const byRuler = !!acts[a].ruler;
        const cand = { after, byRuler };
        if (!best || cand.after < best.after) best = cand;
      }
    }
  }
  return best;
}
test('the ruler comes out last: once it has, no pawn takes another turn', () => {
  let withRuler = 0;
  games.forEach((x, n) => {
    const plan = plans[n], at = plan.acts.findIndex(a => a.ruler);
    if (!plan.ruler.length) { assert.strictEqual(at, -1, 'game ' + n); return; }
    withRuler++;
    assert.strictEqual(at, plan.acts.length - 1, 'game ' + n + ': the ruler is act ' + (at + 1) + ' of ' + plan.acts.length);
    assert.deepStrictEqual(plan.acts[at].ruler, plan.ruler);
  });
  return withRuler + ' games with close calls';
});
test('with the ruler last, no order of the turns has fewer flowers after the one that wins the game', () => {
  let n0 = 0, checked = 0;
  games.forEach((x, n) => {
    if (x.score.winner < 0) return;
    const plan = plans[n], best = oracle(x, plan.ruler); checked++;
    assert.strictEqual(plan.after, best.after, 'game ' + n + ': ' + plan.after + ' after, ' + best.after + ' possible');
    assert.strictEqual(plan.rulerFinish, best.byRuler, 'game ' + n + ': the ruler does' + (best.byRuler ? '' : ' not') + ' settle it');
    if (!plan.after) n0++;
  });
  return checked + ' games; in ' + n0 + ' the winning flower is the very last';
});
test('where a ruler\'s call wins the game it is the last call it can be, and the very last when nothing has to follow it', () => {
  let fin = 0, veryLast = 0;
  games.forEach((x, n) => {
    const plan = plans[n];
    if (x.score.winner < 0 || !plan.rulerFinish) return;
    fin++;
    const at = plan.ruler.indexOf(plan.decider); assert.ok(at >= 0, 'game ' + n);
    assert.strictEqual(plan.ruler.length - 1 - at, plan.after, 'game ' + n + ': only the ruler\'s own calls come after it');
    if (!plan.after) veryLast++;
    // what does come after could not have gone before: each is the winner's, in a color the winner had not yet taken
    const end = playOut(x, plan.acts), tail = end.log.slice(end.decAt);
    tail.forEach(e => assert.ok(e.owner === x.score.winner, 'game ' + n + ': flower ' + e.flower + ' after the winning call is the loser\'s, and could have gone first'));
  });
  return 'a ruler\'s call wins ' + fin + ' games; it is the very last flower in ' + veryLast;
});
test('a close flower beyond the three tightest gets the ruler where that leaves the game for the ruler to settle, and it is the best such flower', () => {
  let could = 0, fourth = 0;
  games.forEach((x, n) => {
    const plan = plans[n], W = x.score.winner; if (W < 0) return;
    const close = x.results.filter(r => r.owner >= 0 && r.rivalPawn >= 0 && r.rivalD - r.d < CLOSE_MM).sort((a, b) => (a.rivalD - a.d) - (b.rivalD - b.d));
    const top = close.slice(0, CLOSE_MAX).map(r => r.flower), base = oracle(x, top), others = close.slice(CLOSE_MAX).filter(r => r.owner === W);
    const alts = others.map(r => ({ r, best: oracle(x, top.concat([r.flower])) })).filter(o => o.best.byRuler && o.best.after <= base.after);
    if (base.byRuler) { assert.strictEqual(plan.ruler.length, top.length, 'game ' + n + ': the ruler settles it without a fourth'); return; }
    could += others.length;
    if (!alts.length) { assert.strictEqual(plan.ruler.length, top.length, 'game ' + n + ': a fourth that settles nothing'); return; }
    fourth++;
    const extra = plan.ruler.filter(i => !top.includes(i)); assert.strictEqual(extra.length, 1, 'game ' + n);
    const least = Math.min(...alts.map(o => o.best.after)), tightest = alts.filter(o => o.best.after === least)[0].r.flower;
    assert.strictEqual(plan.after, least, 'game ' + n + ': another flower would have left fewer after the winning call');
    assert.strictEqual(extra[0], tightest, 'game ' + n + ': the fourth is the tightest call that does it');
  });
  return could + ' close flowers beyond the three looked at; a fourth is measured in ' + fourth + ' games';
});
test('pawns closest to nothing go first; within a turn and at the ruler, the flower that wins the game goes last', () => {
  games.forEach((x, n) => {
    const plan = plans[n]; let started = false;
    plan.acts.forEach(a => { const size = (a.ruler || a.flowers).length; if (size) started = true; else assert.ok(!started, 'game ' + n + ': an empty turn after the count has begun'); });
    const end = playOut(x, plan.acts);
    if (plan.decider < 0 || plan.after) return;
    const last = plan.acts[plan.acts.length - 1], list = last.ruler || last.flowers;
    assert.strictEqual(list[list.length - 1], plan.decider, 'game ' + n);
  });
});
test('within a turn, nothing goes ahead of a flower with less riding on it: settled colors first, color-winners last', () => {
  // as each flower of a pawn's turn is scored, no flower still waiting in that turn ranks below it, except the ones
  // held back because the game is won in this turn
  let turns = 0;
  games.forEach((x, n) => {
    const plan = plans[n], have = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    x.before.flowers.forEach(f => { if (f.owner >= 0) have[f.owner][f.c]++; });
    const rank = r => (have[0][r.c] >= 4 || have[1][r.c] >= 4) ? 0 : have[r.owner][r.c] === 3 ? 2 : 1;
    plan.acts.forEach(a => {
      const list = (a.ruler || a.flowers).map(i => x.by.get(i)), winsHere = list.some(r => r.flower === plan.decider);
      list.forEach((r, k) => {
        if (!a.ruler && !winsHere) for (let j = k + 1; j < list.length; j++) assert.ok(rank(list[j]) >= rank(r), 'game ' + n + ' pawn ' + a.pawn + ': a flower ranked ' + rank(r) + ' went before one ranked ' + rank(list[j]));
        have[r.owner][r.c]++;
      });
      if (!a.ruler && !winsHere) turns++;
    });
  });
  return turns + ' turns';
});
test('the ruler works up to the call most hangs on: nothing settled goes after something open, and among equals the tightest is last', () => {
  // what anyone watching knows rides on a call: nothing (its color is settled), something (the color is open), the color
  // (a side needs only this flower for it) or the game (and that color would be the side's fourth)
  let calls = 0, raised = 0;
  games.forEach((x, n) => {
    const plan = plans[n]; if (!plan.ruler.length) return;
    const have = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    x.before.flowers.forEach(f => { if (f.owner >= 0) have[f.owner][f.c]++; });
    plan.acts.forEach(a => { if (!a.ruler) a.flowers.forEach(i => { const r = x.by.get(i); have[r.owner][r.c]++; }); });
    const rides = r => { if (have[0][r.c] >= 4 || have[1][r.c] >= 4) return 0; let s = 1; for (let p = 0; p < 2; p++) if (have[p][r.c] === 3) s = Math.max(s, have[p].filter(v => v >= 4).length === 3 ? 3 : 2); return s; };
    const gap = r => r.rivalD - r.d, list = plan.ruler.map(i => x.by.get(i)), dec = plan.rulerFinish ? plan.ruler.indexOf(plan.decider) : -1;
    // the calls made before the one that wins the game (all of them, if none does), and the ones left for after it
    const runs = dec < 0 ? [[0, list.length]] : [[0, dec], [dec + 1, list.length]];
    let k = 0;
    runs.forEach(([from, to]) => {
      for (; k < from; k++) have[list[k].owner][list[k].c]++;
      for (; k < to; k++) {
        const now = rides(list[k]), takes = have[list[k].owner][list[k].c] === 3 && now > 0;
        for (let j = k + 1; j < to; j++) {
          const later = rides(list[j]), takesToo = have[list[j].owner][list[j].c] === 3 && later > 0;
          assert.ok(later >= now, 'game ' + n + ': a call with ' + now + ' riding on it came before one with ' + later);
          if (later === now && takes === takesToo) assert.ok(gap(list[j]) <= gap(list[k]) + 1e-12, 'game ' + n + ': a looser call (' + gap(list[j]).toFixed(2) + ' mm) kept for after a tighter one (' + gap(list[k]).toFixed(2) + ')');
        }
        if (k > from && now > rides0) raised++;
        var rides0 = now; calls++;
        have[list[k].owner][list[k].c]++;
      }
    });
  });
  return calls + ' calls; the stakes rise from one call to the next ' + raised + ' times, and never fall';
});
test('the same game always gets the same plan', () => {
  games.slice(0, 60).forEach((x, n) => {
    const again = finished(n + 1), p2 = L.countPlan(again.g, again.results, { closeMm: CLOSE_MM, closeMax: CLOSE_MAX });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p2)), JSON.parse(JSON.stringify(plans[n])));
    // and it does not matter whether the state it is given has been resolved yet
    const p3 = L.countPlan(x.before, x.results, { closeMm: CLOSE_MM, closeMax: CLOSE_MAX });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p3)), JSON.parse(JSON.stringify(plans[n])));
  });
});
// ---- what the game came down to (verdict in src/logic.js), which is what a shared result says ----
const verdicts = games.map((x, n) => L.verdict(x.g, x.results, plans[n]));
const handOver = (x, i) => { const h = JSON.parse(JSON.stringify(x.g)); h.flowers[i].owner = 1 - h.flowers[i].owner; return L.score(h).winner; };
test('the verdict repeats the score: winner, colors, and seven flowers of every color between the two sides', () => {
  games.forEach((x, n) => {
    const v = verdicts[n];
    assert.strictEqual(v.winner, x.score.winner); assert.deepStrictEqual(v.colors, x.score.colorsWon); assert.deepStrictEqual(v.counts, x.score.counts);
    for (let c = 0; c < 7; c++) assert.strictEqual(v.counts[0][c] + v.counts[1][c], 7, 'game ' + (n + 1) + ' color ' + c);
    const own = L.verdict(x.g, x.results, plans[n]); own.counts[0][0] = 99; own.colors[0] = 99;
    assert.deepStrictEqual(L.verdict(x.g, x.results, plans[n]), v);                 // each call hands out arrays of its own
  });
});
test('a measurement is said to have settled the game exactly when the count ends on a ruler call that wins it', () => {
  let said = 0;
  games.forEach((x, n) => {
    const v = verdicts[n], p = plans[n], ended = p.rulerFinish && p.after === 0;
    assert.strictEqual(!!v.ruler, ended, 'game ' + (n + 1));
    if (!v.ruler) return;
    said++;
    const r = x.by.get(v.ruler.flower);
    assert.strictEqual(v.ruler.flower, p.decider, 'game ' + (n + 1) + ': the flower named is the one the count ended on');
    assert.ok(p.ruler.indexOf(v.ruler.flower) >= 0); assert.strictEqual(v.ruler.c, r.c); assert.strictEqual(r.owner, v.winner);
    assert.ok(Math.abs(v.ruler.mm - (r.rivalD - r.d)) < 1e-12 && v.ruler.mm >= 0 && v.ruler.mm < CLOSE_MM); assert.strictEqual(v.ruler.tie, r.depth > 0);
  });
  assert.ok(said > GAMES * 0.1, 'only ' + said + ' games came down to a measurement');
  return said + ' of ' + GAMES + ' games came down to a measurement';
});
test('and that is true of the game: had that one flower gone the other way, so would the game; no other close call can say as much', () => {
  let ties = 0, hairs = 0; const mm = [];
  games.forEach((x, n) => {
    const v = verdicts[n], p = plans[n];
    if (v.ruler) {
      assert.strictEqual(handOver(x, v.ruler.flower), 1 - v.winner, 'game ' + (n + 1));
      assert.strictEqual(v.colors[v.winner], 4); assert.strictEqual(v.counts[v.winner][v.ruler.c], 4);
      if (v.ruler.tie) ties++; else if (v.ruler.mm < 0.05) hairs++; mm.push(v.ruler.mm);
    } else p.ruler.forEach(i => assert.strictEqual(handOver(x, i), v.winner, 'game ' + (n + 1) + ' flower ' + i));
  });
  mm.sort((a, b) => a - b);
  return 'by ' + mm[Math.floor(mm.length / 2)].toFixed(1) + ' mm at the median; ' + ties + ' on a dead heat settled by the next-closest pawns, ' + hairs + ' more by under 0.05 mm';
});
test('with nothing to go on the verdict still gives the score, and says nothing of a measurement', () => {
  const x = games[0], bare = L.verdict(x.g), noRuler = L.verdict(x.g, x.results, L.countPlan(x.g, x.results, { closeMm: 0 }));
  assert.strictEqual(bare.ruler, null); assert.strictEqual(noRuler.ruler, null); assert.deepStrictEqual(bare.colors, x.score.colorsWon);
  // nobody on four colors: no winner, so nothing settled it
  const h = JSON.parse(JSON.stringify(x.g)); h.flowers.forEach(f => { f.owner = -1; });
  const none = L.verdict(h, x.results, plans[0]); assert.strictEqual(none.winner, -1); assert.strictEqual(none.ruler, null);
});
test('odd games: nobody on four colors, no close calls, a game that ran out of lines', () => {
  // a board where every flower is dead level between the sides cannot happen in play; make the count empty instead
  const x = finished(7), none = L.countPlan(x.g, [], {});
  assert.deepStrictEqual(none.acts.map(a => a.flowers.length), x.g.pawns.map(() => 0)); assert.strictEqual(none.decider, -1);
  const noRuler = L.countPlan(x.g, x.results, { closeMm: 0 }); assert.strictEqual(noRuler.ruler.length, 0); assert.ok(noRuler.acts.every(a => !a.ruler));
  assert.strictEqual(playOut(x, noRuler.acts).after, noRuler.after);
  // stuck: fewer than twelve pawns down
  const g = L.newGame(11, 0); L.takeBonus(g, L.chooseBonus(g, L.mulberry32(1)));
  for (let k = 0; k < 5; k++) { const m = AI.chooseMove(g, 3, L.mulberry32(k)); L.place(g, m.i, m.j, m.t); }
  g.phase = 'resolve'; g.stuck = true;
  const before = JSON.parse(JSON.stringify(g)), results = L.resolveAll(g), y = { g, before, results, score: L.score(g), by: new Map(results.map(r => [r.flower, r])) };
  const plan = L.countPlan(g, results, {}), end = playOut(y, plan.acts);
  assert.strictEqual(plan.acts.filter(a => !a.ruler).length, 5); assert.strictEqual(end.n, results.filter(r => r.owner >= 0).length); assert.strictEqual(plan.after, end.after);
  // one pawn on the pond: it is closest to all forty-six flowers left, and takes them in one turn
  const h = L.newGame(21, 0); L.takeBonus(h, L.chooseBonus(h, L.mulberry32(2)));
  const one = AI.chooseMove(h, 4, L.mulberry32(3)); L.place(h, one.i, one.j, one.t); h.phase = 'resolve'; h.stuck = true;
  const hb = JSON.parse(JSON.stringify(h)), hr = L.resolveAll(h), z = { g: h, before: hb, results: hr, score: L.score(h), by: new Map(hr.map(r => [r.flower, r])) };
  const solo = L.countPlan(h, hr, {}), soloEnd = playOut(z, solo.acts);
  assert.strictEqual(hr.length, 46); assert.deepStrictEqual(solo.acts.map(a => (a.ruler || a.flowers).length), [46]); assert.strictEqual(new Set(solo.acts[0].flowers).size, 46);
  assert.strictEqual(solo.decider, soloEnd.decFlower); assert.strictEqual(solo.after, soloEnd.after); assert.strictEqual(solo.after, oracle(z, []).after);
});

console.log('\nwhat it changes, over ' + games.length + ' games');
(function () {
  let won = 0, lastNew = 0, lastOld = 0, afterNew = 0, afterOld = 0, rulerNew = 0, rulerOld = 0, slow = 0, inRuler = 0, inRulerOld = 0, coda = 0, codaCalls = 0, none = 0;
  games.forEach((x, n) => {
    if (x.score.winner < 0) return; won++;
    const a = playOut(x, plans[n].acts), b = playOut(x, oldActs(x));
    if (!a.after) lastNew++; if (!b.after) lastOld++; afterNew += a.after; afterOld += b.after;
    if (a.decRuler && !a.after) rulerNew++; if (b.decRuler && !b.after) rulerOld++;
    if (a.decRuler) inRuler++; if (b.decRuler) inRulerOld++;
    if (!plans[n].ruler.length) none++; else if (!a.decRuler) { coda++; codaCalls += plans[n].ruler.length; }
  });
  const t0 = Date.now(); games.slice(0, 100).forEach(x => L.countPlan(x.g, x.results, { closeMm: CLOSE_MM, closeMax: CLOSE_MAX })); slow = (Date.now() - t0) / 100;
  const pc = v => (100 * v / won).toFixed(0) + '%';
  console.log('  the game is won by one of the ruler\'s calls:                 ' + pc(inRuler) + '   (pawns in the order placed: ' + pc(inRulerOld) + ')');
  console.log('  and that call is the very last flower scored:               ' + pc(rulerNew) + '   (' + pc(rulerOld) + ')');
  console.log('  the flower that wins the game is the very last one scored:  ' + pc(lastNew) + '   (' + pc(lastOld) + ')');
  console.log('  flowers still to score once the game is won, on average:    ' + (afterNew / won).toFixed(1) + '   (' + (afterOld / won).toFixed(1) + ')');
  console.log('  won by a pawn\'s flower, with the ruler still to come:        ' + pc(coda) + ', ' + (codaCalls / Math.max(1, coda)).toFixed(1) + ' calls on average; no close calls at all: ' + pc(none));
  console.log('  working out the order takes ' + slow.toFixed(1) + ' ms a game here');
})();
console.log('\n' + passed + ' passed');
