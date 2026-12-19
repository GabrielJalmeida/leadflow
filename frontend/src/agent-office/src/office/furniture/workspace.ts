/**
 * Workspace: 10 desks (desk, ergonomic chair, monitors, keyboard, mouse, mug, small items).
 * Desk-local frame: origin at the desk center on the floor, rotated by desk.yaw so local +z
 * points from the user towards the monitors. The user sits at local z = -(depth/2 + seatGap).
 */
import { DESK, DESKS, type DeskLayout } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import type { Kit } from './kit.ts';

export interface MonitorSpec {
  /** Desk-local position of the monitor body center. */
  x: number;
  y: number;
  z: number;
  /** Rotation around Y (angled towards the user). */
  ry: number;
  w: number;
  h: number;
  /** Which half of the desk's screen canvas this monitor shows (0 = top, 1 = bottom). */
  slot: 0 | 1;
}

export const MONITOR_DEPTH = 0.03;
export const MONITOR_BEZEL = 0.018;

export function deskMonitors(desk: DeskLayout): MonitorSpec[] {
  if (desk.monitors === 1) return [{ x: 0, y: 1.04, z: 0.17, ry: 0, w: 0.8, h: 0.44, slot: 0 }];
  return [
    { x: -0.31, y: 1.0, z: 0.16, ry: -0.17, w: 0.56, h: 0.34, slot: 0 },
    { x: 0.31, y: 1.0, z: 0.16, ry: 0.17, w: 0.56, h: 0.34, slot: 1 },
  ];
}

const CHAIR_COLORS = [PALETTE.teal, PALETTE.tealDark, PALETTE.graphiteSoft, PALETTE.sageDark];
const MUG_COLORS = [PALETTE.terracotta, PALETTE.cream, PALETTE.mustard, PALETTE.teal, '#7FB8FF', PALETTE.blush];

/** Office chair at the current kit frame origin, facing local +z. */
export function officeChair(kit: Kit, color: string): void {
  // 5-star base
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    kit.box('satin', PALETTE.graphite, 0.04, 0.03, 0.3, Math.sin(a) * 0.14, 0.06, Math.cos(a) * 0.14, { ry: a, cast: false });
    kit.sphere('satin', PALETTE.charcoal, 0.03, 0.03, 0.03, Math.sin(a) * 0.28, 0.03, Math.cos(a) * 0.28, { seg: 8, cast: false, detail: true });
  }
  kit.cyl('metal', PALETTE.metal, 0.025, 0.025, 0.32, 0, 0.23, 0, { seg: 10 });
  // seat + back
  kit.rbox('fabric', color, 0.47, 0.08, 0.45, 0.035, 0, 0.43, 0);
  kit.box('satin', PALETTE.graphite, 0.05, 0.32, 0.03, 0, 0.6, -0.24);
  kit.rbox('fabric', color, 0.45, 0.48, 0.07, 0.035, 0, 0.8, -0.25, { rx: -0.1 });
  // armrests
  for (const s of [-1, 1]) {
    kit.box('satin', PALETTE.graphite, 0.03, 0.2, 0.03, s * 0.24, 0.55, -0.02, { detail: true });
    kit.rbox('satin', PALETTE.graphite, 0.06, 0.03, 0.24, 0.012, s * 0.24, 0.66, 0.0, { detail: true });
  }
}

