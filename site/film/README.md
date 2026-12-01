# Notchbee film

A 30 second, 1920 x 1080, 30 fps product film: a 3D laptop whose camera moves around the notch while it works.
Built with [Remotion](https://www.remotion.dev) and React Three Fiber (`@remotion/three`). It is separate from the site:
Remotion is not a dependency of `site/`.

```sh
npm install
npm run render      # writes ../public/media/film.mp4 and film.jpg
npm run studio      # preview and scrub in Remotion Studio
```

`npm run render` builds the screen texture if it is missing, renders the frames, then re-encodes to about 8 MB (a two-pass
x264 encode at 2 Mbit/s; set `FILM_KBPS` to change the target). Rendering needs `ffmpeg` (Homebrew's is found
automatically) and network access the first time, because the end card loads Bricolage Grotesque and Geist from Google
Fonts, the same fonts as the site.

## What is in it

| time | camera | on the display |
| --- | --- | --- |
| 0 – 5 s | slow push-in from the front | the glow while a session runs |
| 5 – 10 s | low angle, looking up at the notch | "Claude needs approval", then the hover list |
| 10 – 15 s | three-quarter orbit | the approval card |
| 15 – 19 s | macro pass along the notch edge | the glow, up close, then the green done card |
| 19 – 25 s | settles on the panel | 1.1.0: attachments in the composer, then usage pills and their details |
| 25 – 30 s | pull back to the whole laptop | the end card: "Notchbee 1.1.0", "Free and open source for macOS" |

The display shows the real recordings (`footage/`, captured from the app's Fake backend over the Tahoe wallpaper), not
mock-ups. The hardware notch is not captured by macOS, so the 3D model draws it in, as the site does.

## Layout

- `src/three/MacBook.tsx`: the laptop, modelled in code (aluminium body, black glass and bezel, a 179 x 32 pt notch at
  the correct proportion, keyboard, trackpad, speaker grilles). No Apple logo or artwork, and no downloaded models.
- `src/three/cameraPath.ts`: the camera moves, as keyframes around the notch. Edit these to retime or reframe a shot.
- `src/three/Studio.tsx`: soft studio light, a soft shadow and the site's canvas colour as the backdrop.
- `src/Scene.tsx`: camera rig and a bokeh depth-of-field pass focused on the point the camera looks at.
- `src/Film.tsx`: puts each frame of `public/screen.mp4` on the display, and the end card and audio on top.
- `scripts/screen.mjs`: builds `public/screen.mp4` (not committed) from `footage/` at the film's times.
- `scripts/desktop.sh`: rebuilds `footage/desktop.png` and `footage/feather.png`, the wallpaper below the recordings.
- `scripts/footage.sh`, `../public/media/` clips: see `../RECORDINGS.md` for how the recordings were made.
- `scripts/stills.sh 60 480 …` renders single frames to `out/`, and `scripts/sheet.sh` tiles them into a contact sheet.

To change which recording plays when, edit `timeline` in `scripts/screen.mjs` and run `node scripts/screen.mjs`.

## Adding music

Put the track at **`public/music.mp3`** and run `npm run render`. That is the whole change: the render script notices the
file, mixes it in with a short fade in and out, and keeps the audio in `film.mp4` (AAC, 160 kbit/s). Without the file the film
renders silent. `public/music.mp3` is git-ignored; commit it yourself if you want it in the repository. Check the track's
licence before publishing.

## Licence notes

Remotion is source-available, not MIT: it is free for individuals and small companies, and larger for-profit companies need
a [company licence](https://www.remotion.dev/docs/license). See `THIRD_PARTY_NOTICES.md`.
