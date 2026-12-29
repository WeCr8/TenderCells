// coopVersions.ts - the versioned Chicken Tender coop definitions that the demo (/demo/coop)
// and the app (yard twin, device pages, controls) both read.
//
// Coops are customizable, but TenderCells ships named versions. A version lists:
//   - its showcase GLB (parts in CAD mm, Z up, under one root; see coopKinematics.ts)
//   - every moving part: which GLB nodes move, how (slide / hinge, axis, pivot, range, rest)
//   - how each one is driven (actuator or by hand) and which switches report it
//   - interlocks the controller enforces, and the robot's cleaning routines
// Positions are CAD millimetres measured from the 3D Builds design "Chicken Tender coop
// CT_COOP_A rev B" (2026-12-29), whose clash checks these ranges come from.

import type { JointMotion, Vec3 } from './coopKinematics';

export type CoopVersionId = 'CT_COOP_A-revA' | 'CT_COOP_A-revB';

export type DriveKind = 'motor' | 'stepper' | 'servo' | 'linear-actuator' | 'manual';

export interface CoopSwitch {
  id: string;
  label: string;
  kind: 'limit' | 'reed' | 'home';
  /** Joint value at which the switch closes. */
  at: number;
}

/** A hardware API call (useHardwareControl) that moves this part, when one exists. */
export interface CoopControl {
  endpoint: 'door' | 'gantry' | 'arm';
  note: string;
}

export interface CoopMovingPart {
  id: string;
  label: string;
  /** GLB node name prefixes that move with this joint (text before the first "|"). */
  nodes: string[];
  motion: JointMotion;
  unit: 'mm' | 'deg';
  /** Joint this one rides on (the X carriage rides on the Y bridge, and so on). */
  parent?: string;
  drive: { kind: DriveKind; label: string; proposed?: boolean };
  switches: CoopSwitch[];
  control?: CoopControl;
  /** Labels for the two ends of the range, for buttons and status text. */
  ends?: { min: string; max: string };
}

export interface CoopInterlock {
  id: string;
  /** Plain-language rule shown in the UI. */
  rule: string;
  /** True when the pose is allowed. */
  ok: (v: Record<string, number>) => boolean;
}

export interface CoopRoutineStep {
  label: string;
  /** Joint targets for this waypoint (others hold). */
  set: Record<string, number>;
}

export interface CoopRoutine {
  id: string;
  label: string;
  about: string;
  steps: CoopRoutineStep[];
}

export interface CoopVersion {
  id: CoopVersionId;
  model: 'CT_COOP_A';
  revision: string;
  label: string;
  released: string;
  /** File names under public/models/chicken-tender/ by tier; a version may ship fewer tiers. */
  glb: Partial<Record<'base' | 'starter' | 'plus' | 'pro', string>> & { default: string };
  /** Export id, used as the GLB cache-busting query. */
  exportId: string;
  summary: string;
  moving: CoopMovingPart[];
  interlocks: CoopInterlock[];
  routines: CoopRoutine[];
  /** What is fixed in this version's model but moves on the real coop (not animated yet). */
  notAnimated: string[];
}

const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const X: Vec3 = [1, 0, 0];

