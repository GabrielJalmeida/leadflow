/**
 * Office layout — the single source of truth for every coordinate in the 3D office.
 *
 * Conventions
 *  - Y is up, units are meters, the floor top is at y = 0.
 *  - The walkable floor is the rectangle x ∈ [-13, 13], z ∈ [-9, 9] (26 × 18 m).
 *  - The two "back" walls (the ones the default isometric camera looks at) are the
 *    wall along z = -9 (BACK wall, spans x) and the wall along x = -13 (LEFT wall, spans z).
 *    The front sides (x = +13 and z = +9) are open so the camera sees inside (diorama cut-away).
 *  - yaw is a rotation around +Y. yaw = 0 means "facing +Z"; the facing direction of a yaw is
 *    (sin(yaw), cos(yaw)) in (x, z). yaw = π faces -Z (towards the back wall), π/2 faces +X.
 *
 * Zones (top view, +x to the right, +z towards the camera):
 *
 *   z=-9 ┌──────────────── back wall (windows, bookshelf, logo, kitchen) ─────────────┐
 *        │ MEETING ROOM (glass) │ rack shelf  LOGO  window cooler  KITCHEN counter    │
 *        │  x∈[-13,-6] z∈[-9,-3.4]│                                   island + stools │
 *  door ─┤ ENTRANCE (door at x=-13, z=-1.6)   DESK CLUSTER A (slots 0-5)             │
 *        │                                                    DESK CLUSTER B (6-9)   │
 *        │ LOUNGE: sofa, armchairs, rug, beanbag   PING-PONG          cafe table     │
 *        │          COLLAB CORNER (rolling whiteboard, poufs)  ARCADE · beanbags     │
 *   z=+9 └──────────────────────────────── open front ──────────────────────────────┘
 *
 * Everything that blocks walking is listed in OBSTACLES (axis-aligned footprints). The nav
 * grid (./nav) is built from those footprints + walls, so renderers and navigation can't drift
 * apart as long as furniture renderers read their placement from this file.
 */
import { DESK_COUNT } from '../../shared/protocol.ts';

export interface Vec2 {
  x: number;
  z: number;
}

/** Axis-aligned footprint on the floor plane. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  tag: string;
}

export const FLOOR = { minX: -13, maxX: 13, minZ: -9, maxZ: 9 } as const;
/** The floating slab extends slightly past the walkable floor (walls sit on it). */
export const SLAB = { minX: -13.2, maxX: 13.25, minZ: -9.2, maxZ: 9.25, thickness: 0.5 } as const;
export const WALL = { height: 3, thickness: 0.2 } as const;
/** Character collision radius used to inflate obstacles in the nav grid. */
export const AGENT_RADIUS = 0.25;
/** Extra margin kept from the open (front) floor edges so nobody walks on the rim. */
export const FRONT_EDGE_MARGIN = 0.4;

const PI = Math.PI;

