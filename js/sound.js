/*
 * Sound for the blooming, synthesized live with the Web Audio API (no audio files).
 *
 * The bouquet emits a timeline of events: a stem growing, a lily opening, its
 * anthers appearing, a leaf unfurling, a side bud. Each event becomes a small
 * voice:
 *   stem    soft rising rustle of filtered noise
 *   bloom   warm chord swell + six petal rustles + a glockenspiel-like chime
 *   sparkle three quick high notes when the stamens appear
 *   leaf    a short rustle
 *   bud     one tiny high chime
 * Everything sits in D major pentatonic, so overlapping flowers never clash,
 * and each voice is panned to where its flower is in the bouquet.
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

    function rustle(b, when, dur, f0, f1, amp, q) {
      var n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
      n.buffer = noise;
      n.loop = true;
      bp.type = 'bandpass';
      bp.Q.value = q;
      bp.frequency.setValueAtTime(f0, when);
      bp.frequency.exponentialRampToValueAtTime(f1, when + dur);
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime(amp, when + dur * 0.4);
      g.gain.linearRampToValueAtTime(0, when + dur);
      n.connect(bp);
      bp.connect(g);
      g.connect(b);
      run(n, b, when, when + dur + 0.05, Math.random() * 1.5);
    }

    // `sp` is the playback speed, so stretched sounds follow ?speed= previews.
    function play(e, when, sp) {
      var pan = (e.u - 0.5) * 1.3, lvl = e.back ? 0.6 : e.hero ? 1.15 : 1, send = e.back ? 0.9 : 0.55;
      var song = SONG[e.k % SONG.length], chord = CHORDS[song[0]], b;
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

  B.sound = {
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
      return { context: ac ? ac.state : 'none', muted: muted, events: events.length, next: next, played: played };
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
