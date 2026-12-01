// npm run render: builds the screen texture if needed, renders the film and writes the site's film.mp4 + film.jpg.
// Drop a track at public/music.mp3 and it is mixed in automatically (there is nothing else to change).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const media = join(root, "..", "public", "media");
const FFMPEG = process.env.FFMPEG ?? (existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : "ffmpeg");
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: root, env: { ...process.env, FFMPEG }, ...opts });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (!existsSync(join(root, "public", "screen.mp4"))) run("node", ["scripts/screen.mjs"]);

const hasMusic = existsSync(join(root, "public", "music.mp3"));
console.log(hasMusic ? "Mixing public/music.mp3." : "No public/music.mp3: rendering silent.");

const out = join(root, "out", "film-render.mp4");
run("npx", [
  "remotion", "render", "src/index.ts", "Film", out,
  `--props=${JSON.stringify({ hasMusic })}`,
  "--crf=19", ...(hasMusic ? [] : ["--muted"]),
]);

// Shrink to the site's budget (about 8 MB) with a two-pass encode, keep the audio if there is any.
const target = Number(process.env.FILM_KBPS ?? 2000);
const final = join(media, "film.mp4");
const common = ["-hide_banner", "-loglevel", "error", "-y", "-i", out, "-c:v", "libx264", "-preset", "slow", "-b:v", `${target}k`,
  "-maxrate", `${Math.round(target * 1.6)}k`, "-bufsize", `${target * 2}k`, "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
const passlog = join(root, "out", "x264");
run(FFMPEG, [...common, "-pass", "1", "-passlogfile", passlog, "-an", "-f", "mp4", "/dev/null"]);
run(FFMPEG, [...common, "-pass", "2", "-passlogfile", passlog, ...(hasMusic ? ["-c:a", "aac", "-b:a", "160k"] : ["-an"]), final]);
run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", "27.6", "-i", final, "-frames:v", "1", "-q:v", "3", join(media, "film.jpg")]);
console.log("Wrote", final);