/** Facing direction (unit vector on the floor) for a yaw. */
export function yawDir(yaw: number): Vec2 {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** Yaw that faces from `from` towards `to`. */
export function yawTowards(from: Vec2, to: Vec2): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

function rectAt(x: number, z: number, w: number, d: number, tag: string): Rect {
  return { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, tag };
}

/** Axis-aligned bounds of a w × d footprint rotated by yaw around its center. */
function rotatedRect(x: number, z: number, w: number, d: number, yaw: number, tag: string): Rect {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return rectAt(x, z, w * c + d * s, w * s + d * c, tag);
}

/* --------------------------------- Walls ---------------------------------- */

export interface Opening {
  /** Start/end along the wall axis (x for the back wall, z for the left wall). */
  from: number;
  to: number;
  bottom: number;
  top: number;
  kind: 'window' | 'door';
}

/** Back wall: along x at z = -9 (inner face). Wall body occupies z ∈ [-9.2, -9.0]. */
export const BACK_WALL = { z: -9, from: -13.2, to: 13.25 } as const;
export const BACK_WALL_OPENINGS: Opening[] = [
  { from: -11.1, to: -7.9, bottom: 0.9, top: 2.5, kind: 'window' }, // meeting room window
  { from: 3.6, to: 5.8, bottom: 0.8, top: 2.5, kind: 'window' }, // workspace window (look-outside POI)
  { from: 8.4, to: 11.4, bottom: 1.3, top: 2.5, kind: 'window' }, // kitchen window above the counter
];

/** Left wall: along z at x = -13 (inner face). Wall body occupies x ∈ [-13.2, -13.0]. */
export const LEFT_WALL = { x: -13, from: -9.2, to: 9.25 } as const;
export const DOOR = {
  /** Door opening center on the left wall. */
  x: -13,
  z: -1.6,
  width: 1.3,
  height: 2.2,
  /** Where new characters appear (just inside the door). */
  spawn: { x: -12.45, z: -1.6 } as Vec2,
  /** A point outside the door; characters walk there (straight line) when they leave. */
  outside: { x: -14.3, z: -1.6 } as Vec2,
} as const;
export const LEFT_WALL_OPENINGS: Opening[] = [
  { from: DOOR.z - DOOR.width / 2, to: DOOR.z + DOOR.width / 2, bottom: 0, top: DOOR.height, kind: 'door' },
  { from: 3.4, to: 6.6, bottom: 0.8, top: 2.5, kind: 'window' }, // lounge window
];

/** Where disconnected agents gather (near the door) before being removed. */
export const EXIT_SPOTS: Vec2[] = [
  { x: -11.5, z: -2.5 },
  { x: -11.5, z: -0.7 },
  { x: -10.6, z: -1.6 },
  { x: -10.5, z: -2.7 },
  { x: -10.5, z: -0.5 },
  { x: -9.6, z: -1.6 },
  { x: -9.6, z: -2.6 },
  { x: -9.6, z: -0.6 },
];

/* --------------------------------- Desks ---------------------------------- */

export const DESK = {
  width: 1.5,
  depth: 0.72,
  height: 0.72,
  /** Distance from the desk's user-side edge to the chair center. */
  seatGap: 0.42,
  /** Distance from the chair center to the side standing spot (along the desk axis). */
  sideOffset: 0.8,
  chairSeatHeight: 0.47,
} as const;

export interface DeskLayout {
  /** Engine desk index (AgentSnapshot.deskIndex). `DESKS[i].index === i`. */
  index: number;
  /** Physical slot in build order (cluster A row F, A row B, B row F, B row B). Drives per-desk decor. */
  slot: number;
  /** Desk top center. */
  x: number;
  z: number;
  /** Direction the seated user faces (towards the monitors). */
  yaw: number;
  /** Chair center (walkable; also the standing approach point). */
  seat: Vec2;
  /** Standing spot beside the desk (waiting / celebrating / idle). */
  side: Vec2;
  sideYaw: number;
  monitors: 1 | 2;
  cluster: 'A' | 'B';
}

export interface DeskCluster {
  id: 'A' | 'B';
  /** Center of the cluster (the partition line between the two facing rows). */
  cx: number;
  cz: number;
  /** Desk centers along x. */
  xs: number[];
}

/**
 * Two "bench" clusters: each has two rows of desks back-to-back with a low partition between.
 *  - Row F users sit on the +z side and face -z (yaw π): the camera sees their backs and screens.
 *  - Row B users sit on the -z side and face +z (yaw 0): the camera sees their faces.
 * Physical slots (build order): A/F = 0,1,2 · A/B = 3,4,5 · B/F = 6,7 · B/B = 8,9.
 * Engine desk indices are mapped onto those slots through DESK_ORDER (see below).
 */
export const DESK_CLUSTERS: DeskCluster[] = [
  { id: 'A', cx: 2.0, cz: -2.4, xs: [0.4, 2.0, 3.6] },
  { id: 'B', cx: 8.4, cz: 2.6, xs: [7.6, 9.2] },
];

/**
 * Engine deskIndex -> physical slot. The engine hands out the lowest free index, so the first
 * agents (main session + its first subagents) get 0, 1, 2, 3… A naive mapping packed them all
 * into one row of cluster A where they (and their name tags) overlapped. This permutation:
 *  - 0 -> A/B right (3.6): the main agent faces the camera, top-right of the workspace;
 *  - 1 -> B/F left (7.6), 2 -> A/F left (0.4), 3 -> B/B right (9.2): the next agents alternate
 *    clusters and rows, so 3–4 agents cover both clusters and both rows while staying in the
 *    workspace (same neighbourhood as their parent);
 *  - on screen (45° isometric view) the first four form a loose rectangle instead of a column,
 *    so characters and their name tags don't stack on top of each other;
 *  - 4..9 fill the remaining seats, still alternating clusters.
 * Slots: A/F 0,1,2 (x 0.4, 2.0, 3.6) · A/B 3,4,5 · B/F 6,7 (x 7.6, 9.2) · B/B 8,9.
 * Must be a permutation of 0..DESK_COUNT-1 (checked at load time and in nav.test.ts).
 */
export const DESK_ORDER: readonly number[] = [5, 6, 0, 9, 3, 7, 2, 8, 4, 1];

function buildDesks(): DeskLayout[] {
  const slots = buildDeskSlots();
  if (DESK_ORDER.length !== slots.length || new Set(DESK_ORDER).size !== slots.length || DESK_ORDER.some((s) => !(s >= 0 && s < slots.length))) {
    throw new Error('DESK_ORDER must be a permutation of the physical desk slots.');
  }
  return DESK_ORDER.map((slot, index) => ({ ...slots[slot], index }));
}

function buildDeskSlots(): DeskLayout[] {
  const desks: DeskLayout[] = [];
  const halfGap = 0.01; // half partition thickness
  for (const c of DESK_CLUSTERS) {
    for (const row of ['F', 'B'] as const) {
      const sign = row === 'F' ? 1 : -1;
      for (const x of c.xs) {
        const deskZ = c.cz + sign * (halfGap + DESK.depth / 2);
        const edgeZ = c.cz + sign * (halfGap + DESK.depth);
        const seat = { x, z: edgeZ + sign * DESK.seatGap };
        const side = { x: x + sign * DESK.sideOffset, z: seat.z };
        const index = desks.length;
        desks.push({
          index,
          slot: index,
          x,
          z: deskZ,
          yaw: row === 'F' ? PI : 0,
          seat,
          side,
          sideYaw: yawTowards(side, { x, z: deskZ }),
          monitors: index % 3 === 1 ? 1 : 2,
          cluster: c.id,
        });
      }
    }
  }
  return desks;
}

export const DESKS: DeskLayout[] = buildDesks();
if (DESKS.length !== DESK_COUNT) {
  throw new Error(`Office layout must define exactly ${DESK_COUNT} desks (got ${DESKS.length}).`);
}

/** Footprint of a whole desk cluster (both rows + partition). */
export function clusterRect(c: DeskCluster): Rect {
  const minX = Math.min(...c.xs) - DESK.width / 2;
  const maxX = Math.max(...c.xs) + DESK.width / 2;
  const half = 0.01 + DESK.depth;
  return { minX, maxX, minZ: c.cz - half, maxZ: c.cz + half, tag: `desks-${c.id}` };
}

/* ------------------------------- Furniture -------------------------------- */

export type PlantSize = 's' | 'm' | 'l';
export interface PlantPlacement {
  x: number;
  z: number;
  size: PlantSize;
  /** Visual variant (pot + foliage style). */
  variant: number;
}

export const PLANT_FOOTPRINT: Record<PlantSize, number> = { s: 0.4, m: 0.55, l: 0.75 };

/** Fixed furniture placements (centers; w along x, d along z unless rotated by yaw). */
export const PLACES = {
  serverRack: { x: -4.9, z: -8.55, w: 0.7, d: 0.8, h: 2.0 },
  bookshelf: { x: -2.4, z: -8.73, w: 2.2, d: 0.45, h: 2.2 },
  credenza: { x: 1.2, z: -8.75, w: 2.6, d: 0.45, h: 0.62 },
  /** Logo panel on the back wall (flat, not an obstacle). */
  logo: { x: 1.2, y: 1.95, w: 3.6, h: 1.1 },
  waterCooler: { x: 6.4, z: -8.6, w: 0.5, d: 0.5 },
  counter: { x: 9.6, z: -8.675, w: 4.8, d: 0.65, h: 0.92 },
  coffeeMachineX: 8.0,
  sinkX: 10.4,
  fridge: { x: 12.45, z: -8.6, w: 0.8, d: 0.75, h: 1.95 },
  island: { x: 10.0, z: -5.9, w: 2.2, d: 0.8, h: 1.0 },
  stools: [
    { x: 9.4, z: -4.95 },
    { x: 10.6, z: -4.95 },
  ] as Vec2[],
  meetingTable: { x: -9.6, z: -6.2, w: 3.0, d: 1.3, h: 0.74 },
  /** Meeting room TV on the left wall (x = -13), centered at z. */
  tv: { z: -6.2, y: 1.55, w: 2.1, h: 1.2 },
  sofa: { x: -8.6, z: 1.95, w: 2.6, d: 0.95, yaw: 0 },
  coffeeTable: { x: -8.6, z: 4.0, w: 1.4, d: 0.8, h: 0.4 },
  armchairs: [
    { x: -11.2, z: 4.2, yaw: PI / 2 },
    { x: -6.0, z: 4.2, yaw: -PI / 2 },
  ],
  armchairSize: 0.95,
  beanbag: { x: -6.3, z: 7.3, r: 0.45 },
  floorLamp: { x: -11.9, z: 2.0 },
  loungeRug: { x: -8.6, z: 4.3, w: 5.8, d: 4.6 },
  doorMat: { x: -12.3, z: -1.6, w: 1.0, d: 1.5 },
  pingPong: { x: 1.6, z: 5.4, w: 2.74, d: 1.525 },
  cafeTable: { x: 11.6, z: 6.0, r: 0.45 },
  coatRack: { x: -12.5, z: -2.85 },
  /**
   * Collab corner (front, left of the ping-pong table): round rug, a whiteboard on wheels angled
   * towards the camera (yaw π/4) and two poufs facing it.
   */
  collabRug: { x: -3.5, z: 5.9, r: 1.45 },
  rollingBoard: { x: -4.3, z: 5.1, w: 1.32, d: 0.55, yaw: PI / 4 },
  poufs: [
    { x: -3.55, z: 6.45, color: 'mustard' },
    { x: -2.85, z: 5.75, color: 'teal' },
  ] as const,
  poufR: 0.26,
  poufH: 0.4,
  /** Arcade cabinets (front, right of the collab corner); screens face +x (yaw π/2). */
  arcades: [
    { x: -0.3, z: 7.45, variant: 0 },
    { x: -0.3, z: 8.15, variant: 1 },
  ] as const,
  /** Cabinet size in its local frame (w across the screen, d front-to-back). */
  arcadeSize: { w: 0.66, d: 0.62, h: 1.95 },
  /** Ping-pong spectator beanbags (front of the table). */
  spectatorBeanbags: [
    { x: 2.5, z: 7.8, color: 'terracotta' },
    { x: 3.65, z: 7.55, color: 'mustard' },
  ] as const,
  /** Wall clock above the door (left wall). */
  clock: { z: DOOR.z, y: 2.68 },
  /** Kitchen tiles area (visual only). */
  kitchenFloor: { minX: 6.0, maxX: 13, minZ: -9, maxZ: -4.2 },
  /** Meeting room carpet (visual only). */
  meetingFloor: { minX: -13, maxX: -6, minZ: -9, maxZ: -3.4 },
  plants: [
    { x: -12.35, z: -8.4, size: 'l', variant: 0 },
    { x: -6.55, z: -8.45, size: 'm', variant: 1 },
    { x: -4.0, z: -8.6, size: 's', variant: 2 },
    { x: 3.15, z: -8.55, size: 'm', variant: 3 },
    { x: 12.45, z: -3.8, size: 'm', variant: 4 },
    { x: 12.4, z: 8.4, size: 'l', variant: 5 },
    { x: 5.6, z: 8.45, size: 'm', variant: 1 },
    { x: -3.8, z: 8.45, size: 'm', variant: 2 },
    { x: -12.4, z: 8.4, size: 'l', variant: 3 },
    { x: -12.45, z: 0.5, size: 'm', variant: 0 },
    { x: 5.4, z: -0.2, size: 'l', variant: 4 },
    { x: -5.4, z: -4.0, size: 's', variant: 5 },
    { x: 12.5, z: -7.4, size: 's', variant: 1 },
    { x: -1.55, z: 8.4, size: 'm', variant: 0 },
    { x: -5.25, z: 8.35, size: 'l', variant: 4 },
  ] as PlantPlacement[],
} as const;

/** Meeting room glass partitions (thin rects). The z = -3.4 wall has a doorway at x ∈ [-7.8, -6.4]. */
export const MEETING_ROOM = {
  minX: -13,
  maxX: -6,
  minZ: -9,
  maxZ: -3.4,
  doorway: { from: -7.8, to: -6.4 },
  glassThickness: 0.06,
} as const;

export const GLASS_WALLS: Rect[] = [
  { minX: -6.03, maxX: -5.97, minZ: -9, maxZ: -3.4, tag: 'glass-east' },
  { minX: -13, maxX: MEETING_ROOM.doorway.from, minZ: -3.43, maxZ: -3.37, tag: 'glass-south-a' },
  { minX: MEETING_ROOM.doorway.to, maxX: -5.97, minZ: -3.43, maxZ: -3.37, tag: 'glass-south-b' },
];

/** Meeting chairs: 3 per long side of the table, facing the table. */
export const MEETING_CHAIRS: { x: number; z: number; yaw: number }[] = [-10.6, -9.6, -8.6].flatMap((x) => [
  { x, z: PLACES.meetingTable.z - 1.05, yaw: 0 },
  { x, z: PLACES.meetingTable.z + 1.05, yaw: PI },
]);

export const CAFE_CHAIRS: { x: number; z: number; yaw: number }[] = [
  { x: PLACES.cafeTable.x, z: PLACES.cafeTable.z - 0.85, yaw: 0 },
  { x: PLACES.cafeTable.x, z: PLACES.cafeTable.z + 0.85, yaw: PI },
];

/** Hanging lamps (x, z, kind). */
export const HANGING_LAMPS: { x: number; z: number; kind: 'dome' | 'linear' | 'globe' }[] = [
  ...DESK_CLUSTERS.flatMap((c) => c.xs.map((x) => ({ x, z: c.cz, kind: 'dome' as const }))),
  { x: PLACES.meetingTable.x, z: PLACES.meetingTable.z, kind: 'linear' },
  { x: PLACES.coffeeTable.x, z: PLACES.coffeeTable.z, kind: 'globe' },
  { x: 9.4, z: PLACES.island.z, kind: 'globe' },
  { x: 10.6, z: PLACES.island.z, kind: 'globe' },
];

/* ------------------------------- Obstacles -------------------------------- */

function buildObstacles(): Rect[] {
  const p = PLACES;
  const list: Rect[] = [
    ...DESK_CLUSTERS.map(clusterRect),
    rectAt(p.serverRack.x, p.serverRack.z, p.serverRack.w, p.serverRack.d, 'server-rack'),
    rectAt(p.bookshelf.x, p.bookshelf.z, p.bookshelf.w, p.bookshelf.d, 'bookshelf'),
    rectAt(p.credenza.x, p.credenza.z, p.credenza.w, p.credenza.d, 'credenza'),
    rectAt(p.waterCooler.x, p.waterCooler.z, p.waterCooler.w, p.waterCooler.d, 'water-cooler'),
    rectAt(p.counter.x, p.counter.z, p.counter.w, p.counter.d, 'counter'),
    rectAt(p.fridge.x, p.fridge.z, p.fridge.w, p.fridge.d, 'fridge'),
    rectAt(p.island.x, p.island.z, p.island.w, p.island.d, 'island'),
    rectAt(p.meetingTable.x, p.meetingTable.z, p.meetingTable.w, p.meetingTable.d, 'meeting-table'),
    rectAt(p.sofa.x, p.sofa.z, p.sofa.w, p.sofa.d, 'sofa'),
    rectAt(p.coffeeTable.x, p.coffeeTable.z, p.coffeeTable.w, p.coffeeTable.d, 'coffee-table'),
    ...p.armchairs.map((a, i) => rectAt(a.x, a.z, p.armchairSize, p.armchairSize, `armchair-${i}`)),
    rectAt(p.beanbag.x, p.beanbag.z, p.beanbag.r * 2, p.beanbag.r * 2, 'beanbag'),
    rectAt(p.floorLamp.x, p.floorLamp.z, 0.4, 0.4, 'floor-lamp'),
    rectAt(p.pingPong.x, p.pingPong.z, p.pingPong.w, p.pingPong.d, 'ping-pong'),
    rectAt(p.cafeTable.x, p.cafeTable.z, p.cafeTable.r * 2, p.cafeTable.r * 2, 'cafe-table'),
    rectAt(p.coatRack.x, p.coatRack.z, 0.4, 0.4, 'coat-rack'),
    rotatedRect(p.rollingBoard.x, p.rollingBoard.z, p.rollingBoard.w, p.rollingBoard.d, p.rollingBoard.yaw, 'rolling-board'),
    ...p.poufs.map((q, i) => rectAt(q.x, q.z, p.poufR * 2, p.poufR * 2, `pouf-${i}`)),
    // Cabinets are rotated by π/2: local depth runs along x.
    ...p.arcades.map((a, i) => rectAt(a.x, a.z, p.arcadeSize.d, p.arcadeSize.w, `arcade-${i}`)),
    ...p.spectatorBeanbags.map((b, i) => rectAt(b.x, b.z, p.beanbag.r * 2, p.beanbag.r * 2, `spectator-beanbag-${i}`)),
    ...p.plants.map((pl, i) => rectAt(pl.x, pl.z, PLANT_FOOTPRINT[pl.size], PLANT_FOOTPRINT[pl.size], `plant-${i}`)),
    ...GLASS_WALLS,
  ];
  return list;
}

export const OBSTACLES: Rect[] = buildObstacles();

/* ---------------------------- Points of interest --------------------------- */

export type PoiActivity = 'relax' | 'mug' | 'drink' | 'look' | 'read' | 'play' | 'idle' | 'work' | 'arcade';

export interface Poi {
  id: string;
  /** Walkable point the character pathfinds to. */
  approach: Vec2;
  /** Final seated position (may lie inside a furniture footprint, e.g. a sofa). */
  seat?: { x: number; z: number; y: number };
  /** Facing once settled. */
  yaw: number;
  activity: PoiActivity;
  /** Dwell time range in seconds (wandering). */
  dwell: [number, number];
  /** Used by available agents when wandering. */
  wander: boolean;
  /** Can host an agent that has no desk (deskIndex -1). */
  overflow: boolean;
}

function sitPoi(id: string, seat: Vec2, seatY: number, yaw: number, approach: Vec2 | null, activity: PoiActivity, dwell: [number, number], wander = true, overflow = false): Poi {
  return { id, approach: approach ?? { x: seat.x, z: seat.z }, seat: { x: seat.x, z: seat.z, y: seatY }, yaw, activity, dwell, wander, overflow };
}

function standPoi(id: string, at: Vec2, yaw: number, activity: PoiActivity, dwell: [number, number]): Poi {
  return { id, approach: at, yaw, activity, dwell, wander: true, overflow: false };
}

function buildPois(): Poi[] {
  const p = PLACES;
  const sofaSeatZ = p.sofa.z + 0.05;
  const sofaApproachZ = p.sofa.z + p.sofa.d / 2 + 0.43;
  const pois: Poi[] = [
    // Lounge
    sitPoi('sofa-1', { x: p.sofa.x - 0.65, z: sofaSeatZ }, 0.42, 0, { x: p.sofa.x - 0.65, z: sofaApproachZ }, 'relax', [9, 16]),
    sitPoi('sofa-2', { x: p.sofa.x + 0.65, z: sofaSeatZ }, 0.42, 0, { x: p.sofa.x + 0.65, z: sofaApproachZ }, 'relax', [9, 16]),
    sitPoi('armchair-1', { x: p.armchairs[0].x - 0.05, z: p.armchairs[0].z }, 0.42, PI / 2, { x: -10.25, z: p.armchairs[0].z }, 'relax', [8, 14]),
    sitPoi('armchair-2', { x: p.armchairs[1].x + 0.05, z: p.armchairs[1].z }, 0.42, -PI / 2, { x: -6.95, z: p.armchairs[1].z }, 'relax', [8, 14]),
    sitPoi('beanbag', { x: p.beanbag.x, z: p.beanbag.z }, 0.3, yawTowards(p.beanbag, p.loungeRug), { x: -7.05, z: 6.4 }, 'relax', [8, 14]),
    standPoi('window-lounge', { x: -12.3, z: 5.7 }, -PI / 2, 'look', [5, 9]),
    // Kitchen
    standPoi('coffee', { x: p.coffeeMachineX, z: -7.75 }, PI, 'mug', [5, 9]),
    standPoi('water', { x: p.waterCooler.x, z: -7.85 }, PI, 'drink', [4, 7]),
    ...p.stools.map((s, i) => sitPoi(`stool-${i + 1}`, s, 0.66, PI, null, 'mug', [7, 12])),
    // Workspace
    standPoi('window-center', { x: 4.7, z: -8.2 }, PI, 'look', [5, 9]),
    standPoi('bookshelf', { x: p.bookshelf.x, z: -7.95 }, PI, 'read', [6, 10]),
    // Ping-pong (two players)
    standPoi('pingpong-1', { x: p.pingPong.x - p.pingPong.w / 2 - 0.65, z: p.pingPong.z }, PI / 2, 'play', [10, 16]),
    standPoi('pingpong-2', { x: p.pingPong.x + p.pingPong.w / 2 + 0.65, z: p.pingPong.z }, -PI / 2, 'play', [10, 16]),
    // Cafe table
    ...CAFE_CHAIRS.map((c, i) => sitPoi(`cafe-${i + 1}`, c, 0.47, c.yaw, null, 'mug', [8, 13])),
    // Collab corner: someone studying the rolling whiteboard, two poufs facing it
    standPoi('whiteboard', { x: -3.3, z: 4.25 }, yawTowards({ x: -3.3, z: 4.25 }, p.rollingBoard) + 0.5, 'look', [6, 10]),
    sitPoi('pouf-1', p.poufs[0], p.poufH, yawTowards(p.poufs[0], p.rollingBoard), { x: -3.2, z: 7.1 }, 'idle', [8, 14]),
    sitPoi('pouf-2', p.poufs[1], p.poufH, yawTowards(p.poufs[1], p.rollingBoard), { x: -2.2, z: 6.1 }, 'idle', [8, 14]),
    // Arcade cabinets (players stand in front of the screens, facing -x)
    ...p.arcades.map((a, i) => standPoi(`arcade-${i + 1}`, { x: a.x + p.arcadeSize.d / 2 + 0.55, z: a.z }, -PI / 2, 'arcade', [8, 14])),
    // Ping-pong spectators
    ...p.spectatorBeanbags.map((b, i) =>
      sitPoi(`spectator-${i + 1}`, b, 0.3, yawTowards(b, p.pingPong), { x: b.x, z: b.z - 0.95 }, 'relax', [8, 14]),
    ),
    // Loiter spots (fallback when everything else is taken)
    standPoi('loiter-1', { x: 5.8, z: -4.0 }, -PI / 4, 'idle', [4, 7]),
    standPoi('loiter-2', { x: -3.2, z: 0.8 }, PI / 4, 'idle', [4, 7]),
    standPoi('loiter-3', { x: 11.4, z: 0.2 }, -PI / 2, 'idle', [4, 7]),
    standPoi('loiter-4', { x: 6.4, z: 6.6 }, PI, 'idle', [4, 7]),
    standPoi('loiter-5', { x: -4.4, z: -6.0 }, PI / 2, 'idle', [4, 7]),
  ];
  // Overflow seats: meeting room chairs (agents without a desk work there on a laptop).
  MEETING_CHAIRS.forEach((c, i) => {
    pois.push(sitPoi(`meeting-${i + 1}`, c, DESK.chairSeatHeight, c.yaw, null, 'work', [10, 20], false, true));
  });
  return pois;
}

export const POIS: Poi[] = buildPois();
export const POI_BY_ID: Record<string, Poi> = Object.fromEntries(POIS.map((p) => [p.id, p]));

/** Ping-pong POI ids (the ball animates only when both are occupied by players). */
export const PING_PONG_POIS = ['pingpong-1', 'pingpong-2'] as const;
