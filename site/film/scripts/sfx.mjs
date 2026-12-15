// Generates the launch film's interface sounds into public/launch/sfx/ as 44.1 kHz, 16-bit mono WAV files.
// Everything is synthesised here (sines, filtered noise, envelopes), so there is no sample to license.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "launch", "sfx");
mkdirSync(out, { recursive: true });

const RATE = 44100;
const TAU = Math.PI * 2;

// A seeded generator, so the noise, and every render, is the same each time.
let seed = 0x9e3779b9;
const random = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) / 4294967296) * 2 - 1;
};

const render = (seconds, voice) => {
  const n = Math.round(seconds * RATE);
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = voice(i / RATE, i);
  return samples;
};

const envelope = (t, attack, decay) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));

/** A one-pole low-pass over white noise, with the cutoff following `cutoff(t)` in Hz. */
const noise = (seconds, cutoff, amp) => {
  let y = 0;
  return render(seconds, (t) => {
    const a = 1 - Math.exp((-TAU * cutoff(t)) / RATE);
    y += a * (random() - y);
    return y * amp(t);
  });
};

const add = (...layers) => {
  const n = Math.max(...layers.map((l) => l.length));
  const mixed = new Float32Array(n);
  for (const layer of layers) for (let i = 0; i < layer.length; i++) mixed[i] += layer[i];
  return mixed;
};

const tone = (seconds, freq, amp, phase = 0) => {
  let p = phase;
  return render(seconds, (t) => {
    p += (TAU * (typeof freq === "function" ? freq(t) : freq)) / RATE;
    return Math.sin(p) * amp(t);
  });
};

const write = (name, samples, peak = 0.9) => {
  const max = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  const fade = Math.round(0.004 * RATE);
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => {
    const tail = Math.min(1, (samples.length - 1 - i) / fade);
    data.writeInt16LE(Math.round((v / max) * peak * tail * 32767), 44 + i * 2);
  });
  writeFileSync(join(out, `${name}.wav`), data);
};

// A soft, glassy tick for each headline.
write("tick", add(
  tone(0.12, 2350, (t) => envelope(t, 0.001, 0.018) * 0.7),
  tone(0.12, 4700, (t) => envelope(t, 0.001, 0.009) * 0.25),
  noise(0.03, () => 9000, (t) => envelope(t, 0.0005, 0.004) * 0.4),
), 0.7);

// The mouse click on Approve: a short knock with a bright edge.
write("click", add(
  noise(0.06, () => 6500, (t) => envelope(t, 0.0003, 0.006)),
  tone(0.06, (t) => 1500 - t * 9000, (t) => envelope(t, 0.0005, 0.012) * 0.6),
), 0.85);

// Air moving: band-limited noise whose brightness rises and falls.
write("whoosh", noise(0.7, (t) => 400 + 5200 * Math.sin(Math.PI * Math.min(t / 0.62, 1)) ** 2,
  (t) => Math.sin(Math.PI * Math.min(t / 0.65, 1)) ** 1.6), 0.8);

// Something soft landing in the notch.
write("land", add(
  tone(0.35, (t) => 220 - 90 * Math.min(t / 0.12, 1), (t) => envelope(t, 0.003, 0.08)),
  noise(0.08, () => 2500, (t) => envelope(t, 0.001, 0.015) * 0.3),
), 0.75);

// A row dropping into the list.
write("pop", tone(0.16, (t) => 620 - 1800 * t, (t) => envelope(t, 0.002, 0.03)), 0.6);

// The rows locking into their groups.
write("snap", add(
  tone(0.2, 1320, (t) => envelope(t, 0.001, 0.03) * 0.6),
  tone(0.2, 1980, (t) => envelope(t, 0.001, 0.02) * 0.3),
  noise(0.04, () => 7000, (t) => envelope(t, 0.0005, 0.006) * 0.5),
), 0.7);

// The prompt appearing: two quick amber notes.
write("alert", add(
  tone(0.5, 988, (t) => envelope(t, 0.004, 0.09) * 0.6),
  tone(0.5, 1319, (t) => (t < 0.11 ? 0 : envelope(t - 0.11, 0.004, 0.12) * 0.6)),
), 0.6);

// Done: a bright two-note chime with a little shimmer.
write("chime", add(
  tone(1.4, 1318.5, (t) => envelope(t, 0.004, 0.35) * 0.55),
  tone(1.4, 1975.5, (t) => (t < 0.08 ? 0 : envelope(t - 0.08, 0.004, 0.45) * 0.45)),
  tone(1.4, 3951, (t) => (t < 0.08 ? 0 : envelope(t - 0.08, 0.002, 0.12) * 0.08)),
), 0.65);

// A slow rise under the opening push-in.
write("riser", add(
  noise(3.6, (t) => 300 + 2600 * (t / 3.6) ** 2, (t) => Math.min(t / 0.8, 1) * (0.25 + 0.75 * (t / 3.6) ** 2) * (t > 3.4 ? (3.6 - t) / 0.2 : 1)),
  tone(3.6, (t) => 110 + 55 * (t / 3.6), (t) => Math.min(t / 1.2, 1) * 0.25 * (t > 3.3 ? (3.6 - t) / 0.3 : 1)),
), 0.6);

// A warm pad under the end card: a fifth, softly swelling and fading.
write("swell", add(
  ...[220, 329.6, 440, 659.3].map((f, i) =>
    tone(3.2, f * (1 + 0.0015 * Math.sin(i)), (t) => Math.sin(Math.PI * Math.min(t / 3.2, 1)) ** 1.5 * (i < 2 ? 0.35 : 0.18))),
), 0.55);

console.log("Wrote the launch sounds to", out);
