/*
 * Turns the bouquet description into timed character layers.
 * Each lily is rasterized independently with soft, photo-like shading: broad
 * veined tepals with a dark central crease and pale rim, a green-yellow throat,
 * freckles, and long stamens with rust anthers. Edges are anti-aliased through
 * per-character opacity. Stems grow bottom-up, leaves grow base-to-tip.
 */
(function (B) {
  var U = B.util;
  var DEG = Math.PI / 180;
  // Sparse -> dense. Shading walks along this ramp, so texture follows light.
  var RAMP = ['.', ':', '-', '=', '+', '*', 'o', 'a', 'x', 'e', '%', '&', '#', '@'];
  var EDGE = ['.', ',', "'", ':', '`'];
  var MID = ['*', '+', '=', 'o', 'x', 'a', 's'];
  var LIGHT = [-0.45, -0.89]; // light falls from above, slightly from the left

  function rampChar(v, h, jitter) {
    v = U.clamp(v + (h - 0.5) * (jitter === undefined ? 0.1 : jitter), 0, 1);
    return RAMP[Math.round(v * (RAMP.length - 1))];
  }
  function lum(c) { return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }

  // Broad lily tepal: narrow claw, widest around 40%, pointed tip.
  function petalShape(s) { return Math.min(1, 0.34 * (1 - s) + 0.72 * Math.sin(Math.PI * Math.pow(s, 0.6))); }
  function leafShape(s) { return Math.pow(Math.sin(Math.PI * Math.pow(s, 0.75)), 0.9); }
  function budShape(s) { return Math.pow(Math.sin(Math.PI * Math.pow(s, 0.55)), 0.75); }

  function rgbPalette(p) {
    var o = {};
    for (var k in p) o[k] = U.rgb(p[k]);
    if (!o.tip) o.tip = o.light;
    return o;
  }

  B.buildBouquet = function (R, scene, cfg) {
    var G = R.G, D = B.bouquetData, A = cfg.bouquetAspect;
    var cols = G.cols, rows = G.rows;
    var kx = G.cw / G.unit, ky = G.ch / G.unit;   // one cell, in bouquet units
    var green = rgbPalette(D.green);
    var endT = 0;

    function colOf(X) { return Math.floor((G.oxU + X * G.unit - G.gx0) / G.cw); }
    function rowOf(Y) { return Math.floor((G.oyU + Y * G.unit - G.gy0) / G.ch); }
    function cellAt(X, Y) {
      var c = colOf(X), r = rowOf(Y);
      return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
    }
    function forBox(X0, Y0, X1, Y1, fn) {
      var c0 = Math.max(0, colOf(X0)), c1 = Math.min(cols - 1, colOf(X1));
      var r0 = Math.max(0, rowOf(Y0)), r1 = Math.min(rows - 1, rowOf(Y1));
      for (var r = r0; r <= r1; r++) {
        var Y = (G.gy0 + (r + 0.5) * G.ch - G.oyU) / G.unit;
        for (var c = c0; c <= c1; c++) {
          fn(r * cols + c, (G.gx0 + (c + 0.5) * G.cw - G.oxU) / G.unit, Y);
        }
      }
    }
    function add(L) {
      scene.add(L);
      if (L.t0 + L.dur > endT) endT = L.t0 + L.dur;
    }

    /* ---------- curves (stems, leaves, buds) ---------- */
    // pointFn(s) -> [X, Y, tx, ty]; widthFn(s) -> half width. Returns Map cell -> info.
    function rasterCurve(pointFn, widthFn, lenUnits) {
      var N = Math.ceil(lenUnits / (Math.min(kx, ky) * 0.35)) + 2;
      var best = new Map(), pad = Math.max(kx, ky);
      for (var j = 0; j <= N; j++) {
        var s = j / N, p = pointFn(s), hw = widthFn(s), r = hw + pad;
        forBox(p[0] - r, p[1] - r, p[0] + r, p[1] + r, function (i, X, Y) {
          var ox = X - p[0], oy = Y - p[1], dist = Math.sqrt(ox * ox + oy * oy);
          var b = best.get(i);
          if (!b || dist < b.dist) best.set(i, { s: s, dist: dist, side: p[2] * oy - p[3] * ox, hw: hw, tx: p[2], ty: p[3] });
        });
      }
      var minHalf = 0.55 * kx;
      best.forEach(function (b, i) {
        if (b.dist > Math.max(b.hw, minHalf)) best.delete(i);
        else b.q = U.clamp(b.side / Math.max(b.hw, minHalf), -1, 1);
      });
      return best;
    }

    function greenCell(b, h, tone) {
      var q = b.q, aq = Math.abs(q), c;
      c = q < 0 ? U.mix(tone.mid, tone.light, -q * 0.85) : U.mix(tone.mid, tone.dark, q * 0.8);
      if (aq < 0.2) c = U.mix(c, tone.hi, 0.45 * (1 - aq / 0.2));
      return U.scale(c, 0.96 + h * 0.08);
    }

    function stemPath(f, k) {
      var bu = 0.5 + (f.u - 0.5) * 0.2 + (U.hash(k, 5, 1) - 0.5) * 0.06;
      return [
        [bu * A, 0.995],
        [(0.5 + (f.u - 0.5) * 0.03) * A, 0.865],
        [U.lerp(0.5, f.u, 0.78) * A, U.lerp(0.865, f.v, 0.5)],
        [f.u * A, f.v],
      ];
    }

    function rasterStem(P, t0, dur, z) {
      var len = 0, prev = U.bez(P, 0);
      for (var j = 1; j <= 24; j++) { var q = U.bez(P, j / 24); len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
      var cells = rasterCurve(function (s) {
        var p = U.bez(P, s), d = U.bezD(P, s), l = Math.hypot(d[0], d[1]) || 1;
        return [p[0], p[1], d[0] / l, d[1] / l];
      }, function (s) { return U.lerp(0.0095, 0.0058, s); }, len);
      cells.forEach(function (b, i) {
        var h = U.hash(i, 77, z * 100);
        var c = greenCell(b, h, green);
        var ch = Math.abs(b.q) > 0.75 ? ':' : U.dirChar(b.tx, b.ty);
        if (ch === '|' && h > 0.75) ch = h > 0.9 ? 'l' : '!';
        add({ i: i, z: z, t0: t0 + Math.pow(b.s, 0.92) * dur + h * 0.06, dur: 0.45, ch: ch, col: U.hex(c), sc: U.hex(c, 48), kind: 'green' });
      });
      return len;
    }

    function rasterLeaf(lf, t0, dur, z, tone, shape) {
      var a = lf.ang * DEG, dx = Math.cos(a), dy = Math.sin(a), L = lf.len, bx = lf.u * A, by = lf.v;
      var cells = rasterCurve(function (s) {
        var tx = dx * L, ty = dy * L + 2 * lf.droop * s * L, l = Math.hypot(tx, ty) || 1;
        return [bx + dx * s * L, by + dy * s * L + lf.droop * s * s * L, tx / l, ty / l];
      }, function (s) { return lf.w * shape(s); }, L * 1.2);
      cells.forEach(function (b, i) {
        var h = U.hash(i, 91, z * 100), aq = Math.abs(b.q);
        var c = greenCell(b, h, tone);
        if (b.s > 0.82 && tone.tip) c = U.mix(c, tone.tip, (b.s - 0.82) / 0.18 * 0.35);
        if (aq > 0.8) c = U.scale(c, 0.8);
        var ch;
        if (aq < 0.1 && b.s < 0.9) ch = U.dirChar(b.tx, b.ty);
        else if (aq > 0.88) ch = MID[(h * MID.length) | 0];
        else ch = rampChar(0.3 + 0.8 * lum(c), U.hash(i, 3, 5), 0.08);
        add({
          i: i, z: z, t0: t0 + Math.pow(b.s, 0.9) * dur + aq * 0.18 + h * 0.08, dur: 0.5,
          ch: ch, col: U.hex(c), sc: U.hex(c, 48), a: aq > 0.9 ? 0.7 : 1, kind: 'green',
        });
      });
    }

    /* ---------- lilies ---------- */
    function rasterFlower(f, sch) {
      var pal = rgbPalette(D.palettes[f.pal]);
      var rnd = U.rng(f.seed * 7919);
      var X0 = f.u * A, Y0 = f.v, Rr = f.R, zB = 100 + f.z * 1000;
      var ct = Math.cos(f.tilt * DEG), st = Math.sin(f.tilt * DEG);
      var toLocal = function (dx, dy) {
        var a = (dx * ct + dy * st) / f.sx, b = (-dx * st + dy * ct) / f.sy;
        return [a * ct - b * st, a * st + b * ct];
      };
      var toWorld = function (lx, ly) {
        var a = (lx * ct + ly * st) * f.sx, b = (-lx * st + ly * ct) * f.sy;
        return [X0 + a * ct - b * st, Y0 + a * st + b * ct];
      };

      var perm = [0, 1, 2, 3, 4, 5];
      for (var k = 5; k > 0; k--) { var j = Math.floor(rnd() * (k + 1)); var tmp = perm[k]; perm[k] = perm[j]; perm[j] = tmp; }
      var petals = [];
      for (k = 0; k < 6; k++) {
        var inner = k % 2 === 0;
        var ang = (f.rot + k * 60 + (rnd() - 0.5) * 16) * DEG - Math.PI / 2;
        var p = {
          k: k, inner: inner, dx: Math.cos(ang), dy: Math.sin(ang),
          L: Rr * (inner ? 0.95 : 1.02) * (0.9 + rnd() * 0.18),
          W: Rr * (inner ? 0.36 : 0.28) * (0.92 + rnd() * 0.16),
          curl: (rnd() - 0.5) * 0.35, wav: rnd() * 6.283, order: perm[k],
        };
        var w = toWorld(p.dx, p.dy), wl = Math.hypot(w[0] - X0, w[1] - Y0) || 1;
        p.wdx = (w[0] - X0) / wl; p.wdy = (w[1] - Y0) / wl;
        p.light = 1 + 0.08 * (p.wdx * LIGHT[0] + p.wdy * LIGHT[1]);
        petals.push(p);
      }

      var stagger = 0.2, grow = 1.7, opened = sch.bloom + 5 * stagger + grow;
      var dX = 0.25 * kx, dY = 0.25 * ky;
      var subs = [[0, 0], [-dX, -dY], [dX, -dY], [-dX, dY], [dX, dY]];

      function petalTest(p, l) {
        var u = l[0] * p.dx + l[1] * p.dy;
        if (u <= 0 || u >= p.L) return null;
        var s = u / p.L;
        var v = -l[0] * p.dy + l[1] * p.dx - p.curl * s * s * p.L;
        // gently rippled edges, different on each side of the petal
        var hw = p.W * petalShape(s) * (1 + 0.05 * Math.sin(s * 17 + p.wav + (v > 0 ? 0 : 2.1)));
        if (Math.abs(v) > hw) return null;
        return { s: s, q: v / hw };
      }

      function petalColor(p, s, q, h) {
        var aq = Math.abs(q), c;
        c = s < 0.35 ? U.mix(pal.deep, pal.main, U.smooth(s / 0.35))
                     : U.mix(pal.main, pal.light, U.smooth((s - 0.35) / 0.65) * 0.75);
        if (s > 0.8) c = U.mix(c, pal.tip, (s - 0.8) / 0.2 * 0.5);
        // deeper pink along the centre of the petal, strongest near the base
        c = U.mix(c, pal.deep, Math.exp(-(q * q) / 0.12) * 0.26 * (1 - s * 0.7));
        // green-yellow nectary groove running out of the throat
        if (s < 0.4 && aq < 0.16) c = U.mix(c, pal.throat, (1 - s / 0.4) * (1 - aq / 0.16) * 0.75);
        var b = 1 - 0.07 * (0.5 + 0.5 * Math.cos(q * Math.PI * 7 + p.wav)) * (1 - s * 0.5); // fine veins
        if (aq < 0.05) b *= 0.8;            // central crease
        else if (aq < 0.13) b *= 1.07;      // bright ridges either side
        if (aq > 0.9) c = U.mix(c, pal.rib, (aq - 0.9) / 0.1 * 0.5);   // pale rim
        else if (aq > 0.72) b *= 1 - (aq - 0.72) / 0.18 * 0.12;
        b *= (q > 0 ? 1.04 : 0.93) * p.light * (p.inner ? 1 : 0.9);
        b *= 1.06 * (0.975 + h * 0.05); // characters only cover part of a cell, so lift brightness
        return U.scale(c, b);
      }

      forBox(X0 - Rr * 1.1, Y0 - Rr * 1.1, X0 + Rr * 1.1, Y0 + Rr * 1.1, function (i, X, Y) {
        for (var n = 0; n < 6; n++) {
          var p = petals[n], hits = 0, best = null;
          for (var m = 0; m < 5; m++) {
            var res = petalTest(p, toLocal(X + subs[m][0] - X0, Y + subs[m][1] - Y0));
            if (res) { hits++; if (!best) best = res; }
          }
          if (!hits) continue;
          var cov = hits / 5, s = best.s, q = best.q, aq = Math.abs(q);
          var h = U.hash(i, n, f.seed), h2 = U.hash(i, n + 9, f.seed), h3 = U.hash(i, n + 17, f.seed);
          var c = petalColor(p, s, q, h), ch, a = 1;

          if (pal.spot && s > 0.1 && s < 0.5 && aq > 0.08 && aq < 0.7 && h3 < 0.07 * (1 - (s - 0.1) / 0.4)) {
            c = U.scale(pal.spot, 0.9 + h * 0.2); ch = h3 < 0.03 ? 'o' : '@';
          } else if (cov < 0.45) {
            ch = EDGE[(h2 * EDGE.length) | 0]; a = 0.35 + cov;
          } else if (aq < 0.05 && s > 0.2 && s < 0.85) {
            ch = U.dirChar(p.wdx, p.wdy);
          } else {
            ch = rampChar(0.5 + 0.6 * lum(c), h2, 0.08);
            if (cov < 1) a = 0.5 + 0.5 * cov;
          }
          add({
            i: i, z: zB + (p.inner ? 30 : 10) + n,
            t0: sch.bloom + p.order * stagger + Math.pow(s, 0.85) * grow + h * 0.12,
            dur: 0.55, ch: ch, col: U.hex(c), sc: U.hex(c, 48), a: a, kind: 'flower',
          });
        }

        // Throat: a soft green-yellow six-pointed star in the heart of the flower.
        var l = toLocal(X - X0, Y - Y0), rr = Math.hypot(l[0], l[1]) / Rr;
        var star = 0.16 * (0.72 + 0.28 * Math.cos(6 * (Math.atan2(l[1], l[0]) - f.rot * DEG)));
        if (rr < star) {
          var ht = U.hash(i, 31, f.seed), e = rr / star;
          var tc = U.scale(U.mix(U.mix([238, 244, 176], pal.throat, U.smooth(e * 1.4)), pal.deep, e * e * 0.35), 0.95 + ht * 0.08);
          add({
            i: i, z: zB + 60, t0: sch.bloom + 5 * stagger + grow * 0.55 + e * 0.4 + ht * 0.1,
            dur: 0.5, ch: rampChar(0.35 + 0.75 * lum(tc), ht, 0.08), col: U.hex(tc), sc: U.hex(tc, 48), kind: 'flower',
          });
        }

        // Closed bud at the top of the stem, swallowed by the opening petals.
        var bx = (X - X0) / (Rr * 0.11), by = (Y - (Y0 - Rr * 0.08)) / (Rr * 0.3);
        if (bx * bx + by * by <= 1) {
          var hb = U.hash(i, 41, f.seed), up = (1 - by) / 2;
          var bc = U.scale(U.mix(green.mid, pal.main, 0.25 + 0.55 * up), (bx > 0 ? 0.85 : 1.05) * (0.95 + hb * 0.1));
          add({
            i: i, z: zB + 5, t0: sch.bud + (1 - up) * 0.15 + up * 0.6, dur: 0.45, t1: sch.bloom + 3 * stagger + grow * 0.6,
            ch: rampChar(0.3 + 0.8 * lum(bc), hb), col: U.hex(bc), sc: U.hex(bc, 48), kind: 'flower',
          });
        }
      });

      // Small filled ellipse (anthers, stigma) in local flower coordinates.
      function blob(lx, ly, ang, a, b, z, t0, colors, chars) {
        var cw0 = toWorld(lx, ly), ca = Math.cos(ang), sa = Math.sin(ang), rad = Math.max(a, b) * 1.3;
        forBox(cw0[0] - rad, cw0[1] - rad, cw0[0] + rad, cw0[1] + rad, function (i, X, Y) {
          var lo = toLocal(X - X0, Y - Y0), ox = lo[0] - lx, oy = lo[1] - ly;
          var u = (ox * ca + oy * sa) / a, v = (-ox * sa + oy * ca) / b, d = u * u + v * v;
          if (d > 1) return;
          var hh = U.hash(i, 13, f.seed), col = d < 0.35 ? colors[2] : v < 0 ? colors[1] : colors[0];
          add({ i: i, z: z, t0: t0 + hh * 0.15, dur: 0.45, ch: chars[(hh * chars.length) | 0], col: col, sc: col, kind: 'flower' });
        });
      }

      // Stamens: six long pale filaments with rust anthers, and the pistil.
      var stT = sch.bloom + 5 * stagger + grow * 0.78;
      sch.anthers = stT + 0.6; // when the anthers pop in (a sound cue)
      for (k = 0; k < 7; k++) {
        var pistil = k === 6;
        var sa0 = pistil ? (f.rot + 110 + rnd() * 40) * DEG : (f.rot + 30 + k * 60 + (rnd() - 0.5) * 26) * DEG - Math.PI / 2;
        var len = Rr * (pistil ? 0.56 : 0.42 + rnd() * 0.14), bend = (rnd() - 0.5) * 0.45;
        var steps = Math.ceil(len / (Math.min(kx, ky) * 0.45)), prev = -1, last = toWorld(0, 0);
        var lx = 0, ly = 0;
        for (var jj = 1; jj <= steps; jj++) {
          var s2 = jj / steps;
          lx = Math.cos(sa0) * s2 * len - Math.sin(sa0) * bend * s2 * s2 * len;
          ly = Math.sin(sa0) * s2 * len + Math.cos(sa0) * bend * s2 * s2 * len;
          var wp = toWorld(lx, ly), ci = cellAt(wp[0], wp[1]);
          var ddx = wp[0] - last[0], ddy = wp[1] - last[1];
          last = wp;
          if (s2 > 0.93 || ci < 0 || ci === prev) continue;
          prev = ci;
          var fc = pistil ? U.mix([150, 190, 90], [196, 222, 128], s2) : U.mix([196, 214, 120], [240, 238, 200], s2);
          var fcol = U.hex(fc);
          add({ i: ci, z: zB + 70, t0: stT + s2 * 0.6 + k * 0.04, dur: 0.45, ch: U.dirChar(ddx, ddy), col: fcol, sc: fcol, a: 0.78, kind: 'flower' });
        }
        var tipAng = Math.atan2(ly, lx);
        if (pistil) {
          blob(lx, ly, tipAng, Rr * 0.05, Rr * 0.05, zB + 72, stT + 0.6, ['#7e9c3c', '#a6c456', '#c4dc74'], ['@', '#', '%']);
        } else {
          // anthers sit crosswise on the filament tip
          blob(lx, ly, tipAng + Math.PI / 2, Rr * 0.075, Rr * 0.032, zB + 71, stT + 0.6 + k * 0.04,
            ['#7c2416', '#b8482a', '#d8703e'], ['@', '0', '8', '%']);
        }
      }
      return opened;
    }

    /* ---------- schedule ---------- */
    var T0 = cfg.timing.cursorBlink + cfg.timing.cursorDrop;
    var ordered = D.flowers.slice().sort(function (a, b) { return a.order - b.order; });
    var firstBase = -1, lastBloom = 0;
    var sounds = []; // sound cues for js/sound.js, on the same timeline

    ordered.forEach(function (f, k) {
      var P = stemPath(f, k);
      if (k === 0) firstBase = cellAt(P[0][0], P[0][1]);
      var stemStart = k === 0 ? T0 : T0 + 4.1 + (k - 1) * 1.35 + (U.hash(k, 3, 9) - 0.5) * 0.4;
      var tmpLen = Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1]);
      var stemDur = k === 0 ? 2.6 : U.clamp(tmpLen * 3.0, 1.1, 2.3);
      rasterStem(P, stemStart, stemDur, 1 + k * 0.01);
      var bud = stemStart + stemDur * 0.85;
      var sch = { bud: bud, bloom: bud + (k === 0 ? 0.9 : 0.6) };
      lastBloom = Math.max(lastBloom, rasterFlower(f, sch));
      var back = f.z < 1;
      sounds.push({ type: 'stem', t: stemStart, dur: stemDur, u: f.u, k: k, back: back });
      sounds.push({ type: 'bloom', t: sch.bloom, u: f.u, k: k, back: back, hero: k === 0 });
      sounds.push({ type: 'sparkle', t: sch.anthers, u: f.u, k: k, back: back });
    });

    D.leaves.forEach(function (lf, k) {
      var t0 = T0 + 5.5 + (lf.at - 1) * 1.65;
      rasterLeaf(lf, t0, 1.5 + lf.len * 3, 3 + k * 0.01, green, leafShape);
      sounds.push({ type: 'leaf', t: t0 + U.hash(k, 5, 21) * 0.3, u: lf.u, k: k });
    });

    D.buds.forEach(function (bd, k) {
      var t0 = lastBloom - 2.2 + k * 0.8;
      var a = bd.ang * DEG, bx = bd.u * A, by = bd.v;
      var P = [[bx - Math.cos(a) * bd.stem, by - Math.sin(a) * bd.stem], null, null, [bx, by]];
      P[1] = [U.lerp(P[0][0], bx, 0.33), U.lerp(P[0][1], by, 0.33)];
      P[2] = [U.lerp(P[0][0], bx, 0.66), U.lerp(P[0][1], by, 0.66)];
      rasterStem(P, t0, 0.8, 0.5 + k * 0.01);
      var tone = { dark: U.rgb(bd.col[0]), mid: U.rgb(bd.col[1]), light: U.rgb(bd.col[2]), hi: U.rgb(bd.col[2]) };
      rasterLeaf(bd, t0 + 0.7, 1.0, 2.5 + k * 0.01, tone, budShape);
      sounds.push({ type: 'bud', t: t0 + 1.4, u: bd.u, k: k });
    });

    return { firstBase: firstBase, end: endT, sounds: sounds };
  };

  /* Sparse, dim specks in the background, like the reference photo. */
  B.addStars = function (R, scene, tStart, tEnd) {
    var G = R.G, U2 = B.util, n = G.cols * G.rows, stars = [];
    var chars = ['.', '.', '.', '·', '·', "'", '`', '*', '+'];
    var tones = ['#5a5a5a', '#707070', '#8c8c8c', '#a8a8a8', '#8a7f99', '#99908a'];
    // Keep roughly the same number of specks whatever the grid resolution.
    var density = 0.0065 * Math.min(1, 26000 / n);
    for (var i = 0; i < n; i++) {
      if (U2.hash(i, 101, 3) > density || scene.cells.has(i)) continue;
      var h = U2.hash(i, 7, 13), h2 = U2.hash(i, 8, 14);
      var L = scene.add({
        i: i, z: -1, t0: U2.lerp(tStart, tEnd, h), dur: 1.4,
        ch: chars[(h2 * chars.length) | 0], col: tones[(U2.hash(i, 9, 15) * tones.length) | 0],
        a: 0.35 + h2 * 0.4, kind: 'star',
      });
      stars.push(L);
    }
    return stars;
  };
})(window.Bloom);
