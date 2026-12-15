// Composes the launch video's music into public/launch/music.mp3: 36 s at 120 BPM in F (Dm – Bb – F – C), synthesised here
// note by note, so there is nothing to license. The sections follow the video (src/explainer/Launch130.tsx):
//   0–4 s     pad and a soft, filtered arpeggio               "You started one agent…"
//   4–8 s     a kick, bass and hats come in, tension builds   the babysitting, the counter, the bubbles
//   8–10 s    the groove drops out: a snare roll and a riser  "What if they all came to the notch?"
//   10 s      impact, then the full groove                    "Meet Notchbee", the wings open
//   10–31.5   the groove                                      the 1.3.0 features
//   32 s      a last hit and the home chord, ringing out      the wordmark and the bee
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "launch");
mkdirSync(outDir, { recursive: true });
const FFMPEG = process.env.FFMPEG ?? (existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : "ffmpeg");

const RATE = 44100;
const SECONDS = 36;
const N = RATE * SECONDS;
const TAU = Math.PI * 2;
const BEAT = 0.5;
const BAR = 4 * BEAT;

let seed = 0x2545f491;
const random = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) / 4294967296) * 2 - 1;
};

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const within = (t, a, b) => t >= a - 1e-6 && t < b - 1e-6;

// Buses, each stereo. `wet` goes through the reverb; `duck` is pumped by the kick.
const bus = () => [new Float32Array(N), new Float32Array(N)];
const dry = bus();
const ducked = bus();
const wet = bus();

/** Adds a mono voice at time `at` for `len` seconds, panned (-1…1), to a bus; `send` also feeds the reverb. */
const place = (target, at, len, pan, voice, send = 0) => {
  const start = Math.round(at * RATE);
  const n = Math.round(len * RATE);
  const l = Math.cos(((pan + 1) * Math.PI) / 4);
  const r = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < n && start + i < N; i++) {
    if (start + i < 0) continue;
    const v = voice(i / RATE, i);
    target[0][start + i] += v * l;
    target[1][start + i] += v * r;
    if (send) {
      wet[0][start + i] += v * l * send;
      wet[1][start + i] += v * r * send;
    }
  }
};

// MARK: harmony

const PROGRESSION = [
  { root: 38, chord: [62, 65, 69] }, // Dm
  { root: 34, chord: [62, 65, 70] }, // Bb
  { root: 41, chord: [60, 65, 69] }, // F
  { root: 36, chord: [60, 64, 67] }, // C
];
const chordAt = (t) => PROGRESSION[Math.floor(t / BAR) % 4];

// MARK: voices

const kick = (amp) => {
  let phase = 0;
  return (t) => {
    const f = 45 + 95 * Math.exp(-t / 0.035);
    phase += (TAU * f) / RATE;
    const click = t < 0.004 ? random() * 0.4 * (1 - t / 0.004) : 0;
    return (Math.sin(phase) * Math.exp(-t / 0.22) + click) * amp;
  };
};

const noiseHit = (amp, decay, brightness) => {
  let lp = 0;
  let prev = 0;
  return (t) => {
    const x = random();
    lp += brightness * (x - lp);
    const hp = x - lp; // the bright part of the noise
    const band = hp - prev * 0.5;
    prev = hp;
    return band * Math.exp(-t / decay) * amp;
  };
};

const clap = (amp) => {
  const body = noiseHit(1, 0.11, 0.35);
  return (t) => {
    // Three quick re-triggers, like hands that are not quite together.
    const flam = t < 0.025 ? (Math.floor(t / 0.008) % 2 === 0 ? 1 : 0.3) : 1;
    return body(t) * flam * amp;
  };
};

const sub = (freq, amp, decay) => (t) => Math.sin(TAU * freq * t) * Math.exp(-t / decay) * amp;

/** A detuned saw stack through a one-pole low-pass: pads and stabs. */
const saws = (freqs, amp, cutoff, attack, release, len) => {
  const voices = freqs.flatMap((f) => [-0.11, 0, 0.09].map((d) => ({ f: f * 2 ** (d / 12), p: Math.abs(random()) })));
  let y = 0;
  return (t) => {
    let x = 0;
    for (const v of voices) {
      v.p += v.f / RATE;
      x += ((v.p % 1) * 2 - 1);
    }
    x /= voices.length;
    const a = 1 - Math.exp((-TAU * cutoff(t)) / RATE);
    y += a * (x - y);
    const env = Math.min(1, t / attack) * (t > len - release ? Math.max(0, (len - t) / release) : 1);
    return y * env * amp;
  };
};

/** A plucked square-ish note for the arpeggio. */
const pluck = (freq, amp, cutoff, decay) => {
  let y = 0;
  let p = 0;
  return (t) => {
    p += freq / RATE;
    const x = (p % 1 < 0.5 ? 1 : -1) * 0.6 + Math.sin(TAU * p) * 0.4;
    const a = 1 - Math.exp((-TAU * cutoff * (0.35 + 0.65 * Math.exp(-t / 0.08))) / RATE);
    y += a * (x - y);
    return y * Math.exp(-t / decay) * Math.min(1, t / 0.002) * amp;
  };
};

