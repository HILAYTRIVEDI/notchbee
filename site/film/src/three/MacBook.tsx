import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { NOTCH_PT, SCREEN_PT } from "../config";
import { roundedRect, slab } from "./geometry";

// Everything is in centimetres. Dimensions follow a 14-inch laptop of this kind; nothing here is traced from
// Apple artwork, and there is deliberately no logo.
export const BASE = { w: 31.26, d: 22.12, h: 1.55 };
export const LID = { w: 31.26, h: 22.12, t: 0.5 };
export const LID_TILT = THREE.MathUtils.degToRad(18); // lid leans back 18 degrees past vertical
export const HINGE = new THREE.Vector3(0, BASE.h - 0.28, -BASE.d / 2 + 0.45);

// The glass covers the lid face; the active display sits inside it with slim bezels and a thicker chin.
const GLASS = { w: 31.0, h: 21.9, r: 0.55 };
export const DISPLAY = { w: 29.9, h: 29.9 / (SCREEN_PT.w / SCREEN_PT.h), top: LID.h - 0.85 };
const NOTCH = { w: (NOTCH_PT.w / SCREEN_PT.w) * DISPLAY.w, h: (NOTCH_PT.h / SCREEN_PT.h) * DISPLAY.h };

/** The point on the lid's front face, in lid space: x to the right, y up the lid from the hinge. */
export const lidPoint = (x: number, y: number, z = 0) => {
  const p = new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), -LID_TILT);
  return p.add(HINGE);
};
export const NOTCH_CENTRE = lidPoint(0, DISPLAY.top - NOTCH.h / 2);
export const LID_NORMAL = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(1, 0, 0), -LID_TILT);
export const LID_DOWN = new THREE.Vector3(0, -1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -LID_TILT);

const aluminium = {
  color: "#cdd0d6",
  metalness: 1,
  roughness: 0.34,
  envMapIntensity: 1.15,
} as const;

/** Fine speaker perforations as a texture. */
const useGrillTexture = () =>
  useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 1024;
    const g = c.getContext("2d")!;
    g.fillStyle = "#b9bcc3";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#2a2c31";
    for (let y = 6; y < c.height; y += 12) {
      for (let x = (Math.floor(y / 12) % 2) * 6 + 6; x < c.width; x += 12) {
        g.beginPath();
        g.arc(x, y, 2.6, 0, Math.PI * 2);
        g.fill();
      }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);

type Row = { z: number; pitch: number; keys: number[]; keyDepth: number };

const KEYBOARD_W = 27.4;
const KEY_ROWS: Row[] = (() => {
  const unit = (arr: number[]) => arr;
  const fn = unit(Array(15).fill(1));
  const r1 = unit([...Array(13).fill(1), 1.5]);
  const r2 = unit([1.5, ...Array(12).fill(1), 1]);
  const r3 = unit([1.8, ...Array(11).fill(1), 1.7]);
  const r4 = unit([2.3, ...Array(10).fill(1), 2.2]);
  const r5 = unit([1, 1, 1, 1.25, 1.25, 5, 1.25, 1.25, 2.5]);
  return [
    { z: -8.85, pitch: 1, keys: fn, keyDepth: 1.0 },
    { z: -7.15, pitch: 1, keys: r1, keyDepth: 1.5 },
    { z: -5.4, pitch: 1, keys: r2, keyDepth: 1.5 },
    { z: -3.65, pitch: 1, keys: r3, keyDepth: 1.5 },
    { z: -1.9, pitch: 1, keys: r4, keyDepth: 1.5 },
    { z: -0.15, pitch: 1, keys: r5, keyDepth: 1.5 },
  ];
})();

const Keys = () => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const out: { x: number; z: number; w: number; d: number }[] = [];
    for (const row of KEY_ROWS) {
      const total = row.keys.reduce((a, b) => a + b, 0);
      const unitW = KEYBOARD_W / total;
      let x = -KEYBOARD_W / 2;
      for (const k of row.keys) {
        const w = k * unitW;
        out.push({ x: x + w / 2, z: row.z, w: w - 0.2, d: row.keyDepth });
        x += w;
      }
    }
    return out;
  }, []);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    items.forEach((k, i) => {
      m.compose(new THREE.Vector3(k.x, 0, k.z), new THREE.Quaternion(), new THREE.Vector3(k.w, 1, k.d));
      ref.current!.setMatrixAt(i, m);
    });
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [items]);
  const geo = useMemo(() => new RoundedBoxGeometry(1, 0.26, 1, 3, 0.09), []);
  return (
    <instancedMesh ref={ref} args={[geo, undefined, items.length]} position={[0, BASE.h + 0.02, 0]} castShadow>
      <meshStandardMaterial color="#0d0e11" roughness={0.58} metalness={0.05} envMapIntensity={0.7} />
    </instancedMesh>
  );
};

