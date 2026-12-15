// npm run render:launch — renders the 1.3.0 launch video (src/explainer/Launch130.tsx) to
// ../public/media/launch-1.3.0.mp4 (+ .jpg poster).
//  1. generates the interface sounds into public/launch/sfx and composes the music (scripts/music.mjs); set KEEP_MUSIC=1
//     to keep a public/launch/music.mp3 you put there yourself
//  2. renders the video with its sounds, mixing in public/launch/music.mp3 if it is there
//  3. re-encodes to the site's budget
// LAUNCH_3D=1 renders the earlier 3D laptop cut (composition Launch3D) instead.
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const launch = join(root, "public", "launch");
const media = join(root, "..", "public", "media");
const FFMPEG = process.env.FFMPEG ?? (existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : "ffmpeg");
// Chrome's sandboxed GPU process cannot read files under ~/Desktop (macOS privacy protection), so the headless browser
// runs from a copy in ~/Library/Caches when the project lives there.
const browserCache = join(process.env.HOME, "Library", "Caches", "notchbee-film", "chrome");
const browser = (() => {
  const bundled = join(root, "node_modules", ".remotion", "chrome-headless-shell");
  if (!root.includes("/Desktop/") || !existsSync(bundled)) return [];
  const exe = join(browserCache, "chrome-headless-shell-mac-arm64", "chrome-headless-shell");
  if (!existsSync(exe)) {
    const version = readdirSync(bundled)[0];
    mkdirSync(browserCache, { recursive: true });
    cpSync(join(bundled, version, "mac-arm64", "chrome-headless-shell-mac-arm64"),
      join(browserCache, "chrome-headless-shell-mac-arm64"), { recursive: true });
  }
  return [`--browser-executable=${exe}`];
})();
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: root, env: { ...process.env, FFMPEG } });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

mkdirSync(join(root, "out"), { recursive: true });
mkdirSync(launch, { recursive: true });
run("node", ["scripts/sfx.mjs"]);
if (!process.env.KEEP_MUSIC) run("node", ["scripts/music.mjs"]);

const threeD = !!process.env.LAUNCH_3D;
if (threeD) {
  copyFileSync(join(root, "footage", "desktop.png"), join(launch, "desktop.png"));
  for (const [id, file] of [["LaptopHook", "screen-hook.mp4"], ["LaptopEnd", "screen-end.mp4"]]) {
    if (process.env.REUSE_SCREENS && existsSync(join(launch, file))) continue;
    run("npx", ["remotion", "render", "src/index.ts", id, join(launch, file), "--crf=14", "--muted", ...browser]);
  }
}

const hasMusic = existsSync(join(launch, "music.mp3"));
console.log(hasMusic ? "Mixing public/launch/music.mp3 under the sounds." : "No public/launch/music.mp3: sounds only.");
const raw = join(root, "out", "launch-render.mp4");
run("npx", ["remotion", "render", "src/index.ts", threeD ? "Launch3D" : "Launch", raw, `--props=${JSON.stringify({ hasMusic })}`, "--crf=18", ...browser]);

const target = Number(process.env.FILM_KBPS ?? 3200);
const final = join(media, "launch-1.3.0.mp4");
const common = ["-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-c:v", "libx264", "-preset", "slow", "-b:v", `${target}k`,
  "-maxrate", `${Math.round(target * 1.6)}k`, "-bufsize", `${target * 2}k`, "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
const passlog = join(root, "out", "x264-launch");
run(FFMPEG, [...common, "-pass", "1", "-passlogfile", passlog, "-an", "-f", "mp4", "/dev/null"]);
run(FFMPEG, [...common, "-pass", "2", "-passlogfile", passlog, "-c:a", "aac", "-b:a", "160k", final]);
run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", threeD ? "10.5" : "22.6", "-i", final, "-frames:v", "1", "-q:v", "3",
  join(media, "launch-1.3.0.jpg")]);
console.log("Wrote", final);
