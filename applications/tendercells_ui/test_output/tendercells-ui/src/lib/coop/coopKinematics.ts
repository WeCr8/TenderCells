// coopKinematics.ts - pure math for a coop's moving parts (no three.js).
//
// Every TenderCells showcase GLB keeps parts in CAD millimetres (Z up) under one root node
// (scale 0.001, CAD Z-up -> glTF Y-up), and bakes each part at its rest pose with the node
// origin at the coop origin. So a part moves by a rigid transform in that mm parent space:
//   slide:  translate by (value - rest) along `axis`
//   hinge:  rotate by (value - rest) degrees about `axis` through `pivot` (right-hand rule)
// A part that rides on several joints (the tiller on the Z stage on the X carriage on the
// Y bridge) gets the joints' transforms composed in chain order, base joint first.

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w

export interface JointMotion {
  kind: 'slide' | 'hinge';
  /** Unit direction (slide) or rotation axis (hinge), CAD frame. */
  axis: Vec3;
  /** A point on the hinge axis, mm (hinges only). */
  pivot?: Vec3;
  /** Mechanical range [min, max]: mm for a slide, degrees for a hinge. */
  range: [number, number];
  /** The value the GLB is baked at. */
  rest: number;
}

export interface RigidTransform {
  /** Rotation to apply to the node (pre-multiplied onto its rest rotation). */
  quaternion: Quat;
  /** Translation to add after rotating the node's rest position. */
  position: Vec3;
}

export const IDENTITY: RigidTransform = { quaternion: [0, 0, 0, 1], position: [0, 0, 0] };

export function clampValue(motion: Pick<JointMotion, 'range'>, value: number): number {
  const [lo, hi] = motion.range;
  if (!Number.isFinite(value)) return Math.min(hi, Math.max(lo, 0));
  return Math.min(hi, Math.max(lo, value));
}

function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  const [x, y, z] = normalize(axis);
  const s = Math.sin(angleRad / 2);
  return [x * s, y * s, z * s, Math.cos(angleRad / 2)];
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function rotateVec(q: Quat, v: Vec3): Vec3 {
  const [x, y, z, w] = q;
  // v' = v + 2w(q x v) + 2 q x (q x v)
  const cx = y * v[2] - z * v[1];
  const cy = z * v[0] - x * v[2];
  const cz = x * v[1] - y * v[0];
  const ccx = y * cz - z * cy;
  const ccy = z * cx - x * cz;
  const ccz = x * cy - y * cx;
  return [v[0] + 2 * (w * cx + ccx), v[1] + 2 * (w * cy + ccy), v[2] + 2 * (w * cz + ccz)];
}

/** Transform of one joint at `value`, relative to the baked rest pose. */
export function jointTransform(motion: JointMotion, value: number): RigidTransform {
  const delta = clampValue(motion, value) - motion.rest;
  if (motion.kind === 'slide') {
    const a = normalize(motion.axis);
    return { quaternion: [0, 0, 0, 1], position: [a[0] * delta, a[1] * delta, a[2] * delta] };
  }
  const q = quatFromAxisAngle(motion.axis, (delta * Math.PI) / 180);
  const p = motion.pivot ?? [0, 0, 0];
  const rp = rotateVec(q, p);
  // x' = R (x - p) + p  =>  translation = p - R p
  return { quaternion: q, position: [p[0] - rp[0], p[1] - rp[1], p[2] - rp[2]] };
}

/** Compose `outer` after `inner`: x' = outer(inner(x)). */
export function compose(outer: RigidTransform, inner: RigidTransform): RigidTransform {
  const q = quatMultiply(outer.quaternion, inner.quaternion);
  const t = rotateVec(outer.quaternion, inner.position);
  return { quaternion: q, position: [t[0] + outer.position[0], t[1] + outer.position[1], t[2] + outer.position[2]] };
}

/**
 * Transform of a node that rides on `chain` (base joint first), given the joint values.
 * A joint missing from `values` stays at rest.
 */
export function chainTransform(chain: Array<{ id: string; motion: JointMotion }>, values: Record<string, number>): RigidTransform {
  // The base joint moves everything after it, so apply the tip joint first and the base joint last.
  let t = IDENTITY;
  for (let i = chain.length - 1; i >= 0; i -= 1) {
    const { id, motion } = chain[i];
    const v = values[id] ?? motion.rest;
    t = compose(jointTransform(motion, v), t);
  }
  return t;
}

/** Apply a rigid transform to a point (mm). */
export function applyToPoint(t: RigidTransform, p: Vec3): Vec3 {
  const r = rotateVec(t.quaternion, p);
  return [r[0] + t.position[0], r[1] + t.position[1], r[2] + t.position[2]];
}

/** Move `current` toward `target` at `speed` units/s for `dt` s, without overshoot. */
export function stepToward(current: number, target: number, speed: number, dt: number): number {
  const step = Math.max(0, speed) * Math.max(0, dt);
  const d = target - current;
  if (Math.abs(d) <= step) return target;
  return current + Math.sign(d) * step;
}
