# for you

A small digital birthday card. It opens on a black screen that says
"Tap Anywhere"; a tap (or click, or Enter) starts it. A terminal cursor blinks, then
a bouquet of pink lilies grows one stem and one flower at a time, built from
thousands of colored characters. After the finished bouquet holds for a moment,
its characters lift off and reassemble into a large white cursive
**Happy Birthday!**, itself written in characters.

It all has sound:

- **Blooming:** each stem grows with a soft rustle, and each lily opens with a
  warm chord swell, rustling petals and a chime. A little sparkle plays as its
  stamens appear.
- **Transition:** the bouquet lifts off with a rising whoosh. Tiny glints play
  while characters are in the air. Each letter lands with a key click and a
  music-box note, so the words rise in pitch as they are typed.
- **Message:** a warm chord plays when the message is complete. A music box
  then plays the birthday tune, and the first three light sweeps across the
  letters get a soft shimmer before it all goes quiet.

The sounds are synthesized live with the Web Audio API (no audio files) and
panned to where things happen on screen. Press **M** to mute or unmute.

The animation runs for about 45 seconds; the tune finishes about 12 seconds later.

## Run it

No build step and no dependencies. Either:

- open `index.html` directly in a browser, or
- serve the folder locally: `python -m http.server 5173`, then visit http://localhost:5173

It's a static site, so you can host it anywhere (GitHub Pages, Netlify, Vercel...).
The two fonts (JetBrains Mono for the characters, Pacifico for the cursive
message) load from Google Fonts. Without a connection, it falls back to system fonts.

## Personalize

Edit `js/config.js`:

- `lines`: the big message, one entry per line (default `['Happy', 'Birthday!']`)
- `titleFont` / `titleColor`: the cursive face and color of the message
- `promptLine`: an optional small typed line under the message (empty by default)
- `timing.hold`: how long the finished bouquet stays on screen
- `sound` / `volume`: turn all sound off, or make it quieter or louder
- `birthdayTune`: set to `false` to skip the music-box tune after the message

Flower colors, positions, sizes and bloom order are in `js/bouquet-data.js`.
The bloom chimes, the chords and the tune are the `SONG`, `CHORDS` and `TUNE`
tables in `js/sound.js`.

## How it works

| File | Role |
| --- | --- |
| `js/bouquet-data.js` | The bouquet: each lily's palette, position, size, angle, depth and bloom order, plus leaves and buds |
| `js/bouquet.js` | Rasterizes each flower, stem and leaf into timed character "layers" (petals unfold from the center, then the throat, then stamens) |
| `js/scene.js` | Per-cell layer stacks; redraws only cells that change each frame |
| `js/glyphs.js` | Sprite atlas, so each colored character is a single `drawImage` |
| `js/text.js` | Turns the message into big ASCII letters with a gradient and drop shadow |
| `js/transition.js` | Particle flight from bouquet to letters; finished characters are cached offscreen |
| `js/sound.js` | Web Audio synth for every sound cue, scheduled from the same clock as the visuals |
| `js/main.js` | Layout, phase timeline, overlays (cursor, twinkles, shimmer), resize handling |

Everything is a pure function of one clock, so resizing mid-animation rebuilds
the scene at the same moment, and switching tabs pauses the clock.

Preview helpers (no visible UI): `?speed=4` plays faster, `?t=30` starts at second 30,
`?autoplay` skips the "Tap Anywhere" screen, `?mute` starts with sound off.
Browsers only allow audio after a tap or click, so with `?autoplay` the sound
begins at your first click. On iPhone the sound plays even when the silent
switch is on (iOS 17+), the same way video does.
