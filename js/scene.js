/*
 * GridScene: a stack of timed "layers" per character cell.
 *
 * A layer is one character contributed by one element (a petal, stem, leaf,
 * letter...). It becomes visible at t0, plays a short scramble-then-settle
 * reveal over `dur`, and optionally disappears at t1. A cell shows its topmost
 * visible layer, so flowers that bloom later can grow over (or behind) ones
 * that bloomed earlier.
 *
 * The canvas is persistent: each frame only cells whose state can change
 * (layers starting/ending/revealing, plus overlays) are redrawn.
 */
(function (B) {
  var U = B.util;
  var SCRAMBLE = ".:-=+*'`~^;,<>";

  function GridScene(R) {
    this.R = R;
    this.layers = [];
    this.cells = new Map();
    this.events = [];
    this.ev = 0;
    this.active = new Map();
    this.prevOverlay = [];
  }

  // L: { i, z, t0, dur, t1, ch, col, sc, a, kind }
  GridScene.prototype.add = function (L) {
    if (L.t1 === undefined) L.t1 = Infinity;
    if (L.a === undefined) L.a = 1;
    if (!L.sc) L.sc = L.col;
    this.layers.push(L);
    return L;
  };

  GridScene.prototype.finalize = function () {
    var cells = this.cells, ev = [];
    cells.clear();
    for (var k = 0; k < this.layers.length; k++) {
      var L = this.layers[k];
      var arr = cells.get(L.i);
      if (!arr) cells.set(L.i, (arr = []));
      arr.push(L);
      ev.push([L.t0, L.i, L.t0 + L.dur]);
      if (L.t1 !== Infinity) ev.push([L.t1, L.i, L.t1]);
    }
    cells.forEach(function (arr) { arr.sort(function (a, b) { return b.z - a.z; }); });
    ev.sort(function (a, b) { return a[0] - b[0]; });
    this.events = ev;
    return this;
  };

  GridScene.prototype.top = function (i, t) {
    var arr = this.cells.get(i);
    if (!arr) return null;
    for (var k = 0; k < arr.length; k++) {
      var L = arr[k];
      if (t >= L.t0 && t < L.t1) return L;
    }
    return null;
  };

  GridScene.prototype.drawCell = function (i, t) {
    var R = this.R, x = R.cellX(i), y = R.cellY(i);
    R.clearCell(x, y);
    var L = this.top(i, t);
    if (!L) return;
    var p = (t - L.t0) / L.dur;
    if (p >= 1) {
      R.glyph(L.ch, L.col, x, y, L.a);
    } else if (p < 0.5) {
      var c = SCRAMBLE[(U.hash(i, (t * 16) | 0, 7) * SCRAMBLE.length) | 0];
      R.glyph(c, L.sc, x, y, L.a * (0.18 + 0.9 * p));
    } else {
      R.glyph(L.ch, L.col, x, y, L.a * (0.62 + 0.76 * (p - 0.5)));
    }
  };

  // Redraw everything for time t and resync the incremental state.
  GridScene.prototype.full = function (t) {
    var self = this;
    this.R.clearAll();
    this.active.clear();
    this.cells.forEach(function (arr, i) {
      self.drawCell(i, t);
      for (var k = 0; k < arr.length; k++) {
        var L = arr[k];
        if (t >= L.t0 && t < L.t0 + L.dur) {
          var end = L.t0 + L.dur;
          if ((self.active.get(i) || 0) < end) self.active.set(i, end);
        }
      }
    });
    var lo = 0, hi = this.events.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (this.events[mid][0] <= t) lo = mid + 1; else hi = mid; }
    this.ev = lo;
    this.prevOverlay = [];
  };

  // overlays: [{ i, ch, col, a, block }] drawn on top of cells for this frame only.
  GridScene.prototype.step = function (t, overlays) {
    var ev = this.events, active = this.active;
    while (this.ev < ev.length && ev[this.ev][0] <= t) {
      var e = ev[this.ev++];
      var cur = active.get(e[1]);
      if (cur === undefined || cur < e[2]) active.set(e[1], e[2]);
    }
    var k, dirty = new Set(this.prevOverlay);
    active.forEach(function (end, i) {
      dirty.add(i);
      if (t >= end) active.delete(i);
    });
    var self = this;
    dirty.forEach(function (i) { self.drawCell(i, t); });

    var R = this.R, idx = [];
    for (k = 0; k < overlays.length; k++) {
      var o = overlays[k], x = R.cellX(o.i), y = R.cellY(o.i);
      R.clearCell(x, y);
      if (o.block) R.block(o.col, x, y, o.a);
      else R.glyph(o.ch, o.col, x, y, o.a);
      idx.push(o.i);
    }
    this.prevOverlay = idx;
  };

  B.GridScene = GridScene;
  B.SCRAMBLE = SCRAMBLE;
})(window.Bloom);