/** A soft bell: two sines a twelfth apart. */
const bell = (freq, amp, decay) => (t) =>
  (Math.sin(TAU * freq * t) + 0.35 * Math.sin(TAU * freq * 3 * t) * Math.exp(-t / 0.15)) * Math.exp(-t / decay) * amp;

/** A rolling bass note through a low-pass. */
const bass = (freq, amp, len) => {
  let y = 0;
  let p = 0;
  return (t) => {
    p += freq / RATE;
    const x = (p % 1) * 2 - 1 + 0.6 * Math.sin(TAU * p * 0.5);
    const a = 1 - Math.exp((-TAU * (180 + 520 * Math.exp(-t / 0.07))) / RATE);
    y += a * (x - y);
    const env = Math.min(1, t / 0.004) * (t > len - 0.03 ? Math.max(0, (len - t) / 0.03) : 1);
    return y * env * amp;
  };
};

// MARK: arrangement

const END = 32; // the last hit, on the wordmark
const GROOVE = [10, END - 0.5];
const BUILD = [4, 8];

// Pads: one per bar, lighter under the groove, and the home chord (F) at the end.
for (let bar = 0; bar < 16; bar++) {
  const at = bar * BAR;
  const { chord } = chordAt(at);
  const inGroove = within(at, ...GROOVE);
  const amp = at < 4 ? 0.3 : at < 8 ? 0.2 : inGroove ? 0.11 : 0.13;
  const open = at < 4 ? 700 : at < 8 ? 1100 : 1600;
  const target = inGroove ? ducked : dry;
  place(target, at, BAR + 0.15, 0, saws([...chord, chord[0] - 12], amp, (t) => open + 500 * Math.sin(t * 1.5), 0.25, 0.3, BAR + 0.15), 0.45);
}
place(dry, END, 4, 0, saws([53, 60, 65, 69, 72], 0.17, (t) => 2400 * Math.exp(-t / 1.6) + 500, 0.02, 2.2, 4), 0.6);
place(dry, END, 4, 0.2, bell(hz(77), 0.12, 1.4), 0.5);
place(dry, END + 0.25, 3.5, -0.3, bell(hz(84), 0.07, 1.2), 0.6);

// The arpeggio: 16ths over the chord, darker in the intro, opening up through the riser, bright in the groove.
for (let step = 0; step * BEAT / 4 < END - 0.1; step++) {
  const at = (step * BEAT) / 4;
  if (within(at, 9.75, 10)) continue;
  const { chord } = chordAt(at);
  const tones = [chord[0] + 12, chord[1] + 12, chord[2] + 12, chord[0] + 24];
  const note = tones[[0, 1, 2, 3, 2, 1, 2, 3][step % 8]];
  const cutoff = at < 4 ? 900 : at < 8 ? 1500 : at < 10 ? 1500 + (at - 8) * 1700 : 4200;
  const amp = at < 4 ? 0.13 : at < 10 ? 0.1 : 0.075;
  if (at < 2 && step % 2 === 1) continue; // half-time to start
  place(ducked, at, 0.3, step % 2 ? 0.35 : -0.35, pluck(hz(note), amp, cutoff, 0.13), 0.35);
}

// Kick: four on the floor in the build and the groove, and a last hit on the end card.
for (let beat = 0; beat * BEAT < END; beat++) {
  const at = beat * BEAT;
  if (within(at, ...BUILD) || within(at, ...GROOVE)) place(dry, at, 0.5, 0, kick(at < 8 ? 0.55 : 0.75));
}
place(dry, END, 0.6, 0, kick(0.8));

// Sidechain: everything on the ducked bus dips after each kick.
const duckAt = (t) => {
  if (!(within(t, ...BUILD) || within(t, ...GROOVE))) return 1;
  const since = t % BEAT;
  return 0.45 + 0.55 * Math.min(1, since / 0.18);
};

// Bass: offbeat 8ths in the build, rolling 8ths with an octave hop in the groove.
for (let eighth = 0; eighth * BEAT / 2 < GROOVE[1]; eighth++) {
  const at = (eighth * BEAT) / 2;
  const { root } = chordAt(at);
  if (within(at, ...BUILD) && eighth % 2 === 1) place(ducked, at, 0.22, 0, bass(hz(root), 0.2, 0.22));
  if (within(at, ...GROOVE)) place(ducked, at, 0.24, 0, bass(hz(root + (eighth % 4 === 3 ? 12 : 0)), 0.22, 0.24));
}

