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

## The 1.3.0 launch video

`Launch` is "Every agent. One notch." in the explainer style (see [STYLE.md](STYLE.md), the style every Notchbee video uses):
36 s at 1920 x 1080 and 60 fps, with no cuts. The frame is the Mac's screen, with the notch hanging from the top centre and heavy
condensed headlines blurring in at the lower left. It is used as the site's hero.

```sh
npm run render:launch    # writes ../public/media/launch-1.3.0.mp4 and launch-1.3.0.jpg
```

| time | what happens |
| --- | --- |
| 0 – 8 s | the problem: agent windows pile up, "Now you're a full-time babysitter.", the tabs you check climb to 20, "Your focus? Gone." |
| 8 – 11 s | "What if they all came to the notch?", then "Meet Notchbee 1.3." as the notch opens its wings (the music drops) |
| 11 – 15 s | "Your terminal agents. Right in the notch." then "Approve them from the notch." with ⌘ ↵ |
| 15 – 21 s | MCP: `claude mcp add … notchbee mcp` in the terminal, the three tools as cards; `notch_status` puts progress in the notch, `notch_notify` sends a Mac notification, `notch_ask` asks and waits for 1 |
| 21 – 29 s | tags: a session tagged from its menu, "Grouped by what matters.", a tag chip filters the list, the group's menu resolves all of it |
| 29 – 31.5 s | "Every agent. One notch." with the feature pills |
| 32 – 36 s | the wordmark on the music's last hit, the bee, the tagline and where to get it |

- `src/explainer/ui.tsx` is the style as a template: the canvas and its light streaks, headlines, agent windows, speech bubbles,
  the counter, keycaps, pills, the notch mark and the bee. A new video in this style is a new script of beats that uses them.
- `src/explainer/Launch130.tsx` is the 1.3.0 script: every beat is in `B`, every line in `HEADLINES`, every sound in `SFX`.
- Headlines use Archivo's variable font (`public/fonts/archivo-variable.woff2`, SIL Open Font License) at a narrow width.
- The notch's UI (wings, approval and question cards, session rows, tag chips, terminal) comes from `src/launch/kit.tsx`, drawn from
  the app's own tokens.
- `scripts/sfx.mjs` synthesises every interface sound (ticks, the click, whooshes, chimes, the swell), so nothing needs a licence.
- **Music:** `scripts/music.mjs` composes the track note by note (120 BPM, Dm – Bb – F – C) and the render mixes it under the
  sounds. Its sections follow the video: a sparse intro, the build at 4 s, a snare roll and riser from 8 s, the drop at 10 s as
  the notch opens, the groove under the features, and a last hit and the home chord on the end card at 32 s. To use another track,
  put it at `public/launch/music.mp3` and render with `KEEP_MUSIC=1`.
- The earlier 3D laptop cut is still there as `Launch3D` (`src/launch/`). `LAUNCH_3D=1 npm run render:launch` renders it instead,
  and `REUSE_SCREENS=1` skips re-rendering its laptop screen.
- When the project sits in `~/Desktop`, macOS stops Chrome's GPU process from reading it, so the script runs the headless browser
  from a copy in `~/Library/Caches/notchbee-film/`.
