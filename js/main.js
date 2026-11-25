/*
 * Orchestrates the whole piece:
 *   black screen + blinking cursor -> stems grow, lilies bloom one by one ->
 *   finished bouquet holds -> characters fly into HAPPY BIRTHDAY! -> message.
 * Everything is derived from one clock, so resizing or switching tabs never
 * desyncs the animation (the clock simply pauses while the tab is hidden).
 */
(function (B) {
  var U = B.util, cfg = B.config;
  var canvas = document.getElementById('stage');
  var ctx = canvas.getContext('2d', { alpha: false });
  var promptEl = document.getElementById('prompt');
  var promptTxt = promptEl.querySelector('.txt');
  var tapEl = document.getElementById('tap');

  var S = null, clock = cfg.startAt, last = null, mode = null, typed = -2, lastSize = '';
  var begun = cfg.autoStart;

  // The piece waits on a black screen with "Tap Anywhere" until the first tap.
  function begin() {
    if (begun) return;
    begun = true;
    last = null;
    if (clock <= 0) clock = -0.9; // a beat of pure black before the cursor appears
    tapEl.classList.add('gone');
    setTimeout(function () { tapEl.hidden = true; }, 700);
  }
  tapEl.addEventListener('pointerdown', begin);
  tapEl.addEventListener('click', begin);
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); begin(); }
  });

  function layout() {
    var cssW = window.innerWidth, cssH = window.innerHeight;
    // Render at >= 2x internally (capped at ~5 MP) so even standard-density
    // screens get fine, smooth characters; the browser scales it down.
    var dpr = Math.min(2.5, Math.max(window.devicePixelRatio || 1, Math.min(2, Math.sqrt(5e6 / (cssW * cssH)))));
    var W = Math.max(1, Math.round(cssW * dpr)), H = Math.max(1, Math.round(cssH * dpr));
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';

    // The bouquet (plus leaves/buds overhang) must fit inside the viewport.
    var unitFit = Math.min(H * 0.93 / 1.07, W * 0.96 / 0.86);
    // As many character rows as the screen allows (up to bouquetRows), but never
    // cells so small that a glyph stops rendering as a character.
    var ch = Math.max(cfg.minCellPx, Math.floor(unitFit / cfg.bouquetRows));
    var BH = Math.max(36, Math.floor(unitFit / ch));
    var cw = Math.max(3, Math.round(ch * cfg.cellAspect));
    var unit = BH * ch, cols = Math.floor(W / cw), rows = Math.floor(H / ch);
    return {
      dpr: dpr, W: W, H: H, cw: cw, ch: ch, cols: cols, rows: rows, BH: BH, unit: unit,
      gx0: Math.floor((W - cols * cw) / 2), gy0: Math.floor((H - rows * ch) / 2),
      oxU: W / 2 - (cfg.bouquetAspect / 2) * unit, oyU: H / 2 - 0.48 * unit,
    };
  }

  function build() {
    if (window.innerWidth < 2 || window.innerHeight < 2) return; // hidden/zero-size view: wait for a resize
    var G = layout(), tm = cfg.timing;
    var R = new B.Renderer(ctx, G, new B.Glyphs(G.cw, G.ch, cfg.fontFamily));

    var bouquet = new B.GridScene(R);
    var info = B.buildBouquet(R, bouquet, cfg);
    bouquet.finalize();
    var stars = B.addStars(R, bouquet, tm.cursorBlink + tm.cursorDrop + 1, info.end);
    bouquet.finalize();
    stars.forEach(function (s) { s.h1 = U.hash(s.i, 71, 1); s.h2 = U.hash(s.i, 72, 2); });

    var bloomEnd = info.end, holdEnd = bloomEnd + tm.hold;

    // Finished bouquet = particle sources for the transition.
    var src = [], visible = [];
    bouquet.cells.forEach(function (arr, i) {
      var L = bouquet.top(i, holdEnd);
      if (!L || L.kind === 'star') return;
      visible.push(L);
      src.push({ i: i, x: R.cellX(i), y: R.cellY(i), ch: L.ch, col: L.col, sc: L.sc, a: L.a, green: L.kind === 'green' });
    });

    var text = B.buildText(R, cfg);
    var trans = new B.Transition(R, src, text, stars, holdEnd);
    B.sound.setEvents(info.sounds.concat(B.sound.messageCues(trans.cues, {
      start: trans.end + SWEEP.delay, per: SWEEP.per, dur: SWEEP.dur,
    })));

    // Final still: letters, their shadow and the remaining background specks.
    var final = new B.GridScene(R), used = new Set();
    text.cells.forEach(function (c) { final.add({ i: c.i, z: 10, t0: 0, dur: 0.001, ch: c.ch, col: c.col }); used.add(c.i); });
    text.shadows.forEach(function (s) { final.add({ i: s.i, z: 5, t0: 0, dur: 0.001, ch: s.ch, col: s.col }); used.add(s.i); });
    var finalStars = stars.filter(function (s) { return !used.has(s.i); });
    finalStars.forEach(function (s) { final.add({ i: s.i, z: -1, t0: 0, dur: 0.001, ch: s.ch, col: s.col, a: s.a }); });
    final.finalize();

    var c0 = Infinity, c1 = -Infinity, rs = 0;
    text.cells.forEach(function (c) { if (c.c < c0) c0 = c.c; if (c.c > c1) c1 = c.c; rs += c.r; });

    S = {
      G: G, R: R, bouquet: bouquet, final: final, trans: trans, text: text,
      stars: stars, finalStars: finalStars, visible: visible,
      center: Math.floor(G.rows / 2) * G.cols + Math.floor(G.cols / 2),
      firstBase: info.firstBase, bloomEnd: bloomEnd, holdEnd: holdEnd, transEnd: trans.end,
      c0: c0, c1: c1, rMid: rs / Math.max(1, text.cells.length),
    };
    mode = null;
    typed = -2;
    promptEl.style.top = Math.round(text.promptY) + 'px';
  }

  /* ---------- per-frame overlays ---------- */
  function starOverlays(list, t, out) {
    for (var k = 0; k < list.length; k++) {
      var s = list[k];
      if (t < s.t0 + s.dur) continue;
      var per = 2.8 + s.h1 * 4.2, f = ((t + s.h2 * per) % per) / per;
      if (f < 0.16) out.push({ i: s.i, ch: s.ch, col: s.col, a: Math.min(1, s.a * (1 + 1.6 * Math.sin(Math.PI * f / 0.16))) });
    }
  }

  function bloomOverlays(t) {
    var out = [], tm = cfg.timing, G = S.G;
    if (t < 0) {
      // still black after the tap
    } else if (t < tm.cursorBlink) {
      if (t % 1.06 < 0.6) out.push({ i: S.center, block: true, col: cfg.cursorColor, a: 0.92 });
    } else if (t < tm.cursorBlink + tm.cursorDrop && S.firstBase >= 0) {
      // The cursor walks down, row by row, to where the first stem sprouts.
      var e = U.easeInOut((t - tm.cursorBlink) / tm.cursorDrop);
      var ca = S.center % G.cols, ra = (S.center / G.cols) | 0;
      var cb = S.firstBase % G.cols, rb = (S.firstBase / G.cols) | 0;
      out.push({
        i: Math.round(U.lerp(ra, rb, e)) * G.cols + Math.round(U.lerp(ca, cb, e)),
        block: true, a: 0.92, col: U.hex(U.mix(U.rgb(cfg.cursorColor), [108, 196, 82], e)),
      });
    }
    starOverlays(S.stars, t, out);
    if (t > S.bloomEnd + 0.4 && S.visible.length) {
      // A few characters flicker now and then so the finished bouquet feels alive.
      var slot = (t * 9) | 0;
      for (var k = 0; k < 5; k++) {
        var L = S.visible[(U.hash(slot, k, 77) * S.visible.length) | 0];
        out.push({ i: L.i, ch: B.SCRAMBLE[(U.hash(slot, k, 78) * B.SCRAMBLE.length) | 0], col: L.sc, a: 0.85 });
      }
    }
    return out;
  }

  // Shimmer sweeps across the finished message (also cued in js/sound.js).
  var SWEEP = { delay: 1.4, per: 7.5, dur: 2.4 };

  function finalOverlays(t) {
    var out = [];
    starOverlays(S.finalStars, t, out);
    var start = S.transEnd + SWEEP.delay, per = SWEEP.per, dur = SWEEP.dur;
    if (t > start && (t - start) % per < dur) {
      // A slow diagonal shimmer sweeps across the letters.
      var bc = U.lerp(S.c0 - 14, S.c1 + 14, ((t - start) % per) / dur);
      var cells = S.text.cells;
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k], d = c.c - bc - (c.r - S.rMid) * 0.7;
        if (d > -2.2 && d < 2.2) out.push({ i: c.i, ch: c.ch, col: c.hi, a: 1 });
      }
    }
    return out;
  }

  function updatePrompt(t) {
    var line = cfg.promptLine;
    if (!line) return;
    var t0 = S.transEnd + 0.9;
    var n = t < t0 ? -1 : Math.min(line.length, Math.floor((t - t0) / 0.085));
    if (n === typed) return;
    typed = n;
    promptEl.classList.toggle('on', n >= 0);
    promptTxt.textContent = n > 0 ? line.slice(0, n) : '';
  }

  /* ---------- loop ---------- */
  function frame(now) {
    requestAnimationFrame(frame);
    if (!S || !begun) return;
    if (last === null) last = now;
    var dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    clock += dt * cfg.speed;
    var t = clock;
    B.sound.update(t);
    var m = t < S.holdEnd ? 'bloom' : t < S.transEnd ? 'trans' : 'final';
    var w0 = performance.now();
    if (m !== mode) {
      forced = mode === null;
      mode = m;
      if (m === 'bloom') S.bouquet.full(t);
      else if (m === 'final') S.final.full(t);
    }
    if (m === 'bloom' && t > S.bloomEnd - 3) S.trans.prewarm(2.5);
    if (m === 'bloom' && t > S.bloomEnd + 1.5) S.trans.prepare();
    if (m === 'bloom') S.bouquet.step(t, bloomOverlays(t));
    else if (m === 'trans') S.trans.render(t);
    else S.final.step(t, finalOverlays(t));
    updatePrompt(t);
    var w = performance.now() - w0;
    work.avg = work.avg * 0.95 + w * 0.05;
    if (w > work.max) work.max = w;
    if (w > 16 && work.spikes.length < 20) work.spikes.push(m + '@' + t.toFixed(2) + ':' + w.toFixed(1) + (forced ? '(full)' : ''));
    forced = false;
  }
  var work = { avg: 0, max: 0, spikes: [] }, forced = false;

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var size = window.innerWidth + 'x' + window.innerHeight + '@' + window.devicePixelRatio;
      if (size !== lastSize) { lastSize = size; build(); }
    }, 180);
  });

  // Testing hooks (no UI): Bloom.seek(seconds), Bloom.state().
  B.seek = function (t) { begin(); clock = Math.max(0, t); mode = null; typed = -2; };
  B.state = function () {
    return S && { clock: clock, mode: mode, bloomEnd: S.bloomEnd, holdEnd: S.holdEnd, transEnd: S.transEnd,
      grid: S.G.cols + 'x' + S.G.rows, cell: S.G.cw + 'x' + S.G.ch, layers: S.bouquet.layers.length,
      textCells: S.text.cells.length, sprites: S.R.glyphs.count,
      workMs: +work.avg.toFixed(2), workMaxMs: +work.max.toFixed(2), spikes: work.spikes.slice() };
  };
  B.resetWork = function () { work.avg = 0; work.max = 0; work.spikes = []; };

  var started = false;
  function start() {
    if (started) return;
    started = true;
    if (begun) tapEl.hidden = true;
    else tapEl.classList.add('on');
    requestAnimationFrame(frame);
    lastSize = window.innerWidth + 'x' + window.innerHeight + '@' + window.devicePixelRatio;
    build();
  }

  var fontsReady = document.fonts && document.fonts.load
    ? Promise.all([
        document.fonts.load('700 20px "JetBrains Mono"'),
        document.fonts.load('400 20px "Pacifico"'),
      ]).catch(function () {})
    : Promise.resolve();
  Promise.race([fontsReady, new Promise(function (res) { setTimeout(res, 2500); })]).then(start);
  // If the fonts arrive late, quietly rebuild while there is still time.
  fontsReady.then(function () { if (S && clock < S.holdEnd - 1) build(); });
})(window.Bloom);
