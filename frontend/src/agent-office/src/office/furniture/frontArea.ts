/**
 * Front floor (around the ping-pong table): collab corner with a whiteboard on wheels, poufs and
 * a round rug; two arcade cabinets; ping-pong spectator beanbags. Kit instancing only (shared
 * geometries/materials); placements and footprints come from layout.ts (PLACES).
 */
import { PLACES } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import type { Kit } from './kit.ts';

const P = PLACES;

function collabRug(kit: Kit): void {
  const r = P.collabRug;
  const o = { cast: false, seg: 48 };
  kit.cyl('fabric', PALETTE.sageDark, r.r, r.r, 0.012, r.x, 0.006, r.z, o);
  kit.cyl('fabric', PALETTE.cream, r.r - 0.12, r.r - 0.12, 0.014, r.x, 0.007, r.z, o);
  kit.cyl('fabric', '#e7dcc6', r.r - 0.42, r.r - 0.42, 0.016, r.x, 0.008, r.z, o);
  kit.cyl('fabric', PALETTE.mustard, 0.38, 0.38, 0.018, r.x, 0.009, r.z, { ...o, detail: true });
}

/** Whiteboard on wheels; the writing side faces local +z (towards the poufs and the camera). */
function rollingBoard(kit: Kit): void {
  const b = P.rollingBoard;
  const half = b.w / 2;
  kit.push(b.x, 0, b.z, b.yaw);
  for (const s of [-1, 1]) {
    const x = s * (half + 0.03);
    kit.box('metal', PALETTE.metal, 0.035, 1.8, 0.035, x, 0.98, 0);
    kit.box('satin', PALETTE.graphite, 0.05, 0.035, b.d, x, 0.09, 0, { cast: false });
    for (const z of [-b.d / 2 + 0.04, b.d / 2 - 0.04]) kit.sphere('satin', PALETTE.charcoal, 0.04, 0.04, 0.04, x, 0.04, z, { seg: 8, cast: false });
  }
  kit.box('metal', PALETTE.metal, b.w, 0.03, 0.03, 0, 0.3, 0, { cast: false });
  // board (white on both sides) + frame + marker tray
  kit.rbox('satin', PALETTE.metal, b.w + 0.04, 0.92, 0.04, 0.012, 0, 1.38, 0);
  kit.box('gloss', '#f7f7f4', b.w - 0.04, 0.86, 0.046, 0, 1.38, 0, { cast: false });
  kit.box('metal', PALETTE.metal, b.w - 0.1, 0.02, 0.08, 0, 0.93, 0.05, { cast: false });
  kit.box('matte', '#3b7dd8', 0.12, 0.018, 0.018, -0.3, 0.95, 0.06, { ry: 0.2, cast: false, detail: true });
  kit.box('matte', '#d84b3b', 0.12, 0.018, 0.018, -0.1, 0.95, 0.06, { ry: -0.1, cast: false, detail: true });
  // kanban columns of sticky notes (readable from the default camera)
  const face = 0.025;
  const notes = ['#ffe07a', '#ff9ec7', '#7FB8FF', '#a3e8a3'];
  const cols = [-0.42, 0, 0.42];
  cols.forEach((cx, ci) => {
    kit.box('matte', PALETTE.graphiteSoft, 0.3, 0.012, 0.003, cx, 1.74, face, { cast: false });
    const count = 3 - ci;
    for (let i = 0; i < count; i++) {
      const color = notes[(ci * 2 + i) % notes.length];
      kit.box('matte', color, 0.13, 0.13, 0.004, cx + (i % 2 === 0 ? -0.07 : 0.07), 1.58 - i * 0.17, face, { rz: (i - 1) * 0.06, cast: false });
    }
  });
  for (const x of [-0.21, 0.21]) kit.box('matte', '#c9cbc6', 0.006, 0.7, 0.003, x, 1.38, face, { cast: false, detail: true });
  // a little chart on the "done" column
  kit.box('matte', '#2f9e44', 0.22, 0.012, 0.003, 0.42, 1.1, face, { rz: 0.35, cast: false, detail: true });
  kit.box('matte', '#2f9e44', 0.012, 0.16, 0.003, 0.32, 1.12, face, { cast: false, detail: true });
  kit.box('matte', '#2f9e44', 0.24, 0.012, 0.003, 0.43, 1.04, face, { cast: false, detail: true });
  kit.pop();
}

function poufs(kit: Kit): void {
  const r = P.poufR;
  const h = P.poufH;
  for (const q of P.poufs) {
    const c = PALETTE[q.color];
    kit.cyl('fabric', c, r * 0.94, r, h - 0.05, q.x, (h - 0.05) / 2, q.z, { seg: 20 });
    kit.cyl('fabric', '#f0e6d2', r * 0.92, r * 0.94, 0.05, q.x, h - 0.025, q.z, { seg: 20 });
    kit.torus('fabric', c, r * 0.95, 0.018, q.x, h - 0.05, q.z, { rx: Math.PI / 2, cast: false, detail: true });
  }
}

