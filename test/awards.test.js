/* The achievements (src/awards.js): the list itself, every rule against facts made up to fit it, the facts against
   simulated games worked out another way, and the running counts.
     node test/awards.test.js [games, default 120] */
const assert = require('assert');
const { L } = require('./setup.js');
const AI = require('../src/ai.js'), A = require('../src/awards.js');
const GAMES = +(process.argv[2] || 120), NAMES = ['red', 'teal', 'olive', 'orange', 'pink', 'purple', 'blue'];
let passed = 0;
function test(name, fn) { try { const note = fn(); passed++; console.log('  ok   ' + name + (note ? '\n       (' + note + ')' : '')); } catch (e) { console.log('  FAIL ' + name + '\n       ' + e.message); process.exitCode = 1; } }
const ids = A.LIST.map(a => a.id), T0 = Date.UTC(2027, 2, 10, 15, 30);
const at = (y, m, d, h, min) => { const t = Date.UTC(y, m - 1, d, h || 15, min == null ? 30 : min); return { y, m, d, wd: new Date(t).getUTCDay(), h: h == null ? 15 : h, min: min == null ? 30 : min, t }; };

// ---------------------------------------------------------------- the list
test('there are a lot of them, each with one emoji, a name and a line saying how; nothing is used twice', () => {
  assert.ok(A.LIST.length >= 150, 'only ' + A.LIST.length);
  const seen = { e: new Set(), name: new Set(), how: new Set() };
  A.LIST.forEach(a => {
    const cps = [...a.e];
    assert.ok(cps.length === 1 || (cps.length === 2 && cps[1] === '\uFE0F'), a.id + ': the emoji is ' + cps.length + ' characters');
    assert.ok(cps[0].codePointAt(0) >= 0x2300, a.id + ': not an emoji');
    assert.ok(/^[A-Z0-9]/.test(a.name) && a.name.length <= 30 && a.name.trim() === a.name, a.id + ': name "' + a.name + '"');
    assert.ok(/[.?\u2026]$/.test(a.how) && a.how.length <= 80 && /^[A-Z]/.test(a.how), a.id + ': how "' + a.how + '" (' + a.how.length + ')');
    assert.ok(!/["']/.test(a.name + a.how), a.id + ': straight quotes');
    ['e', 'name', 'how'].forEach(k => { assert.ok(!seen[k].has(a[k]), a.id + ': ' + k + ' used twice: ' + a[k]); seen[k].add(a[k]); });
    assert.ok(['start', 'bonus', 'place', 'miss', 'cycle', 'end', 'ui', 'meta'].includes(a.when), a.id + ': when ' + a.when);
    assert.ok(a.sec >= 0 && a.sec < A.SECTIONS.length);
  });
  A.SECTIONS.forEach((s, k) => assert.ok(A.LIST.some(a => a.sec === k), 'nothing under ' + s));
  const secret = A.LIST.filter(a => a.secret);
  assert.ok(secret.length >= 8 && secret.every(a => a.sec === A.SECTIONS.length - 1) && A.LIST.every(a => a.secret === (a.sec === A.SECTIONS.length - 1)), 'the secrets are the last section and nothing else');
  return A.LIST.length + ' achievements in ' + A.SECTIONS.length + ' sections; ' + secret.length + ' kept out of sight until found';
});

// ---------------------------------------------------------------- every rule, against facts made up to fit it
// A game with nothing much to it: lost three colors to four to Medium, mid-afternoon on a Wednesday.
const PLAIN = () => ({ mode: 'ai', vs: true, two: false, level: 3, daily: false, names: NAMES, start: 1, stuck: false, won: false, lost: true, mine: 3, theirs: 4,
  cnt: [[5, 5, 5, 2, 2, 2, 1], [2, 2, 2, 5, 5, 5, 6]], tot: [22, 27], sides: [0], after: 3, measured: null, hurried: true, pace: 1, resumed: false, unhurried: false, sound: true, ms: 240000,
  at: at(2027, 3, 10), slumpBefore: 0, pre: [[3, 2, 2, 2, 2, 1, 1], [2, 2, 2, 2, 2, 2, 0]], left: [9, 15], byPawn: [[2, 2, 2, 1, 1, 1], [3, 3, 3, 2, 2, 2]],
  pawnR: [[30, 60, 90, 125, 150, 180], [40, 70, 100, 130, 160, 190]], half: [false, false], took: [[0, 0, 1, 2, 3, 4], [3, 3, 4, 5, 5, 6]], calls: [{ owner: 1, gap: 3, tie: false }], callsWon: [0, 1],
  think: 60000, bonus: { p: 1, c: 6 }, pink: 4, firstTry: false, priorLost: false, date: '', firstFinish: false, moon: null, awayDays: 0.1 });
const WIN = { won: true, lost: false, mine: 4, theirs: 3, cnt: [[2, 2, 2, 5, 5, 5, 6], [5, 5, 5, 2, 2, 2, 1]], tot: [27, 22], pre: [[2, 2, 2, 2, 2, 2, 1], [3, 2, 2, 2, 2, 1, 0]], left: [14, 10] };
const TWO = { mode: '2p', vs: false, two: true, level: 0, won: false, lost: false, sides: [0, 1] };
const MEASURED = (mm, tie) => ({ measured: { c: 5, mm, tie: !!tie }, after: 0 });
const PUT = () => ({ human: true, p: 0, c: 2, k: 2, len: 200, room: 200 - 2 * (L.PAWN_R + L.FLOWER_R), mid: 40, r: 100, touch: false, own: 80, rival: 90, ms: 8000, tried: 1, closing: false, bonusC: -1, run: 1, copies: 0, copied: false });
const UI = what => ({ type: 'ui', what });
const split = (mine) => ({ cnt: [mine, mine.map(v => 7 - v)], mine: mine.filter(v => v >= 4).length, theirs: mine.filter(v => v < 4).length, tot: [mine.reduce((a, b) => a + b), 49 - mine.reduce((a, b) => a + b)] });
// id: [kind of event, what is special about it, the counts that go with it]
const CASES = {
  pour: ['start', { fresh: true }], opening: ['bonus', { human: true }], pawn: ['place', {}], count: ['end', {}], win: ['end', WIN], loss: ['end', {}],
  rules: ['ui', UI('rules')], settings: ['ui', UI('setting')], two: ['end', TWO], daily: ['end', { daily: true }], share: ['ui', UI('copy')], album: ['ui', UI('album')],
  lv1: ['end', { ...WIN, level: 1 }], lv2: ['end', { ...WIN, level: 2 }], lv3: ['end', { ...WIN, level: 3 }], lv4: ['end', { ...WIN, level: 4 }], lv5: ['end', { ...WIN, level: 5 }], lv6: ['end', { ...WIN, level: 6 }],
  w5: ['end', WIN, { wins: 5 }], w10: ['end', WIN, { wins: 10 }], w25: ['end', WIN, { wins: 25 }], w50: ['end', WIN, { wins: 50 }], w100: ['end', WIN, { wins: 100 }],
  s3: ['end', WIN, { streak: 3 }], s5: ['end', WIN, { streak: 5 }], s10: ['end', WIN, { streak: 10 }], l3: ['end', {}, { slump: 3 }], back: ['end', { ...WIN, slumpBefore: 3 }],
  sweep: ['end', { ...WIN, ...split([4, 4, 5, 4, 6, 4, 4]) }], six: ['end', { ...WIN, ...split([4, 4, 5, 4, 6, 4, 2]) }], five: ['end', { ...WIN, ...split([4, 4, 5, 4, 6, 1, 2]) }],
  four: ['end', WIN], zero: ['end', split([1, 2, 3, 3, 2, 1, 3])], fewer: ['end', { ...WIN, tot: [24, 25] }], more: ['end', { tot: [25, 24] }],
  exact: ['end', { ...WIN, ...split([4, 4, 4, 4, 3, 2, 1]) }], seven: ['end', split([7, 5, 5, 2, 2, 2, 1])], gapcol: ['end', split([5, 5, 5, 2, 2, 2, 0])],
  nothing: ['end', { pre: [[0, 2, 2, 2, 2, 1, 1], [2, 2, 2, 2, 2, 2, 0]] }], early: ['end', { pre: [[4, 4, 2, 2, 0, 0, 1], [2, 2, 2, 2, 2, 2, 0]] }], early3: ['end', { pre: [[4, 4, 4, 0, 0, 0, 1], [2, 2, 2, 2, 2, 2, 0]] }],
  omen: ['end', { bonus: { p: 0, c: 4 } }], blue: ['end', split([5, 5, 5, 2, 2, 3, 0])], dozen2: ['end', { tot: [24, 25] }],
  first: ['end', { ...WIN, start: 0 }], last: ['end', { ...WIN, start: 1 }], wire: ['end', { ...WIN, after: 0 }], short: ['end', { after: 0 }], knife: ['end', split([4, 4, 4, 3, 3, 3, 3])],
  ruler: ['end', {}], whisker: ['end', { ...WIN, ...MEASURED(2.2) }], mm: ['end', MEASURED(2.2)], hair: ['end', { calls: [{ owner: 0, gap: 0.03, tie: false }], callsWon: [1, 0] }],
  robbed: ['end', MEASURED(0.02)], thin: ['end', { calls: [{ owner: 0, gap: 0.7, tie: false }], callsWon: [1, 0] }], level: ['end', { calls: [{ owner: 1, gap: 0, tie: true }] }],
  tiebreak: ['end', { ...WIN, ...MEASURED(0, true) }], clear: ['end', { calls: [], callsWon: [0, 0] }],
  'four-calls': ['end', { calls: [1, 2, 3, 4].map(g => ({ owner: 1, gap: g, tie: false })), callsWon: [0, 4] }],
  thumb: ['end', { calls: [{ owner: 0, gap: 2, tie: false }, { owner: 0, gap: 3, tie: false }], callsWon: [2, 0] }],
  noruler: ['end', { ...WIN, calls: [{ owner: 1, gap: 2, tie: false }, { owner: 1, gap: 3, tie: false }], callsWon: [0, 2] }],
  calls10: ['end', {}, { calls: 10 }], calls50: ['end', {}, { calls: 50 }], inch: ['end', {}, { callmm: 25.4 }], foot: ['end', {}, { callmm: 304.8 }], cliff: ['end', {}, { measured: 5 }],
  '2p-ruler': ['end', { ...TWO, ...MEASURED(1.5) }],
  edge: ['place', { r: 206 }], center: ['place', { r: 9 }], mid: ['place', { mid: 0.4 }], snug: ['place', { touch: true }], long: ['place', { len: 401 }], gap: ['place', { room: 1.5, len: 35.4 }],
  own: ['place', { own: 22 }], rival: ['place', { rival: 20 }], half: ['end', { half: [true, false] }], sampler: ['end', { took: [[0, 1, 2, 3, 4, 5], [3, 3, 4, 5, 5, 6]] }],
  'two-tone': ['end', { took: [[0, 0, 0, 1, 1, 1], [3, 3, 4, 5, 5, 6]] }], track: ['place', { run: 3 }], copy: ['place', { copied: true, copies: 1 }], echo: ['place', { copied: true, copies: 3 }],
  set: ['place', { k: 1, bonusC: 2 }], lastin: ['place', { closing: true }], snap: ['place', { ms: 1900 }], ponder: ['place', { ms: 121000 }], shop: ['place', { tried: 5 }],
  butter: ['miss', { reason: 'none', count: 3 }], noroom: ['miss', { reason: 'noroom', count: 1 }], block: ['miss', { reason: 'blocked', count: 1 }], planb: ['cycle', {}],
  slow: ['end', { ms: 16 * 60000 }], fast: ['end', { ...WIN, think: 29000 }], halfwin: ['end', { ...WIN, half: [true, false] }],
  rim: ['end', { ...WIN, pawnR: [[120, 130, 150, 170, 190, 210], [40, 70, 100, 130, 160, 190]] }], inner: ['end', { ...WIN, pawnR: [[10, 30, 50, 70, 90, 115], [40, 70, 100, 130, 160, 190]] }],
  'sampler-win': ['end', { ...WIN, took: [[0, 1, 2, 3, 4, 5], [3, 3, 4, 5, 5, 6]] }],
  hurry: ['ui', UI('hurry')], slowburn: ['end', { pace: 0, hurried: false, unhurried: true }, { slow: 10 }], lift: ['end', { byPawn: [[7, 1, 1, 0, 0, 0], [3, 3, 3, 2, 2, 2]] }],
  decor: ['end', { byPawn: [[3, 2, 2, 1, 1, 0], [3, 3, 3, 2, 2, 2]] }], hands: ['end', {}], harvest: ['end', { left: [17, 7] }], even: ['end', { left: [12, 12] }], stuck: ['end', { stuck: true }],
  asyouwere: ['ui', UI('countback')],
  'd-first': ['end', { ...WIN, daily: true, firstTry: true }], 'd-first5': ['end', { daily: true }, { dailyFirst: 5 }], 'd-second': ['end', { ...WIN, daily: true, priorLost: true }],
  'd-try5': ['start', { daily: '2027-03-10', tryNo: 5 }], 'd-3': ['end', { daily: true }, { dailyRun: 3 }], 'd-7': ['end', { daily: true }, { dailyRun: 7 }], 'd-30': ['end', { daily: true }, { dailyRun: 30 }],
  'd-n10': ['end', { daily: true }, { dailyDays: 10 }], 'd-n50': ['end', { daily: true }, { dailyDays: 50 }], share5: ['ui', UI('copy'), { shareDays: 5 }], send: ['ui', UI('send')],
  sport: ['ui', { ...UI('copy'), lost: true }],
  dawn: ['end', { at: at(2027, 3, 10, 6, 10) }], night: ['end', { at: at(2027, 3, 10, 2, 0) }], sunday: ['end', { ...WIN, at: at(2027, 3, 14) }], week: ['end', WIN, { days: 127 }],
  leap: ['end', { at: at(2028, 2, 29) }], newyear: ['end', { at: at(2028, 1, 1) }], valentine: ['end', { at: at(2027, 2, 14), ...split([2, 2, 2, 5, 4, 2, 1]) }],
  fool: ['end', { at: at(2027, 4, 1) }], halloween: ['end', { at: at(2027, 10, 31, 19) }], moon: ['end', { moon: 'full', at: at(2027, 3, 10, 21) }], newmoon: ['end', { moon: 'new', at: at(2027, 3, 10, 4) }],
  wish: ['end', { at: at(2027, 3, 10, 23, 11) }], hooked: ['end', {}, { todayGames: 3 }], fishing: ['end', {}, { todayGames: 10 }], away: ['end', { awayDays: 7.2 }],
  wherewerewe: ['ui', { ...UI('resume'), hours: 13 }],
  'c-red': ['end', {}, { colors: [10, 0, 0, 0, 0, 0, 0] }], 'c-teal': ['end', {}, { colors: [0, 10, 0, 0, 0, 0, 0] }], 'c-olive': ['end', {}, { colors: [0, 0, 10, 0, 0, 0, 0] }],
  'c-orange': ['end', {}, { colors: [0, 0, 0, 10, 0, 0, 0] }], 'c-pink': ['end', {}, { colors: [0, 0, 0, 0, 10, 0, 0] }], 'c-purple': ['end', {}, { colors: [0, 0, 0, 0, 0, 10, 0] }],
  'c-blue': ['end', {}, { colors: [0, 0, 0, 0, 0, 0, 10] }], spectrum: ['end', {}, { colors: [1, 1, 2, 1, 3, 1, 1] }], f250: ['end', {}, { flowers: 250 }], f1000: ['end', {}, { flowers: 1000 }],
  p100: ['place', {}, { pawns: 100 }], p500: ['place', {}, { pawns: 500 }], g10: ['end', {}, { games: 10 }], g50: ['end', {}, { games: 50 }], g100: ['end', {}, { games: 100 }],
  a10: ['meta', { found: 10 }], a25: ['meta', { found: 25 }], a50: ['meta', { found: 50 }], a100: ['meta', { found: 100 }], late: ['meta', { found: 60 }, { inGame: 3, games: 50 }],
  knock: ['ui', UI('knock')], mic: ['ui', { ...UI('sound'), on: true, quick: true }], turn: ['ui', UI('turn')], quiet: ['end', { sound: false }], again: ['ui', UI('startover'), { restarts: 3 }],
  humble: ['end', { level: 1 }], 'd-try10': ['start', { daily: '2027-03-10', tryNo: 10 }], confident: ['start', { level: 6 }, { games: 0 }], thermo: ['ui', UI('level'), { flips: 5 }],
  rematch: ['end', TWO, { twoRun: 3 }]
};
const BASE = { start: () => ({ fresh: true, mode: 'ai', level: 3, daily: null, tryNo: 1 }), bonus: () => ({ human: false }), place: PUT, miss: () => ({ reason: 'none', count: 1 }), cycle: () => ({}), end: PLAIN,
  ui: () => ({ type: 'ui', what: 'nothing' }), meta: () => ({ found: 0 }) };
const plainCounts = () => Object.assign(A.fresh().n, { games: 3 });
const ordinary = {}; Object.keys(BASE).forEach(k => { ordinary[k] = A.judge(k, BASE[k](), plainCounts()); });
test('every achievement has a case here that earns it', () => {
  ids.forEach(id => assert.ok(CASES[id], 'no case for ' + id));
  Object.keys(CASES).forEach(id => assert.ok(A.BY[id], 'a case for ' + id + ', which is not in the list'));
  let n = 0;
  ids.forEach(id => {
    const [kind, f, counts] = CASES[id];
    assert.strictEqual(A.BY[id].when, kind, id + ' looks at ' + A.BY[id].when);
    const got = A.judge(kind, Object.assign(BASE[kind](), f), Object.assign(plainCounts(), counts || {}));
    assert.ok(got.includes(id), id + ' is not earned by its own case (which earns ' + got.join(', ') + ')'); n++;
  });
  return n + ' cases';
});
test('and an ordinary game, pawn, menu or start earns only the plainest of them', () => {
  assert.deepStrictEqual(ordinary.end.sort(), ['count', 'hands', 'loss', 'ruler'].sort());
  assert.deepStrictEqual(ordinary.place, ['pawn']); assert.deepStrictEqual(ordinary.start, ['pour']); assert.deepStrictEqual(ordinary.cycle, ['planb']);
  ['bonus', 'miss', 'ui', 'meta'].forEach(k => assert.deepStrictEqual(ordinary[k], [], k));
});
test('each rule is at its edge where it says: one step short earns nothing', () => {
  // [id, kind, facts, counts] that must NOT earn the id
  const NOT = [
    ['pour', 'start', { fresh: false }], ['opening', 'bonus', { human: false }], ['win', 'end', {}], ['loss', 'end', WIN], ['two', 'end', {}], ['daily', 'end', {}],
    ['lv4', 'end', { ...WIN, level: 3 }], ['lv3', 'end', { level: 3 }], ['w5', 'end', WIN, { wins: 4 }], ['w5', 'end', {}, { wins: 9 }], ['s3', 'end', WIN, { streak: 2 }], ['l3', 'end', {}, { slump: 2 }],
    ['back', 'end', { ...WIN, slumpBefore: 2 }], ['sweep', 'end', split([4, 4, 5, 4, 6, 4, 4])], ['four', 'end', { ...WIN, ...split([4, 4, 5, 4, 6, 1, 2]) }], ['zero', 'end', split([1, 2, 3, 3, 2, 4, 3])],
    ['fewer', 'end', { ...WIN, tot: [25, 24] }], ['more', 'end', { tot: [24, 25] }], ['exact', 'end', { ...WIN, ...split([4, 4, 4, 5, 3, 2, 1]) }], ['seven', 'end', split([6, 5, 5, 2, 2, 2, 1])],
    ['seven', 'end', split([0, 5, 5, 2, 2, 2, 1])], ['gapcol', 'end', { ...TWO, ...split([5, 5, 5, 2, 2, 2, 0]) }], ['nothing', 'end', { pre: [[1, 2, 2, 2, 2, 1, 1], [2, 2, 2, 2, 2, 2, 0]] }],
    ['early', 'end', { pre: [[4, 3, 2, 2, 0, 0, 1], [2, 2, 2, 2, 2, 2, 0]] }], ['early', 'end', { pre: [[2, 2, 2, 2, 2, 1, 1], [4, 4, 2, 2, 0, 0, 0]] }], ['early3', 'end', { pre: [[4, 4, 3, 0, 0, 0, 1], [2, 2, 2, 2, 2, 2, 0]] }],
    ['omen', 'end', { bonus: { p: 0, c: 0 } }], ['omen', 'end', { bonus: null }], ['blue', 'end', split([5, 5, 5, 2, 2, 3, 1])], ['dozen2', 'end', { tot: [23, 26] }], ['first', 'end', { start: 0 }],
    ['wire', 'end', { ...WIN, after: 1 }], ['wire', 'end', { ...TWO, after: 0 }], ['knife', 'end', split([4, 4, 4, 3, 3, 3, 2])], ['ruler', 'end', { calls: [], callsWon: [0, 0] }], ['whisker', 'end', WIN],
    ['whisker', 'end', { ...TWO, ...MEASURED(1) }], ['mm', 'end', { ...WIN, ...MEASURED(1) }], ['hair', 'end', { calls: [{ owner: 1, gap: 0.03, tie: false }] }], ['hair', 'end', { calls: [{ owner: 0, gap: 0.05, tie: false }] }],
    ['hair', 'end', { calls: [{ owner: 0, gap: 0, tie: true }] }], ['robbed', 'end', MEASURED(0.05)], ['robbed', 'end', { ...WIN, ...MEASURED(0.01) }], ['robbed', 'end', MEASURED(0, true)],
    ['thin', 'end', { calls: [{ owner: 0, gap: 1, tie: false }] }], ['level', 'end', {}], ['tiebreak', 'end', { ...WIN, ...MEASURED(0.5) }], ['clear', 'end', {}],
    ['four-calls', 'end', { calls: [1, 2, 3].map(g => ({ owner: 1, gap: g, tie: false })) }], ['thumb', 'end', { calls: [{ owner: 0, gap: 2, tie: false }], callsWon: [1, 0] }],
    ['thumb', 'end', { calls: [{ owner: 0, gap: 2, tie: false }, { owner: 1, gap: 3, tie: false }], callsWon: [1, 1] }], ['noruler', 'end', { calls: [{ owner: 1, gap: 2, tie: false }, { owner: 1, gap: 3, tie: false }], callsWon: [0, 2] }],
    ['calls10', 'end', {}, { calls: 9 }], ['inch', 'end', {}, { callmm: 25.3 }], ['cliff', 'end', {}, { measured: 4 }], ['2p-ruler', 'end', MEASURED(1)],
    ['edge', 'place', { r: 204.9 }], ['center', 'place', { r: 10.1 }], ['mid', 'place', { mid: 0.6 }], ['mid', 'place', { mid: 0, room: 19 }], ['long', 'place', { len: 399 }], ['gap', 'place', { room: 2.1 }],
    ['own', 'place', { own: A.BESIDE_MM + 0.1 }], ['rival', 'place', { rival: A.BESIDE_MM + 0.1 }], ['half', 'end', { half: [false, true] }], ['half', 'end', { half: [true, false], pawnR: [[30, 60, 90, 125, 150], [40, 70, 100, 130, 160, 190]] }],
    ['sampler', 'end', { took: [[0, 1, 2, 3, 4, 4], [3, 3, 4, 5, 5, 6]] }], ['two-tone', 'end', { took: [[0, 0, 0, 1, 1, 2], [3, 3, 4, 5, 5, 6]] }], ['track', 'place', { run: 2 }], ['echo', 'place', { copied: true, copies: 2 }],
    ['echo', 'place', { copied: false, copies: 3 }], ['set', 'place', { k: 2, bonusC: 2 }], ['set', 'place', { k: 1, bonusC: 3 }], ['snap', 'place', { ms: 2100 }], ['snap', 'place', { ms: null }], ['ponder', 'place', { ms: 119000 }],
    ['shop', 'place', { tried: 4 }], ['butter', 'miss', { count: 2 }], ['slow', 'end', { ms: 14 * 60000 }], ['slow', 'end', { ms: null }], ['fast', 'end', { ...WIN, think: 30000 }], ['fast', 'end', { ...WIN, think: null }], ['fast', 'end', { think: 1000 }],
    ['halfwin', 'end', { half: [true, false] }], ['rim', 'end', { ...WIN, pawnR: [[119, 130, 150, 170, 190, 210], []] }], ['inner', 'end', { ...WIN, pawnR: [[10, 30, 50, 70, 90, 116], []] }], ['sampler-win', 'end', { took: [[0, 1, 2, 3, 4, 5], []] }],
    ['slowburn', 'end', { pace: 0, hurried: false, unhurried: true }, { slow: 9 }], ['slowburn', 'end', {}, { slow: 30 }], ['lift', 'end', { byPawn: [[6, 1, 1, 1, 0, 0], [7, 3, 3, 2, 0, 0]] }], ['hands', 'end', { byPawn: [[3, 2, 2, 1, 1], [3, 3, 3, 2, 2, 2]] }],
    ['harvest', 'end', { left: [16, 8] }], ['even', 'end', { left: [0, 0] }], ['d-first', 'end', { ...WIN, daily: true }], ['d-first', 'end', { daily: true, firstTry: true }], ['d-second', 'end', { ...WIN, daily: true }],
    ['d-try5', 'start', { daily: '2027-03-10', tryNo: 4 }], ['d-try5', 'start', { tryNo: 9 }], ['d-try5', 'start', { daily: '2027-03-10', tryNo: 6, fresh: false }], ['d-3', 'end', {}, { dailyRun: 5 }], ['d-n10', 'end', { daily: true }, { dailyDays: 9 }],
    ['share5', 'ui', UI('copy'), { shareDays: 4 }], ['share5', 'ui', UI('send'), { shareDays: 9 }], ['sport', 'ui', UI('copy')], ['dawn', 'end', { at: at(2027, 3, 10, 7, 0) }], ['dawn', 'end', { at: at(2027, 3, 10, 4, 59) }],
    ['night', 'end', { at: at(2027, 3, 10, 4, 0) }], ['sunday', 'end', { at: at(2027, 3, 14) }], ['sunday', 'end', { ...WIN, at: at(2027, 3, 13) }], ['week', 'end', WIN, { days: 126 }], ['leap', 'end', { at: at(2027, 2, 28) }],
    ['valentine', 'end', { at: at(2027, 2, 14) }], ['valentine', 'end', { at: at(2027, 2, 15), ...split([2, 2, 2, 5, 4, 2, 1]) }], ['fool', 'end', { ...WIN, at: at(2027, 4, 1) }], ['halloween', 'end', { at: at(2027, 10, 31, 17) }],
    ['moon', 'end', { moon: 'full', at: at(2027, 3, 10, 12) }], ['moon', 'end', { moon: 'new', at: at(2027, 3, 10, 22) }], ['wish', 'end', { at: at(2027, 3, 10, 11, 12) }], ['wish', 'end', { at: at(2027, 3, 10, 1, 11) }],
    ['hooked', 'end', {}, { todayGames: 2 }], ['away', 'end', { awayDays: 6.9 }], ['away', 'end', { awayDays: null }], ['wherewerewe', 'ui', { ...UI('resume'), hours: 11 }], ['c-red', 'end', {}, { colors: [9, 20, 20, 20, 20, 20, 20] }],
    ['c-red', 'end', TWO, { colors: [10, 0, 0, 0, 0, 0, 0] }], ['spectrum', 'end', {}, { colors: [1, 1, 2, 1, 3, 1, 0] }], ['f250', 'end', {}, { flowers: 249 }], ['p100', 'place', {}, { pawns: 99 }], ['g10', 'end', {}, { games: 9 }],
    ['a10', 'meta', { found: 9 }], ['late', 'meta', { found: 60 }, { inGame: 2, games: 80 }], ['late', 'meta', { found: 60 }, { inGame: 9, games: 49 }], ['mic', 'ui', { ...UI('sound'), on: true, quick: false }], ['mic', 'ui', { ...UI('sound'), on: false, quick: true }], ['quiet', 'end', {}],
    ['again', 'ui', UI('startover'), { restarts: 2 }], ['humble', 'end', { ...WIN, level: 1 }], ['humble', 'end', { level: 2 }], ['d-try10', 'start', { daily: '2027-03-10', tryNo: 9 }], ['confident', 'start', { level: 6 }, { games: 1 }],
    ['confident', 'start', { level: 5 }, { games: 0 }], ['confident', 'start', { level: 6, daily: '2027-03-10' }, { games: 0 }], ['thermo', 'ui', UI('level'), { flips: 4 }], ['rematch', 'end', TWO, { twoRun: 2 }], ['rematch', 'end', {}, { twoRun: 5 }]
  ];
  NOT.forEach(([id, kind, f, counts], k) => {
    assert.ok(A.BY[id] && A.BY[id].when === kind, 'case ' + k + ': ' + id + ' / ' + kind);
    const got = A.judge(kind, Object.assign(BASE[kind](), f), Object.assign(plainCounts(), counts || {}));
    assert.ok(!got.includes(id), id + ' should not be earned by ' + JSON.stringify(f).slice(0, 90) + ' ' + JSON.stringify(counts || {}));
  });
  return NOT.length + ' near misses';
});

// ---------------------------------------------------------------- the facts, against simulated games
// Bots stand in for the player. Every event the page would send is built here the same way.
function playOut(seed, store, opts) {
  opts = opts || {};
  const mine = opts.mine || [1, 2, 3][seed % 3], theirs = opts.level || 3, g = L.newGame(seed * 13 + 5, opts.start != null ? opts.start : seed % 2), rng = L.mulberry32(seed * 31 + 7), found = [], moves = [], puts = [];
  const two = !!opts.two, human = two ? [true, true] : [true, false], mode = two ? '2p' : 'ai';
  found.push(...A.on(store, { type: 'start', mode, level: theirs, daily: opts.daily ? opts.daily.date : null, tryNo: opts.daily ? opts.daily.tryNo : 1, fresh: true }));
  const bi = L.chooseBonus(g, rng), bonus = { p: g.start, c: g.flowers[bi].c }; L.takeBonus(g, bi);
  found.push(...A.on(store, { type: 'bonus', human: human[g.start] }));
  while (g.phase === 'place') {
    const p = g.turn, m = AI.chooseMove(g, p === 0 ? mine : theirs, rng), c = g.flowers[m.i].c, before = JSON.parse(JSON.stringify(g));
    L.place(g, m.i, m.j, m.t); moves.push({ p, c, ms: 4000 + (seed % 5) * 1000 });
    const ev = { type: 'place', state: g, move: m, moves: moves.slice(), bonus, human, ms: 4000, tried: 1 };
    puts.push({ ev: Object.assign({}, ev, { state: JSON.parse(JSON.stringify(g)) }), before, p });
    found.push(...A.on(store, ev));
  }
  const before = JSON.parse(JSON.stringify(g)), results = L.resolveAll(g), plan = L.countPlan(g, results, { closeMm: 6, closeMax: 3 }), verdict = L.verdict(g, results, plan);
  const end = { type: 'end', state: g, results, plan, verdict, moves, bonus, mode, level: theirs, human, names: NAMES, daily: opts.daily || null, hurried: false, pace: 1, resumed: false, sound: true, ms: 200000,
                at: opts.at || at(2027, 3, 10, 15, seed % 60) };
  const nBefore = JSON.parse(JSON.stringify(store.n));
  found.push(...A.on(store, end));
  return { g, before, results, plan, verdict, moves, bonus, puts, end, found, nBefore };
}
const sims = []; { const scratch = A.fresh(); for (let s = 1; s <= GAMES; s++) sims.push(playOut(s, A.fresh())); void scratch; }
test('a pawn going down: the line, the room on it, where the pawn stands and who it stands beside, all as measured here', () => {
  let n = 0, touching = 0;
  sims.forEach(x => x.puts.forEach((q, k) => {
    const f = A.placeFacts(q.ev), st = q.ev.state, pw = st.pawns[st.pawns.length - 1], a = st.flowers[q.ev.move.i], b = st.flowers[q.ev.move.j], len = Math.hypot(a.x - b.x, a.y - b.y);
    assert.strictEqual(f.p, q.p); assert.strictEqual(f.c, a.c); assert.strictEqual(f.human, q.p === 0);
    assert.ok(Math.abs(f.len - len) < 1e-9 && Math.abs(f.room - (len - 2 * (L.PAWN_R + L.FLOWER_R))) < 1e-9 && f.room >= -1e-6, 'room ' + f.room);
    // the pawn's own distance from the midpoint of its two flowers, and from the middle of the pond
    assert.ok(Math.abs(f.mid - Math.hypot(pw.x - (a.x + b.x) / 2, pw.y - (a.y + b.y) / 2)) < 1e-6); assert.ok(Math.abs(f.r - Math.hypot(pw.x, pw.y)) < 1e-9);
    const others = st.pawns.slice(0, -1), dist = o => Math.hypot(o.x - pw.x, o.y - pw.y);
    const own = Math.min(Infinity, ...others.filter(o => o.p === q.p).map(dist)), rival = Math.min(Infinity, ...others.filter(o => o.p !== q.p).map(dist));
    assert.strictEqual(f.own, own); assert.strictEqual(f.rival, rival); assert.ok(own >= 2 * L.PAWN_R - 1e-5 && rival >= 2 * L.PAWN_R - 1e-5, 'pawns overlap: ' + Math.min(own, rival));
    const nearest = Math.min(...st.flowers.filter(fl => fl.owner === -1).map(fl => Math.hypot(fl.x - pw.x, fl.y - pw.y)));
    assert.strictEqual(f.touch, nearest <= L.PAWN_R + L.FLOWER_R + 0.05); if (f.touch) touching++;
    assert.strictEqual(f.k, x.moves.slice(0, k + 1).filter(m => m.p === q.p).length); assert.strictEqual(f.closing, k === x.puts.length - 1);
    assert.strictEqual(f.bonusC, x.bonus.p === q.p ? x.bonus.c : -1);
    // runs and copies, counted the long way
    const mineSoFar = x.moves.slice(0, k + 1).filter(m => m.p === q.p).map(m => m.c); let run = 0; for (let i = mineSoFar.length - 1; i >= 0 && mineSoFar[i] === a.c; i--) run++;
    assert.strictEqual(f.run, run); assert.strictEqual(f.copied, k > 0 && x.moves[k - 1].p !== q.p && x.moves[k - 1].c === a.c);
    let copies = 0; for (let i = 1; i <= k; i++) if (x.moves[i].p === q.p && x.moves[i - 1].p !== q.p && x.moves[i - 1].c === x.moves[i].c) copies++;
    assert.strictEqual(f.copies, copies); n++;
  }));
  return n + ' pawns; ' + touching + ' of them up against a flower';
});
test('a finished game: what each side held before the count and gathered in it, pawn by pawn, and what the ruler did', () => {
  let calls = 0, halves = 0;
  sims.forEach((x, k) => {
    const f = A.endFacts(x.end, A.fresh().n), pre = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    x.before.flowers.forEach(fl => { if (fl.owner >= 0) pre[fl.owner][fl.c]++; });
    assert.deepStrictEqual(f.pre, pre, 'game ' + k); assert.deepStrictEqual(f.cnt, L.score(x.g).counts);
    assert.deepStrictEqual(f.left, [0, 1].map(s => x.results.filter(r => r.owner === s).length)); assert.strictEqual(f.left[0] + f.left[1], x.results.filter(r => r.owner >= 0).length);
    [0, 1].forEach(s => {
      const idx = x.g.pawns.map((pw, i) => pw.p === s ? i : -1).filter(i => i >= 0);
      assert.deepStrictEqual(f.byPawn[s], idx.map(i => x.results.filter(r => r.pawn === i && r.owner === s).length)); assert.strictEqual(f.byPawn[s].reduce((a, b) => a + b, 0), f.left[s]);
      assert.deepStrictEqual(f.pawnR[s], idx.map(i => Math.hypot(x.g.pawns[i].x, x.g.pawns[i].y))); assert.deepStrictEqual(f.took[s], x.moves.filter(m => m.p === s).map(m => m.c));
      // one half of the pond: tried here against every direction a dividing line could take, a degree at a time
      const pts = idx.map(i => x.g.pawns[i]); let margin = -Infinity;
      for (let d = 0; d < 360; d += 0.25) { const ux = Math.cos(d * Math.PI / 180), uy = Math.sin(d * Math.PI / 180); margin = Math.max(margin, Math.min(...pts.map(p => p.x * ux + p.y * uy))); }
      if (Math.abs(margin) > 0.5) assert.strictEqual(f.half[s], margin > 0, 'game ' + k + ' side ' + s + ': margin ' + margin.toFixed(2)); if (f.half[s]) halves++;
    });
    assert.strictEqual(f.calls.length, x.plan.ruler.length); assert.strictEqual(f.callsWon[0] + f.callsWon[1], f.calls.length); calls += f.calls.length;
    f.calls.forEach((q, i) => { const r = x.results.find(r => r.flower === x.plan.ruler[i]); assert.strictEqual(q.owner, r.owner); assert.ok(Math.abs(q.gap - (r.rivalD - r.d)) < 1e-12 && q.gap < 6); assert.strictEqual(q.tie, r.depth > 0); });
    assert.strictEqual(f.won, x.verdict.winner === 0); assert.strictEqual(f.lost, x.verdict.winner === 1); assert.strictEqual(f.mine, x.verdict.colors[0]); assert.strictEqual(f.after, x.plan.after);
    assert.strictEqual(f.measured, x.verdict.ruler); assert.strictEqual(f.think, x.moves.filter(m => m.p === 0).reduce((a, m) => a + m.ms, 0)); assert.strictEqual(f.start, x.g.start);
    assert.deepStrictEqual(f.tot, [0, 1].map(s => x.g.flowers.filter(fl => fl.owner === s).length));
  });
  return sims.length + ' games; ' + calls + ' flowers went to the ruler; ' + halves + ' sides kept to one half of the pond';
});
test('the facts leave the game they were told about untouched, and the time over the pawns is only known if every pawn was timed', () => {
  const x = sims[0], copy = JSON.stringify(x.end); A.endFacts(x.end, A.fresh().n); assert.strictEqual(JSON.stringify(x.end), copy);
  const q = x.puts[3], c2 = JSON.stringify(q.ev); A.placeFacts(q.ev); assert.strictEqual(JSON.stringify(q.ev), c2);
  const untimed = Object.assign({}, x.end, { moves: x.moves.map((m, i) => i === 2 || i === 3 ? { p: m.p, c: m.c, ms: null } : m) });
  assert.strictEqual(A.endFacts(untimed, A.fresh().n).think, null);
  assert.strictEqual(A.endFacts(Object.assign({}, x.end, { mode: '2p', human: [true, true] }), A.fresh().n).think, null);
});

// ---------------------------------------------------------------- finding them, and the running counts
test('one store through many games: nothing is found twice, the counts match a tally kept here, and the computer\u2019s pawns earn nothing', () => {
  const store = A.fresh(), all = [], tally = { games: 0, wins: 0, losses: 0, streak: 0, slump: 0, flowers: 0, pawns: 0, calls: 0, callmm: 0, measured: 0, colors: [0, 0, 0, 0, 0, 0, 0] };
  for (let s = 1; s <= 60; s++) {
    const x = playOut(1000 + s, store, { level: [1, 3, 5][s % 3] }), w = x.verdict.winner;
    x.found.forEach(id => { assert.ok(A.BY[id], id); assert.ok(!all.includes(id), id + ' found twice'); all.push(id); });
    tally.games++; tally.pawns += x.g.pawns.filter(p => p.p === 0).length; tally.flowers += x.verdict.counts[0].reduce((a, b) => a + b);
    if (w === 0) { tally.wins++; tally.streak++; tally.slump = 0; } else if (w === 1) { tally.losses++; tally.slump++; tally.streak = 0; }
    x.verdict.counts[0].forEach((v, c) => { if (v >= 4) tally.colors[c]++; });
    x.plan.ruler.forEach(i => { const r = x.results.find(r => r.flower === i); if (r.owner === 0) { tally.calls++; tally.callmm += r.rivalD - r.d; } });
    if (x.verdict.ruler) tally.measured++;
    Object.keys(tally).forEach(k => { if (k === 'callmm') assert.ok(Math.abs(store.n.callmm - tally.callmm) < 1e-9); else assert.deepStrictEqual(store.n[k], tally[k], 'after game ' + s + ': ' + k); });
    assert.deepStrictEqual(Object.keys(store.got).sort(), all.slice().sort());
  }
  assert.ok(all.length >= 45, 'only ' + all.length + ' found in 60 games');
  ['pour', 'pawn', 'count', 'win', 'loss', 'ruler', 'a10', 'a25', 'a50', 'g10', 'g50', 'p100', 'f250', 'hooked', 'fishing'].forEach(id => assert.ok(store.got[id], id + ' not found in 60 games'));
  // the computer's pawn, sent on its own: no rule answers and nothing is counted
  const x = sims[0], theirs = x.puts.find(q => q.p === 1), fresh = A.fresh();
  assert.deepStrictEqual(A.on(fresh, theirs.ev), []); assert.strictEqual(fresh.n.pawns, 0);
  return all.length + ' found in 60 games: ' + all.slice(0, 16).map(id => A.BY[id].e).join(' ') + ' \u2026';
});
test('the first game alone turns up a good handful, and the very first things come at once', () => {
  let total = 0; const first = [];
  for (let s = 1; s <= 40; s++) { const store = A.fresh(), x = playOut(2000 + s, store); total += x.found.length; first.push(x.found.slice(0, 2).join(',')); assert.ok(!x.found.includes('late')); }
  assert.ok(first.every(f => f.startsWith('pour')), 'the pour comes first');
  assert.ok(total / 40 >= 8 && total / 40 <= 22, (total / 40).toFixed(1) + ' in a first game');
  return (total / 40).toFixed(1) + ' in a first game, on average';
});
test('winning and losing runs, and the comeback after three losses', () => {
  const store = A.fresh(), seq = []; let s = 3000;
  const until = (want) => { for (;;) { const copy = JSON.parse(JSON.stringify(store)), x = playOut(++s, copy, { level: want === 0 ? 1 : 6, mine: want === 0 ? 3 : 1 }); if (x.verdict.winner === want) { Object.assign(store, copy); seq.push(x.found); return x; } } };
  until(1); until(1); assert.ok(!store.got.l3); const third = until(1); assert.ok(third.found.includes('l3') && store.n.slump === 3 && store.n.streak === 0);
  const back = until(0); assert.ok(back.found.includes('back') && store.n.slump === 0 && store.n.streak === 1, back.found.join());
  until(0); assert.ok(!store.got.s3); const hat = until(0); assert.ok(hat.found.includes('s3') && store.n.streak === 3);
  until(1); assert.strictEqual(store.n.streak, 0); until(0); assert.ok(!store.got.s5 && store.n.streak === 1);
});
test('the daily game: days running, days in all, first tries and second chances', () => {
  const store = A.fresh(), day = (d, o) => playOut(4000 + d, store, { daily: Object.assign({ date: '2027-03-' + String(d).padStart(2, '0'), tryNo: 1, first: true, priorLost: false }, o), at: at(2027, 3, d) });
  day(1); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [1, 1]); assert.ok(store.got.daily);
  day(2); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [2, 2]); assert.ok(!store.got['d-3']);
  day(2, { first: false, tryNo: 2, priorLost: true }); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [2, 2], 'a second go at the same day counts for nothing');
  const third = day(3); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [3, 3]); assert.ok(third.found.includes('d-3'));
  day(5); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [4, 1], 'a day missed starts the run again');
  day(4); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [5, 1], 'an older day finished late adds a day but does not mend the run');
  day(6); assert.deepStrictEqual([store.n.dailyDays, store.n.dailyRun], [6, 2]);
  // the month turns over
  const s2 = A.fresh(); playOut(4100, s2, { daily: { date: '2027-02-28', tryNo: 1, first: true }, at: at(2027, 2, 28) }); playOut(4101, s2, { daily: { date: '2027-03-01', tryNo: 1, first: true }, at: at(2027, 3, 1) });
  assert.strictEqual(s2.n.dailyRun, 2);
  // first tries: only a win, on the first start of the day, the first time it is finished
  const s3 = A.fresh(); let wins = 0, k = 0;
  while (wins < 5) { k++; const x = playOut(4200 + k, s3, { daily: { date: '2027-04-' + String(k).padStart(2, '0'), tryNo: 1, first: true }, at: at(2027, 4, k), level: 1, mine: 3 }); if (x.verdict.winner === 0) { wins++; assert.strictEqual(s3.n.dailyFirst, wins); assert.strictEqual(x.found.includes('d-first'), wins === 1); if (wins === 5) assert.ok(x.found.includes('d-first5')); } }
  const s4 = A.fresh(); let x;
  do { x = playOut(4300 + (k++), s4, { daily: { date: '2027-05-01', tryNo: 2, first: true }, at: at(2027, 5, 1), level: 1, mine: 3 }); } while (x.verdict.winner !== 0);
  assert.ok(!s4.got['d-first'] && s4.n.dailyFirst === 0, 'a win after starting over is not a first try');
  do { x = playOut(4400 + (k++), s4, { daily: { date: '2027-05-02', tryNo: 3, first: false, priorLost: true }, at: at(2027, 5, 2), level: 1, mine: 3 }); } while (x.verdict.winner !== 0);
  assert.ok(x.found.includes('d-second'));
});
test('days of the week, games in a day, and coming back after a week', () => {
  const store = A.fresh(); let k = 0, x;
  for (let d = 14; d <= 20; d++) {      // 14 March 2027 is a Sunday
    do { x = playOut(5000 + (k++), store, { at: at(2027, 3, d), level: 1, mine: 3 }); } while (x.verdict.winner !== 0);
    assert.strictEqual(x.found.includes('week'), d === 20, 'day ' + d);
  }
  assert.strictEqual(store.n.days, 127); assert.ok(store.got.sunday);
  const s2 = A.fresh();
  const a = playOut(5100, s2, { at: at(2027, 3, 1, 9) }), b = playOut(5101, s2, { at: at(2027, 3, 1, 12) }), c = playOut(5102, s2, { at: at(2027, 3, 1, 23) });
  assert.ok(!a.found.includes('hooked') && !b.found.includes('hooked') && c.found.includes('hooked') && s2.n.todayGames === 3);
  const d = playOut(5103, s2, { at: at(2027, 3, 2, 0) }); assert.strictEqual(s2.n.todayGames, 1, 'a new day starts the count again'); assert.ok(!d.found.includes('away'));
  const e = playOut(5104, s2, { at: at(2027, 3, 8, 23) }); assert.ok(!e.found.includes('away'), 'six days and 23 hours is not a week');
  const g = playOut(5105, s2, { at: at(2027, 3, 16, 0) }); assert.ok(g.found.includes('away'));
  assert.ok(!playOut(5106, A.fresh(), { at: at(2027, 3, 16) }).found.includes('away'), 'a first game is not a return');
});
test('two players: either side\u2019s feats count, nobody wins or loses to the computer, and the same side three times running is noticed', () => {
  const store = A.fresh(); let k = 0, x, side = -1, run = 0, seen = false;
  for (let i = 0; i < 40; i++) {
    x = playOut(6000 + (k++), store, { two: true });
    const w = x.verdict.winner; if (w === side) run++; else { side = w; run = 1; }
    assert.strictEqual(store.n.twoRun, run); if (run >= 3) seen = true; assert.strictEqual(!!store.got.rematch, seen);
  }
  assert.ok(store.got.two && seen); assert.strictEqual(store.n.wins + store.n.losses, 0); ['win', 'loss', 'lv3', 'four', 'first', 'last'].forEach(id => assert.ok(!store.got[id], id));
  assert.strictEqual(store.n.pawns, 40 * 12, 'both sides\u2019 pawns are the players\u2019');
  // a feat by the second player counts: every flower of a color to side 1
  const f = A.endFacts(x.end, A.fresh().n); f.cnt = [[0, 3, 3, 3, 3, 3, 3], [7, 4, 4, 4, 4, 4, 4]];
  assert.ok(A.judge('end', f, A.fresh().n).includes('seven'));
});
test('finding ten is itself one, and can be the one that makes it twenty-five', () => {
  const store = A.fresh(), order = A.LIST.filter(a => a.when === 'ui' && !a.secret).map(a => a.id);
  A.LIST.slice(12, 21).forEach(a => { store.got[a.id] = 1; });      // nine found some other way
  const got = A.on(store, { type: 'ui', what: 'rules', t: 5 });
  assert.deepStrictEqual(got, ['rules', 'a10']); assert.strictEqual(store.got.a10, 5);
  A.LIST.slice(30, 43).forEach(a => { store.got[a.id] = 1; });      // 24 now
  assert.deepStrictEqual(A.on(store, { type: 'ui', what: 'album', t: 6 }), ['album', 'a25']);
  assert.deepStrictEqual(A.on(store, { type: 'ui', what: 'album', t: 7 }), [], 'nothing twice'); void order;
});
test('the menus: sharing on different days, starting over, changing the level, and what a game in between resets', () => {
  const store = A.fresh(), ui = (what, more) => A.on(store, Object.assign({ type: 'ui', what, t: 1 }, more));
  assert.deepStrictEqual(ui('copy', { date: '2027-03-01' }), ['share']); ui('copy', { date: '2027-03-01' }); assert.strictEqual(store.n.shareDays, 1, 'the same day twice is one day');
  ['02', '03', '04'].forEach(d => assert.deepStrictEqual(ui('copy', { date: '2027-03-' + d }), [])); assert.deepStrictEqual(ui('copy', { date: '2027-03-05', lost: true }), ['share5', 'sport']);
  assert.deepStrictEqual(ui('startover'), []); assert.deepStrictEqual(ui('startover'), []); assert.deepStrictEqual(ui('startover'), ['again']);
  const s2 = A.fresh(); A.on(s2, { type: 'ui', what: 'startover' }); A.on(s2, { type: 'ui', what: 'startover' }); playOut(7000, s2); assert.strictEqual(s2.n.restarts, 0, 'a pawn placed, or a game finished, breaks the run');
  assert.deepStrictEqual(A.on(s2, { type: 'ui', what: 'startover' }), []);
  for (let i = 0; i < 4; i++) assert.deepStrictEqual(A.on(s2, { type: 'ui', what: 'level' }), []);
  A.on(s2, { type: 'start', mode: 'ai', level: 3, fresh: true }); assert.strictEqual(s2.n.flips, 0, 'starting a game is playing');
  for (let i = 0; i < 4; i++) A.on(s2, { type: 'ui', what: 'level' }); assert.deepStrictEqual(A.on(s2, { type: 'ui', what: 'level' }), ['thermo']);
  assert.deepStrictEqual(A.on(A.fresh(), { type: 'ui', what: 'sound', on: true, quick: true }), ['mic']);
  assert.deepStrictEqual(A.on(A.fresh(), { type: 'somethingElse' }), []);
});
test('a store read back from storage is made whole: old ones gain the new counts, nonsense is replaced, what was found is kept', () => {
  const store = A.fresh(); playOut(8000, store); const kept = Object.keys(store.got).length, back = JSON.parse(JSON.stringify(store));
  delete back.n.slow; delete back.n.twoRun; back.n.colors = [1, 2]; back.n.games = 'many';
  A.mend(back); assert.strictEqual(back.n.slow, 0); assert.strictEqual(back.n.twoRun, 0); assert.deepStrictEqual(back.n.colors, [0, 0, 0, 0, 0, 0, 0]); assert.strictEqual(back.n.games, 0);
  assert.strictEqual(Object.keys(back.got).length, kept); assert.strictEqual(back.n.pawns, store.n.pawns);
  [null, undefined, 7, 'x', {}, { got: 5, n: [] }].forEach(junk => { const m = A.mend(junk); assert.ok(m && typeof m.got === 'object' && m.n.games === 0); A.on(m, { type: 'ui', what: 'rules' }); assert.ok(m.got.rules); });
  // and it goes on working after the round trip
  const x = playOut(8001, back); assert.ok(x.found.length > 0 && !x.found.includes('pour'));
});
test('the moon: full and new on the nights the almanac says, and neither a week later', () => {
  const full = [Date.UTC(2000, 0, 21, 4, 40), Date.UTC(2024, 11, 15, 9, 2), Date.UTC(2025, 0, 13, 22, 27)], dark = [Date.UTC(2000, 0, 6, 18, 14), Date.UTC(2024, 11, 30, 22, 27), Date.UTC(2025, 0, 29, 12, 36)];
  full.forEach(t => { assert.strictEqual(A.moonAt(t), 'full'); assert.strictEqual(A.moonAt(t + 7 * 86400000), null); assert.strictEqual(A.moonAt(t - 7 * 86400000), null); });
  dark.forEach(t => { assert.strictEqual(A.moonAt(t), 'new'); assert.strictEqual(A.moonAt(t + 7.4 * 86400000), null); });
  let nights = 0; for (let d = 0; d < 365; d++) if (A.moonAt(Date.UTC(2027, 0, 1, 22) + d * 86400000) === 'full') nights++;
  assert.ok(nights >= 24 && nights <= 38, nights + ' full-moon nights in a year');
  return nights + ' nights in 2027 count as a full moon';
});
test('one half of the pond: a line through the middle with every pawn on one side of it', () => {
  const P = (...a) => a.map(d => ({ x: 100 * Math.cos(d * Math.PI / 180), y: 100 * Math.sin(d * Math.PI / 180) }));
  assert.ok(A.oneHalf(P(10, 40, 80, 120, 170, 185))); assert.ok(!A.oneHalf(P(10, 40, 80, 120, 170, 195))); assert.ok(A.oneHalf(P(350, 10, 30, 60, 100, 160)));
  assert.ok(!A.oneHalf(P(0, 120, 240))); assert.ok(A.oneHalf(P(77))); assert.ok(A.oneHalf([]));
});
test('pawns whose colors nobody wrote down (a game saved by an older page) copy nothing, start no run, and make no sampler', () => {
  const x = sims.find(q => q.puts.length === 12), last = x.puts[11];
  const blank = last.ev.moves.map((m, k) => k < 11 ? { p: m.p, c: -1, ms: null } : m), f = A.placeFacts(Object.assign({}, last.ev, { moves: blank, ms: null }));
  assert.strictEqual(f.copies, 0); assert.strictEqual(f.copied, false); assert.strictEqual(f.run, 1); assert.strictEqual(f.k, 6); assert.strictEqual(f.ms, null);
  const e = A.endFacts(Object.assign({}, x.end, { state: JSON.parse(JSON.stringify(x.g)), moves: [], ms: null }), A.fresh().n);
  assert.deepStrictEqual(e.took, [[], []]); assert.strictEqual(e.think, null); assert.strictEqual(e.ms, null);
  ['sampler', 'two-tone', 'sampler-win', 'fast', 'slow'].forEach(id => assert.ok(!A.BY[id].test(e, A.fresh().n), id));
});
test('the list written out for people, ACHIEVEMENTS.md, is the list as it stands', () => {
  const fs = require('fs'), path = require('path'), file = path.join(__dirname, '..', 'ACHIEVEMENTS.md');
  assert.ok(fs.existsSync(file), 'there is no ACHIEVEMENTS.md');
  assert.ok(fs.readFileSync(file, 'utf8') === require('../tools/achievements-md.js').render(), 'ACHIEVEMENTS.md is behind the list: run  node tools/achievements-md.js > ACHIEVEMENTS.md');
  return fs.readFileSync(file, 'utf8').split('\n').filter(l => /^\| .* \| `[a-z0-9-]+` \|$/.test(l) && !/\| Name \|/.test(l)).length + ' rows';
});

