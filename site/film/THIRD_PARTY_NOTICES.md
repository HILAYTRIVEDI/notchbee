# Third-party notices for the film tooling

This folder is build tooling for the site's film. None of it ships in the app, and nothing here is downloaded as an asset.

- **3D model**: none. The laptop is generated procedurally in `src/three/MacBook.tsx`. No downloaded or traced model, and no logo.
- **Remotion** (`remotion`, `@remotion/*`): [Remotion License](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md).
  Free for individuals and small companies; for-profit companies above the size limit need a company licence.
- **three.js**, **@react-three/fiber**, **@react-three/postprocessing**: MIT. The studio lighting uses three.js's
  `RoomEnvironment` (MIT), generated at run time.
- **Bricolage Grotesque** (Mathieu Triay) and **Geist** (Vercel): SIL Open Font License 1.1, loaded at render time through
  `@remotion/google-fonts` for the end card.
- **Archivo** (Omnibus-Type): SIL Open Font License 1.1. Its variable font ships as `public/fonts/archivo-variable.woff2` for
  the launch video's headlines.
- **Wallpaper**: the macOS Tahoe wallpaper appears in the recordings as it does on any Mac (it is Apple's artwork on the
  recorded desktop, not part of this repository's own work); `footage/desktop.png` is a frame of those recordings.
