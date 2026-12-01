// Builds public/screen.mp4, the film's screen texture: the real recordings in footage/ laid over the desktop
// wallpaper at their film times (the top 600 pt, which is where the wallpaper image ends), joined with short cross-fades. 2940 x 1912 px = the 1470 x 956 pt display at 2x.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const footage = (name) => join(root, "footage", `${name}.mp4`);
const FFMPEG = process.env.FFMPEG ?? "ffmpeg";
const FADE = 0.35;

// file, start in the footage file (s), film seconds it covers, optional freeze of the last frame (s)
const timeline = [
  { file: "glow", ss: 0.5, len: 5 }, //             0 s   glow while a session runs
  { file: "approval", ss: 0, len: 5 }, //           5 s   "Claude needs approval", then the hover list
  { file: "approval", ss: 7.2, len: 5, play: 3 }, // 10 s   the approval card
  { file: "glow", ss: 1.5, len: 2 }, //             15 s   the glow, up close
  { file: "done", ss: 0.1, len: 2 }, //             17 s   the green done card
  { file: "attachments", ss: 1, len: 4 }, //        19 s   1.1.0: attachments
  { file: "usage", ss: 1.5, len: 4 }, //            23 s   1.1.0: usage pills and details
  { file: "glow", ss: 3.5, len: 3 }, //             27 s   quiet again
];

const inputs = [
  "-loop", "1", "-framerate", "30", "-i", join(root, "footage", "desktop.png"),
  "-loop", "1", "-framerate", "30", "-i", join(root, "footage", "feather.png"),
];
const graph = [];
const n = timeline.length;
graph.push(`[0:v]split=${n}${timeline.map((_, i) => `[b${i}]`).join("")}`);
graph.push(`[1:v]split=${n}${timeline.map((_, i) => `[m${i}]`).join("")}`);
timeline.forEach((seg, i) => {
  const dur = seg.len + (i < n - 1 ? FADE : 0);
  inputs.push("-ss", String(seg.ss), "-t", String(seg.play ?? dur), "-i", footage(seg.file));
  const pad = dur - (seg.play ?? dur);
  graph.push(
    `[${i + 2}:v]fps=30,setpts=PTS-STARTPTS${pad > 0 ? `,tpad=stop_mode=clone:stop_duration=${pad}` : ""},trim=duration=${dur}[s${i}]`,
    `[s${i}]crop=2940:1200:0:0,format=rgba[r${i}]`,
    `[r${i}][m${i}]alphamerge[t${i}]`,
    `[b${i}][t${i}]overlay=0:0:shortest=1,format=yuv420p[c${i}]`,
  );
});
let last = "c0";
let offset = 0;
for (let i = 1; i < n; i++) {
  offset += timeline[i - 1].len;
  const out = i === n - 1 ? "out" : `x${i}`;
  graph.push(`[${last}][c${i}]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}[${out}]`);
  last = out;
}

mkdirSync(join(root, "public"), { recursive: true });
const args = [
  "-hide_banner", "-loglevel", "error", "-y", ...inputs,
  "-filter_complex", graph.join(";"), "-map", "[out]",
  "-t", String(timeline.reduce((s, t) => s + t.len, 0)),
  "-c:v", "libx264", "-preset", "slow", "-crf", "21", "-g", "15", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
  join(root, "public", "screen.mp4"),
];
const r = spawnSync(FFMPEG, args, { stdio: "inherit" });
process.exit(r.status ?? 1);
