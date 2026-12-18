// Writes the full list of achievements, with how each is found, as Markdown:
//
//     node tools/achievements-md.js > ACHIEVEMENTS.md
//
// test/awards.test.js fails if ACHIEVEMENTS.md and the list in src/awards.js have drifted apart.
'use strict';
const A = require('../src/awards.js'), L = require('../src/logic.js');

function render() {
  const secret = A.LIST.filter(a => a.secret).length, out = [];
  out.push('# Achievements', '');
  out.push(A.LIST.length + ' of them, in ' + A.SECTIONS.length + ' sections. The page lists the ones a player has found, with how; the rest it only names, as clues, and ' +
           secret + ' it keeps out of sight altogether until they are found. Those are in the last section here, so stop before it if you would rather find them yourself.', '');
  out.push('The rules are in `src/awards.js`: one line each, a name, a sentence and a test. This file is written from that list by `node tools/achievements-md.js > ACHIEVEMENTS.md`.', '');
  A.SECTIONS.forEach((title, k) => {
    const rows = A.LIST.filter(a => a.sec === k);
    out.push('## ' + title, '');
    if (rows.every(a => a.secret)) out.push('Kept secret on the page until found.', '');
    out.push('| | Name | How | `id` |', '| --- | --- | --- | --- |');
    rows.forEach(a => out.push('| ' + a.e + ' | ' + a.name + ' | ' + a.how.replace(/\|/g, '\\|') + ' | `' + a.id + '` |'));
    out.push('');
  });
  // where a line above says something loosely, what its rule checks
  const mm = v => String(Math.round(v * 100) / 100);
  out.push('## The fine print', '');
  out.push('Where a line above says something loosely, this is what its rule checks. Distances are millimeters on the real mat, where flowers land within ' + L.SCATTER_R + ' mm of the middle of the pond.', '');
  out.push('| Where it says | The rule checks |', '| --- | --- |');
  [['at the very edge of the pond', 'the middle of the pawn is ' + mm(A.EDGE_R) + ' mm or more from the middle of the pond'],
   ['in the very middle', 'within ' + mm(A.CENTER_R) + ' mm of it'],
   ['exactly halfway', 'within ' + mm(A.MID_MM) + ' mm of the midpoint, on a line with at least ' + mm(A.MID_ROOM) + ' mm of it to choose from'],
   ['right up against a flower', 'touching one that is still on the pond'],
   ['opposite sides of the pond', 'the two flowers are ' + mm(A.LONG_MM) + ' mm or more apart'],
   ['barely room for it', 'the line has ' + mm(A.TIGHT_MM) + ' mm or less to spare'],
   ['right beside a pawn', 'their middles are within ' + mm(A.BESIDE_MM) + ' mm (two pawns touch at ' + mm(2 * L.PAWN_R) + ')'],
   ['well away from the middle, close to the middle', 'all six pawns ' + mm(A.RIM_R) + ' mm or more out; all six within ' + mm(A.INNER_R) + ' mm'],
   ['one half of the pond', 'all six pawns on one side of some straight line through the middle'],
   ['by a hair', 'by less than ' + mm(A.HAIR_MM) + ' mm, which is also when a shared result says so'],
   ['came down to a measurement', 'handing that one measured flower to the other side would have changed who won'],
   ['the night of a full moon, of a new moon', 'between six in the evening and six in the morning, within a day of one, going by the average length of the month'],
   ['in a row, running', 'against the computer; a two-player game in between neither counts nor breaks it']
  ].forEach(r => out.push('| ' + r[0] + ' | ' + r[1] + ' |'));
  out.push('');
  return out.join('\n');
}
module.exports = { render };
if (require.main === module) process.stdout.write(render());
