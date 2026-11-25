/*
 * Big ASCII lettering. The message is written once in a cursive font into a
 * hidden canvas, then sampled cell by cell: covered cells become dense
 * characters, soft edges become lighter ones, and a dim drop shadow gives the
 * letters some depth. Words are drawn whole so the script letters connect.
 */
(function (B) {
  var U = B.util;
  var DENSE = ['#', '@', '%', '&', '8', '#', '@', '$', 'W', '#'];
  var MID = ['*', 'o', 'x', '+', '='];
  var SOFT = [':', '-', '.', "'"];

  B.buildText = function (R, cfg) {
    var G = R.G, lines = cfg.lines, n = lines.length;
    var S = 3, scale = S / G.cw;
    var OW = G.cols * S, OH = Math.ceil(G.rows * G.ch * scale);
    var cv = document.createElement('canvas');
    cv.width = OW;
    cv.height = OH;
    var x = cv.getContext('2d', { willReadFrequently: true });
    var font = function (px) { return (cfg.titleWeight || 700) + ' ' + px + 'px ' + cfg.titleFont; };

    var portrait = G.H > G.W * 1.1;
    // On tall screens the letters are stretched vertically so they get more
    // rows of characters and stay legible.
    var stretch = portrait ? U.clamp(G.H / G.W, 1, 2.3) : 1;

    // Measure each line at 100px, including the loops and tails of the script.
    x.font = font(100);
    var m = lines.map(function (l) {
      var mt = x.measureText(l);
      return {
        w: mt.width,
        asc: (mt.actualBoundingBoxAscent || 80) * stretch,
        desc: (mt.actualBoundingBoxDescent || 22) * stretch,
      };
    });
    var gap = 4 * stretch;
    var blockH100 = gap * (n - 1);
    m.forEach(function (q) { blockH100 += q.asc + q.desc; });
    var maxW = Math.max.apply(null, m.map(function (q) { return q.w; }));
    var availW = OW * (portrait ? 0.9 : 0.8);
    var availH = OH * (portrait ? 0.6 : 0.7);
    var fs = Math.min(availW / maxW, availH / blockH100) * 100;
    var k = fs / 100;
    var blockTop = (OH - blockH100 * k) / 2;

    // Draw white, with a thin stroke to thicken the cursive strokes slightly.
    x.font = font(fs);
    x.fillStyle = '#fff';
    x.strokeStyle = '#fff';
    x.lineJoin = 'round';
    x.lineWidth = Math.max(1, fs * 0.018);
    x.textBaseline = 'alphabetic';
    var boxes = [], y = blockTop;
    lines.forEach(function (l, li) {
      var base = y + m[li].asc * k, x0 = (OW - m[li].w * k) / 2;
      x.setTransform(1, 0, 0, stretch, x0, base);
      x.fillText(l, 0, 0);
      x.strokeText(l, 0, 0);
      x.setTransform(1, 0, 0, 1, 0, 0);
      var bottom = base + m[li].desc * k;
      boxes.push({ top: y, bottom: bottom, mid: (y + bottom) / 2 });
      y = bottom + gap * k;
    });

    var data = x.getImageData(0, 0, OW, OH).data;
    var rowPx = G.ch * scale;
    var r0 = Math.max(0, Math.floor(blockTop / rowPx) - 1);
    var r1 = Math.min(G.rows - 1, Math.ceil(y / rowPx) + 1);
    var base = U.rgb(cfg.titleColor || '#ffffff');
    var cells = [], isText = new Map();

    for (var r = r0; r <= r1; r++) {
      for (var c = 0; c < G.cols; c++) {
        var sum = 0;
        for (var sy = 0; sy < S; sy++) {
          var py = Math.min(OH - 1, Math.floor((r + (sy + 0.5) / S) * rowPx));
          var rowOff = py * OW;
          for (var sx = 0; sx < S; sx++) sum += data[(rowOff + c * S + sx) * 4 + 3];
        }
        var cov = sum / (S * S * 255);
        if (cov < 0.3) continue;

        var cy = (r + 0.5) * rowPx, li = 0, best = Infinity;
        for (var q = 0; q < n; q++) {
          var dd = Math.abs(cy - boxes[q].mid);
          if (dd < best) { best = dd; li = q; }
        }
        var bx = boxes[li];
        var i = r * G.cols + c, h = U.hash(i, 51, 3), h2 = U.hash(i, 52, 4);
        // White with gentle shading: a touch brighter at the top of each line.
        var v = U.clamp((cy - bx.top) / (bx.bottom - bx.top), 0, 1);
        var col = U.scale(base, (1 - 0.06 * v) * (0.96 + h * 0.04));
        var set = cov >= 0.88 ? DENSE : cov >= 0.55 ? MID : SOFT;
        var cell = {
          i: i, c: c, r: r, line: li,
          ch: set[(h2 * set.length) | 0],
          col: U.hex(col), sc: U.hex(col, 48), hi: '#ffffff',
          key: li * 1e6 + c + U.hash(i, 53, 5) * 3,
        };
        cells.push(cell);
        isText.set(i, cell);
      }
    }

    // Dim drop shadow down-right of every letter.
    var shadows = [], isShadow = new Set();
    cells.forEach(function (cell) {
      [[1, 1], [2, 1]].forEach(function (o) {
        var c2 = cell.c + o[0], r2 = cell.r + o[1];
        if (c2 >= G.cols || r2 >= G.rows) return;
        var j = r2 * G.cols + c2;
        if (isText.has(j) || isShadow.has(j)) return;
        isShadow.add(j);
        shadows.push({ i: j, src: cell, ch: U.hash(j, 61, 1) < 0.5 ? ':' : '.', col: U.hex(U.scale(U.rgb(cell.col), 0.26)) });
      });
    });

    return {
      cells: cells,
      shadows: shadows,
      promptY: (y + rowPx) / scale / G.dpr,
    };
  };
})(window.Bloom);
