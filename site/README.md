# Notchbee site

The landing page: Next.js (App Router), Tailwind CSS, shadcn/ui and Motion.

```sh
npm install
npm run dev     # http://localhost:3000
npm run build
```

- `src/components/site/notch-demo.tsx` is the interactive hero: a working miniature of the notch at the app's real
  point sizes (hover, start a session, approve, finish, view, commit and push).
- `src/components/site/notch-nav.tsx` is the frosted-glass, notch-shaped navigation with the activity glow.
- `src/components/site/features.tsx` lists the thirteen features; `notch-video.tsx` plays each recording with the
  hardware notch drawn back in and zooms in on the part that matters. Attachments, notifications and usage show a
  still (`*-still.jpg`) until `attachments.mp4`, `notification.mp4` or `usage.mp4` and their `.jpg` posters are in
  `public/media/`; the page checks for them at build time.
- `public/media/` holds the recordings (H.264 MP4 and a poster frame each) and the wallpaper crop the demo sits on.
  They were captured from the app's Fake backend over the macOS Tahoe Light wallpaper, so they contain no real
  projects.
- The hero film is `public/media/film.mp4` + `film.jpg` when both exist, otherwise `launch.mp4` + `launch.jpg`.
- `public/og.png` is the social preview. Regenerate it with `scripts/og/make-og.sh` (headless Chrome renders
  `scripts/og/og.html`).
- The release version, release notes link and production URL live in `src/components/site/site-links.ts`, next to the
  GitHub link. The Download buttons are placeholders marked
  "Soon" until a signed build is published.
