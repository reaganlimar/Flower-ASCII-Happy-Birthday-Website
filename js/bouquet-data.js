/*
 * The bouquet, modeled on the reference photo's arrangement: a dense bunch of
 * pink lilies (from pale pearl to deep rose) over a green stem bundle.
 *
 * Coordinates: u = 0..1 across the bouquet box, v = 0..1 top to bottom.
 * R is the petal length as a fraction of the box height.
 * Every flower has its own palette, position, size, angle and bloom order;
 * z decides which flower sits in front when they overlap.
 */
(function (B) {
  // deep = throat side, main = body, light = toward the tips, rib = midrib vein,
  // spot = freckles (optional), throat = flower center.
  var palettes = {
    // Soft pinks like the reference lily: deeper pink heart and central band,
    // pale tips and rims (`rib`), dark freckles, green-yellow throat.
    stargazer: { deep: '#d02c74', main: '#ff6aa8', light: '#ffc8de', tip: '#fff0f6', rib: '#ffeaf2', spot: '#7a0f38', throat: '#d4e07a' },
    hotpink:   { deep: '#cc2a6e', main: '#ff70aa', light: '#ffb8d4', tip: '#ffa8c8', rib: '#ffe2ee', spot: '#80163e', throat: '#d6de7a' },
    fuchsia:   { deep: '#a8186a', main: '#f2449e', light: '#ff96cc', tip: '#ff84c0', rib: '#ffc8e2', spot: '#5a0a34', throat: '#dcd878' },
    deeprose:  { deep: '#981c50', main: '#e8508a', light: '#ff92b8', tip: '#f87eaa', rib: '#ffc4d6', spot: '#4a0820', throat: '#d4d272' },
    rose:      { deep: '#d04c86', main: '#ff94bc', light: '#ffd2e4', tip: '#ffbcd6', rib: '#fff2f7', spot: '#8a2448', throat: '#d6e07e' },
    salmon:    { deep: '#d85a7a', main: '#ff98b0', light: '#ffd2dc', tip: '#ffbccb', rib: '#fff2f4', spot: '#8a2c3e', throat: '#dade80' },
    blushpink: { deep: '#d87aa0', main: '#ffb6d0', light: '#ffe4ee', tip: '#ffd4e4', rib: '#fff8fb', spot: '#a83a62', throat: '#d8e286' },
    pearl:     { deep: '#dc94b4', main: '#ffd8e8', light: '#fff4f9', tip: '#ffe8f2', rib: '#ffffff', spot: '#c0507a', throat: '#d4e08a' },
  };

  // order: bloom sequence (1 = first). z: back (small) to front (large).
  var flowers = [
    // back row and fillers that close the gaps between the large blooms
    { pal: 'hotpink',   u: 0.36, v: 0.380, R: 0.130, rot:  25, sx: 0.88, sy: 0.90, tilt: -15, z: 0.2, order: 12, seed: 131 },
    { pal: 'pearl',     u: 0.65, v: 0.330, R: 0.125, rot: -18, sx: 0.85, sy: 0.92, tilt:  25, z: 0.4, order: 13, seed: 137 },
    { pal: 'deeprose',  u: 0.31, v: 0.810, R: 0.105, rot:  40, sx: 0.85, sy: 0.80, tilt:  10, z: 0.6, order: 14, seed: 139 },
    { pal: 'stargazer', u: 0.67, v: 0.790, R: 0.110, rot: -30, sx: 0.90, sy: 0.80, tilt: -20, z: 0.8, order: 15, seed: 149 },
    { pal: 'pearl',     u: 0.52, v: 0.095, R: 0.130, rot:   8, sx: 1.00, sy: 0.80, tilt:  20, z: 1,  order: 4,  seed: 11 },
    { pal: 'rose',      u: 0.25, v: 0.180, R: 0.125, rot: -14, sx: 0.92, sy: 0.84, tilt: -30, z: 2,  order: 8,  seed: 23 },
    { pal: 'blushpink', u: 0.79, v: 0.170, R: 0.120, rot:  22, sx: 0.88, sy: 0.92, tilt:  40, z: 3,  order: 9,  seed: 37 },
    { pal: 'hotpink',   u: 0.12, v: 0.410, R: 0.130, rot:  -5, sx: 0.82, sy: 1.00, tilt:  10, z: 4,  order: 6,  seed: 41 },
    { pal: 'deeprose',  u: 0.86, v: 0.380, R: 0.150, rot:  30, sx: 0.84, sy: 0.95, tilt: -20, z: 5,  order: 5,  seed: 53 },
    { pal: 'salmon',    u: 0.15, v: 0.690, R: 0.135, rot:  12, sx: 0.88, sy: 0.90, tilt:  15, z: 6,  order: 11, seed: 67 },
    { pal: 'fuchsia',   u: 0.84, v: 0.720, R: 0.135, rot: -20, sx: 0.92, sy: 0.80, tilt:  35, z: 7,  order: 10, seed: 71 },
    { pal: 'stargazer', u: 0.51, v: 0.290, R: 0.200, rot:  -4, sx: 1.00, sy: 0.92, tilt:   0, z: 8,  order: 1,  seed: 83 },
    { pal: 'fuchsia',   u: 0.29, v: 0.560, R: 0.200, rot:  18, sx: 0.95, sy: 0.88, tilt: -25, z: 9,  order: 2,  seed: 97 },
    { pal: 'blushpink', u: 0.70, v: 0.550, R: 0.190, rot: -12, sx: 0.92, sy: 0.90, tilt:  30, z: 10, order: 3,  seed: 101 },
    { pal: 'rose',      u: 0.48, v: 0.730, R: 0.170, rot:   5, sx: 1.00, sy: 0.86, tilt:   0, z: 11, order: 7,  seed: 113 },
  ];

  var green = { dark: '#18501f', mid: '#2f8a36', light: '#6cc452', hi: '#b2ec86', tip: '#c8e070' };

  // Leaves: base (u, v), angle in degrees (0 = right, 90 = down), length,
  // half-width and droop (how much the tip falls). `at` = growth start order.
  var leaves = [
    { u: 0.46, v: 0.870, ang: 198, len: 0.30, w: 0.042, droop: 0.38, at: 1 },
    { u: 0.55, v: 0.860, ang: -18, len: 0.28, w: 0.042, droop: 0.36, at: 2 },
    { u: 0.48, v: 0.905, ang: 172, len: 0.22, w: 0.034, droop: 0.22, at: 3 },
    { u: 0.53, v: 0.915, ang:  12, len: 0.22, w: 0.034, droop: 0.20, at: 4 },
    { u: 0.45, v: 0.800, ang: 216, len: 0.18, w: 0.032, droop: 0.30, at: 5 },
    { u: 0.57, v: 0.800, ang: -38, len: 0.17, w: 0.032, droop: 0.26, at: 6 },
    { u: 0.49, v: 0.945, ang: 125, len: 0.10, w: 0.024, droop: 0.05, at: 7 },
    { u: 0.52, v: 0.945, ang:  62, len: 0.09, w: 0.024, droop: 0.05, at: 8 },
    { u: 0.40, v: 0.440, ang: 228, len: 0.10, w: 0.026, droop: 0.15, at: 9 },
    { u: 0.61, v: 0.420, ang: -52, len: 0.10, w: 0.026, droop: 0.15, at: 10 },
  ];

  // Closed buds peeking out of the top and sides (small decorative details).
  var buds = [
    { u: 0.42, v: 0.030, ang: -104, len: 0.075, w: 0.022, droop: 0.0, col: ['#2c6e2a', '#5fae48', '#9ad66c'], stem: 0.09 },
    { u: 0.69, v: 0.020, ang: -72,  len: 0.070, w: 0.020, droop: 0.0, col: ['#6a1036', '#c0306c', '#f06a9c'], stem: 0.09 },
    { u: 0.02, v: 0.550, ang: 196,  len: 0.060, w: 0.018, droop: 0.1, col: ['#4e5a34', '#b0809a', '#f0c0d4'], stem: 0.08 },
  ];

  B.bouquetData = { palettes: palettes, flowers: flowers, green: green, leaves: leaves, buds: buds };
})(window.Bloom);
