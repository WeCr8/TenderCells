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

/** A sensor the controller reads for interlocks (its value joins the pose record by id). */
export interface CoopSensor {
  id: string;
  label: string;
  kind: 'occupancy' | 'beam' | 'camera' | 'reed' | 'limit';
  where: string;
  proposed?: boolean;
}

/** A robot arm that a version can carry. Only `modeled` options have meshes and joints in the GLB. */
export interface CoopArmOption {
  id: string;
  label: string;
  mount: string;
  /** Hugging Face LeRobot robot type, or 'none'. Matches firmware ARM_TYPE / LEROBOT_TYPE. */
  driver: { armType: 'lerobot' | 'ur' | 'sim' | 'none'; robotType?: string };
  modeled: boolean;
  reach: string;
  note?: string;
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
  /** Sensors the interlocks read (rev B on). */
  sensors?: CoopSensor[];
  /** Arms this version can carry; the first is the one in the model. */
  arms?: CoopArmOption[];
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
// SO-101 link nodes in the rev B GLB (each link keeps its URDF frame as the node transform). No ':' in node
// names: three.js's GLTFLoader strips it, so rev A's "so101:..." nodes could never be matched.
const ARM_LINKS = ['base_link', 'shoulder_link', 'upper_arm_link', 'lower_arm_link', 'wrist_link', 'gripper_link', 'moving_jaw_so101_v1_link'].map((l) => `so101_${l}`);
const ARM_ON_GANTRY = ['arm_mount', ...ARM_LINKS];

const gantryY = (range: [number, number], extra: string[] = []): CoopMovingPart => ({
  id: 'gantry_y', label: 'Robot front-back', nodes: ['g_y', 'g_x', 'g_z', 'tiller', ...extra], unit: 'mm',
  motion: { kind: 'slide', axis: Y, range, rest: 0 },
  drive: { kind: 'stepper', label: 'Stepper, belt on both side rails (GRBL)' },
  switches: [{ id: 'y_home', label: 'Y home', kind: 'home', at: 0 }],
  control: { endpoint: 'gantry', note: 'gantry {x, y} in mm, or {cmd: home}' },
});
const gantryX = (extra: string[] = []): CoopMovingPart => ({
  id: 'gantry_x', label: 'Robot side-side', nodes: ['g_x', 'g_z', 'tiller', ...extra], unit: 'mm', parent: 'gantry_y',
  motion: { kind: 'slide', axis: X, range: [-830, 0], rest: 0 },
  drive: { kind: 'stepper', label: 'Stepper, belt on the bridge (GRBL)' },
  switches: [{ id: 'x_home', label: 'X home', kind: 'home', at: 0 }],
  control: { endpoint: 'gantry', note: 'gantry {x, y} in mm' },
});
/** rest: where the GLB shows the Z stage (rev B shows it 110 mm down, where the arm hangs clear of the bridge). */
const gantryZ = (rest = 0, extra: string[] = []): CoopMovingPart => ({
  id: 'gantry_z', label: 'Robot up-down', nodes: ['g_z', 'tiller', ...extra], unit: 'mm', parent: 'gantry_x',
  motion: { kind: 'slide', axis: Z, range: [-450, 0], rest },
  drive: { kind: 'stepper', label: 'Stepper, lead screw on the Z stage' },
  switches: [{ id: 'z_home', label: 'Z home (up)', kind: 'home', at: 0 }],
  ends: { min: 'Down', max: 'Up' },
});

// SO-101 joints on the gantry (rev B). Axes and pivots are world CAD mm at the GLB rest pose:
// gantry at Y 0, X 0, Z -110; arm flat along the bridge (pan 90, lift 90, elbow -96, wrist 15, roll 0, gripper 0).
// Limits are the SO-101 URDF's (TheRobotStudio SO-ARM100, Apache-2.0).
const armJoint = (id: string, label: string, from: number, axis: Vec3, pivot: Vec3, range: [number, number], rest: number, parent: string, joint: number): CoopMovingPart => ({
  id, label, nodes: ARM_LINKS.slice(from), unit: 'deg', parent,
  motion: { kind: 'hinge', axis, pivot, range, rest },
  drive: { kind: 'servo', label: `SO-101 ${label.toLowerCase()} servo (Feetech STS3215)` },
  switches: [],
  control: { endpoint: 'arm', note: `arm {joints: [...6]} - this is joint ${joint}` },
});
const so101OnGantry: CoopMovingPart[] = [
  armJoint('arm_shoulder_pan', 'Arm shoulder turn', 1, [0, 0, 1], [1104.8, 2650.0, 1183.6], [-110, 110], 90, 'gantry_z', 0),
  armJoint('arm_shoulder_lift', 'Arm shoulder lift', 2, [1, 0, 0], [1086.6, 2680.4, 1129.4], [-100, 100], 90, 'arm_shoulder_pan', 1),
  armJoint('arm_elbow_flex', 'Arm elbow', 3, [1, 0, 0], [1086.6, 2793.0, 1157.4], [-96, 96], -96, 'arm_shoulder_lift', 2),
  armJoint('arm_wrist_flex', 'Arm wrist bend', 4, [1, 0, 0], [1086.6, 2926.6, 1138.1], [-95, 95], 15, 'arm_elbow_flex', 3),
  armJoint('arm_wrist_roll', 'Arm wrist roll', 5, [0, -0.9877, -0.1564], [1104.7, 2986.9, 1147.7], [-157, 163], 0, 'arm_wrist_flex', 4),
  armJoint('arm_gripper', 'Gripper', 6, [-0.9988, -0.0076, 0.0481], [1122.5, 3013.3, 1130.5], [-10, 100], 0, 'arm_wrist_roll', 5),
];
/** Arm poses checked for clashes in the 3D design (degrees). */
const ARM_FLAT = { arm_shoulder_pan: 90, arm_shoulder_lift: 90, arm_elbow_flex: -96, arm_wrist_flex: 15, arm_wrist_roll: 0, arm_gripper: 0 };
const ARM_UP_FRONT = { arm_shoulder_pan: 110, arm_shoulder_lift: 100, arm_elbow_flex: -6, arm_wrist_flex: 5, arm_wrist_roll: 0, arm_gripper: 0 };
const ARM_UP_BACK = { ...ARM_UP_FRONT, arm_shoulder_pan: -100 };
const armIsUp = (v: Record<string, number>) => (v.arm_shoulder_lift ?? 90) >= 95 && Math.abs((v.arm_elbow_flex ?? -96) + 6) <= 15;
const armIsFlat = (v: Record<string, number>) => (v.arm_shoulder_lift ?? 90) >= 80 && (v.arm_elbow_flex ?? -96) <= -80;
const armReachingNests = (v: Record<string, number>) => (v.gantry_x ?? 0) >= -60 && !armIsFlat(v) && !armIsUp(v);
/** Egg pick waypoints solved against the 3D design (gantry X 0, gripper 30 deg open). */
const EGG_PICKS: { label: string; gantry_y: number; gantry_z: number; arm: [number, number, number, number] }[] = [
  { label: 'Nest 1', gantry_y: 125, gantry_z: -300, arm: [0, -16, 50, -71] },
  { label: 'Nest 2 (front)', gantry_y: 369, gantry_z: -125, arm: [0, 32, -62, -76] },
  { label: 'Nest 2 (back)', gantry_y: 529, gantry_z: -250, arm: [0, 25, -16, -55] },
  { label: 'Nest 3', gantry_y: 780, gantry_z: -175, arm: [15, 39, -49, -72] },
];

const revA: CoopVersion = {
  id: 'CT_COOP_A-revA', model: 'CT_COOP_A', revision: 'A', label: 'CT_COOP_A rev A (Nov 2026)', released: '2026-11-23',
  glb: { base: 'CT_COOP_A_showcase_base.glb', starter: 'CT_COOP_A_showcase_starter.glb', plus: 'CT_COOP_A_showcase_plus.glb', pro: 'CT_COOP_A_showcase_pro.glb', default: 'CT_COOP_A_showcase_plus.glb' },
  exportId: '2026-11-23f',
  summary: 'Demo coop: bedding cassette, fixed roost, DoorCell V1.4 slide door, gantry; Plus and Pro tiers show an SO-101 in the egg hood.',
  moving: [popDoor, gate, leftDoor, rearDoor, eggDoor, eggFlap, gantryY([0, 780]), gantryX(), gantryZ()],
  interlocks: [],
  routines: [],
  notAnimated: ['Vent dampers and fan flap', 'Bedding cassette', 'SO-101 arm joints'],
};

const revB: CoopVersion = {
  id: 'CT_COOP_A-revB', model: 'CT_COOP_A', revision: 'B', label: 'CT_COOP_A rev B (Dec 2026)', released: '2026-12-29',
  glb: { plus: 'CT_COOP_A_showcase_revB.glb', default: 'CT_COOP_A_showcase_revB.glb' },
  exportId: '2026-12-29d',
  summary: 'Open shavings bin level with the door and nests, fold-up roost, nest box lid, SO-101 arm on the gantry beside the tiller, safe nest entrance, rodent mesh and chain link, corrugated roofs.',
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
    gantryY([0, 780], ARM_ON_GANTRY), gantryX(ARM_ON_GANTRY), gantryZ(-110, ARM_ON_GANTRY),
    ...so101OnGantry,
  ],
  interlocks: [
    { id: 'tiller_needs_roost_folded', rule: 'The robot only runs with the roost folded.', ok: (v) => (v.roost ?? -118.9) <= -100 || ((v.gantry_y ?? 0) <= 600 && (v.gantry_z ?? 0) >= -300) },
    { id: 'tiller_down_needs_bin_in', rule: 'The tiller only goes down with the bedding bin pushed in.', ok: (v) => (v.gantry_z ?? 0) >= -300 || (v.bin ?? 0) <= 1 },
    { id: 'tiller_down_inside_bin', rule: 'Below 300 mm down, the tiller stays inside the bin walls (side-side between -750 and 0 mm).', ok: (v) => (v.gantry_z ?? 0) >= -300 || (v.gantry_x ?? 0) >= -750 },
    { id: 'arm_up_while_tilling', rule: 'Below 300 mm down, away from the nests, the arm stands up beside the Z stage.', ok: (v) => (v.gantry_z ?? 0) >= -300 || (v.gantry_x ?? 0) >= -60 || armIsUp(v) },
    { id: 'arm_up_front_only_near_front', rule: 'With the arm stood up and turned to the front, the robot stays within 700 mm back (beyond that the arm would hit the back framing).', ok: (v) => !armIsUp(v) || (v.arm_shoulder_pan ?? 90) < 0 || (v.gantry_y ?? 0) <= 700 },
    { id: 'arm_clear_of_bridge', rule: 'The arm stands up only with the robot 280 mm or more down, and lies flat only 50 mm or more down, clear of the bridge.', ok: (v) => (!armIsUp(v) || (v.gantry_z ?? -110) <= -280) && (!armIsFlat(v) || (v.gantry_z ?? -110) <= -50) },
    { id: 'nests_empty_for_arm_and_lid', rule: 'The arm reaches into the nests, and the nest lid moves, only when all three nests read empty and the entrance beam is clear.', ok: (v) => ((v.nest_occupied ?? 0) === 0 && (v.nest_beam_broken ?? 0) === 0) || (!armReachingNests(v) && (v.nest_lid ?? 0) >= -1) },
    { id: 'no_hens_inside_for_robot', rule: 'The robot moves only when the camera headcount shows no hens inside the coop.', ok: (v) => (v.hens_inside ?? 0) === 0 },
  ],
  sensors: [
    { id: 'nest_occupied', label: 'Nest occupancy, one per nest', kind: 'occupancy', where: 'Time-of-flight sensor under the nest lid, looking down into each nest', proposed: true },
    { id: 'nest_beam_broken', label: 'Nest entrance beam', kind: 'beam', where: 'IR break beam along the 955 mm nest entrance, 40 mm above the sill', proposed: true },
    { id: 'hens_inside', label: 'Hen headcount', kind: 'camera', where: 'Coop camera (the arm service already refuses motion unless it reads 0)' },
    { id: 'nest_lid_closed', label: 'Nest lid closed', kind: 'reed', where: 'Reed switch on the lid' },
    { id: 'bin_home', label: 'Bin in', kind: 'limit', where: 'Limit switch at the end of the bin slide' },
  ],
  arms: [
    { id: 'so101_gantry', label: 'SO-101 on the gantry', mount: 'Aluminum plate under the Z stage, beside the tiller', driver: { armType: 'lerobot', robotType: 'so101_follower' }, modeled: true, reach: 'All four egg spots in the three nests through the nest entrance, and the whole bedding bin', note: 'Six joints from the SO-101 URDF; the 3D design checks egg picks, tilling and parking for clashes.' },
    { id: 'none', label: 'Gantry and tiller only', mount: '-', driver: { armType: 'none' }, modeled: true, reach: 'Bedding only; eggs collected by hand through the nest lid', note: 'Lower cost. Hide the arm in the demo to see it.' },
    { id: 'so100_gantry', label: 'SO-100 on the gantry', mount: 'Same plate as the SO-101', driver: { armType: 'lerobot', robotType: 'so100_follower' }, modeled: false, reach: 'About the same as the SO-101', note: 'Same frame size as the SO-101; drives with the same arm service.' },
    { id: 'koch_gantry', label: 'Koch v1.1 on the gantry', mount: 'Needs its own plate', driver: { armType: 'lerobot', robotType: 'koch_follower' }, modeled: false, reach: 'Not checked', note: 'Supported by the arm service (Dynamixel); no model or clash check yet.' },
  ],
  routines: [
    {
      id: 'bedding_turn', label: 'Turn the bedding',
      about: 'Arm stood up, tiller down 450 mm (tines 95 mm above the bin floor), rows side to side across the bin, then park. The arm turns from front to back between rows 4 and 5.',
      steps: [
        { label: 'Fold roost', set: { roost: -118.9, bin: 0 } },
        { label: 'Go to start', set: { gantry_z: -110, gantry_x: -750, gantry_y: 0, ...ARM_FLAT } },
        { label: 'Lower to 300 mm', set: { gantry_z: -300 } },
        { label: 'Stand the arm up', set: { ...ARM_UP_FRONT } },
        { label: 'Tiller down', set: { gantry_z: -450 } },
        ...[0, 1, 2, 3, 4, 5, 6].flatMap((i) => {
          const y = Math.round((780 / 6) * i);
          const row = [{ label: `Row ${i + 1}`, set: { gantry_y: y, gantry_x: i % 2 === 0 ? 0 : -750 } as Record<string, number> }];
          if (i === 3) row.push({ label: 'Turn the arm to the back', set: { gantry_x: -750, ...ARM_UP_BACK } });
          return row;
        }),
        { label: 'Up to 300 mm', set: { gantry_z: -300 } },
        { label: 'Lay the arm flat', set: { gantry_y: 0, ...ARM_FLAT } },
        { label: 'Park', set: { gantry_z: -110, gantry_x: 0, gantry_y: 0 } },
      ],
    },
    {
      id: 'bedding_level', label: 'Level the bedding',
      about: 'Arm stood up, tiller tips at the bedding surface (356 mm down), three passes along the bin.',
      steps: [
        { label: 'Fold roost', set: { roost: -118.9, bin: 0 } },
        { label: 'Go to start', set: { gantry_z: -300, gantry_x: -750, gantry_y: 0, ...ARM_FLAT } },
        { label: 'Stand the arm up', set: { ...ARM_UP_FRONT } },
        { label: 'Tiller to surface', set: { gantry_z: -356 } },
        { label: 'Pass 1', set: { gantry_y: 390 } },
        { label: 'Turn the arm to the back', set: { ...ARM_UP_BACK } },
        { label: 'Pass 1 end', set: { gantry_y: 780 } },
        { label: 'Shift', set: { gantry_x: -375 } },
        { label: 'Pass 2', set: { gantry_y: 0, ...ARM_UP_FRONT } },
        { label: 'Shift', set: { gantry_x: 0 } },
        { label: 'Pass 3', set: { gantry_y: 390 } },
        { label: 'Up to 300 mm', set: { gantry_z: -300 } },
        { label: 'Lay the arm flat', set: { gantry_y: 0, ...ARM_FLAT } },
        { label: 'Park', set: { gantry_z: -110, gantry_x: 0 } },
      ],
    },
    {
      id: 'egg_pick', label: 'Collect eggs',
      about: 'Checks the nests are empty of hens, then the arm reaches through the nest entrance for each egg. Where the arm puts the eggs (a tray) is not modeled yet.',
      steps: [
        { label: 'Lid closed, nests empty', set: { nest_lid: 0, roost: -118.9 } },
        { label: 'Arm flat, robot to the nest wall', set: { ...ARM_FLAT, gantry_x: 0, gantry_z: -110 } },
        ...EGG_PICKS.flatMap((e): CoopRoutineStep[] => [
          { label: `Line up with ${e.label}`, set: { gantry_y: e.gantry_y, gantry_z: e.gantry_z } },
          { label: `Reach into ${e.label}`, set: { arm_shoulder_pan: e.arm[0], arm_shoulder_lift: e.arm[1], arm_elbow_flex: e.arm[2], arm_wrist_flex: e.arm[3], arm_gripper: 30 } },
          { label: 'Grip the egg', set: { arm_gripper: 5 } },
          { label: 'Lift out', set: { ...ARM_FLAT, arm_gripper: 5 } },
        ]),
        { label: 'Park', set: { ...ARM_FLAT, gantry_z: -110, gantry_y: 0 } },
      ],
    },
    {
      id: 'clean_out', label: 'Bedding clean-out',
      about: 'Park the robot, open the rear door and slide the bin out.',
      steps: [
        { label: 'Park', set: { gantry_z: -110, gantry_x: 0, gantry_y: 0, ...ARM_FLAT } },
        { label: 'Open rear door', set: { service_door_rear: -95 } },
        { label: 'Slide bin out', set: { bin: 600 } },
        { label: 'Slide bin in', set: { bin: 0 } },
        { label: 'Close rear door', set: { service_door_rear: 0 } },
      ],
    },
  ],
  notAnimated: ['Vent dampers and fan flap', 'Egg tray for the arm (not designed yet)'],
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
