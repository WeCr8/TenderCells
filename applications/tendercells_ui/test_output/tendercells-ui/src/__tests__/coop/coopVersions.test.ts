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
    close(applyToPoint(chainTransform(chain, { gantry_y: 100, gantry_x: -200, gantry_z: -300 }), [0, 0, 0]), [-200, 100, -190]); // rev B shows Z at -110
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
  it('rev B has the door, nest lid, bin, roost, gate, service doors, gantry and the six SO-101 joints', () => {
    const ids = COOP_VERSIONS['CT_COOP_A-revB'].moving.map((p) => p.id);
    for (const id of ['door', 'nest_lid', 'bin', 'roost', 'gate', 'service_door_left', 'service_door_rear', 'egg_door', 'gantry_y', 'gantry_x', 'gantry_z', 'arm_shoulder_pan', 'arm_shoulder_lift', 'arm_elbow_flex', 'arm_wrist_flex', 'arm_wrist_roll', 'arm_gripper']) expect(ids).toContain(id);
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
  it('rides the SO-101 on the gantry: its gripper chain is Y, X, Z and all six arm joints', () => {
    const v = getCoopVersion('CT_COOP_A-revB');
    expect(chainForNode(v, 'so101_gripper_link').map((c) => c.id)).toEqual(['gantry_y', 'gantry_x', 'gantry_z', 'arm_shoulder_pan', 'arm_shoulder_lift', 'arm_elbow_flex', 'arm_wrist_flex', 'arm_wrist_roll']);
    expect(chainForNode(v, 'so101_base_link').map((c) => c.id)).toEqual(['gantry_y', 'gantry_x', 'gantry_z']);
    expect(chainForNode(v, 'arm_mount|revB|alu').map((c) => c.id)).toEqual(['gantry_y', 'gantry_x', 'gantry_z']);
  });
  it('reaches the nest 1 egg where the 3D design put it', () => {
    const v = getCoopVersion('CT_COOP_A-revB');
    const chain = chainForNode(v, 'so101_gripper_link').map((p) => ({ id: p.id, motion: p.motion }));
    const pose = { ...restPose(v), gantry_y: 125, gantry_x: 0, gantry_z: -300, arm_shoulder_pan: 0, arm_shoulder_lift: -16, arm_elbow_flex: 50, arm_wrist_flex: -71 };
    const tip = applyToPoint(chainTransform(chain, pose), [1105.15, 3083.08, 1173.28]); // gripper tip at the GLB rest pose
    expect(Math.abs(tip[0] - 1379.9)).toBeLessThan(2);
    expect(Math.abs(tip[1] - 2774.7)).toBeLessThan(2);
    expect(Math.abs(tip[2] - 806.4)).toBeLessThan(2);
  });
  it('flags the arm reaching into a nest while a hen is in it', () => {
    const v = getCoopVersion('CT_COOP_A-revB');
    const reach = { ...restPose(v), gantry_y: 125, gantry_x: 0, gantry_z: -300, arm_shoulder_pan: 0, arm_shoulder_lift: -16, arm_elbow_flex: 50, arm_wrist_flex: -71 };
    expect(brokenInterlocks(v, reach).map((i) => i.id)).toEqual([]);
    expect(brokenInterlocks(v, { ...reach, nest_occupied: 1 }).map((i) => i.id)).toContain('nests_empty_for_arm_and_lid');
    expect(brokenInterlocks(v, { ...restPose(v), nest_lid: -40, nest_beam_broken: 1 }).map((i) => i.id)).toContain('nests_empty_for_arm_and_lid');
  });
  it('lists the arm options with the modeled SO-101 first', () => {
    const v = getCoopVersion('CT_COOP_A-revB');
    expect(v.arms?.[0]).toMatchObject({ id: 'so101_gantry', modeled: true, driver: { armType: 'lerobot', robotType: 'so101_follower' } });
    expect(v.arms?.map((a) => a.id)).toContain('none');
  });
});