// ---------------------------------------------------------------- how often they turn up
(function () {
  const tally = {}, per = []; let n = 0;
  for (let s = 1; s <= Math.max(GAMES, 200); s++) { const x = playOut(9000 + s, A.fresh(), { level: [1, 3, 3, 5][s % 4] }); n++; per.push(x.found.length); x.found.forEach(id => { tally[id] = (tally[id] || 0) + 1; }); }
  const pc = id => (100 * (tally[id] || 0) / n).toFixed(0) + '%';
  console.log('\n  in ' + n + ' first games, each from nothing, with bots standing in for the player:');
  console.log('    most often: ' + Object.keys(tally).sort((a, b) => tally[b] - tally[a]).slice(0, 14).map(id => A.BY[id].name + ' ' + pc(id)).join(', '));
  console.log('    the odd coincidences: ' + ['edge', 'center', 'mid', 'long', 'copy', 'rival', 'seven', 'nothing', 'even', 'knife', 'level', 'half', 'sampler'].map(id => A.BY[id].name + ' ' + pc(id)).join(', '));
  console.log('    a first game finds between ' + Math.min(...per) + ' and ' + Math.max(...per) + ', ' + (per.reduce((a, b) => a + b) / n).toFixed(1) + ' on average');
})();
console.log('\n' + passed + ' passed');