// Parts shared by both revisions (the same nodes in both GLBs)
const popDoor: CoopMovingPart = {
  id: 'door', label: 'Chicken door (DoorCell V1.4)', nodes: ['pop_door', 'door_pinion'], unit: 'mm',
  motion: { kind: 'slide', axis: X, range: [0, 280], rest: 0 },
  drive: { kind: 'motor', label: 'DoorCell motor, m1.25 z18 rack and pinion' },
  switches: [{ id: 'door_closed', label: 'Door closed', kind: 'limit', at: 0 }, { id: 'door_open', label: 'Door open', kind: 'limit', at: 280 }],
  control: { endpoint: 'door', note: "door {state: 'open' | 'close'}" },
  ends: { min: 'Closed', max: 'Open' },
};
const gate: CoopMovingPart = {
  id: 'gate', label: 'Run gate', nodes: ['run_door'], unit: 'deg',
  motion: { kind: 'hinge', axis: Z, pivot: [60, 0, 0], range: [-100, 0], rest: 0 },
  drive: { kind: 'manual', label: 'By hand, gravity latch' },
  switches: [{ id: 'gate_closed', label: 'Gate closed', kind: 'reed', at: 0 }],
  ends: { min: 'Open', max: 'Closed' },
};
const leftDoor: CoopMovingPart = {
  id: 'service_door_left', label: 'Left service door', nodes: ['svc_sd1'], unit: 'deg',
  motion: { kind: 'hinge', axis: Z, pivot: [-30, 2546, 0], range: [0, 95], rest: 0 },
  drive: { kind: 'manual', label: 'By hand, lockable latch' },
  switches: [{ id: 'left_door_closed', label: 'Left door closed', kind: 'reed', at: 0 }],
  ends: { min: 'Closed', max: 'Open' },
};
const rearDoor: CoopMovingPart = {
  id: 'service_door_rear', label: 'Rear service door', nodes: ['svc_sd2'], unit: 'deg',
  motion: { kind: 'hinge', axis: Z, pivot: [1086, 3688, 0], range: [-95, 0], rest: 0 },
  drive: { kind: 'manual', label: 'By hand, lockable latch' },
  switches: [{ id: 'rear_door_closed', label: 'Rear door closed', kind: 'reed', at: 0 }],
  ends: { min: 'Open', max: 'Closed' },
};
const eggDoor: CoopMovingPart = {
  id: 'egg_door', label: 'Egg hood side door', nodes: ['hood_door'], unit: 'deg',
  motion: { kind: 'hinge', axis: Y, pivot: [1800, 0, 1300], range: [-95, 0], rest: 0 },
  drive: { kind: 'manual', label: 'By hand, lid stay' },
  switches: [{ id: 'egg_door_closed', label: 'Egg door closed', kind: 'reed', at: 0 }],
  ends: { min: 'Open', max: 'Closed' },
};
const eggFlap: CoopMovingPart = {
  id: 'egg_flap', label: 'Egg drawer flap', nodes: ['egg_door'], unit: 'deg',
  motion: { kind: 'hinge', axis: Y, pivot: [1444, 0, 975], range: [-60, 0], rest: 0 },
  drive: { kind: 'manual', label: 'Pushed open by the egg drawer' },
  switches: [],
  ends: { min: 'Open', max: 'Closed' },
};
const gantryY = (range: [number, number]): CoopMovingPart => ({
  id: 'gantry_y', label: 'Robot front-back', nodes: ['g_y', 'g_x', 'g_z', 'tiller'], unit: 'mm',
  motion: { kind: 'slide', axis: Y, range, rest: 0 },
  drive: { kind: 'stepper', label: 'Stepper, belt on both side rails (GRBL)' },
  switches: [{ id: 'y_home', label: 'Y home', kind: 'home', at: 0 }],
  control: { endpoint: 'gantry', note: 'gantry {x, y} in mm, or {cmd: home}' },
});
const gantryX: CoopMovingPart = {
  id: 'gantry_x', label: 'Robot side-side', nodes: ['g_x', 'g_z', 'tiller'], unit: 'mm', parent: 'gantry_y',
  motion: { kind: 'slide', axis: X, range: [-830, 0], rest: 0 },
  drive: { kind: 'stepper', label: 'Stepper, belt on the bridge (GRBL)' },
  switches: [{ id: 'x_home', label: 'X home', kind: 'home', at: 0 }],
  control: { endpoint: 'gantry', note: 'gantry {x, y} in mm' },
};
const gantryZ: CoopMovingPart = {
  id: 'gantry_z', label: 'Robot up-down', nodes: ['g_z', 'tiller'], unit: 'mm', parent: 'gantry_x',
  motion: { kind: 'slide', axis: Z, range: [-450, 0], rest: 0 },
  drive: { kind: 'stepper', label: 'Stepper, lead screw on the Z stage' },
  switches: [{ id: 'z_home', label: 'Z home (up)', kind: 'home', at: 0 }],
  ends: { min: 'Down', max: 'Up' },
};

const revA: CoopVersion = {
  id: 'CT_COOP_A-revA', model: 'CT_COOP_A', revision: 'A', label: 'CT_COOP_A rev A (Nov 2026)', released: '2026-11-23',
  glb: { base: 'CT_COOP_A_showcase_base.glb', starter: 'CT_COOP_A_showcase_starter.glb', plus: 'CT_COOP_A_showcase_plus.glb', pro: 'CT_COOP_A_showcase_pro.glb', default: 'CT_COOP_A_showcase_plus.glb' },
  exportId: '2026-11-23f',
  summary: 'Demo coop: bedding cassette, fixed roost, DoorCell V1.4 slide door, gantry with the SO-101 arm.',
  moving: [popDoor, gate, leftDoor, rearDoor, eggDoor, eggFlap, gantryY([0, 780]), gantryX, gantryZ],
  interlocks: [],
  routines: [],
  notAnimated: ['Vent dampers and fan flap', 'Bedding cassette', 'SO-101 arm joints'],
};

