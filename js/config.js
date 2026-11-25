/* Global settings for the experience. Everything time-related is in seconds. */
window.Bloom = window.Bloom || {};

(function (B) {
  var params = new URLSearchParams(window.location.search);
  var num = function (key, fallback) {
    var v = parseFloat(params.get(key));
    return isFinite(v) ? v : fallback;
  };

  B.config = {
    // Debug helpers (no UI): ?speed=4 plays 4x faster, ?t=30 jumps to second 30.
    speed: Math.min(20, Math.max(0.1, num('speed', 1))),
    startAt: Math.max(0, num('t', 0)),
    // Skip the "Tap Anywhere" screen (?autoplay, or when jumping with ?t=).
    autoStart: params.has('autoplay') || num('t', 0) > 0,

    // Sound effects (synthesized, no files). ?mute starts silent; M toggles.
    sound: !params.has('mute'),
    volume: 0.9,
    // Once the message is complete, a music box plays the birthday tune.
    birthdayTune: true,

    // The message, one entry per line of big ASCII letters.
    lines: ['Happy', 'Birthday!'],
    // Optional little terminal line typed underneath at the very end ('' = none).
    promptLine: '',

    fontFamily: '"JetBrains Mono", "Cascadia Mono", Consolas, "SF Mono", Menlo, monospace',
    // Cursive face the big message is traced from, and the message color.
    titleFont: '"Pacifico", "Segoe Script", "Brush Script MT", cursive',
    titleWeight: 400,
    titleColor: '#ffffff',

    bouquetAspect: 0.7,   // width / height of the bouquet's reference box
    cellAspect: 0.6,      // character cell width / height (matches monospace glyphs)
    bouquetRows: 130,     // max vertical character resolution of the bouquet
    minCellPx: 8,         // smallest character cell height, in canvas pixels

    cursorColor: '#ece6d8',
    timing: {
      cursorBlink: 2.6,   // blinking cursor alone on screen
      cursorDrop: 0.7,    // cursor walks down to where the first stem starts
      hold: 5.5,          // finished bouquet stays on screen
    },
  };
})(window.Bloom);
