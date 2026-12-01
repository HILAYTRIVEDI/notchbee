import * as THREE from "three";

/** A rounded rectangle in the XY plane, centred on x = 0 and sitting on y = 0 (extends up to y = h). */
export const roundedRect = (w: number, h: number, r: number, centered = false) => {
  const s = new THREE.Shape();
  const x0 = -w / 2;
  const y0 = centered ? -h / 2 : 0;
  const x1 = w / 2;
  const y1 = y0 + h;
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0);
  s.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x1, y1 - r);
  s.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, y1);
  s.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, y0 + r);
  s.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

/** A slab with a rounded plan view and a softly bevelled edge. Extrudes along +z from z = 0 to z = depth. */
export const slab = (w: number, h: number, depth: number, corner: number, bevel: number, bottomUp = true) => {
  const shape = roundedRect(w - 2 * bevel, h - 2 * bevel, Math.max(corner - bevel, 0.05));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 5,
    curveSegments: 18,
  });
  // The bevel grows the shape by `bevel` on every side; re-seat so z runs 0..depth and y runs 0..h.
  g.translate(0, bevel, bevel);
  if (!bottomUp) g.rotateX(Math.PI);
  return g;
};
