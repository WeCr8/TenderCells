// grounding.ts - sit CAD models on the yard ground the way they are built.
//
// FIX(2026-12-29): in the yard twin the coop floated in some places and sank in others
// (Zach: "not properly contacting ground in correct z while some are below earth layer").
// Three causes, all fixed here and in scenery.ts / Viewport3D.tsx:
//   1. The coop GLBs (every tier + rev B) are modelled with grade at y = 0: the posts and
//      skids stop at 0, the concrete footings (-0.66 m), the post embeds (-0.61 m), the run
//      fence posts (-0.28 m) and the buried rodent apron (-0.076 m) sit below it. The viewer
//      put the bounding-box minimum (the bottom of the buried footings) on the ground, so the
//      whole coop was lifted by the footing depth and the footings showed above the lawn.
//   2. Placement sampled the ground only under the 4 x 4 ft house marker, but the run reaches
//      ~15 ft past it, onto ground that is higher or lower.
//   3. The ground mesh adds a gentle undulation (+/-0.24 ft) that the height function used for
//      placing items did not know about.
// Now: the yard trims below-grade CAD (hides buried parts, ends posts at grade), levels a
// building pad under the model's real footprint (scenery.ts sceneSurfaceFn), and puts the
// model's grade on that pad.

import * as THREE from 'three';

/** Grade plane of the TenderCells coop GLBs, in the model's root frame (metres, Y up). */
export const COOP_GRADE_Y = 0;

const EPS = 1e-6;

/**
 * Trim a model to its grade plane for the yard view: meshes that are entirely below grade
 * (footings, buried aprons) are hidden, and vertices below grade are raised to it so posts
 * and fence panels end exactly at the ground. Works in the root's own frame, so call it on
 * the freshly loaded scene (before it is scaled or placed). Geometry is copied per mesh,
 * because a shared buffer could be reused by meshes with different transforms.
 *
 * @param root - Loaded model root (its own transform is ignored)
 * @param gradeY - Grade height in the root frame
 * @returns Counts of hidden meshes and moved vertices (for tests / logging)
 */
export function trimToGrade(root: THREE.Object3D, gradeY = COOP_GRADE_Y): { hidden: number; clamped: number } {
  const saved = root.matrix.clone();
  const savedAuto = root.matrixAutoUpdate;
  // Work in the root's local frame: pretend the root sits at identity.
  root.matrixAutoUpdate = false;
  root.matrix.identity();
  root.updateMatrixWorld(true);
  let hidden = 0;
  let clamped = 0;
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.geometry?.attributes?.position) return;
    const m = o.matrixWorld;
    const inv = m.clone().invert();
    const pos = o.geometry.attributes.position as THREE.BufferAttribute;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, v.fromBufferAttribute(pos, i).applyMatrix4(m).y);
    if (maxY <= gradeY + EPS) {
      o.visible = false;
      o.userData.belowGrade = true;
      hidden++;
      return;
    }
    let geo: THREE.BufferGeometry | null = null;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (v.y >= gradeY - EPS) continue;
      if (!geo) { geo = o.geometry.clone(); o.geometry = geo; }
      v.y = gradeY;
      v.applyMatrix4(inv);
      (o.geometry.attributes.position as THREE.BufferAttribute).setXYZ(i, v.x, v.y, v.z);
      clamped++;
    }
    if (geo) {
      const g: THREE.BufferGeometry = o.geometry;
      g.attributes.position.needsUpdate = true;
      g.computeBoundingBox();
      g.computeBoundingSphere();
    }
  });
  root.matrix.copy(saved);
  root.matrixAutoUpdate = savedAuto;
  root.updateMatrixWorld(true);
  root.userData.trimmedToGrade = true;
  root.userData.gradeY = gradeY;
  return { hidden, clamped };
}

/**
 * World-space box of the visible meshes only (hidden below-grade parts do not count).
 *
 * @param obj - Object to measure (its world matrix is refreshed)
 */
export function visibleBox(obj: THREE.Object3D): THREE.Box3 {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const visibleChain = (o: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = o; p && p !== obj.parent; p = p.parent) if (!p.visible) return false;
    return true;
  };
  obj.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.ignoreBounds || !visibleChain(o)) return;
    const pos = o.geometry?.attributes?.position as THREE.BufferAttribute | undefined;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
  });
  return box;
}

/** A level building pad in scene feet: flat over the rectangle, blending back to the terrain. */
export interface GroundPad {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Pad height (ft). */
  y: number;
  /** Distance over which the pad blends back into the natural ground (ft). */
  blendFt: number;
}

/**
 * A level pad under a placed object's visible footprint (plus a margin), at the average
 * natural ground height under it (cut and fill, like grading a real coop pad).
 *
 * @param obj - Placed object, built at y = 0
 * @param ground - Natural ground height (scene feet)
 * @param marginFt - Flat margin around the footprint
 * @param blendFt - Blend distance back to the natural ground
 */
export function padUnder(obj: THREE.Object3D, ground: (x: number, z: number) => number, marginFt = 1, blendFt = 4): GroundPad | null {
  const box = visibleBox(obj);
  if (box.isEmpty()) return null;
  const minX = box.min.x - marginFt, maxX = box.max.x + marginFt;
  const minZ = box.min.z - marginFt, maxZ = box.max.z + marginFt;
  let sum = 0, n = 0;
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) {
    sum += ground(minX + ((maxX - minX) * i) / 6, minZ + ((maxZ - minZ) * j) / 6);
    n++;
  }
  return { minX, maxX, minZ, maxZ, y: sum / n, blendFt };
}

/**
 * Ground with level pads applied (pads win over the natural ground; first pad wins on overlap).
 *
 * @param ground - Natural ground height
 * @param pads - Building pads
 */
export function withPads(ground: (x: number, z: number) => number, pads: GroundPad[]): (x: number, z: number) => number {
  if (!pads.length) return ground;
  return (x, z) => {
    let h = ground(x, z);
    for (const p of pads) {
      const dx = Math.max(0, p.minX - x, x - p.maxX);
      const dz = Math.max(0, p.minZ - z, z - p.maxZ);
      const d = Math.hypot(dx, dz);
      if (d <= 0) return p.y;
      if (d < p.blendFt) {
        const t = d / p.blendFt;
        const s = t * t * (3 - 2 * t);
        h = p.y * (1 - s) + h * s;
      }
    }
    return h;
  };
}