export const MacBook = ({ screen }: { screen: THREE.Texture | null }) => {
  const grill = useGrillTexture();
  const baseGeo = useMemo(() => {
    const g = slab(BASE.w, BASE.d, BASE.h, 1.1, 0.42);
    g.rotateX(-Math.PI / 2); // plan view into the xz plane, extruded upwards
    g.translate(0, 0, BASE.d / 2);
    return g;
  }, []);
  const lidGeo = useMemo(() => {
    const g = slab(LID.w, LID.h, LID.t, 1.0, 0.2);
    g.translate(0, 0, -LID.t);
    return g;
  }, []);
  const glassGeo = useMemo(() => new THREE.ShapeGeometry(roundedRect(GLASS.w, GLASS.h, GLASS.r), 24), []);
  const notchGeo = useMemo(() => {
    const w = NOTCH.w;
    const h = NOTCH.h;
    const r = 0.17;
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0.2);
    s.lineTo(-w / 2, -h + r);
    s.absarc(-w / 2 + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
    s.lineTo(w / 2 - r, -h);
    s.absarc(w / 2 - r, -h + r, r, Math.PI * 1.5, Math.PI * 2, false);
    s.lineTo(w / 2, 0.2);
    s.closePath();
    return new THREE.ShapeGeometry(s, 16);
  }, []);
  const displayCentreY = DISPLAY.top - DISPLAY.h / 2;

  return (
    <group>
      {/* Base */}
      <mesh geometry={baseGeo} castShadow receiveShadow>
        <meshStandardMaterial {...aluminium} />
      </mesh>
      {/* Keyboard well, keys, speaker grilles, trackpad */}
      <mesh position={[0, BASE.h + 0.012, -4.4]} receiveShadow>
        <boxGeometry args={[28.6, 0.02, 10.7]} />
        <meshStandardMaterial color="#08090b" roughness={0.7} metalness={0.2} />
      </mesh>
      <Keys />
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 15.05, BASE.h + 0.011, -4.1]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[1.0, 10.2]} />
          <meshStandardMaterial map={grill} roughness={0.5} metalness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, BASE.h + 0.006, 5.45]} rotation={[-Math.PI / 2, 0, 0]}>
        <shapeGeometry args={[roundedRect(16.5, 8.5, 0.5, true)]} />
        <meshStandardMaterial color="#7d8087" metalness={1} roughness={0.55} />
      </mesh>
      <mesh position={[0, BASE.h + 0.012, 5.45]} rotation={[-Math.PI / 2, 0, 0]}>
        <shapeGeometry args={[roundedRect(16.2, 8.2, 0.42, true)]} />
        <meshStandardMaterial color="#c9ccd2" metalness={1} roughness={0.3} envMapIntensity={1.2} />
      </mesh>
      {/* Hinge barrel */}
      <mesh position={[HINGE.x, HINGE.y + 0.02, HINGE.z]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.46, 0.46, 25.6, 40]} />
        <meshStandardMaterial color="#2b2d31" metalness={0.9} roughness={0.35} />
      </mesh>
      {/* Lid */}
      <group position={HINGE} rotation={[-LID_TILT, 0, 0]}>
        <mesh geometry={lidGeo} castShadow receiveShadow>
          <meshStandardMaterial {...aluminium} />
        </mesh>
        {/* Black glass */}
        <mesh geometry={glassGeo} position={[0, (LID.h - GLASS.h) / 2, 0.006]}>
          <meshPhysicalMaterial color="#020203" roughness={0.3} metalness={0} specularIntensity={0.05} clearcoat={0.15} clearcoatRoughness={0.3} />
        </mesh>
        {/* The display */}
        <mesh position={[0, displayCentreY, 0.012]}>
          <planeGeometry args={[DISPLAY.w, DISPLAY.h]} />
          <meshBasicMaterial map={screen ?? undefined} toneMapped={false} />
        </mesh>
        {/* The notch, in the black of the bezel */}
        <mesh geometry={notchGeo} position={[0, DISPLAY.top, 0.016]}>
          <meshBasicMaterial color="#000000" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
};