// Hats: offbeat 8ths from 2 s, 16ths with an open hat on the offbeat in the groove.
for (let step = 0; step * BEAT / 4 < GROOVE[1]; step++) {
  const at = (step * BEAT) / 4;
  if (within(at, 2, 8) && step % 4 === 2) place(dry, at, 0.06, 0.25, noiseHit(0.09, 0.02, 0.5));
  if (within(at, ...GROOVE)) {
    if (step % 4 === 2) place(dry, at, 0.25, 0.3, noiseHit(0.1, 0.09, 0.5), 0.1);
    else place(dry, at, 0.05, -0.25, noiseHit(step % 2 ? 0.05 : 0.07, 0.015, 0.5));
  }
}

// Clap on 2 and 4 in the groove, and a lighter one in the second half of the build.
for (let beat = 0; beat * BEAT < GROOVE[1]; beat++) {
  const at = beat * BEAT;
  if (beat % 2 !== 1) continue;
  if (within(at, ...GROOVE)) place(dry, at, 0.3, 0, clap(0.32), 0.25);
  else if (within(at, 6, 8)) place(dry, at, 0.3, 0, clap(0.2), 0.25);
}

// The riser into the drop: a snare roll that speeds up, a noise sweep, then a breath of silence before the impact.
for (let at = 8; at < 9.75; ) {
  const p = (at - 8) / 1.75;
  place(dry, at, 0.12, 0, noiseHit(0.08 + 0.18 * p, 0.05, 0.3), 0.3);
  at += p < 0.5 ? BEAT / 2 : p < 0.8 ? BEAT / 4 : BEAT / 8;
}
{
  let lp = 0;
  place(dry, 8, 1.75, 0, (t) => {
    const cutoff = 300 + 7000 * (t / 1.75) ** 2;
    lp += (1 - Math.exp((-TAU * cutoff) / RATE)) * (random() - lp);
    return lp * 0.22 * (t / 1.75) ** 1.5;
  }, 0.5);
}
for (const at of [10, END]) {
  place(dry, at, 1.6, 0, sub(hz(29), 0.55, 0.5));
  place(dry, at, 2.2, 0, noiseHit(0.3, 0.6, 0.15), 0.6);
}

// MARK: mix

// A small Schroeder reverb on the wet bus.
const reverb = (input, offset) => {
  const out = new Float32Array(N);
  const combs = [1557, 1617, 1491, 1422].map((d) => ({ buf: new Float32Array(d + offset), i: 0, lp: 0 }));
  const allpasses = [556, 441].map((d) => ({ buf: new Float32Array(d + offset), i: 0 }));
  for (let n = 0; n < N; n++) {
    let s = 0;
    for (const c of combs) {
      const y = c.buf[c.i];
      c.lp = y * 0.7 + c.lp * 0.3;
      c.buf[c.i] = input[n] + c.lp * 0.82;
      c.i = (c.i + 1) % c.buf.length;
      s += y;
    }
    s *= 0.25;
    for (const a of allpasses) {
      const y = a.buf[a.i];
      a.buf[a.i] = s + y * 0.5;
      a.i = (a.i + 1) % a.buf.length;
      s = y - s * 0.5;
    }
    out[n] = s;
  }
  return out;
};
const wetL = reverb(wet[0], 0);
const wetR = reverb(wet[1], 23);

const mixed = [new Float32Array(N), new Float32Array(N)];
let peak = 0;
for (let n = 0; n < N; n++) {
  const t = n / RATE;
  const fade = Math.min(1, t / 0.05) * (t > SECONDS - 1.4 ? Math.max(0, (SECONDS - t) / 1.4) : 1);
  const d = duckAt(t);
  for (const c of [0, 1]) {
    const v = (dry[c][n] + ducked[c][n] * d + (c ? wetR : wetL)[n] * 0.32) * fade;
    mixed[c][n] = Math.tanh(v * 1.25) / 1.25; // gentle saturation keeps peaks round
    peak = Math.max(peak, Math.abs(mixed[c][n]));
  }
}

const gain = 0.89 / peak; // -1 dBFS
const data = Buffer.alloc(44 + N * 4);
data.write("RIFF", 0);
data.writeUInt32LE(36 + N * 4, 4);
data.write("WAVEfmt ", 8);
data.writeUInt32LE(16, 16);
data.writeUInt16LE(1, 20);
data.writeUInt16LE(2, 22);
data.writeUInt32LE(RATE, 24);
data.writeUInt32LE(RATE * 4, 28);
data.writeUInt16LE(4, 32);
data.writeUInt16LE(16, 34);
data.write("data", 36);
data.writeUInt32LE(N * 4, 40);
for (let n = 0; n < N; n++) {
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixed[0][n] * gain)) * 32767), 44 + n * 4);
  data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, mixed[1][n] * gain)) * 32767), 46 + n * 4);
}
const wav = join(outDir, "music.wav");
writeFileSync(wav, data);
const r = spawnSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-b:a", "256k",
  join(outDir, "music.mp3")], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
console.log("Wrote public/launch/music.mp3");
