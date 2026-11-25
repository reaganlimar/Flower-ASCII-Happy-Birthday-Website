/*
 * Sound, synthesized live with the Web Audio API (no audio files).
 *
 * The bouquet and the transition emit a timeline of events; each becomes a
 * small voice:
 *   stem     soft rising rustle of filtered noise
 *   bloom    warm chord swell + six petal rustles + a glockenspiel-like chime
 *   sparkle  three quick high notes when the stamens appear
 *   leaf     a short rustle
 *   bud      one tiny high chime
 *   lift     a rising whoosh and swell as the bouquet loosens and takes off
 *   fall     a falling whoosh for the characters drifting away
 *   grain    tiny high glints while characters are in the air
 *   letter   a key click + music-box note as each letter lands (rising runs)
 *   message  a warm chord when the message is complete
 *   note     the music-box birthday tune that follows
 *   shimmer  a soft glassy sweep with the light that crosses the letters
 * The blooming sits in D major pentatonic, so overlapping flowers never clash,
 * and each voice is panned to where it happens on screen.
 *
 * Voices are scheduled slightly ahead on the audio clock, following the same
 * timeline clock as the visuals, so they stay in sync (and pause with them).
 */
window.Bloom = window.Bloom || {};

(function (B) {
  var cfg = B.config;
  var AC = window.AudioContext || window.webkitAudioContext;
  var LOOKAHEAD = 0.25; // seconds of timeline scheduled ahead of the visuals

  // One entry per lily, in bloom order: [chord, chime note (MIDI)].
  var SONG = [
    ['D', 81], ['D', 86], ['Bm', 83], ['G', 86], ['A', 88],
    ['D', 81], ['Bm', 90], ['G', 86], ['A', 88], ['Bm', 83],
    ['G', 81], ['D', 78], ['G', 83], ['A', 81], ['D', 86],
  ];
  var CHORDS = {
    D:  { bass: [50, 57, 62], spark: [86, 90, 93] },
    Bm: { bass: [47, 54, 59], spark: [83, 86, 90] },
    G:  { bass: [43, 50, 55], spark: [83, 86, 88] },
    A:  { bass: [45, 52, 57], spark: [88, 93, 95] },
  };
  var BUD_NOTES = [93, 98, 90];
  var PENTA = [74, 76, 78, 81, 83, 86, 88, 90, 93, 95, 98, 100]; // D5..E7
  var GRAIN_NOTES = [93, 95, 98, 100, 102, 105];                 // A6..A7
  var SHIMMER_NOTES = [86, 90, 93, 95, 98, 95, 93, 90, 86];

  // The birthday tune (a public-domain melody) in D for music box:
  // [MIDI note, beat]. Bass dyads land on the downbeats.
  var TUNE = [
    [81, 0], [81, 0.75], [83, 1], [81, 2], [86, 3], [85, 4],
    [81, 6], [81, 6.75], [83, 7], [81, 8], [88, 9], [86, 10],
    [81, 12], [81, 12.75], [93, 13], [90, 14], [86, 15], [85, 16], [83, 17],
    [91, 18], [91, 18.75], [90, 19], [86, 20], [88, 21], [86, 22],
  ];
  var TUNE_BASS = [[1, [62, 69]], [4, [57, 64]], [7, [57, 64]], [10, [62, 69]], [13, [62, 69]],
    [16, [55, 62]], [19, [62, 69]], [21, [57, 64]], [22, [50, 62]]];
  var TUNE_BEAT = 0.46, TUNE_LEN = 25;
  // Beat -> seconds: a held note before the last line, then a gentle slowdown.
  function tuneTime(b) {
    var x = b + (b > 17.5 ? 0.7 : 0), slow = Math.max(0, b - 18);
    return (x + 0.35 * slow * slow / 14) * TUNE_BEAT;
  }
  // Glockenspiel-like partials: [frequency ratio, level, decay share].
  var PARTIALS = [[1, 1, 1], [1.0035, 0.35, 0.9], [2.76, 0.28, 0.36], [5.40, 0.09, 0.18], [8.93, 0.035, 0.09]];

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function noiseBuffer(ac, secs) {
    var n = Math.floor(ac.sampleRate * secs), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Synthetic room: stereo noise that darkens and fades out.
  function impulse(ac, secs, power) {
    var rate = ac.sampleRate, n = Math.floor(rate * secs), buf = ac.createBuffer(2, n, rate), fade = rate * 0.01;
    for (var c = 0; c < 2; c++) {
      var d = buf.getChannelData(c), lp = 0;
      for (var i = 0; i < n; i++) {
        var x = i / n;
        lp += (Math.random() * 2 - 1 - lp) * (0.6 - 0.45 * x);
        d[i] = lp * Math.pow(1 - x, power) * (i < fade ? i / fade : 1);
      }
    }
    return buf;
  }

  /* The synth, on any realtime or offline audio context. */
  function Engine(ac) {
    var out = ac.createGain();
    var comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.3;
    var dry = ac.createGain();
    var verb = ac.createConvolver();
    verb.buffer = impulse(ac, 3.4, 2.6);
    var wet = ac.createGain();
    wet.gain.value = 0.8;
    dry.connect(comp);
    verb.connect(wet);
    wet.connect(comp);
    comp.connect(out);
    out.connect(ac.destination);
    var noise = noiseBuffer(ac, 2);

    // A voice's output: panned, with a send into the room.
    function bus(pan, send) {
      var g = ac.createGain(), node = g;
      if (ac.createStereoPanner) {
        var p = ac.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        g.connect(p);
        node = p;
      }
      node.connect(dry);
      var s = ac.createGain();
      s.gain.value = send;
      node.connect(s);
      s.connect(verb);
      g._n = 0;
      g._pan = node === g ? null : node.pan;
      return g;
    }

    // Start a source and release its voice once every source on it has ended.
    function run(node, b, when, stop, offset) {
      node.start(when, offset || 0);
      node.stop(stop);
      b._n++;
      node.onended = function () { if (--b._n === 0) b.disconnect(); };
    }

    function bell(b, when, f, amp, decay) {
      for (var j = 0; j < PARTIALS.length; j++) {
        var P = PARTIALS[j], fr = f * P[0], d = decay * P[2];
        if (fr > 14000) continue;
        var o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = fr;
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(amp * P[1], when + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, when + d);
        o.connect(g);
        g.connect(b);
        run(o, b, when, when + d + 0.05);
      }
    }

    function swell(b, when, notes, amp, att, rel) {
      var lp = ac.createBiquadFilter(), g = ac.createGain(), end = when + att + rel;
      lp.type = 'lowpass';
      lp.Q.value = 0.3;
      lp.frequency.setValueAtTime(300, when);
      lp.frequency.linearRampToValueAtTime(1400, when + att);
      lp.frequency.linearRampToValueAtTime(350, end);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(amp, when + att);
      g.gain.setTargetAtTime(0, when + att, rel / 5);
      lp.connect(g);
      g.connect(b);
      for (var j = 0; j < notes.length; j++) {
        for (var side = -1; side <= 1; side += 2) {
          var o = ac.createOscillator(), og = ac.createGain();
          o.type = 'triangle';
          o.frequency.value = mtof(notes[j]);
          o.detune.value = side * 5;
          og.gain.value = j === 0 ? 0.5 : 0.35;
          o.connect(og);
          og.connect(lp);
          run(o, b, when, end + 0.05);
        }
      }
    }

    // Swept band of noise; `peak` = where in the sound it is loudest (0..1).
    function rustle(b, when, dur, f0, f1, amp, q, peak) {
      var n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
      n.buffer = noise;
      n.loop = true;
      bp.type = 'bandpass';
      bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, when);
      bp.frequency.exponentialRampToValueAtTime(f1, when + dur);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(amp, when + dur * (peak || 0.4));
      g.gain.linearRampToValueAtTime(0, when + dur);
      n.connect(bp);
      bp.connect(g);
      g.connect(b);
      run(n, b, when, when + dur + 0.05, Math.random() * 1.5);
    }

    // A soft key press: a few milliseconds of bright noise.
    function click(b, when, amp) {
      var n = ac.createBufferSource(), hp = ac.createBiquadFilter(), g = ac.createGain();
      n.buffer = noise;
      hp.type = 'highpass';
      hp.frequency.value = 2400;
      g.gain.setValueAtTime(amp, when);
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
      n.connect(hp);
      hp.connect(g);
      g.connect(b);
      run(n, b, when, when + 0.05, Math.random() * 1.5);
    }

    // `sp` is the playback speed, so stretched sounds follow ?speed= previews.
    function play(e, when, sp) {
      var pan = e.u == null ? 0 : (e.u - 0.5) * 1.3, lvl = e.back ? 0.6 : e.hero ? 1.15 : 1, send = e.back ? 0.9 : 0.55;
      var song = SONG[(e.k || 0) % SONG.length], chord = CHORDS[song[0]], b;
      if (e.type === 'stem') {
        rustle(bus(pan, send), when, Math.max(0.4, e.dur / sp), 260, 1300, 0.075 * lvl, 0.7);
      } else if (e.type === 'bloom') {
        b = bus(pan, send);
        swell(b, when, chord.bass, 0.06 * lvl, (e.hero ? 1.6 : 1.1) / sp, e.hero ? 4 : 3);
        for (var j = 0; j < 6; j++) {
          rustle(b, when + (j * 0.2 + Math.random() * 0.05) / sp, 0.75, 900 + j * 250, 2200 + j * 350, 0.022 * lvl, 1.1);
        }
        bell(b, when + 0.15 / sp, mtof(song[1]), 0.2 * lvl, e.hero ? 4.2 : 3.2);
        if (e.hero) bell(b, when + 0.15 / sp, mtof(song[1] - 12), 0.08, 3.5);
      } else if (e.type === 'sparkle') {
        for (var k = 0; k < chord.spark.length; k++) {
          bell(bus(pan + (k - 1) * 0.25, send + 0.2), when + k * 0.085 / sp, mtof(chord.spark[k]), 0.06 * lvl, 1.2);
        }
      } else if (e.type === 'leaf') {
        b = bus(pan, send);
        rustle(b, when, 1.0, 700, 1800, 0.026, 1.3);
        rustle(b, when + 0.35 / sp, 0.8, 1100, 2400, 0.018, 1.6);
      } else if (e.type === 'bud') {
        bell(bus(pan, send + 0.2), when, mtof(BUD_NOTES[e.k % BUD_NOTES.length]), 0.05, 0.9);

      /* ---- transition ---- */
      } else if (e.type === 'lift') {
        rustle(bus(-0.55, 0.8), when, 3.2 / sp, 280, 5200, 0.05, 0.9, 0.75);
        rustle(bus(0.55, 0.8), when + 0.08 / sp, 3.2 / sp, 300, 5600, 0.05, 0.9, 0.75);
        swell(bus(0, 0.7), when, [50, 57, 62, 66], 0.045, 2.4 / sp, 3.2);
      } else if (e.type === 'fall') {
        rustle(bus(-0.4, 0.7), when, e.dur / sp, 3200, 320, 0.03, 0.8, 0.3);
        rustle(bus(0.4, 0.7), when + 0.15 / sp, e.dur / sp, 2800, 300, 0.03, 0.8, 0.3);
      } else if (e.type === 'grain') {
        bell(bus(pan * 1.2, 0.9), when, mtof(e.m), 0.028 * e.g, 0.35);
      } else if (e.type === 'letter') {
        b = bus(pan, 0.6);
        click(b, when, 0.05);
        bell(b, when, mtof(e.m), 0.085, 1.4);
      } else if (e.type === 'message') {
        swell(bus(0, 0.7), when, [50, 57, 62, 66, 69], 0.06, 0.6 / sp, 5.5);
        var ARP = [74, 78, 81, 86, 90, 93];
        for (var q = 0; q < ARP.length; q++) {
          bell(bus((q / (ARP.length - 1) - 0.5) * 0.9, 0.7), when + q * 0.06 / sp, mtof(ARP[q]), 0.11 - q * 0.008, 3.2);
        }
      } else if (e.type === 'note') {
        b = bus(e.bass ? 0 : 0.1, 0.5);
        for (var n = 0; n < e.ms.length; n++) bell(b, when, mtof(e.ms[n]), e.g, e.d);
      } else if (e.type === 'shimmer') {
        var len = e.dur / sp;
        for (var s = 0; s < SHIMMER_NOTES.length; s++) {
          var f = s / (SHIMMER_NOTES.length - 1);
          bell(bus(-0.8 + 1.6 * f, 0.9), when + f * len * 0.8, mtof(SHIMMER_NOTES[s]), 0.03 * e.g, 0.9);
        }
        b = bus(-0.8, 0.9);
        if (b._pan) { b._pan.setValueAtTime(-0.8, when); b._pan.linearRampToValueAtTime(0.8, when + len); }
        rustle(b, when, len, 4000, 7000, 0.012 * e.g, 1.2, 0.5);
      }
    }

    return { out: out, play: play };
  }

  /* ---------- playback, driven by the timeline clock ---------- */
  var ac = null, eng = null, muted = !cfg.sound;
  var events = [], next = 0, done = -Infinity, lastT = null, played = 0;

  function firstAfter(t) {
    var i = 0;
    while (i < events.length && events[i].t <= t) i++;
    return i;
  }

  // Browsers only allow audio to start inside a user gesture, so every
  // tap/click/key calls this; it creates the context once and resumes it.
  function unlock() {
    if (!AC || (ac && ac.state === 'running')) return;
    try {
      if (!ac) {
        // iOS: play through the ring/silent switch, like video does.
        if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (err) {} }
        ac = new AC();
        eng = Engine(ac);
        eng.out.gain.value = muted ? 0 : cfg.volume;
        // Older iOS only fully unlocks output after a buffer plays in the gesture.
        var s = ac.createBufferSource();
        s.buffer = ac.createBuffer(1, 1, 22050);
        s.connect(ac.destination);
        s.start(0);
      }
      if (ac.state !== 'running' && ac.resume) ac.resume();
    } catch (err) {
      ac = null;
      eng = null;
    }
  }
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (type) {
    window.addEventListener(type, unlock, true);
  });

  // The clock pauses while the tab is hidden; pause the audio clock with it.
  document.addEventListener('visibilitychange', function () {
    if (!ac) return;
    if (document.hidden) { if (ac.suspend) ac.suspend(); }
    else if (ac.resume) ac.resume();
  });

  function setMuted(m) {
    muted = m;
    if (eng) eng.out.gain.setTargetAtTime(m ? 0 : cfg.volume, ac.currentTime, 0.08);
  }
  window.addEventListener('keydown', function (e) {
    if (e.key === 'm' || e.key === 'M') setMuted(!muted);
  });

  /* ---------- transition + message cues ---------- */
  // `c` is the transition's timing summary; `sweep` = { start, per, dur } of the
  // light sweeps over the finished message.
  function messageCues(c, sweep) {
    var ev = [], rnd = B.util.rng(4242), T0 = c.T0;
    ev.push({ type: 'lift', t: T0 });
    ev.push({ type: 'fall', t: T0 + 0.5, dur: Math.max(1, c.fallEnd - T0 - 0.5) });

    // Glints while characters are in the air, denser when more are flying.
    var peak = Math.max.apply(null, c.flying.concat([1]));
    for (var b = 0; b < c.flying.length; b++) {
      var n = Math.round(3.2 * c.flying[b] / peak);
      for (var j = 0; j < n; j++) {
        ev.push({ type: 'grain', t: T0 + (b + rnd()) * c.step, u: rnd(), g: 0.6 + 0.4 * rnd(),
          m: GRAIN_NOTES[(rnd() * GRAIN_NOTES.length) | 0] });
      }
    }

    // Letters: a rising music-box run per line as the words are "typed".
    var last = T0, inLine = {};
    c.letters.forEach(function (L) {
      var k = inLine[L.line] = (inLine[L.line] || 0) + 1;
      var m = PENTA[Math.min(PENTA.length - 1, (L.line === 0 ? 4 : 1) + k)];
      ev.push({ type: 'letter', t: L.t, u: L.x, m: m });
      if (L.t > last) last = L.t;
    });

    var done = last + 0.35, quietFrom = done + 2;
    ev.push({ type: 'message', t: done });

    if (cfg.birthdayTune) {
      var t0 = done + 1.5;
      TUNE.forEach(function (nt, q) {
        var lastNote = q === TUNE.length - 1;
        ev.push({ type: 'note', t: t0 + tuneTime(nt[1]), ms: [nt[0]], g: 0.15, d: lastNote ? 4.5 : 2.4 });
      });
      TUNE_BASS.forEach(function (bs) {
        ev.push({ type: 'note', bass: true, t: t0 + tuneTime(bs[0]), ms: bs[1], g: 0.055, d: bs[0] === 22 ? 4.5 : 2 });
      });
      quietFrom = t0 + tuneTime(TUNE_LEN);
    }

    // The first three light sweeps once everything else has gone quiet.
    var gains = [1, 0.7, 0.45], used = 0;
    for (var s = 0; used < gains.length && s < 40; s++) {
      var ts = sweep.start + s * sweep.per;
      if (ts >= quietFrom) ev.push({ type: 'shimmer', t: ts, dur: sweep.dur, g: gains[used++] });
    }
    return ev;
  }

  B.sound = {
    messageCues: messageCues,

    // Called after every (re)build; the timeline is the same at every screen size.
    setEvents: function (list) {
      events = list.slice().sort(function (a, b) { return a.t - b.t; });
      next = firstAfter(done);
    },

    // Called every frame with the timeline clock.
    update: function (t) {
      // A jump (seek, first frame) skips the sounds in between instead of bursting them.
      if (lastT === null || t < lastT - 1e-3 || t - lastT > 0.6) { done = t; next = firstAfter(t); }
      lastT = t;
      var horizon = t + LOOKAHEAD * cfg.speed, live = !!eng && ac.state === 'running' && !muted;
      while (next < events.length && events[next].t <= horizon) {
        var e = events[next++];
        if (live && e.t > t - 0.15) {
          eng.play(e, ac.currentTime + Math.max(0, (e.t - t) / cfg.speed), cfg.speed);
          played++;
        }
      }
      done = Math.max(done, horizon);
    },

    setMuted: setMuted,

    // Testing hooks (no UI).
    state: function () {
      var types = {};
      events.forEach(function (e) {
        var s = types[e.type] || (types[e.type] = [0, e.t, e.t]);
        s[0]++; s[2] = e.t;
      });
      return { context: ac ? ac.state : 'none', muted: muted, events: events.length, next: next, played: played, types: types };
    },
    // Render the whole timeline offline (for checking levels): resolves to an AudioBuffer.
    render: function (secs, rate) {
      rate = rate || 44100;
      var oac = new OfflineAudioContext(2, Math.ceil(secs * rate), rate), e2 = Engine(oac);
      e2.out.gain.value = cfg.volume;
      events.forEach(function (e) { if (e.t < secs) e2.play(e, Math.max(0, e.t), 1); });
      return oac.startRendering();
    },
  };
})(window.Bloom);