const ARCADE_SKINS = [
  { body: PALETTE.tealDark, art: PALETTE.mustard, screen: '#3f6fd6', marquee: '#ff9ec7', button: '#ff5f5f' },
  { body: PALETTE.graphiteSoft, art: PALETTE.terracotta, screen: '#7a5ad8', marquee: '#77DD77', button: '#ffd166' },
] as const;

/** Arcade cabinet in its local frame: screen faces local +z, origin on the floor. */
function arcade(kit: Kit, x: number, z: number, variant: number): void {
  const { w, d, h } = P.arcadeSize;
  const skin = ARCADE_SKINS[variant % ARCADE_SKINS.length];
  kit.push(x, 0, z, Math.PI / 2);
  // lower cabinet + kick plate
  kit.rbox('satin', skin.body, w, 0.98, d, 0.025, 0, 0.49, 0);
  kit.box('satin', PALETTE.charcoal, w - 0.04, 0.08, 0.02, 0, 0.05, d / 2 + 0.002, { cast: false });
  kit.box('glow', '#ffd166', 0.07, 0.025, 0.01, 0, 0.36, d / 2 + 0.006, { cast: false });
  // control deck (tilted towards the player)
  kit.rbox('satin', PALETTE.charcoal, w + 0.04, 0.07, 0.3, 0.02, 0, 1.0, d / 2 - 0.08, { rx: 0.22 });
  kit.cyl('metal', PALETTE.charcoal, 0.008, 0.008, 0.1, -0.15, 1.08, d / 2 - 0.06, { seg: 6, cast: false });
  kit.sphere('gloss', skin.button, 0.03, 0.03, 0.03, -0.15, 1.14, d / 2 - 0.06, { seg: 10, cast: false });
  for (let i = 0; i < 3; i++) kit.cyl('glow', i === 1 ? '#7FB8FF' : skin.button, 0.022, 0.022, 0.02, 0.04 + i * 0.08, 1.05, d / 2 - 0.04 - (i % 2) * 0.04, { seg: 10, cast: false });
  // upper cabinet with the screen recessed and tilted back
  kit.rbox('satin', skin.body, w, 0.86, d - 0.16, 0.025, 0, 1.47, -0.08);
  kit.box('satin', '#101211', w - 0.1, 0.5, 0.02, 0, 1.4, d / 2 - 0.16, { rx: -0.12, cast: false });
  kit.box('glow', skin.screen, w - 0.16, 0.42, 0.01, 0, 1.4, d / 2 - 0.145, { rx: -0.12, cast: false });
  kit.box('glow', '#ffffff', 0.08, 0.08, 0.004, -0.08, 1.45, d / 2 - 0.135, { rx: -0.12, cast: false, detail: true });
  kit.box('glow', '#ffd166', 0.18, 0.035, 0.004, 0.1, 1.32, d / 2 - 0.135, { rx: -0.12, cast: false, detail: true });
  // marquee + top
  kit.rbox('satin', skin.body, w + 0.02, 0.2, d - 0.08, 0.02, 0, h - 0.1, -0.04);
  kit.box('glow', skin.marquee, w - 0.1, 0.12, 0.01, 0, h - 0.1, d / 2 - 0.035, { cast: false });
  // side art stripes (both sides)
  for (const s of [-1, 1]) {
    kit.box('matte', skin.art, 0.004, 1.2, 0.08, s * (w / 2 + 0.002), 0.95, 0.12, { rx: 0.35, cast: false });
    kit.box('matte', PALETTE.cream, 0.004, 0.9, 0.04, s * (w / 2 + 0.002), 0.85, -0.05, { rx: 0.35, cast: false, detail: true });
  }
  kit.pop();
}

function spectatorBeanbags(kit: Kit): void {
  const r = P.beanbag.r;
  for (const b of P.spectatorBeanbags) {
    const c = PALETTE[b.color];
    // back rest on the side away from the table
    const dz = 0.12;
    kit.sphere('fabric', c, r, r * 0.62, r, b.x, r * 0.55, b.z, { seg: 18 });
    kit.sphere('fabric', c, r * 0.75, r * 0.5, r * 0.55, b.x, r * 0.95, b.z + dz, { seg: 14 });
  }
}

export function buildFrontArea(kit: Kit): void {
  collabRug(kit);
  rollingBoard(kit);
  poufs(kit);
  for (const a of P.arcades) arcade(kit, a.x, a.z, a.variant);
  spectatorBeanbags(kit);
}
