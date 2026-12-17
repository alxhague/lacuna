const path = require('path'), fs = require('fs');
const L = require('../src/logic.js'), S = require('../src/shapes.js');
const V = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/vectors.json'), 'utf8'));
// token art is normalised to a radius of 100; the wooden tokens are 15 mm across
const polys = V.flowers.map(f => S.polygon(f.sil, L.FLOWER_R / 100, 6));
L.setShapes(polys);
module.exports = { L, S, V, polys };
