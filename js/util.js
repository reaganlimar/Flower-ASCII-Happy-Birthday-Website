/* Small math, hashing and color helpers shared by every module. */
(function (B) {
  var U = {};

  U.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.smooth = function (t) { t = U.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  U.easeInOut = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  U.easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };

  // Deterministic hash of up to three integers -> [0, 1).
  U.hash = function (a, b, c) {
    var h = 0x811c9dc5 ^ Math.imul(a | 0, 0x9e3779b1);
    h = Math.imul(h ^ (b | 0), 0x85ebca77); h ^= h >>> 15;
    h = Math.imul(h ^ (c | 0), 0xc2b2ae3d); h ^= h >>> 13;
    h = Math.imul(h, 0x27d4eb2f); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };

  // Seeded PRNG (mulberry32).
  U.rng = function (seed) {
    var s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  U.rgb = function (hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  U.mix = function (a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  U.scale = function (c, k) { return [c[0] * k, c[1] * k, c[2] * k]; };

  // Quantized hex string. Quantizing keeps the glyph atlas small.
  U.hex = function (c, step) {
    step = step || 8;
    var q = function (v) { v = Math.round(v / step) * step; return v < 0 ? 0 : v > 255 ? 255 : v; };
    return '#' + ((1 << 24) | (q(c[0]) << 16) | (q(c[1]) << 8) | q(c[2])).toString(16).slice(1);
  };

  // Character whose stroke best follows a direction given in screen pixels.
  U.dirChar = function (dx, dy) {
    var deg = Math.atan2(-dy, dx) * 180 / Math.PI;
    deg = ((deg % 180) + 180) % 180;
    if (deg < 22.5 || deg >= 157.5) return '-';
    if (deg < 67.5) return '/';
    if (deg < 112.5) return '|';
    return '\\';
  };

  // Cubic bezier point / derivative for 4 [x, y] points.
  U.bez = function (P, t) {
    var m = 1 - t, a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
    return [a * P[0][0] + b * P[1][0] + c * P[2][0] + d * P[3][0],
            a * P[0][1] + b * P[1][1] + c * P[2][1] + d * P[3][1]];
  };
  U.bezD = function (P, t) {
    var m = 1 - t;
    return [3 * m * m * (P[1][0] - P[0][0]) + 6 * m * t * (P[2][0] - P[1][0]) + 3 * t * t * (P[3][0] - P[2][0]),
            3 * m * m * (P[1][1] - P[0][1]) + 6 * m * t * (P[2][1] - P[1][1]) + 3 * t * t * (P[3][1] - P[2][1])];
  };

  B.util = U;
})(window.Bloom);
