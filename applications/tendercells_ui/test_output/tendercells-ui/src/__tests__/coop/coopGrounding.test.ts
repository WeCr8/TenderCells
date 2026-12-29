// Every coop model the yard twin can show must stand on the ground: its posts / skids at the
// ground surface, nothing visible below it, and the ground flat under its whole footprint.
// (FIX 2026-12-29, lib/three/grounding.ts; Zach: "not properly contacting ground in correct z
// while some are below earth layer".)
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { COOP_GRADE_Y, padUnder, trimToGrade, visibleBox, withPads } from '../../lib/three/grounding';
import { sceneSurfaceFn, yardUndulation } from '../../components/viewport/scenery';
import { COOP_VERSIONS } from '../../lib/coop/coopVersions';

const MODELS = resolve(__dirname, '../../../public/models/chicken-tender');
const FT_PER_M = 3.28084;

// Every GLB a coop version / tier points at (rev A tiers + rev B).
const files = [...new Set(Object.values(COOP_VERSIONS).flatMap((v) => Object.values(v.glb).filter(Boolean) as string[]))];

const load = (file: string): Promise<THREE.Group> => {
  const buf = readFileSync(resolve(MODELS, file));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((ok, fail) => new GLTFLoader().parse(ab, '', (g) => ok(g.scene), fail));
};

/** World-space positions of every visible mesh vertex. */
const visibleVerts = (root: THREE.Object3D): THREE.Vector3[] => {
  root.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return;
    const pos = o.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
  });
  return out;
};

// A sloped, bumpy yard: 1 ft rise per 10 ft plus the yard's own undulation.
const natural = (x: number, z: number) => 0.1 * x - 0.05 * z + yardUndulation(x, z);

describe('coop models stand on the ground (yard twin)', () => {
  it('covers every coop GLB the app ships', () => {
    expect(files.length).toBeGreaterThanOrEqual(5);
    expect(files).toContain('CT_COOP_A_showcase_revB.glb');
  });

  it.each(files)('%s: grade is y = 0 in the model and the buried parts are below it', async (file) => {
    const scene = await load(file);
    const box = new THREE.Box3().setFromObject(scene);
    expect(box.min.y).toBeLessThan(COOP_GRADE_Y - 0.5); // footings (~ -0.66 m) are modelled below grade
    const { hidden, clamped } = trimToGrade(scene);
    expect(hidden).toBeGreaterThan(0); // concrete footings / buried apron
    expect(clamped).toBeGreaterThan(0); // posts and fence that continue into the ground
    const vis = visibleBox(scene);
    expect(vis.min.y).toBeCloseTo(COOP_GRADE_Y, 6);
    expect(vis.max.y).toBeGreaterThan(1.7); // the coop itself is untouched (roof ~2.1 m)
  });

  it.each(files)('%s: every post meets a level pad on uneven ground, nothing below it', async (file) => {
    const scene = await load(file);
    trimToGrade(scene);
    // Place as the yard does: real size in feet, grade on the group's y = 0, centred on an item at (30, -12).
    const group = new THREE.Group();
    const clone = scene.clone();
    clone.scale.setScalar(FT_PER_M);
    clone.position.set(30, 0, -12);
    clone.position.y = -visibleBox(clone).min.y;
    group.add(clone);
    const pad = padUnder(group, natural, 1.5)!;
    expect(pad).toBeTruthy();
    const ground = withPads(natural, [pad]);
    group.position.y = pad.y;

    const verts = visibleVerts(group);
    const lowest = verts.reduce((m, v) => Math.min(m, v.y), Infinity);
    expect(lowest).toBeCloseTo(pad.y, 5);
    // No visible vertex under the ground surface at its own x/z.
    const below = verts.filter((v) => v.y < ground(v.x, v.z) - 1e-4);
    expect(below.length).toBe(0);
    // The feet: every vertex at the bottom touches the ground there, spread over many posts.
    const feet = verts.filter((v) => v.y < pad.y + 1e-4);
    feet.forEach((v) => expect(Math.abs(ground(v.x, v.z) - v.y)).toBeLessThan(1e-4));
    const cells = new Set(feet.map((v) => `${Math.round(v.x / 1.5)}:${Math.round(v.z / 1.5)}`));
    expect(cells.size).toBeGreaterThanOrEqual(8);
    // The pad covers the run too, not just the 4 x 4 ft house marker (the run is ~15 ft long).
    expect(pad.maxZ - pad.minZ).toBeGreaterThan(15);
  });
});

describe('yard ground surface', () => {
  it('includes the undulation the ground mesh draws', () => {
    const f = sceneSurfaceFn(undefined, 100, 80);
    expect(f(10, 7)).toBeCloseTo(yardUndulation(10, 7), 9);
  });
  it('is flat on a pad and blends back to the natural ground', () => {
    const pad = { minX: -5, maxX: 5, minZ: -5, maxZ: 5, y: 2, blendFt: 4 };
    const f = sceneSurfaceFn(undefined, 100, 80, [pad]);
    expect(f(0, 0)).toBe(2);
    expect(f(4.9, -4.9)).toBe(2);
    expect(f(20, 0)).toBeCloseTo(yardUndulation(20, 0), 9);
    const mid = f(7, 0);
    expect(mid).toBeLessThan(2);
    expect(mid).toBeGreaterThan(yardUndulation(7, 0));
  });
});
