# Notchbee video style

Every Notchbee video — launches, feature promos, social cuts — uses this style. The pieces are in `src/explainer/ui.tsx`, and
`src/explainer/Launch130.tsx` (the 1.3.0 launch) is the worked example. A new video is a new script of beats next to it.

## Frame

- 1920 x 1080, 60 fps. One continuous shot: no cuts. Things arrive and leave with a blur, a short slide and a fade.
- The frame is the Mac's screen. The black notch hangs from the top centre in every shot and is where the product happens: it
  grows wings, drops cards and opens panels.
- Canvas: soft lavender (`CANVAS`, `#e9ecf6`) with long translucent blue streaks raking across the right side, drifting slowly.

## Type and copy

- Headlines: Archivo at weight 800 and 74% width, 104 px, tight leading, near-black (`INK`). Set low on the left
  (118 px in, 118 px up). One accent phrase per headline in blue (`BLUE`).
- Lines arrive one at a time with a blur-in; the whole headline blurs out before the next. At most three lines, and short ones:
  the copy is read in under two seconds.
- Voice: second person, plain and concrete. Problem lines are a little wry ("Now you're a full-time babysitter."), feature lines
  say what happens ("Drops down when it needs you."). End on "Every agent. One notch." or a line like it.
- UI text is Geist; code and commands are Geist Mono.

## Structure (about 30–40 s)

1. **Problem** (≈ 8 s): agent windows pile up, a counter climbs, speech bubbles pop. Ends on a short gut punch.
2. **Turn** (≈ 3 s): a question ("What if they all came to the notch?"), then "Meet Notchbee" as the notch opens.
3. **Features** (one beat each, ≈ 2 s; a headline feature gets several beats): one headline + one UI state per beat. Show the
   real interaction — the card that drops, the key that's pressed (⌘ ↵ keycaps), the command that's typed.
4. **Breadth** (≈ 2 s): white feature pills pop in around the headline.
5. **Brand** (≈ 4 s): notch mark + "Notchbee" wordmark, the bee flying in on a dotted trail, "Your coding agents, living in the
   notch.", pills for Free & open source · macOS version · the site, the URL pill in black.

## UI

- The notch's UI is redrawn from the app's own tokens (`src/launch/kit.tsx`): dark cards, amber for "needs you", green for done,
  cyan for running, tag colours from the app.
- Window mock-ups are generic (traffic lights, a title, a task chip, grey lines, a status). Agent and vendor names appear as text
  only: no vendor logos or brand artwork.
- Data is synthetic: projects like acme-api, plantly, infra.

## Sound

- Music is composed in code (`scripts/music.mjs`), so there is nothing to license. 120 BPM; sections follow the beats: sparse
  under the problem, a build, a riser and a breath before the reveal, the drop as the notch opens, the groove under the features,
  a final hit and the home chord on the wordmark. Aim for about -14 to -16 LUFS in the final mix.
- Interface sounds (`scripts/sfx.mjs`): pops for things arriving, a click for presses, a chime for success, a whoosh for exits.
  Don't double the music's risers and impacts.

## Making a new one

1. Copy `Launch130.tsx` to a new file, rewrite `B` (beats), `HEADLINES` and the scenes, register it in `src/Root.tsx`.
2. Adjust the section times in `scripts/music.mjs` (or give it its own copy) so the drop and the end hit land on the reveal and
   the wordmark.
3. Check stills across the timeline (`npx remotion still … --frame=N`) and a contact sheet of the render before publishing.