const revB: CoopVersion = {
  id: 'CT_COOP_A-revB', model: 'CT_COOP_A', revision: 'B', label: 'CT_COOP_A rev B (Dec 2026)', released: '2026-12-29',
  glb: { plus: 'CT_COOP_A_showcase_revB.glb', default: 'CT_COOP_A_showcase_revB.glb' },
  exportId: '2026-12-29b',
  summary: 'Open shavings bin level with the door and nests, fold-up roost, nest box lid, egg arm on a wall mount, tiller on the gantry, rodent mesh, corrugated roofs.',
  moving: [
    popDoor, gate, leftDoor, rearDoor, eggDoor, eggFlap,
    {
      id: 'nest_lid', label: 'Nest box lid', nodes: ['nest_lid'], unit: 'deg',
      motion: { kind: 'hinge', axis: Y, pivot: [1231, 0, 1312], range: [-60, 0], rest: 0 },
      drive: { kind: 'manual', label: 'By hand, gas strut' },
      switches: [{ id: 'nest_lid_closed', label: 'Nest lid closed', kind: 'reed', at: 0 }],
      ends: { min: 'Open', max: 'Closed' },
    },
    {
      id: 'bin', label: 'Bedding bin', nodes: ['bin'], unit: 'mm',
      motion: { kind: 'slide', axis: Y, range: [0, 600], rest: 0 },
      drive: { kind: 'manual', label: 'By hand, full-extension drawer slides' },
      switches: [{ id: 'bin_home', label: 'Bin in', kind: 'limit', at: 0 }],
      ends: { min: 'In', max: 'Out' },
    },
    {
      id: 'roost', label: 'Fold-up roost', nodes: ['roost'], unit: 'deg',
      motion: { kind: 'hinge', axis: X, pivot: [0, 3600, 1404], range: [-118.9, 0], rest: -118.9 },
      drive: { kind: 'linear-actuator', label: 'Linear actuator, 12 V', proposed: true },
      switches: [{ id: 'roost_folded', label: 'Roost folded', kind: 'limit', at: -118.9 }, { id: 'roost_down', label: 'Roost down', kind: 'limit', at: 0 }],
      ends: { min: 'Folded', max: 'Down' },
    },
    gantryY([0, 780]), gantryX, gantryZ,
    {
      id: 'egg_arm_pan', label: 'Egg arm turn', nodes: ['so101:'], unit: 'deg',
      motion: { kind: 'hinge', axis: Z, pivot: [1400.5, 3049, 1244], range: [-90, 90], rest: 0 },
      drive: { kind: 'servo', label: 'SO-101 shoulder pan servo' },
      switches: [],
      control: { endpoint: 'arm', note: 'arm {joints: [pan, ...6]} - pan is joint 0' },
    },
  ],
  interlocks: [
    { id: 'tiller_needs_roost_folded', rule: 'The robot only runs with the roost folded.', ok: (v) => (v.roost ?? -118.9) <= -100 || ((v.gantry_y ?? 0) <= 600 && (v.gantry_z ?? 0) >= -300) },
    { id: 'tiller_down_needs_bin_in', rule: 'The tiller only goes down with the bedding bin pushed in.', ok: (v) => (v.gantry_z ?? 0) >= -300 || (v.bin ?? 0) <= 1 },
    { id: 'tiller_down_inside_bin', rule: 'Below 300 mm down, the tiller stays 80 mm or more inside the bin wall.', ok: (v) => (v.gantry_z ?? 0) >= -300 || (v.gantry_x ?? 0) <= -80 },
  ],
  routines: [
    {
      id: 'bedding_turn', label: 'Turn the bedding',
      about: 'Tiller down 450 mm (tines 95 mm above the bin floor), serpentine over the bin, then park.',
      steps: [
        { label: 'Fold roost', set: { roost: -118.9, bin: 0 } },
        { label: 'Go to start', set: { gantry_z: 0, gantry_x: -830, gantry_y: 0 } },
        { label: 'Tiller down', set: { gantry_z: -450 } },
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => ({ label: `Pass ${i + 1}`, set: { gantry_y: i % 2 === 0 ? 780 : 0, gantry_x: -830 + i * (750 / 6) } })),
        { label: 'Tiller up', set: { gantry_z: 0 } },
        { label: 'Park', set: { gantry_x: 0, gantry_y: 0 } },
      ],
    },
    {
      id: 'bedding_level', label: 'Level the bedding',
      about: 'Tiller tips at the bedding surface (356 mm down), three passes along the bin.',
      steps: [
        { label: 'Fold roost', set: { roost: -118.9, bin: 0 } },
        { label: 'Go to start', set: { gantry_z: 0, gantry_x: -830, gantry_y: 0 } },
        { label: 'Tiller to surface', set: { gantry_z: -356 } },
        { label: 'Pass 1', set: { gantry_y: 780 } },
        { label: 'Shift', set: { gantry_x: -455 } },
        { label: 'Pass 2', set: { gantry_y: 0 } },
        { label: 'Shift', set: { gantry_x: -80 } },
        { label: 'Pass 3', set: { gantry_y: 780 } },
        { label: 'Tiller up', set: { gantry_z: 0 } },
        { label: 'Park', set: { gantry_x: 0, gantry_y: 0 } },
      ],
    },
    {
      id: 'egg_check', label: 'Check the nests',
      about: 'Egg arm turns across the three nests with the lid closed.',
      steps: [
        { label: 'Lid closed', set: { nest_lid: 0 } },
        { label: 'Nest 1', set: { egg_arm_pan: -60 } },
        { label: 'Nest 2', set: { egg_arm_pan: 0 } },
        { label: 'Nest 3', set: { egg_arm_pan: 60 } },
        { label: 'Home', set: { egg_arm_pan: 0 } },
      ],
    },
    {
      id: 'clean_out', label: 'Bedding clean-out',
      about: 'Park the robot, open the rear door and slide the bin out.',
      steps: [
        { label: 'Park', set: { gantry_z: 0, gantry_x: 0, gantry_y: 0 } },
        { label: 'Open rear door', set: { service_door_rear: -95 } },
        { label: 'Slide bin out', set: { bin: 600 } },
        { label: 'Slide bin in', set: { bin: 0 } },
        { label: 'Close rear door', set: { service_door_rear: 0 } },
      ],
    },
  ],
  notAnimated: ['Vent dampers and fan flap', 'SO-101 arm joints other than the turn'],
};

