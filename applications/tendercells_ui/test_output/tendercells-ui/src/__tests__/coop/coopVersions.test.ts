import { describe, expect, it } from 'vitest';
import { applyToPoint, chainTransform, clampValue, jointTransform } from '../../lib/coop/coopKinematics';
import { COOP_VERSIONS, COOP_VERSION_IDS, CURRENT_COOP_VERSION, brokenInterlocks, chainForNode, getCoopVersion, restPose } from '../../lib/coop/coopVersions';

const close = (a: number[], b: number[], d = 1e-6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6 - Math.round(Math.log10(d * 1e6))));

describe('coop kinematics', () => {
  it('slides along the axis from rest', () => {
    const t = jointTransform({ kind: 'slide', axis: [0, 1, 0], range: [0, 600], rest: 0 }, 250);
    close(applyToPoint(t, [10, 20, 30]), [10, 270, 30]);
  });
  it('clamps to the mechanical range', () => {
    expect(clampValue({ range: [-60, 0] }, -90)).toBe(-60);
    expect(clampValue({ range: [-60, 0] }, 5)).toBe(0);
  });
  it('turns a hinge about its pivot, keeping the pivot fixed', () => {
    const m = { kind: 'hinge' as const, axis: [0, 0, 1] as [number, number, number], pivot: [100, 200, 0] as [number, number, number], range: [0, 180] as [number, number], rest: 0 };
    close(applyToPoint(jointTransform(m, 90), [100, 200, 50]), [100, 200, 50]);
    close(applyToPoint(jointTransform(m, 90), [200, 200, 0]), [100, 300, 0]);
  });
  it('lifts the rev B nest box lid upward when it opens', () => {
    const lid = COOP_VERSIONS['CT_COOP_A-revB'].moving.find((p) => p.id === 'nest_lid')!;
    const tip = applyToPoint(jointTransform(lid.motion, -60), [1800, 3121, 1312]);
    expect(tip[2]).toBeGreaterThan(1700);
  });
  it('moves the tiller with Y, X and Z together', () => {
    const v = COOP_VERSIONS['CT_COOP_A-revB'];
    const chain = chainForNode(v, 'tiller|s11|metal').map((p) => ({ id: p.id, motion: p.motion }));
    expect(chain.map((c) => c.id)).toEqual(['gantry_y', 'gantry_x', 'gantry_z']);
    close(applyToPoint(chainTransform(chain, { gantry_y: 100, gantry_x: -200, gantry_z: -300 }), [0, 0, 0]), [-200, 100, -300]);
  });
  it('folds the roost about its pivot from the baked folded pose', () => {
    const roost = COOP_VERSIONS['CT_COOP_A-revB'].moving.find((p) => p.id === 'roost')!;
    const rest = applyToPoint(jointTransform(roost.motion, roost.motion.rest), [500, 3300, 1210]);
    close(rest, [500, 3300, 1210]);
  });
});

describe('coop versions', () => {
  it('ships rev B as the current version and keeps rev A', () => {
    expect(CURRENT_COOP_VERSION).toBe('CT_COOP_A-revB');
    expect(COOP_VERSION_IDS).toContain('CT_COOP_A-revA');
    expect(getCoopVersion('nope').id).toBe('CT_COOP_A-revB');
  });
  it('gives every moving part a unique id, a valid range and a rest inside it', () => {
    for (const v of Object.values(COOP_VERSIONS)) {
      const ids = v.moving.map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const p of v.moving) {
        expect(p.motion.range[0]).toBeLessThan(p.motion.range[1]);
        expect(p.motion.rest).toBeGreaterThanOrEqual(p.motion.range[0]);
        expect(p.motion.rest).toBeLessThanOrEqual(p.motion.range[1]);
        if (p.parent) expect(ids).toContain(p.parent);
        for (const s of p.switches) expect(s.at >= p.motion.range[0] && s.at <= p.motion.range[1]).toBe(true);
      }
    }
  });
  it('rev B has the door, nest lid, bin, roost, gate, service doors, gantry and egg arm', () => {
    const ids = COOP_VERSIONS['CT_COOP_A-revB'].moving.map((p) => p.id);
    for (const id of ['door', 'nest_lid', 'bin', 'roost', 'gate', 'service_door_left', 'service_door_rear', 'egg_door', 'gantry_y', 'gantry_x', 'gantry_z', 'egg_arm_pan']) expect(ids).toContain(id);
  });
  it('every routine step targets real joints, stays in range and keeps the interlocks', () => {
    for (const v of Object.values(COOP_VERSIONS)) {
      for (const r of v.routines) {
        const pose = restPose(v);
        for (const s of r.steps) {
          for (const [id, val] of Object.entries(s.set)) {
            const p = v.moving.find((m) => m.id === id);
            expect(p, `${r.id}: ${id}`).toBeDefined();
            expect(val).toBeGreaterThanOrEqual(p!.motion.range[0]);
            expect(val).toBeLessThanOrEqual(p!.motion.range[1]);
            pose[id] = val;
          }
          expect(brokenInterlocks(v, pose).map((i) => i.id), `${r.id} / ${s.label}`).toEqual([]);
        }
      }
    }
  });
  it('flags a tiller lowered with the bin out', () => {
    const v = COOP_VERSIONS['CT_COOP_A-revB'];
    expect(brokenInterlocks(v, { ...restPose(v), bin: 300, gantry_z: -450, gantry_x: -400 }).map((i) => i.id)).toContain('tiller_down_needs_bin_in');
  });
});
