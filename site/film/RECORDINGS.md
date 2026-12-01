# Recordings

How the clips in `site/public/media/` (and the film's screen footage) were captured, so they can be redone.

## Capture setup

- Build the **Debug** configuration. The Fake backend (and every `--demo-*` flag) is compiled out of Release builds.
  `xcodebuild -project Notchpilot/Notchpilot.xcodeproj -scheme Notchpilot -configuration Debug -derivedDataPath ~/Library/Developer/Xcode/DerivedData/Notchbee build`
- Launch it with defaults overridden on the command line, so no preferences are written:
  `open -n Notchbee.app --args -backendMode Fake -notchAppearance Black -demoHostName "This Mac" --poll-pointer <demo flag>`
  - `-notchAppearance Black` matches the site (the site draws the black notch back in; the default is Glass).
  - `--poll-pointer` and `-demoHostName` are Debug-only recording aids: scripted mouse movement does not reach the
    app's event monitors, and the workspace menu shows the computer name.
- Demo flags used: `--demo-state Running|"Needs Input"|"Needs Approval"|Done`, `--demo-question`, `--demo-sessions`,
  `--demo-rich`, `--demo-attachments`. Mouse moves and clicks were scripted with CGEvent.
- The display was a 1470 x 956 pt built-in display (2x). Its hardware notch is **179 x 32 pt**, centred at x = 735 pt, and
  `screencapture`/AVFoundation do not capture it, so the notch region shows wallpaper. The site draws it back in.
- A borderless full-screen window showing the Tahoe wallpaper (`site/public/media/tahoe-top.jpg`, extended downwards by
  mirroring) sat at the status-bar window level, just under the notch panel, so the menu bar, Dock and other apps stay out
  of the frame.
- Recorded with ffmpeg (avfoundation, 60 fps, cursor hidden), cropped to the top 680 pt at full width, then cut by
  `scripts/clips.sh`.

## Crop regions

Same layout as the previous clips (the notch sits at the same place inside each crop), measured on this display.
`left` is from the left edge of the screen; every region starts at the top of the screen.

| clip | left (pt) | width (pt) | height (pt) |
| --- | --- | --- | --- |
| glow, done | 435 | 600 | 130 / 140 |
| hover | 435 | 600 | 260 |
| attention | 425 | 620 | 150 |
| new-session | 425 | 620 | 330 |
| usage | 425 | 620 | 380 |
| sessions | 425 | 620 | 560 |
| approval | 425 | 620 | 600 |
| question, thread, workspace, attachments | 425 | 620 | 680 |

The notch in these clips is **179 x 32 pt** with its left edge at x = 645.5 pt (the earlier clips used 208 x 37.5 pt, left
edge 751 pt, from a different display). In `features.tsx` the `notch()` helper therefore becomes:

```ts
const notch = (regionLeft: number, regionWidth: number, regionHeight: number): NotchBox => ({
  left: (645.5 - regionLeft) / regionWidth,
  width: 179 / regionWidth,
  height: 32 / regionHeight,
});
```

with the `notch(545, 620, …)` calls changed to `notch(425, 620, …)` and `notch(555, 600, …)` to `notch(435, 600, …)`.

## notification (fallback)

`notification.mp4` / `.jpg` is **Settings → Notifications**, not a banner. macOS has notification permission for Notchbee
set to denied on the capture Mac, so no banner is delivered (and Send Test would only report "Allow notifications…").
It is a crop of the Settings window, not the top of the screen: 920 x 652 pt, 5 s, static. It is 1840 x 1304 px at 2x and
clips about 10 pt of the window frame at the top and left (the traffic lights are cut).

To record the real banner: allow notifications for Notchbee in System Settings → Notifications, build Debug, launch with
`-backendMode Fake -notchAppearance Black --demo-notification approval`, wait 4 s without hovering the notch (the banner
is only sent when the notch isn't showing the alert) and record the top-right of the screen for about 6 s.

## launch.mp4

`launch.mp4` (the hero video) was not touched; it is not one of the clips listed in the brief.
