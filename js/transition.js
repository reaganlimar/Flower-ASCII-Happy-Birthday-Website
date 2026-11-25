/*
 * Bouquet -> message transition. Every visible bouquet character becomes a
 * particle. Petal characters lift off in waves from the top of the bouquet,
 * swirl along curved paths and land in the letters (in reading order, so the
 * words assemble like they're being typed). Stems, leaves and left-over petals
 * drift down and fade like falling petals.
 *
 * All motion is a pure function of time, so a resize can rebuild it anywhere.
 * Performance: characters still waiting at home live on one cached image (each
 * is erased from it when it departs) and characters that have landed live on
 * another, so each frame only draws what is actually moving.
 */
(function (B) {
  var U = B.util;
  var MAX_FLYERS = 3200;   // characters that visibly fly into the letters
  var MAX_FALLERS = 2500;  // characters that visibly fall away

  function makeCanvas(G) {
    var c = document.createElement('canvas');
    c.width = G.W;
    c.height = G.H;
    return c;
  }

  // Timing summary for js/sound.js: roughly one landing per letter (the
  // cursive lines are split into column bins, one per letter of the line),
  // how many characters are in the air over time, and when the falling ends.
  function soundCues(G, tg, parts, fallers, T0) {
    var lines = B.config.lines, letters = [], step = 0.25, flying = [], fallEnd = T0;
    for (var li = 0; li < lines.length; li++) {
      var lc = tg.filter(function (c) { return c.line === li; });
      if (!lc.length) continue;
      var x0 = Infinity, x1 = -Infinity;
      lc.forEach(function (c) { if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x; });
      var nb = Math.max(1, lines[li].replace(/\s+/g, '').length), bins = [];
      for (var b = 0; b < nb; b++) bins.push({ t: 0, x: 0, n: 0 });
      lc.forEach(function (c) {
        var bn = bins[Math.min(nb - 1, Math.floor((c.x - x0) / (x1 - x0 + 1) * nb))];
        bn.t += c.arr; bn.x += c.x; bn.n++;
      });
      bins.forEach(function (bn) { if (bn.n) letters.push({ t: bn.t / bn.n, x: bn.x / bn.n / G.W, line: li }); });
    }
    parts.forEach(function (p) {
      var b1 = Math.floor((p.dep + p.flight - T0) / step);
      for (var b = Math.max(0, Math.floor((p.dep - T0) / step)); b <= b1; b++) flying[b] = (flying[b] || 0) + 1;
    });
    for (var k = 0; k < flying.length; k++) flying[k] = flying[k] || 0;
    fallers.forEach(function (f) { if (f.show && f.dep + f.dur > fallEnd) fallEnd = f.dep + f.dur; });
    return { T0: T0, letters: letters, step: step, flying: flying, fallEnd: fallEnd };
  }

  function Transition(R, src, text, stars, T0) {
    var G = R.G, S = Math.min(G.W, G.H);
    this.R = R;
    this.stars = stars;
    this.text = text;
    this.T0 = T0;

    var tg = text.cells.slice().sort(function (a, b) { return a.key - b.key; });
    var N = tg.length;
    tg.forEach(function (t) { t.x = R.cellX(t.i); t.y = R.cellY(t.i); t.spawn = false; });

    var cx = 0, cy = 0, kMin = Infinity, kMax = -Infinity;
    src.forEach(function (s) {
      cx += s.x; cy += s.y;
      s.k = s.y + U.hash(s.i, 4, 4) * G.ch * 4;
      if (s.k < kMin) kMin = s.k;
      if (s.k > kMax) kMax = s.k;
    });
    cx /= Math.max(1, src.length);
    cy /= Math.max(1, src.length);
    var byK = function (a, b) { return a.k - b.k; };
    var fl = src.filter(function (s) { return !s.green; }).sort(byK);
    var gr = src.filter(function (s) { return s.green; }).sort(byK);

    // Petal characters fly (green ones too if petals run short); letter cells
    // without a flyer fade in around the ones that land.
    var want = Math.min(N, MAX_FLYERS);
    var pool = fl.length >= want ? fl : fl.concat(gr).sort(byK);
    var taken = new Uint8Array(pool.length), mapped = [];
    want = Math.min(want, pool.length);
    for (var j = 0; j < want; j++) {
      var idx = Math.floor((j + 0.5) * pool.length / want);
      taken[idx] = 1;
      mapped.push(pool[idx]);
    }
    var fallers = pool.filter(function (_, q) { return !taken[q]; });
    if (pool === fl) fallers = fallers.concat(gr);

    var M = mapped.length, end = T0 + 2, spread = 3.4, lead = 1.0;
    var parts = [];
    var assigned = new Uint8Array(N);
    for (var m = 0; m < M; m++) {
      var jj = M >= N ? m : Math.floor((m + 0.5) * N / M);
      if (jj >= N) break;
      assigned[jj] = 1;
      var s = mapped[m], t = tg[jj];
      var h = U.hash(s.i, 21, 1), h2 = U.hash(s.i, 22, 2), h3 = U.hash(s.i, 23, 3);
      var flight = 1.5 + h2 * 0.8;
      var arr = T0 + lead + (jj / N) * spread + 1.6 + h * 0.5;
      var dx = s.x - cx, dy = s.y - cy, dl = Math.hypot(dx, dy) || 1;
      var P0 = [s.x, s.y], P3 = [t.x, t.y];
      var P1 = [s.x + (dx / dl) * 0.16 * S, s.y + (dy / dl) * 0.08 * S - 0.2 * S * (0.6 + 0.4 * h)];
      var P2 = [t.x + (h3 - 0.5) * 0.35 * S, t.y - 0.22 * S * (0.5 + 0.5 * h2)];
      parts.push({ s: s, t: t, dep: arr - flight, flight: flight, P: [P0, P1, P2, P3], id: s.i });
      t.arr = arr;
      if (arr > end) end = arr;
    }
    for (var q = 0; q < N; q++) {
      if (assigned[q]) continue;
      tg[q].spawn = true;
      tg[q].arr = T0 + lead + (q / N) * spread + 2.0;
      if (tg[q].arr > end) end = tg[q].arr;
    }

    // Only some of the left-over characters visibly fall; the rest simply let go.
    var kSpan = Math.max(1, kMax - kMin), showFrac = Math.min(1, MAX_FALLERS / Math.max(1, fallers.length));
    fallers.forEach(function (f) {
      var h = U.hash(f.i, 31, 1), h2 = U.hash(f.i, 32, 2), h3 = U.hash(f.i, 33, 3);
      f.dep = T0 + 0.5 + ((f.k - kMin) / kSpan) * 3.8 + h * 0.4;
      f.dur = 1.6 + h2 * 1.2;
      f.vx = (h3 - 0.5) * 0.12 * S;
      f.g = (0.22 + 0.2 * h) * S;
      f.ph = h2 * 6.283;
      f.show = U.hash(f.i, 34, 4) < showFrac;
      if (f.dep + f.dur > end) end = f.dep + f.dur;
    });
    text.shadows.forEach(function (sh) { sh.t0 = sh.src.arr + 0.3; });

    this.cues = soundCues(G, tg, parts, fallers, T0);
    this.parts = parts;
    this.fallers = fallers;
    this.targets = tg;
    this.end = end + 0.6;

    this.cache = makeCanvas(G);   // stars + landed letters
    this.cctx = this.cache.getContext('2d');
    this.home = makeCanvas(G);    // bouquet characters that haven't left yet
    this.hctx = this.home.getContext('2d');
    this.lastT = Infinity;
  }

  // Render every sprite the transition will need ahead of time, a few per frame,
  // so the first frames of the transition don't stall on atlas work.
  Transition.prototype.prewarm = function (budgetMs) {
    var SCR = B.SCRAMBLE, k, j;
    if (!this.warm) {
      var seen = new Set(), list = [], coarse = new Set();
      var push = function (ch, col) { var key = col + ch; if (!seen.has(key)) { seen.add(key); list.push([ch, col]); } };
      for (k = 0; k < this.targets.length; k++) {
        var c = this.targets[k];
        push(c.ch, c.col); push(c.ch, c.hi);
        coarse.add(c.sc);
      }
      for (k = 0; k < this.parts.length; k++) coarse.add(this.parts[k].s.sc);
      coarse.forEach(function (col) { for (j = 0; j < SCR.length; j++) push(SCR[j], col); });
      for (k = 0; k < this.fallers.length; k++) { push('.', this.fallers[k].sc); push(',', this.fallers[k].sc); }
      for (k = 0; k < this.text.shadows.length; k++) push(this.text.shadows[k].ch, this.text.shadows[k].col);
      this.warm = list;
      this.warmIdx = 0;
      return;
    }
    var g = this.R.glyphs, t0 = performance.now();
    while (this.warmIdx < this.warm.length && performance.now() - t0 < budgetMs) {
      var w = this.warm[this.warmIdx++];
      g.get(w[0], w[1]);
    }
  };

  // Build the cached images ahead of time (called during the quiet hold).
  Transition.prototype.prepare = function () {
    if (this.lastT !== Infinity) return;
    this._reset(this.T0);
    this.lastT = this.T0;
  };

  Transition.prototype._reset = function (t) {
    var R = this.R, c = this.cctx, hc = this.hctx, k;
    c.clearRect(0, 0, this.cache.width, this.cache.height);
    hc.clearRect(0, 0, this.home.width, this.home.height);
    for (k = 0; k < this.stars.length; k++) {
      var st = this.stars[k];
      R.glyph(st.ch, st.col, R.cellX(st.i), R.cellY(st.i), st.a, c);
    }
    for (k = 0; k < this.targets.length; k++) this.targets[k].cached = false;
    for (k = 0; k < this.text.shadows.length; k++) this.text.shadows[k].cached = false;
    var all = [this.parts, this.fallers];
    for (var g = 0; g < 2; g++) {
      for (k = 0; k < all[g].length; k++) {
        var p = all[g][k], s = p.s || p;
        p.gone = t >= p.dep;
        if (!p.gone) R.glyph(s.ch, s.col, s.x, s.y, s.a, hc);
      }
    }
  };

  Transition.prototype.render = function (t) {
    var R = this.R, G = R.G, SCR = B.SCRAMBLE, T0 = this.T0, ctx = R.ctx, k, x, y, a, p, s;
    if (t < this.lastT) this._reset(t);
    this.lastT = t;

    // Characters leaving home this frame are erased from the home image.
    var hc = this.hctx;
    for (k = 0; k < this.parts.length; k++) {
      p = this.parts[k];
      if (!p.gone && t >= p.dep) { hc.clearRect(p.s.x, p.s.y, G.cw, G.ch); p.gone = true; }
    }
    for (k = 0; k < this.fallers.length; k++) {
      p = this.fallers[k];
      if (!p.gone && t >= p.dep) { hc.clearRect(p.x, p.y, G.cw, G.ch); p.gone = true; }
    }

    // Commit settled letters and shadows to the cache.
    var sh = this.text.shadows, tg = this.targets;
    for (k = 0; k < sh.length; k++) {
      if (!sh[k].cached && t - sh[k].t0 >= 0.5) {
        R.glyph(sh[k].ch, sh[k].col, R.cellX(sh[k].i), R.cellY(sh[k].i), 1, this.cctx);
        sh[k].cached = true;
      }
    }
    for (k = 0; k < tg.length; k++) {
      if (!tg[k].cached && t - tg[k].arr >= (tg[k].spawn ? 0 : 0.35)) {
        R.glyph(tg[k].ch, tg[k].col, tg[k].x, tg[k].y, 1, this.cctx);
        tg[k].cached = true;
      }
    }

    R.clearAll();
    ctx.globalAlpha = 1;
    ctx.drawImage(this.cache, 0, 0);
    // The waiting bouquet trembles slightly as it loosens.
    var amp = G.cw * 0.25 * U.smooth((t - T0) / 1.5);
    ctx.drawImage(this.home, amp * Math.sin(t * 6.1), amp * 0.6 * Math.cos(t * 5.3));

    for (k = 0; k < sh.length; k++) {
      if (sh[k].cached) continue;
      a = U.smooth((t - sh[k].t0) / 0.5);
      if (a > 0) R.glyph(sh[k].ch, sh[k].col, R.cellX(sh[k].i), R.cellY(sh[k].i), a);
    }

    for (k = 0; k < tg.length; k++) {
      var c = tg[k], since = t - c.arr;
      if (c.cached) continue;
      if (c.spawn) {
        if (since > -0.3) R.glyph(c.ch, c.col, c.x, c.y, 0.2 + 0.8 * (since + 0.3) / 0.3);
      } else if (since >= 0) {
        R.glyph(c.ch, c.col, c.x, c.y, 1);
        R.glyph(c.ch, c.hi, c.x, c.y, 1 - since / 0.35);
      }
    }

    for (k = 0; k < this.fallers.length; k++) {
      var f = this.fallers[k], tau = (t - f.dep) / f.dur;
      if (!f.show || tau < 0 || tau >= 1) continue;
      x = f.x + f.vx * tau + Math.sin(tau * 5 + f.ph) * G.cw * 1.4 * tau;
      y = f.y + f.g * tau * tau;
      a = f.a * Math.pow(1 - tau, 1.4);
      if (tau > 0.55) R.glyph(U.hash(f.i, 3, 3) < 0.5 ? '.' : ',', f.sc, x, y, a);
      else R.glyph(f.ch, f.col, x, y, a);
    }

    for (k = 0; k < this.parts.length; k++) {
      p = this.parts[k];
      var u = (t - p.dep) / p.flight;
      if (u < 0 || u >= 1) continue;
      s = p.s;
      var tg2 = p.t, pos = U.bez(p.P, U.easeInOut(u));
      var scr = u >= 0.1 && u <= 0.82;
      var chr = u > 0.82 ? tg2.ch : u < 0.1 ? s.ch : SCR[(U.hash(p.id, (t * 14) | 0, 9) * SCR.length) | 0];
      // Color switches to the letter's mid-flight, hidden inside the scramble.
      if (u < 0.5) R.glyph(chr, scr ? s.sc : s.col, pos[0], pos[1], s.a);
      else R.glyph(chr, scr ? tg2.sc : tg2.col, pos[0], pos[1], 1);
    }
  };

  B.Transition = Transition;
})(window.Bloom);
