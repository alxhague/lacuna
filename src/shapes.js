/* Turns the token art's outline paths (absolute M/L/C/Z) into polygons for the rules engine. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LacunaShapes = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function parse(d) {
    var re = /([MLCZ])|(-?\d*\.?\d+(?:e-?\d+)?)/g, m, cmd = null, nums = [], out = [];
    function flush() {
      if (!cmd) return;
      if (cmd === 'Z') out.push(['Z']);
      else if (cmd === 'M' || cmd === 'L') { for (var i = 0; i + 1 < nums.length; i += 2) out.push([i === 0 ? cmd : 'L', nums[i], nums[i + 1]]); }
      else if (cmd === 'C') { for (var k = 0; k + 5 < nums.length; k += 6) out.push(['C', nums[k], nums[k + 1], nums[k + 2], nums[k + 3], nums[k + 4], nums[k + 5]]); }
      nums = [];
    }
    while ((m = re.exec(d))) { if (m[1]) { flush(); cmd = m[1]; } else nums.push(parseFloat(m[2])); }
    flush();
    return out;
  }
  // First closed sub-path as a polygon, scaled; curves split into `steps` chords.
  function polygon(d, scale, steps) {
    var segs = parse(d), pts = [], cx = 0, cy = 0, started = false;
    steps = steps || 6;
    for (var i = 0; i < segs.length; i++) {
      var s = segs[i];
      if (s[0] === 'M') { if (started) break; started = true; cx = s[1]; cy = s[2]; pts.push([cx * scale, cy * scale]); }
      else if (s[0] === 'L') { cx = s[1]; cy = s[2]; pts.push([cx * scale, cy * scale]); }
      else if (s[0] === 'C') {
        for (var k = 1; k <= steps; k++) {
          var t = k / steps, u = 1 - t;
          pts.push([(u * u * u * cx + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t * t * t * s[5]) * scale,
                    (u * u * u * cy + 3 * u * u * t * s[2] + 3 * u * t * t * s[4] + t * t * t * s[6]) * scale]);
        }
        cx = s[5]; cy = s[6];
      } else if (s[0] === 'Z') break;
    }
    // drop a duplicated closing point
    var n = pts.length;
    if (n > 1 && Math.abs(pts[0][0] - pts[n - 1][0]) < 1e-6 && Math.abs(pts[0][1] - pts[n - 1][1]) < 1e-6) pts.pop();
    return pts;
  }
  return { parse: parse, polygon: polygon };
});