function desk(kit: Kit, d: DeskLayout): void {
  kit.push(d.x, 0, d.z, d.yaw);
  const w = DESK.width;
  const dd = DESK.depth;
  const top = DESK.height;
  // top + legs
  kit.rbox('satin', PALETTE.oak, w, 0.04, dd, 0.012, 0, top - 0.02, 0);
  for (const s of [-1, 1]) {
    const lx = s * (w / 2 - 0.08);
    kit.box('metal', PALETTE.graphite, 0.045, top - 0.04, 0.045, lx, (top - 0.04) / 2, -dd / 2 + 0.08);
    kit.box('metal', PALETTE.graphite, 0.045, top - 0.04, 0.045, lx, (top - 0.04) / 2, dd / 2 - 0.08);
    kit.box('metal', PALETTE.graphite, 0.05, 0.03, dd - 0.08, lx, 0.015, 0, { cast: false });
    kit.box('metal', PALETTE.graphite, 0.04, 0.04, dd - 0.16, lx, top - 0.06, 0, { cast: false });
  }
  // monitors (bodies + stands; the glowing screens are rendered by <Screens/>)
  for (const m of deskMonitors(d)) {
    kit.push(m.x, 0, m.z, m.ry);
    kit.rbox('satin', PALETTE.graphite, 0.24, 0.015, 0.17, 0.006, 0, top + 0.008, 0.02);
    kit.box('satin', PALETTE.graphite, 0.045, m.y - top - 0.05, 0.03, 0, (top + m.y - 0.05) / 2, 0.035);
    kit.rbox('satin', PALETTE.charcoal, m.w, m.h, MONITOR_DEPTH, 0.012, 0, m.y, 0);
    kit.box('satin', PALETTE.graphiteSoft, m.w * 0.5, m.h * 0.45, 0.02, 0, m.y, 0.022, { cast: false });
    kit.pop();
  }
  // keyboard, mouse, pad
  kit.rbox('satin', PALETTE.plasticWhite, 0.44, 0.022, 0.14, 0.008, -0.04, top + 0.011, -0.13);
  kit.box('matte', '#c9cbc6', 0.4, 0.006, 0.105, -0.04, top + 0.024, -0.13, { cast: false, detail: true });
  kit.box('fabric', PALETTE.charcoal, 0.24, 0.004, 0.2, 0.34, top + 0.002, -0.12, { cast: false });
  kit.rbox('satin', PALETTE.plasticWhite, 0.06, 0.026, 0.095, 0.02, 0.34, top + 0.017, -0.12);
  // mug
  const mug = MUG_COLORS[d.slot % MUG_COLORS.length];
  kit.cyl('ceramic', mug, 0.042, 0.04, 0.095, 0.6, top + 0.048, 0.05, { seg: 12 });
  kit.torus('ceramic', mug, 0.026, 0.007, 0.645, top + 0.05, 0.05, { arc: Math.PI, rz: -Math.PI / 2, cast: false, detail: true });
  // per-desk personality
  switch (d.slot % 5) {
    case 0: // succulent
      kit.cyl('ceramic', PALETTE.cream, 0.06, 0.05, 0.09, -0.6, top + 0.045, 0.2, { seg: 12 });
      kit.ico('foliage', PALETTE.foliage[1], 0.07, -0.6, top + 0.12, 0.2, { detail: true });
      kit.ico('foliage', PALETTE.foliage[3], 0.05, -0.56, top + 0.16, 0.22, { detail: true });
      break;
    case 1: // notebooks
      kit.box('matte', PALETTE.terracotta, 0.2, 0.02, 0.27, -0.58, top + 0.01, 0.0, { ry: 0.2 });
      kit.box('matte', PALETTE.teal, 0.19, 0.02, 0.26, -0.57, top + 0.03, 0.0, { ry: 0.05 });
      break;
    case 2: // rubber duck (debugging companion)
      kit.sphere('gloss', '#ffd84a', 0.05, 0.04, 0.06, -0.6, top + 0.04, 0.15, { seg: 12 });
      kit.sphere('gloss', '#ffd84a', 0.032, 0.032, 0.032, -0.6, top + 0.1, 0.12, { seg: 12 });
      kit.box('gloss', '#ff9a3c', 0.02, 0.012, 0.03, -0.6, top + 0.095, 0.085, { detail: true });
      break;
    case 3: // desk lamp
      kit.cyl('satin', PALETTE.graphite, 0.07, 0.07, 0.02, -0.6, top + 0.01, 0.2, { seg: 14 });
      kit.box('satin', PALETTE.graphite, 0.02, 0.32, 0.02, -0.6, top + 0.17, 0.2, { rx: 0.25 });
      kit.cyl('satin', PALETTE.mustard, 0.04, 0.08, 0.1, -0.6, top + 0.33, 0.12, { rx: -0.6, seg: 12 });
      break;
    default: // sticky notes + pen cup
      kit.box('matte', '#ffe07a', 0.07, 0.002, 0.07, -0.45, top + 0.002, -0.2, { ry: 0.3, cast: false });
      kit.box('matte', '#ff9ec7', 0.07, 0.002, 0.07, -0.52, top + 0.004, -0.15, { ry: -0.2, cast: false });
      kit.cyl('satin', PALETTE.graphiteSoft, 0.04, 0.04, 0.1, -0.62, top + 0.05, 0.18, { seg: 10 });
      kit.cyl('satin', PALETTE.terracotta, 0.006, 0.006, 0.14, -0.61, top + 0.12, 0.18, { seg: 6, detail: true, cast: false });
      kit.cyl('satin', '#7FB8FF', 0.006, 0.006, 0.14, -0.63, top + 0.12, 0.17, { seg: 6, detail: true, cast: false, rz: 0.15 });
  }
  // sticky note on monitor bezel
  if (d.slot % 3 === 0) kit.box('matte', '#ffe07a', 0.06, 0.06, 0.004, 0.55, 1.12, 0.1, { cast: false, detail: true, ry: -0.2 });
  // chair (at the seat, facing the desk)
  kit.push(0, 0, -(dd / 2 + DESK.seatGap), 0);
  officeChair(kit, CHAIR_COLORS[d.slot % CHAIR_COLORS.length]);
  kit.pop();
  kit.pop();
}

export function buildWorkspace(kit: Kit): void {
  for (const d of DESKS) desk(kit, d);
}