export const COOP_VERSIONS: Record<CoopVersionId, CoopVersion> = { 'CT_COOP_A-revA': revA, 'CT_COOP_A-revB': revB };
export const COOP_VERSION_IDS = Object.keys(COOP_VERSIONS) as CoopVersionId[];
/** Newest shipping version: the demo and new coops start here. */
export const CURRENT_COOP_VERSION: CoopVersionId = 'CT_COOP_A-revB';

export function getCoopVersion(id: string | null | undefined): CoopVersion {
  return (id && (COOP_VERSIONS as Record<string, CoopVersion>)[id]) || COOP_VERSIONS[CURRENT_COOP_VERSION];
}

/** Joint chain (base first) that moves a GLB node, e.g. the tiller rides Y -> X -> Z. */
export function chainForNode(version: CoopVersion, nodeName: string): CoopMovingPart[] {
  const prefix = nodeName.split('|')[0];
  const owners = version.moving.filter((p) => p.nodes.some((n) => (n.endsWith(':') ? prefix.startsWith(n) : prefix === n)));
  // order by depth in the parent chain (base joint first)
  const depth = (p: CoopMovingPart): number => (p.parent ? 1 + depth(version.moving.find((q) => q.id === p.parent) as CoopMovingPart) : 0);
  return owners.sort((a, b) => depth(a) - depth(b));
}

/** Rest value of every joint, for a fresh pose. */
export function restPose(version: CoopVersion): Record<string, number> {
  return Object.fromEntries(version.moving.map((p) => [p.id, p.motion.rest]));
}

/** Interlocks that a pose breaks. */
export function brokenInterlocks(version: CoopVersion, pose: Record<string, number>): CoopInterlock[] {
  return version.interlocks.filter((i) => !i.ok(pose));
}
