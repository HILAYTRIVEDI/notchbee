import * as THREE from "three";
import { LID_DOWN, LID_NORMAL, NOTCH_CENTRE } from "./MacBook";

/**
 * Camera moves, authored around the notch.
 *  - `sx`, `sy`: where the camera looks, in cm on the screen from the notch centre (right, down)
 *  - `dist`: distance to that point, `az`: degrees around it (0 = straight out of the screen, + = camera to the right)
 *  - `el`: degrees above the horizon, `fov`: vertical field of view, `range`: depth of field, in cm
 */
export type Key = { t: number; sx: number; sy: number; dist: number; az: number; el: number; fov: number; range: number; roll?: number };

export const K = (t: number, sx: number, sy: number, dist: number, az: number, el: number, fov: number, range: number, roll = 0): Key =>
  ({ t, sx, sy, dist, az, el, fov, range, roll });

export const KEYS: Key[] = [
  // 1. Slow push-in from the front
  K(0.0, 0, 8.5, 88, -4, 17, 27, 40),
  K(4.9, 0, 2.6, 21, 0, 17, 27, 9),
  // 2. Low angle, looking up at the notch from the keyboard
  K(6.4, 0.2, 0.8, 31, -17, -33, 30, 12),
  K(9.9, 1.2, 1.6, 25, -9, -29, 30, 9),
  // 3. Three-quarter orbit
  K(12.4, 0, 4.8, 27, -36, 8, 30, 12),
  K(14.9, 0, 4.2, 25, 22, 11, 30, 12),
  // 4. Macro pass along the notch edge while it glows
  K(15.6, 2.5, 0.6, 8.8, 18, 9, 24, 2.8),
  K(18.9, -2.5, 0.6, 8.6, -12, 7, 24, 2.8),
  // 5. Settle on the panel for the 1.1.0 beats
  K(20.4, -0.8, 5.6, 23, -10, 15, 28, 8),
  K(25.0, 0.6, 5.2, 27, 9, 17, 28, 9),
  // 6. Pull back to the whole laptop
  K(28.4, -9.5, 11.5, 104, -27, 20, 27, 90),
  K(30.0, -9.7, 11.6, 106, -27.5, 20, 27, 90),
];

const smooth = (p: number[], t: number[], i: number) => {
  // Monotone cubic (Fritsch-Carlson) tangent at key i: smooth, no overshoot at holds.
  const n = p.length;
  const d = (k: number) => (p[k + 1] - p[k]) / (t[k + 1] - t[k]);
  if (i === 0 || i === n - 1) return 0;
  const a = d(i - 1);
  const b = d(i);
  return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
};

const hermite = (p0: number, p1: number, m0: number, m1: number, h: number, s: number) => {
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
};

const sample = (field: keyof Omit<Key, "t">, time: number, keys: Key[]) => {
  const ts = keys.map((k) => k.t);
  const ps = keys.map((k) => (k[field] as number) ?? 0);
  const t = Math.min(Math.max(time, ts[0]), ts[ts.length - 1]);
  let i = 0;
  while (i < ts.length - 2 && t > ts[i + 1]) i++;
  const h = ts[i + 1] - ts[i];
  const s = (t - ts[i]) / h;
  // Ease at the ends of every segment so each move starts and stops softly.
  const e = s * s * (3 - 2 * s);
  const blend = 0.55;
  const w = s * (1 - blend) + e * blend;
  return hermite(ps[i], ps[i + 1], smooth(ps, ts, i) * 0.6, smooth(ps, ts, i + 1) * 0.6, h, w);
};

export type Pose = { position: THREE.Vector3; target: THREE.Vector3; fov: number; range: number; dist: number; roll: number };

export const poseAt = (time: number, keys: Key[] = KEYS): Pose => {
  const sx = sample("sx", time, keys);
  const sy = sample("sy", time, keys);
  const dist = sample("dist", time, keys);
  const az = THREE.MathUtils.degToRad(sample("az", time, keys));
  const el = THREE.MathUtils.degToRad(sample("el", time, keys));
  const target = NOTCH_CENTRE.clone().add(new THREE.Vector3(sx, 0, 0)).add(LID_DOWN.clone().multiplyScalar(sy));
  const position = target
    .clone()
    .add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(dist));
  void LID_NORMAL;
  return { position, target, fov: sample("fov", time, keys), range: sample("range", time, keys), dist, roll: 0 };
};
