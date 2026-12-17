/* Plays the computer's levels against each other and prints how often each beats the others.
     node test/ladder.js [games per pairing, default 400] [--all]
   Every scatter is played twice, each level starting once, so neither gets the better seat more often. Without --all
   only neighbouring levels meet. The top level's search is capped by effort, not by the clock, so a run always comes
   out the same; the cap is about what a recent phone gets through in the second and a half the page allows. */
const { L } = require('./setup.js');
const AI = require('../src/ai.js');

const args = process.argv.slice(2), all = args.includes('--all'), games = +(args.find(a => /^\d+$/.test(a)) || 400);
const WORK = 14e6;

function match(a, b, n) {
  let wins = 0;
  for (let k = 0; k < n; k++) {
    const g = L.newGame(20000 + (k >> 1), 0), rng = L.mulberry32(k * 7919 + a * 101 + b), level = k & 1 ? [b, a] : [a, b];   // side 0 starts
    L.takeBonus(g, L.chooseBonus(g, rng));
    while (g.phase === 'place') { const m = AI.chooseMove(g, level[g.turn], rng, { work: WORK }); L.place(g, m.i, m.j, m.t); }
    L.resolveAll(g);
    if (level[L.score(g).winner] === a) wins++;
  }
  return wins / n;
}

const N = AI.NLEVELS, pct = x => (100 * x).toFixed(0).padStart(3) + '%';
console.log(games + ' games a pairing, seats swapped. Share of games won by the higher level:\n');
for (let a = 2; a <= N; a++) {
  const row = [];
  for (let b = all ? 1 : a - 1; b < a; b++) row.push('over level ' + b + ' ' + pct(match(a, b, games)));
  console.log('  level ' + a + '   ' + row.join('    '));
}
