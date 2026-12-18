/* Lacuna's achievements.

   A long list of small things to find, in the spirit of (not) solitaire's: a few for getting started, some for
   winning, some for what the ruler did, and a good many for coincidences, odd habits and games played under a
   rule of the player's own making. Each has an emoji, a name and a line saying how it is found.

   This file is the rules and nothing else. The page tells it what happened, on(store, event), and it answers with
   the ids newly found. It keeps its counts in the store it is handed and never looks at the clock, the screen or
   storage for itself, so test/awards.test.js can drive it directly.

   An event is one of:
     { type: 'start', mode, level, daily, tryNo, fresh }           a game begins (fresh: not one being carried on)
     { type: 'bonus', human }                                      the opening flower goes to someone
     { type: 'place', state, move, moves, bonus, human, ms, tried }  a pawn goes down (state: as it is afterwards)
     { type: 'miss', reason, count }                               a pawn is let go where it cannot stand
     { type: 'cycle' }                                             a pawn is tapped for another pair in the same spot
     { type: 'end', ... }                                          the count has finished (see endFacts)
     { type: 'ui', what, ... }                                     something done in the menus (see the 'ui' rules)
   Where an event carries the time it carries it as `at`: { y, m, d, wd, h, min, t } in the player's own time zone,
   wd 0 for Sunday, t in milliseconds. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./logic.js'));
  else root.LacunaAwards = factory(root.LacunaLogic);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';

  var NC = L.NCOL, NEED = L.PAWN_R + L.FLOWER_R;      // a pawn and a flower touch at this distance between centers
  // ---- the measures the rules below go by (millimeters on the mat, unless said otherwise) ----
  var EDGE_R = 205;            // a pawn this far from the middle is at the edge (flowers reach 232)
  var CENTER_R = 10;           // and this near, in the middle
  var RIM_R = 120;             // "well away from the middle", for a whole game's pawns
  var INNER_R = 115;           // "close to the middle", likewise
  var LONG_MM = 400;           // two flowers this far apart are across the pond from each other (it is 464 across)
  var TIGHT_MM = 2;            // room to spare for a pawn between two flowers that barely admit one
  var MID_MM = 0.5;            // "exactly halfway": within this of the midpoint...
  var MID_ROOM = 20;           // ...on a line with at least this much room to choose from
  var BESIDE_MM = 2 * L.PAWN_R + 4;   // pawns this close are side by side (they touch at 2 x PAWN_R)
  var HAIR_MM = 0.05;          // a measurement won by less than this is won by a hair (a shared result says the same)
  var LIFT_N = 7;              // flowers one pawn gathers in the count to have done the heavy lifting
  var HARVEST_N = 17;          // flowers one side gathers of those left for the count (usually 24)
  var SYNODIC = 29.530588853, NEW_MOON = 947182440000;   // days from new moon to new moon; one new moon (6 Jan 2000, 18:14 UTC)

  var SECTIONS = ['First steps', 'Winning and losing', 'The ruler', 'Where you put it', 'The count', 'The daily game',
                  'Days and hours', 'Collections', 'Odd ones'];
  var LIST = [], BY = {}, section = 0;
  // when: the kind of event the rule looks at; test(f, n): f the facts of that event, n the running counts
  function add(id, e, name, how, when, test, secret) {
    var a = { id: id, e: e, name: name, how: how, sec: section, when: when, test: test, secret: !!secret };
    if (BY[id]) throw new Error('two achievements called ' + id);
    LIST.push(a); BY[id] = a;
  }
  function any(list, fn) { for (var i = 0; i < list.length; i++) if (fn(list[i], i)) return true; return false; }
  function every(list, fn) { for (var i = 0; i < list.length; i++) if (!fn(list[i], i)) return false; return true; }
  function count(list, fn) { var n = 0; for (var i = 0; i < list.length; i++) if (fn(list[i], i)) n++; return n; }
  function sum(list) { var s = 0; for (var i = 0; i < list.length; i++) s += list[i]; return s; }
  function distinct(list) { var seen = {}, n = 0; list.forEach(function (v) { if (!seen[v]) { seen[v] = 1; n++; } }); return n; }
  // does some human side of this game answer to fn(side)?
  function side(f, fn) { return any(f.sides, fn); }

  // ================================================================== First steps
  section = 0;
  add('pour', '\uD83C\uDF0A', 'The first pour', 'Start a game.', 'start', function (f) { return f.fresh; });
  add('opening', '\uD83C\uDF3C', 'For starters', 'Get the opening flower.', 'bonus', function (f) { return f.human; });
  add('pawn', '\uD83D\uDC63', 'Getting your feet wet', 'Place a pawn.', 'place', function () { return true; });
  add('count', '\uD83E\uDDEE', 'All accounted for', 'See a game through to the end of the count.', 'end', function () { return true; });
  add('win', '\uD83C\uDFC5', 'A good start', 'Win a game against the computer.', 'end', function (f) { return f.won; });
  add('loss', '\uD83E\uDD48', 'Silver lining', 'Lose a game against the computer.', 'end', function (f) { return f.lost; });
  add('rules', '\uD83D\uDCD6', 'By the book', 'Open How to play.', 'ui', function (f) { return f.what === 'rules'; });
  add('settings', '\uD83C\uDF9B\uFE0F', 'Adjustments', 'Change something in Settings.', 'ui', function (f) { return f.what === 'setting'; });
  add('two', '\uD83E\uDD1D', 'Company', 'Finish a two-player game.', 'end', function (f) { return f.two; });
  add('daily', '\uD83D\uDCC5', 'Pond of the day', 'Finish a daily game.', 'end', function (f) { return f.daily; });
  add('share', '\uD83D\uDC8C', 'Word gets around', 'Copy a daily result.', 'ui', function (f) { return f.what === 'copy'; });
  add('album', '\uD83D\uDD0D', 'Looking for something?', 'Open this page.', 'ui', function (f) { return f.what === 'album'; });

  // ================================================================== Winning and losing (against the computer, unless it says otherwise)
  section = 1;
  [['\uD83D\uDC23', 'Ankle deep', 'Beginner'], ['\uD83D\uDC38', 'Knee deep', 'Easy'], ['\uD83E\uDDA2', 'Waist deep', 'Medium'],
   ['\uD83D\uDC22', 'Neck deep', 'Hard'], ['\uD83E\uDDA6', 'Off the deep end', 'Expert'], ['\uD83D\uDC0B', 'Still waters run deep', 'Master']
  ].forEach(function (lv, k) {
    add('lv' + (k + 1), lv[0], lv[1], 'Beat the computer on ' + lv[2] + '.', 'end', function (f) { return f.won && f.level === k + 1; });
  });
  [[5, '\uD83D\uDD90\uFE0F', 'High five'], [10, '\uD83D\uDD1F', 'Double digits'], [25, '\uD83D\uDCBF', 'Silver jubilee'],
   [50, '\uD83D\uDC51', 'Golden jubilee'], [100, '\uD83D\uDCAF', 'Century']
  ].forEach(function (w) {
    add('w' + w[0], w[1], w[2], 'Win ' + w[0] + ' games against the computer.', 'end', function (f, n) { return f.won && n.wins >= w[0]; });
  });
  add('s3', '\uD83C\uDFA9', 'Hat trick', 'Win three in a row.', 'end', function (f, n) { return f.won && n.streak >= 3; });
  add('s5', '\uD83C\uDFB3', 'On a roll', 'Win five in a row.', 'end', function (f, n) { return f.won && n.streak >= 5; });
  add('s10', '\uD83D\uDD25', 'Untouchable', 'Win ten in a row.', 'end', function (f, n) { return f.won && n.streak >= 10; });
  add('l3', '\uD83D\uDE43', 'It\u2019s the pond\u2019s fault', 'Lose three in a row.', 'end', function (f, n) { return f.lost && n.slump >= 3; });
  add('back', '\uD83C\uDF37', 'Back in bloom', 'Win after losing three in a row.', 'end', function (f) { return f.won && f.slumpBefore >= 3; });
  add('sweep', '\uD83E\uDDF9', 'Clean sweep', 'Win all seven colors.', 'end', function (f) { return f.won && f.mine === 7; });
  add('six', '\uD83C\uDF81', 'One for you', 'Win six colors to one.', 'end', function (f) { return f.won && f.mine === 6; });
  add('five', '\uD83D\uDECB\uFE0F', 'Comfortable', 'Win five colors to two.', 'end', function (f) { return f.won && f.mine === 5; });
  add('four', '\uD83E\uDD0F', 'Just enough', 'Win four colors to three.', 'end', function (f) { return f.won && f.mine === 4; });
  add('zero', '\uD83C\uDFDC\uFE0F', 'Drought', 'Lose seven colors to none.', 'end', function (f) { return f.lost && f.mine === 0; });
  add('fewer', '\uD83C\uDF88', 'Less is more', 'Win with fewer flowers than the computer.', 'end', function (f) { return f.won && f.tot[0] < f.tot[1]; });
  add('more', '\uD83E\uDDFA', 'Quantity over quality', 'Lose with more flowers than the computer.', 'end', function (f) { return f.lost && f.tot[0] > f.tot[1]; });
  add('exact', '\uD83C\uDFAF', 'Not a petal wasted', 'Win with exactly four flowers in every color you took.', 'end',
    function (f) { return f.won && every(f.cnt[0], function (v) { return v < 4 || v === 4; }); });
  add('seven', '\uD83D\uDC90', 'The whole bunch', 'Take all seven flowers of one color.', 'end',
    function (f) { return side(f, function (s) { return any(f.cnt[s], function (v) { return v === 7; }); }); });
  add('gapcol', '\uD83E\uDDB7', 'A gap in your collection', 'Finish a game without a single flower of some color.', 'end',
    function (f) { return f.vs && any(f.cnt[0], function (v) { return v === 0; }); });
  add('nothing', '\u2728', 'From thin air', 'Win a color you held none of when the count began.', 'end',
    function (f) { return side(f, function (s) { return any(f.cnt[s], function (v, c) { return v >= 4 && f.pre[s][c] === 0; }); }); });
  add('early', '\uD83C\uDF31', 'Early bloomer', 'Hold four of two colors before the count begins.', 'end',
    function (f) { return side(f, function (s) { return count(f.pre[s], function (v) { return v >= 4; }) >= 2; }); });
  add('early3', '\uD83C\uDFE1', 'Greenhouse', 'Hold four of three colors before the count begins.', 'end',
    function (f) { return side(f, function (s) { return count(f.pre[s], function (v) { return v >= 4; }) >= 3; }); });
  add('omen', '\uD83D\uDCB8', 'Easy come, easy go', 'Lose the color of your opening flower.', 'end',
    function (f) { return side(f, function (s) { return f.bonus && f.bonus.p === s && f.cnt[s][f.bonus.c] < 4 && f.cnt[1 - s][f.bonus.c] >= 4; }); });
  add('blue', '\uD83D\uDC99', 'Feeling blue', 'Finish a game without a single blue flower.', 'end',
    function (f) { var c = f.names.indexOf('blue'); return f.vs && c >= 0 && f.cnt[0][c] === 0; });
  add('dozen2', '\uD83E\uDD5A', 'Two dozen', 'Finish a game holding exactly two dozen flowers.', 'end',
    function (f) { return side(f, function (s) { return f.tot[s] === 24; }); });
  add('first', '\u265F\uFE0F', 'Opening move', 'Win a game in which you placed first.', 'end', function (f) { return f.won && f.start === 0; });
  add('last', '\uD83D\uDCAC', 'The last word', 'Win a game in which you placed last.', 'end', function (f) { return f.won && f.start === 1; });
  add('wire', '\uD83C\uDF3A', 'The last petal', 'Win with the very last flower of the count.', 'end', function (f) { return f.won && f.after === 0; });
  add('short', '\uD83E\uDD40', 'One petal short', 'Lose to the very last flower of the count.', 'end', function (f) { return f.lost && f.after === 0; });
  add('knife', '\uD83D\uDD2A', 'Knife edge', 'Finish a game in which every color split four to three.', 'end',
    function (f) { return every(f.cnt[0], function (v, c) { return Math.max(v, f.cnt[1][c]) === 4 && v + f.cnt[1][c] === 7; }); });

  // ================================================================== The ruler
  section = 2;
  add('ruler', '\uD83D\uDCCF', 'Too close to call', 'See the ruler come out.', 'end', function (f) { return f.calls.length >= 1; });
  add('whisker', '\uD83D\uDC31', 'By a whisker', 'Win a game that came down to a measurement.', 'end', function (f) { return f.won && !!f.measured; });
  add('mm', '\uD83D\uDCD0', 'A matter of millimeters', 'Lose a game that came down to a measurement.', 'end', function (f) { return f.lost && !!f.measured; });
  add('hair', '\u2702\uFE0F', 'Splitting hairs', 'Win a measurement by a hair.', 'end',
    function (f) { return any(f.calls, function (q) { return f.sides.indexOf(q.owner) >= 0 && !q.tie && q.gap < HAIR_MM; }); });
  add('robbed', '\uD83E\uDD9D', 'Robbed', 'Lose a game by a hair.', 'end', function (f) { return f.lost && !!f.measured && !f.measured.tie && f.measured.mm < HAIR_MM; });
  add('thin', '\uD83D\uDCC4', 'Paper thin', 'Win a measurement by less than a millimeter.', 'end',
    function (f) { return any(f.calls, function (q) { return f.sides.indexOf(q.owner) >= 0 && !q.tie && q.gap < 1; }); });
  add('level', '\u2696\uFE0F', 'Dead level', 'See two pawns measure exactly the same.', 'end', function (f) { return any(f.calls, function (q) { return q.tie; }); });
  add('tiebreak', '\uD83E\uDE7A', 'Second opinion', 'Win a game on a tie-break.', 'end', function (f) { return f.won && !!f.measured && f.measured.tie; });
  add('clear', '\u2600\uFE0F', 'Clear as day', 'Finish a game with nothing too close to call.', 'end', function (f) { return f.calls.length === 0; });
  add('four-calls', '\uD83C\uDFAD', 'Measure for measure', 'See four flowers go to the ruler in one game.', 'end', function (f) { return f.calls.length >= 4; });
  add('thumb', '\uD83D\uDC4D', 'Rule of thumb', 'Win every measurement in a game, with at least two.', 'end',
    function (f) { return f.vs && f.calls.length >= 2 && f.callsWon[0] === f.calls.length; });
  add('noruler', '\uD83D\uDE0E', 'Who needs a ruler', 'Lose every measurement, at least two, and win the game anyway.', 'end',
    function (f) { return f.won && f.calls.length >= 2 && f.callsWon[0] === 0; });
  add('calls10', '\u270B', 'Steady hand', 'Win 10 measurements.', 'end', function (f, n) { return n.calls >= 10; });
  add('calls50', '\uD83E\uDDED', 'Surveyor', 'Win 50 measurements.', 'end', function (f, n) { return n.calls >= 50; });
  add('inch', '\uD83D\uDC1B', 'Inchworm', 'Win measurements that add up to an inch (25.4 mm).', 'end', function (f, n) { return n.callmm >= 25.4; });
  add('foot', '\uD83E\uDDB6', 'Best foot forward', 'Win measurements that add up to a foot (304.8 mm).', 'end', function (f, n) { return n.callmm >= 304.8; });
  add('cliff', '\uD83E\uDDD7', 'Cliffhanger', 'Play five games that came down to a measurement.', 'end', function (f, n) { return n.measured >= 5; });
  add('2p-ruler', '\uD83E\uDD3A', 'Settle it with a ruler', 'Finish a two-player game that came down to a measurement.', 'end', function (f) { return f.two && !!f.measured; });

  // ================================================================== Where you put it
  section = 3;
  add('edge', '\uD83E\uDDF1', 'Wallflower', 'Place a pawn at the very edge of the pond.', 'place', function (f) { return f.r >= EDGE_R; });
  add('center', '\uD83E\uDDFF', 'Eye of the pond', 'Place a pawn in the very middle of the pond.', 'place', function (f) { return f.r <= CENTER_R; });
  add('mid', '\u2797', 'Split the difference', 'Place a pawn exactly halfway between its two flowers.', 'place',
    function (f) { return f.mid <= MID_MM && f.room >= MID_ROOM; });
  add('snug', '\uD83D\uDC1E', 'Snug as a bug', 'Place a pawn right up against a flower.', 'place', function (f) { return f.touch; });
  add('long', '\uD83C\uDFF9', 'Long shot', 'Take two flowers from opposite sides of the pond.', 'place', function (f) { return f.len >= LONG_MM; });
  add('gap', '\uD83D\uDE87', 'Mind the gap', 'Squeeze a pawn between two flowers with barely room for it.', 'place', function (f) { return f.room <= TIGHT_MM; });
  add('own', '\uD83C\uDF52', 'Shoulder to shoulder', 'Place a pawn right beside one of your own.', 'place', function (f) { return f.own <= BESIDE_MM; });
  add('rival', '\uD83D\uDE2C', 'Personal space', 'Place a pawn right beside one of theirs.', 'place', function (f) { return f.rival <= BESIDE_MM; });
  add('half', '\u26F5', 'All on one side', 'Place all six of your pawns in one half of the pond.', 'end',
    function (f) { return side(f, function (s) { return f.pawnR[s].length === L.NPAWN && f.half[s]; }); });
  add('sampler', '\uD83C\uDF71', 'Sampler', 'Take six different colors with your six pawns.', 'end',
    function (f) { return side(f, function (s) { return f.took[s].length === L.NPAWN && distinct(f.took[s]) === L.NPAWN; }); });
  add('two-tone', '\u262F\uFE0F', 'Two-tone', 'Take only two colors with your six pawns.', 'end',
    function (f) { return side(f, function (s) { return f.took[s].length === L.NPAWN && distinct(f.took[s]) === 2; }); });
  add('track', '\uD83D\uDE82', 'One-track mind', 'Take the same color three pawns running.', 'place', function (f) { return f.run >= 3; });
  add('copy', '\uD83D\uDC08', 'Copycat', 'Take the color the other side just took.', 'place', function (f) { return f.copied; });
  add('echo', '\uD83E\uDD9C', 'Echo', 'Copy the other side\u2019s color three times in one game.', 'place', function (f) { return f.copied && f.copies >= 3; });
  add('set', '\uD83E\uDDE6', 'Matching set', 'Take your opening flower\u2019s color with your first pawn.', 'place', function (f) { return f.k === 1 && f.bonusC === f.c; });
  add('lastin', '\uD83C\uDFCA', 'Last one in', 'Place the last pawn of the game.', 'place', function (f) { return f.closing; });
  add('snap', '\u26A1', 'Snap decision', 'Place a pawn within two seconds.', 'place', function (f) { return f.ms != null && f.ms <= 2000; });
  add('ponder', '\uD83E\uDDD8', 'Contemplative', 'Take more than two minutes over one pawn.', 'place', function (f) { return f.ms != null && f.ms >= 120000; });
  add('shop', '\uD83D\uDECD\uFE0F', 'Window shopping', 'Try five different pairs before settling on one.', 'place', function (f) { return f.tried >= 5; });
  add('butter', '\uD83E\uDDC8', 'Butterfingers', 'Drop a pawn where it can\u2019t go, three times in one turn.', 'miss', function (f) { return f.count >= 3; });
  add('noroom', '\uD83C\uDFE8', 'No room at the inn', 'Try a line a pawn won\u2019t fit on.', 'miss', function (f) { return f.reason === 'noroom'; });
  add('block', '\uD83D\uDEA7', 'Roadblock', 'Try a line with something in the way.', 'miss', function (f) { return f.reason === 'blocked'; });
  add('planb', '\uD83C\uDD71\uFE0F', 'Plan B', 'Tap a pawn for another pair in the same spot.', 'cycle', function () { return true; });
  add('slow', '\uD83D\uDC0C', 'Slow gardening', 'Spend more than fifteen minutes on one game.', 'end', function (f) { return f.ms != null && f.ms >= 15 * 60000; });
  // a game played under a rule of your own, and won
  add('fast', '\uD83C\uDF2C\uFE0F', 'No time to smell the flowers', 'Win having spent under thirty seconds placing your six pawns.', 'end',
    function (f) { return f.won && f.think != null && f.think < 30000 && f.pawnR[0].length === L.NPAWN; });
  add('halfwin', '\uD83C\uDF13', 'Half the pond is plenty', 'Win with all six pawns in one half of the pond.', 'end',
    function (f) { return f.won && f.pawnR[0].length === L.NPAWN && f.half[0]; });
  add('rim', '\uD83C\uDF69', 'Edge case', 'Win with every pawn well away from the middle.', 'end',
    function (f) { return f.won && f.pawnR[0].length === L.NPAWN && every(f.pawnR[0], function (r) { return r >= RIM_R; }); });
  add('inner', '\uD83C\uDFDD\uFE0F', 'Inner circle', 'Win with every pawn close to the middle.', 'end',
    function (f) { return f.won && f.pawnR[0].length === L.NPAWN && every(f.pawnR[0], function (r) { return r <= INNER_R; }); });
  add('sampler-win', '\uD83C\uDF08', 'A little of everything', 'Win having taken six different colors with your six pawns.', 'end',
    function (f) { return f.won && f.took[0].length === L.NPAWN && distinct(f.took[0]) === L.NPAWN; });

  // ================================================================== The count
  section = 4;
  add('hurry', '\u23E9', 'Get on with it', 'Speed up the count.', 'ui', function (f) { return f.what === 'hurry'; });
  add('slowburn', '\uD83D\uDD6F\uFE0F', 'Slow burn', 'Watch ten whole counts at the slow pace.', 'end', function (f, n) { return f.unhurried && n.slow >= 10; });
  add('lift', '\uD83C\uDFCB\uFE0F', 'Heavy lifting', 'Have one pawn gather ' + LIFT_N + ' flowers in the count.', 'end',
    function (f) { return side(f, function (s) { return any(f.byPawn[s], function (v) { return v >= LIFT_N; }); }); });
  add('decor', '\uD83D\uDDFF', 'Purely decorative', 'Have a pawn gather nothing in the count.', 'end',
    function (f) { return side(f, function (s) { return any(f.byPawn[s], function (v) { return v === 0; }); }); });
  add('hands', '\uD83D\uDE4C', 'Many hands', 'Have all six pawns gather something in the count.', 'end',
    function (f) { return side(f, function (s) { return f.byPawn[s].length === L.NPAWN && every(f.byPawn[s], function (v) { return v >= 1; }); }); });
  add('harvest', '\uD83C\uDF3E', 'Harvest', 'Gather ' + HARVEST_N + ' of the flowers left for the count.', 'end',
    function (f) { return side(f, function (s) { return f.left[s] >= HARVEST_N; }); });
  add('even', '\uD83E\uDD32', 'Even-handed', 'Split the flowers left for the count exactly in half.', 'end', function (f) { return f.left[0] > 0 && f.left[0] === f.left[1]; });
  add('stuck', '\uD83D\uDEA6', 'Gridlock', 'Run out of clear lines before the pawns run out.', 'end', function (f) { return f.stuck; });
  add('asyouwere', '\u23F8\uFE0F', 'As you were', 'Leave in the middle of a count and come back to it.', 'ui', function (f) { return f.what === 'countback'; });

  // ================================================================== The daily game
  section = 5;
  add('d-first', '\uD83E\uDD47', 'First try', 'Win a daily game on the first try.', 'end', function (f) { return f.daily && f.won && f.firstTry; });
  add('d-first5', '\uD83C\uDF96\uFE0F', 'Reliable', 'Win five daily games on the first try.', 'end', function (f, n) { return f.daily && n.dailyFirst >= 5; });
  add('d-second', '\uD83C\uDF40', 'Second time lucky', 'Lose a daily game, then win the same pond.', 'end', function (f) { return f.daily && f.won && f.priorLost; });
  add('d-try5', '\uD83E\uDDB4', 'Dog with a bone', 'Start the same day\u2019s pond five times.', 'start', function (f) { return !!f.daily && f.fresh && f.tryNo >= 5; });
  add('d-3', '\u2615', 'Regular', 'Finish the daily game three days running.', 'end', function (f, n) { return f.daily && n.dailyRun >= 3; });
  add('d-7', '\uD83D\uDDD3\uFE0F', 'A week of ponds', 'Finish the daily game seven days running.', 'end', function (f, n) { return f.daily && n.dailyRun >= 7; });
  add('d-30', '\uD83C\uDF19', 'A month of ponds', 'Finish the daily game thirty days running.', 'end', function (f, n) { return f.daily && n.dailyRun >= 30; });
  add('d-n10', '\uD83D\uDD16', 'Ten ponds', 'Finish the daily game on ten different days.', 'end', function (f, n) { return f.daily && n.dailyDays >= 10; });
  add('d-n50', '\uD83D\uDCDA', 'Fifty ponds', 'Finish the daily game on fifty different days.', 'end', function (f, n) { return f.daily && n.dailyDays >= 50; });
  add('share5', '\uD83D\uDD14', 'Town crier', 'Copy your result on five different days.', 'ui', function (f, n) { return f.what === 'copy' && n.shareDays >= 5; });
  add('send', '\uD83D\uDCEC', 'Special delivery', 'Send a result with Send to\u2026', 'ui', function (f) { return f.what === 'send'; });
  add('sport', '\uD83E\uDD17', 'Good sport', 'Share a game you lost.', 'ui', function (f) { return (f.what === 'copy' || f.what === 'send') && f.lost; });

  // ================================================================== Days and hours
  section = 6;
  add('dawn', '\uD83C\uDF05', 'Morning dew', 'Finish a game between five and seven in the morning.', 'end', function (f) { return f.at.h >= 5 && f.at.h < 7; });
  add('night', '\uD83E\uDD89', 'Night bloomer', 'Finish a game between midnight and four.', 'end', function (f) { return f.at.h < 4; });
  add('sunday', '\uD83D\uDC54', 'Sunday best', 'Win a game on a Sunday.', 'end', function (f) { return f.won && f.at.wd === 0; });
  add('week', '\uD83D\uDCC6', 'Seven for seven', 'Win on every day of the week.', 'end', function (f, n) { return f.won && n.days === 127; });
  add('leap', '\uD83D\uDD73\uFE0F', 'The missing day', 'Finish a game on the 29th of February.', 'end', function (f) { return f.at.m === 2 && f.at.d === 29; });
  add('newyear', '\uD83C\uDF86', 'Fresh water', 'Finish a game on New Year\u2019s Day.', 'end', function (f) { return f.at.m === 1 && f.at.d === 1; });
  add('valentine', '\uD83D\uDC9D', 'Be mine', 'Win the pink flowers on the 14th of February.', 'end',
    function (f) { return f.vs && f.at.m === 2 && f.at.d === 14 && f.pink >= 0 && f.cnt[0][f.pink] >= 4; });
  add('fool', '\uD83C\uDCCF', 'April fool', 'Lose a game on the 1st of April.', 'end', function (f) { return f.lost && f.at.m === 4 && f.at.d === 1; });
  add('halloween', '\uD83C\uDF83', 'Things that go bump', 'Finish a game after dark on the 31st of October.', 'end', function (f) { return f.at.m === 10 && f.at.d === 31 && f.at.h >= 18; });
  add('moon', '\uD83C\uDF15', 'Moonlit pond', 'Finish a game on the night of a full moon.', 'end', function (f) { return f.moon === 'full' && (f.at.h >= 18 || f.at.h < 6); });
  add('newmoon', '\uD83C\uDF11', 'Dark water', 'Finish a game on the night of a new moon.', 'end', function (f) { return f.moon === 'new' && (f.at.h >= 18 || f.at.h < 6); });
  add('wish', '\uD83C\uDF20', 'Make a wish', 'Finish a game at 11:11.', 'end', function (f) { return f.at.h % 12 === 11 && f.at.min === 11; });
  add('hooked', '\uD83C\uDFA3', 'Hooked', 'Finish three games in one day.', 'end', function (f, n) { return n.todayGames >= 3; });
  add('fishing', '\uD83D\uDC1F', 'Gone fishing', 'Finish ten games in one day.', 'end', function (f, n) { return n.todayGames >= 10; });
  add('away', '\uD83D\uDC4B', 'Long time no see', 'Come back after a week away.', 'end', function (f) { return f.awayDays != null && f.awayDays >= 7; });
  add('wherewerewe', '\uD83D\uDCA4', 'Where were we?', 'Carry on a game you left twelve hours ago or more.', 'ui', function (f) { return f.what === 'resume' && f.hours >= 12; });

  // ================================================================== Collections
  section = 7;
  var COLOR_SET = { red: ['\uD83C\uDF39', 'Seeing red'], teal: ['\uD83E\uDD86', 'Like a duck to water'], olive: ['\uD83D\uDD4A\uFE0F', 'Olive branch'],
                    orange: ['\uD83C\uDF4A', 'Freshly squeezed'], pink: ['\uD83C\uDF38', 'In the pink'], purple: ['\uD83C\uDF47', 'Purple patch'],
                    blue: ['\uD83D\uDC33', 'Out of the blue'] };
  Object.keys(COLOR_SET).forEach(function (name) {
    add('c-' + name, COLOR_SET[name][0], COLOR_SET[name][1], 'Win the ' + name + ' flowers in ten games.', 'end',
      function (f, n) { var c = f.names.indexOf(name); return f.vs && c >= 0 && n.colors[c] >= 10; });
  });
  add('spectrum', '\uD83C\uDFA8', 'Full spectrum', 'Win every color at least once.', 'end', function (f, n) { return f.vs && every(n.colors, function (v) { return v >= 1; }); });
  add('f250', '\uD83C\uDF3B', 'Green fingers', 'Gather 250 flowers.', 'end', function (f, n) { return n.flowers >= 250; });
  add('f1000', '\uD83C\uDFF5\uFE0F', 'Botanical garden', 'Gather 1,000 flowers.', 'end', function (f, n) { return n.flowers >= 1000; });
  add('p100', '\uD83C\uDFE6', 'Pawnbroker', 'Place 100 pawns.', 'place', function (f, n) { return n.pawns >= 100; });
  add('p500', '\uD83C\uDFF0', 'Rank and file', 'Place 500 pawns.', 'place', function (f, n) { return n.pawns >= 500; });
  add('g10', '\uD83C\uDF92', 'Settling in', 'Finish 10 games.', 'end', function (f, n) { return n.games >= 10; });
  add('g50', '\uD83E\uDDD3', 'Old hand', 'Finish 50 games.', 'end', function (f, n) { return n.games >= 50; });
  add('g100', '\uD83C\uDFDB\uFE0F', 'Part of the scenery', 'Finish 100 games.', 'end', function (f, n) { return n.games >= 100; });
  add('a10', '\uD83D\uDDC3\uFE0F', 'Collector', 'Find 10 achievements.', 'meta', function (f) { return f.found >= 10; });
  add('a25', '\uD83E\uDDF3', 'Quite a collection', 'Find 25 achievements.', 'meta', function (f) { return f.found >= 25; });
  add('a50', '\uD83C\uDFC6', 'Halfway to somewhere', 'Find 50 achievements.', 'meta', function (f) { return f.found >= 50; });
  add('a100', '\uD83C\uDF1F', 'Everything but the pond', 'Find 100 achievements.', 'meta', function (f) { return f.found >= 100; });
  add('late', '\uD83C\uDF35', 'Late bloomer', 'Find three achievements in one game after your fiftieth.', 'meta', function (f, n) { return n.inGame >= 3 && n.games >= 50; });

  // ================================================================== Odd ones: kept out of sight until found
  section = 8;
  add('knock', '\uD83D\uDEAA', 'Knock knock', 'Tap the name on the title seven times.', 'ui', function (f) { return f.what === 'knock'; }, true);
  add('mic', '\uD83C\uDFA4', 'Is this thing on?', 'Turn the sound off and straight back on.', 'ui', function (f) { return f.what === 'sound' && f.on && f.quick; }, true);
  add('turn', '\uD83D\uDD04', 'A fresh angle', 'Turn the screen around in the middle of a game.', 'ui', function (f) { return f.what === 'turn'; }, true);
  add('quiet', '\uD83E\uDD2B', 'Quiet as a pond', 'Finish a game with the sound off.', 'end', function (f) { return f.sound === false; }, true);
  add('again', '\uD83D\uDD01', 'From the top', 'Start a game over three times running.', 'ui', function (f, n) { return f.what === 'startover' && n.restarts >= 3; }, true);
  add('humble', '\uD83D\uDE47', 'Humility', 'Lose to the computer on Beginner.', 'end', function (f) { return f.lost && f.level === 1; }, true);
  add('d-try10', '\uD83D\uDE34', 'Give it a rest', 'Start the same day\u2019s pond ten times.', 'start', function (f) { return !!f.daily && f.fresh && f.tryNo >= 10; }, true);
  add('confident', '\uD83D\uDE24', 'Confidence', 'Play your very first game against Master.', 'start',
    function (f, n) { return f.fresh && f.mode === 'ai' && !f.daily && f.level === 6 && n.games === 0; }, true);
  add('thermo', '\uD83C\uDF21\uFE0F', 'Thermostat', 'Change the computer\u2019s level five times without playing.', 'ui', function (f, n) { return f.what === 'level' && n.flips >= 5; }, true);
  add('rematch', '\uD83E\uDD4A', 'Best of three', 'See the same side win three two-player games running.', 'end', function (f, n) { return f.two && n.twoRun >= 3; }, true);

  // ================================================================== what happened, worked out
  function fresh() {
    return { v: 1, got: {}, n: { games: 0, wins: 0, losses: 0, streak: 0, slump: 0, lv: [0, 0, 0, 0, 0, 0, 0], colors: [0, 0, 0, 0, 0, 0, 0],
      flowers: 0, pawns: 0, calls: 0, callmm: 0, measured: 0, days: 0, dailyDays: 0, dailyLast: 0, dailyRun: 0, dailyFirst: 0,
      shareDays: 0, shareLast: '', todayKey: '', todayGames: 0, lastPlay: 0, restarts: 0, flips: 0, twoSide: -1, twoRun: 0, inGame: 0, slow: 0 } };
  }
  // a store read back from storage, made whole: counts added since it was written start at nothing
  function mend(store) {
    var f = fresh(), k;
    if (!store || typeof store !== 'object') return f;
    if (!store.got || typeof store.got !== 'object') store.got = {};
    if (!store.n || typeof store.n !== 'object') store.n = {};
    for (k in f.n) if (store.n[k] == null || typeof store.n[k] !== typeof f.n[k]) store.n[k] = f.n[k];
    ['lv', 'colors'].forEach(function (key) { if (!Array.isArray(store.n[key]) || store.n[key].length !== f.n[key].length) store.n[key] = f.n[key]; });
    store.v = 1;
    return store;
  }
  function dayOf(date) { var p = String(date).split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  // 'full' or 'new' within a day of either, going by the mean length of the month (good to a few hours)
  function moonAt(t) {
    var age = (((t - NEW_MOON) / 86400000) % SYNODIC + SYNODIC) % SYNODIC;
    return Math.abs(age - SYNODIC / 2) <= 1 ? 'full' : (age <= 1 || age >= SYNODIC - 1) ? 'new' : null;
  }
  // do these points all lie in one half of the pond: on one side of some line through its middle?
  function oneHalf(pts) {
    if (pts.length < 2) return true;
    var a = pts.map(function (p) { return Math.atan2(p.y, p.x); }).sort(function (u, v) { return u - v; }), widest = a[0] + 2 * Math.PI - a[a.length - 1], i;
    for (i = 1; i < a.length; i++) widest = Math.max(widest, a[i] - a[i - 1]);
    return widest >= Math.PI - 1e-9;
  }

  // The facts of a pawn going down. state is the game just after; moves lists every pawn so far, this one last, as
  // { p, c } (c below zero for a pawn whose color nobody wrote down: it copies nothing and is in no run); bonus is
  // { p, c } for the opening flower.
  function placeFacts(ev) {
    var st = ev.state, F = st.flowers, pw = st.pawns[st.pawns.length - 1], p = pw.p, a = F[ev.move.i], b = F[ev.move.j], moves = ev.moves || [];
    var len = Math.hypot(b.x - a.x, b.y - a.y), mine = moves.filter(function (m) { return m.p === p; }), k, run = 0, copies = 0;
    var f = { human: !!(ev.human && ev.human[p]), p: p, c: a.c, k: mine.length, len: len, room: len - 2 * NEED,
              mid: Math.abs(ev.move.t - 0.5) * len, r: Math.hypot(pw.x, pw.y), touch: false, own: Infinity, rival: Infinity,
              ms: ev.ms == null ? null : ev.ms, tried: ev.tried || 0, closing: st.phase === 'resolve',
              bonusC: ev.bonus && ev.bonus.p === p ? ev.bonus.c : -1 };
    for (k = 0; k < F.length; k++) if (F[k].owner === -1 && Math.hypot(F[k].x - pw.x, F[k].y - pw.y) <= NEED + 0.05) f.touch = true;
    for (k = 0; k < st.pawns.length - 1; k++) {
      var d = Math.hypot(st.pawns[k].x - pw.x, st.pawns[k].y - pw.y);
      if (st.pawns[k].p === p) f.own = Math.min(f.own, d); else f.rival = Math.min(f.rival, d);
    }
    for (k = mine.length - 1; k >= 0 && mine[k].c === f.c; k--) run++;
    // a copy: the pawn before this one was the other side's and took this color
    for (k = 1; k < moves.length; k++) if (moves[k].c >= 0 && moves[k].p === p && moves[k - 1].p !== p && moves[k - 1].c === moves[k].c) copies++;
    f.run = run; f.copies = copies;
    f.copied = moves.length >= 2 && moves[moves.length - 2].p !== p && moves[moves.length - 2].c === f.c;
    return f;
  }

  // The facts of a finished game. The event carries: state (as counted), results and plan (from resolveAll and
  // countPlan), verdict, moves and bonus as above, mode ('ai' or '2p'), level, human ([true, false] against the
  // computer), names (the colors' names, in order), daily ({ date, tryNo, first, priorLost } or null), hurried, pace,
  // resumed, sound, ms (how long the game took), at. n is the running counts as they stood before this game.
  function endFacts(ev, n) {
    var st = ev.state, v = ev.verdict, vs = ev.mode === 'ai', res = ev.results || [], plan = ev.plan || { ruler: [], after: -1 }, by = {}, s, k;
    var f = { mode: ev.mode, vs: vs, two: !vs, level: vs ? ev.level : 0, daily: !!ev.daily, names: ev.names || [], start: st.start, stuck: !!st.stuck,
              won: vs && v.winner === 0, lost: vs && v.winner === 1, mine: v.colors[0], theirs: v.colors[1], cnt: v.counts, tot: [sum(v.counts[0]), sum(v.counts[1])],
              sides: vs ? [0] : [0, 1], after: v.winner >= 0 ? plan.after : -1, measured: v.ruler || null,
              hurried: !!ev.hurried, pace: ev.pace, resumed: !!ev.resumed, sound: ev.sound, ms: ev.ms == null ? null : ev.ms, at: ev.at,
              slumpBefore: n.slump, pre: [v.counts[0].slice(), v.counts[1].slice()], left: [0, 0], byPawn: [[], []], pawnR: [[], []], half: [false, false],
              took: [[], []], calls: [], callsWon: [0, 0], think: null, bonus: ev.bonus || null };
    f.unhurried = f.pace === 0 && !f.hurried && !f.resumed;       // the whole count, watched at the slow pace
    f.pink = f.names.indexOf('pink');
    f.firstTry = !!(ev.daily && ev.daily.first && ev.daily.tryNo === 1); f.priorLost = !!(ev.daily && !ev.daily.first && ev.daily.priorLost);
    f.date = ev.daily ? ev.daily.date : ''; f.firstFinish = !!(ev.daily && ev.daily.first);
    // what each side held before the count, and what each pawn gathered in it
    var gathered = st.pawns.map(function () { return 0; });
    res.forEach(function (r) {
      by[r.flower] = r;
      if (r.owner < 0) return;
      f.pre[r.owner][r.c]--; f.left[r.owner]++;
      if (r.pawn >= 0 && r.pawn < gathered.length) gathered[r.pawn]++;
    });
    st.pawns.forEach(function (pw, i) { f.byPawn[pw.p].push(gathered[i]); f.pawnR[pw.p].push(Math.hypot(pw.x, pw.y)); });
    for (s = 0; s < 2; s++) f.half[s] = oneHalf(st.pawns.filter(function (pw) { return pw.p === s; }));
    (ev.moves || []).forEach(function (m) { f.took[m.p].push(m.c); });
    (plan.ruler || []).forEach(function (i) {
      var r = by[i]; if (!r || r.owner < 0) return;
      f.calls.push({ owner: r.owner, gap: Math.max(0, r.rivalD - r.d), tie: r.depth > 0 }); f.callsWon[r.owner]++;
    });
    // the time spent over the player's own pawns, if every one of them was timed
    var mine = (ev.moves || []).filter(function (m) { return m.p === 0; });
    if (vs && mine.length && every(mine, function (m) { return m.ms != null; })) f.think = sum(mine.map(function (m) { return m.ms; }));
    f.moon = ev.at ? moonAt(ev.at.t) : null;
    f.awayDays = n.lastPlay && ev.at ? (ev.at.t - n.lastPlay) / 86400000 : null;
    return f;
  }

  // ================================================================== the counts
  var FACTS = {
    start: function (ev) { return { fresh: ev.fresh !== false, mode: ev.mode, level: ev.level, daily: ev.daily || null, tryNo: ev.tryNo || 1 }; },
    bonus: function (ev) { return { human: !!ev.human }; },
    place: placeFacts,
    miss: function (ev) { return { reason: ev.reason, count: ev.count || 1 }; },
    cycle: function () { return {}; },
    end: endFacts,
    ui: function (ev) { return ev; }
  };
  var TALLY = {
    start: function (f, n) { if (f.fresh) { n.inGame = 0; n.flips = 0; } },
    place: function (f, n) { if (f.human) { n.pawns++; n.restarts = 0; } },
    end: function (f, n) {
      var c, key;
      n.games++; n.restarts = 0; n.flips = 0;
      if (f.unhurried) n.slow++;
      if (f.vs && (f.won || f.lost)) {
        if (f.won) { n.wins++; n.streak++; n.slump = 0; n.lv[f.level] = (n.lv[f.level] || 0) + 1; if (f.at) n.days |= 1 << f.at.wd; }
        else { n.losses++; n.slump++; n.streak = 0; }
      }
      if (f.vs) {
        for (c = 0; c < NC; c++) if (f.cnt[0][c] >= 4) n.colors[c]++;
        n.flowers += f.tot[0];
        f.calls.forEach(function (q) { if (q.owner === 0) { n.calls++; n.callmm += q.gap; } });
        if (f.measured) n.measured++;
      } else {
        var w = f.mine >= 4 ? 0 : f.theirs >= 4 ? 1 : -1;
        if (w >= 0 && w === n.twoSide) n.twoRun++; else { n.twoSide = w; n.twoRun = w >= 0 ? 1 : 0; }
      }
      if (f.daily && f.firstFinish && f.date) {
        var day = dayOf(f.date);
        n.dailyDays++;
        if (day === n.dailyLast + 1) n.dailyRun++; else if (day > n.dailyLast) n.dailyRun = 1;
        if (day > n.dailyLast) n.dailyLast = day;
        if (f.won && f.firstTry) n.dailyFirst++;
      }
      if (f.at) {
        key = f.at.y + '-' + f.at.m + '-' + f.at.d;
        if (key !== n.todayKey) { n.todayKey = key; n.todayGames = 0; }
        n.todayGames++; n.lastPlay = f.at.t;
      }
    },
    ui: function (f, n) {
      if (f.what === 'copy' && f.date && f.date !== n.shareLast) { n.shareDays++; n.shareLast = f.date; }
      if (f.what === 'startover') n.restarts++;
      if (f.what === 'level') n.flips++;
    }
  };
  var IN_GAME = { start: 1, bonus: 1, place: 1, miss: 1, cycle: 1, end: 1 };

  // Tell the rules what happened. Returns the ids newly found, in the order of the list.
  function on(store, ev) {
    mend(store);
    var n = store.n, type = ev.type, f = FACTS[type] ? FACTS[type](ev, n) : null, found = [], more = true, t = ev.at ? ev.at.t : ev.t || 0;
    if (!f) return found;
    if (type === 'place' && !f.human) return found;                  // the computer's pawns earn nothing
    if (TALLY[type]) TALLY[type](f, n);
    LIST.forEach(function (a) {
      if (a.when !== type || store.got[a.id] || !a.test(f, n)) return;
      store.got[a.id] = t || 1; found.push(a.id);
    });
    if (IN_GAME[type]) n.inGame += found.length;
    // finding some can itself be an achievement; and that one can be the tenth
    while (more) {
      more = false;
      var meta = { found: Object.keys(store.got).length };
      LIST.forEach(function (a) {
        if (a.when !== 'meta' || store.got[a.id] || !a.test(meta, n)) return;
        store.got[a.id] = t || 1; found.push(a.id); more = true; meta.found++;
      });
    }
    return found;
  }

  // which rules of one kind these facts answer to, whatever has been found already (for the tests)
  function judge(type, f, n) { return LIST.filter(function (a) { return a.when === type && a.test(f, n); }).map(function (a) { return a.id; }); }

  return { LIST: LIST, BY: BY, SECTIONS: SECTIONS, fresh: fresh, mend: mend, on: on, judge: judge, placeFacts: placeFacts, endFacts: endFacts, moonAt: moonAt, oneHalf: oneHalf,
           EDGE_R: EDGE_R, CENTER_R: CENTER_R, RIM_R: RIM_R, INNER_R: INNER_R, LONG_MM: LONG_MM, TIGHT_MM: TIGHT_MM, MID_MM: MID_MM, MID_ROOM: MID_ROOM,
           BESIDE_MM: BESIDE_MM, HAIR_MM: HAIR_MM, LIFT_N: LIFT_N, HARVEST_N: HARVEST_N };
});
