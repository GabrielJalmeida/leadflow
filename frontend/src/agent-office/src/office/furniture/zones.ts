/**
 * Static furniture for the lounge, meeting room, kitchenette and decor (Kit instancing).
 * Placements come from layout.ts so navigation obstacles always match what is drawn.
 */
import { CAFE_CHAIRS, HANGING_LAMPS, LEFT_WALL, MEETING_CHAIRS, PLACES, WALL, type PlantPlacement } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { mulberry32 } from '../util/random.ts';
import { buildFrontArea } from './frontArea.ts';
import type { Kit } from './kit.ts';
import { officeChair } from './workspace.ts';

const P = PLACES;

/* --------------------------------- Lounge --------------------------------- */

function sofa(kit: Kit): void {
  const s = P.sofa;
  kit.push(s.x, 0, s.z, s.yaw);
  const w = s.w;
  const d = s.d;
  const fab = PALETTE.teal;
  const fabLight = '#5d8f87';
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) kit.cyl('satin', PALETTE.walnut, 0.025, 0.03, 0.1, x, 0.05, z, { seg: 8, cast: false });
  kit.rbox('fabric', fab, w, 0.2, d, 0.05, 0, 0.2, 0);
  for (const x of [-0.6, 0.6]) {
    kit.rbox('fabric', fabLight, 1.12, 0.13, 0.72, 0.06, x, 0.36, 0.08);
    kit.rbox('fabric', fabLight, 1.1, 0.44, 0.2, 0.08, x, 0.6, -0.3, { rx: -0.14 });
  }
  kit.rbox('fabric', fab, w, 0.56, 0.18, 0.06, 0, 0.46, -d / 2 + 0.09);
  for (const x of [-w / 2 + 0.09, w / 2 - 0.09]) kit.rbox('fabric', fab, 0.18, 0.44, d, 0.07, x, 0.4, 0);
  // throw pillows
  kit.rbox('fabric', PALETTE.mustard, 0.34, 0.32, 0.12, 0.06, -0.92, 0.6, -0.15, { rx: -0.25, rz: 0.15, detail: true });
  kit.rbox('fabric', PALETTE.terracotta, 0.32, 0.3, 0.12, 0.06, 0.95, 0.6, -0.15, { rx: -0.25, rz: -0.2, detail: true });
  kit.pop();
}

function armchair(kit: Kit, x: number, z: number, yaw: number, color: string): void {
  const s = P.armchairSize;
  kit.push(x, 0, z, yaw);
  for (const lx of [-s / 2 + 0.1, s / 2 - 0.1]) for (const lz of [-s / 2 + 0.1, s / 2 - 0.1]) kit.cyl('satin', PALETTE.walnut, 0.022, 0.028, 0.12, lx, 0.06, lz, { seg: 8, cast: false });
  kit.rbox('fabric', color, s, 0.22, s, 0.06, 0, 0.22, 0);
  kit.rbox('fabric', color, s - 0.3, 0.12, s - 0.2, 0.05, 0, 0.37, 0.06);
  kit.rbox('fabric', color, s, 0.55, 0.18, 0.07, 0, 0.5, -s / 2 + 0.09, { rx: -0.08 });
  for (const lx of [-s / 2 + 0.08, s / 2 - 0.08]) kit.rbox('fabric', color, 0.16, 0.42, s, 0.07, lx, 0.38, 0);
  kit.pop();
}

function buildLounge(kit: Kit): void {
  sofa(kit);
  armchair(kit, P.armchairs[0].x, P.armchairs[0].z, P.armchairs[0].yaw, PALETTE.mustard);
  armchair(kit, P.armchairs[1].x, P.armchairs[1].z, P.armchairs[1].yaw, PALETTE.terracotta);
  // coffee table
  const t = P.coffeeTable;
  kit.rbox('satin', PALETTE.walnut, t.w, 0.05, t.d, 0.02, t.x, t.h - 0.025, t.z);
  kit.box('satin', PALETTE.walnutDark, t.w - 0.15, 0.03, t.d - 0.15, t.x, 0.12, t.z, { cast: false });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.cyl('satin', PALETTE.walnutDark, 0.025, 0.02, t.h - 0.05, t.x + sx * (t.w / 2 - 0.08), (t.h - 0.05) / 2, t.z + sz * (t.d / 2 - 0.08), { seg: 8 });
  kit.box('matte', PALETTE.teal, 0.3, 0.04, 0.22, t.x - 0.35, t.h + 0.02, t.z + 0.05, { ry: 0.2 });
  kit.box('matte', PALETTE.cream, 0.28, 0.035, 0.2, t.x - 0.35, t.h + 0.058, t.z + 0.05, { ry: 0.05 });
  kit.cyl('ceramic', PALETTE.terracotta, 0.04, 0.04, 0.09, t.x + 0.3, t.h + 0.045, t.z - 0.1, { seg: 12 });
  kit.cyl('ceramic', PALETTE.cream, 0.07, 0.05, 0.1, t.x + 0.05, t.h + 0.05, t.z + 0.12, { seg: 12, detail: true });
  kit.ico('foliage', PALETTE.foliage[0], 0.09, t.x + 0.05, t.h + 0.16, t.z + 0.12, { detail: true });
  // floor lamp (the light itself is a point light in <Lights/>)
  const l = P.floorLamp;
  kit.cyl('satin', PALETTE.graphite, 0.17, 0.18, 0.03, l.x, 0.015, l.z, { seg: 18 });
  kit.cyl('metal', PALETTE.graphite, 0.014, 0.014, 1.5, l.x, 0.78, l.z, { seg: 8 });
  kit.cyl('fabric', PALETTE.cream, 0.15, 0.24, 0.3, l.x, 1.62, l.z, { seg: 18, cast: false });
  kit.sphere('glow', '#ffd9a0', 0.07, 0.07, 0.07, l.x, 1.53, l.z, { seg: 10 });
  // beanbag
  const b = P.beanbag;
  kit.sphere('fabric', PALETTE.sage, b.r, b.r * 0.62, b.r, b.x, b.r * 0.55, b.z, { seg: 18 });
  kit.sphere('fabric', PALETTE.sage, b.r * 0.75, b.r * 0.5, b.r * 0.55, b.x - 0.12, b.r * 0.95, b.z + 0.12, { seg: 14 });
  // cat sleeping on the lounge window sill
  catOnSill(kit, LEFT_WALL.x + 0.12, 0.84, 4.6);
}

function catOnSill(kit: Kit, x: number, y: number, z: number): void {
  const fur = '#e39b55';
  kit.push(x, y, z, 0);
  kit.sphere('fabric', fur, 0.11, 0.07, 0.17, 0, 0.065, 0, { seg: 12, detail: true });
  kit.sphere('fabric', fur, 0.075, 0.065, 0.07, 0.02, 0.09, 0.15, { seg: 12, detail: true });
  kit.cyl('fabric', fur, 0.0, 0.025, 0.05, -0.01, 0.16, 0.13, { seg: 4, detail: true, rz: 0.3 });
  kit.cyl('fabric', fur, 0.0, 0.025, 0.05, 0.05, 0.16, 0.17, { seg: 4, detail: true, rz: -0.3 });
  kit.torus('fabric', '#c97f3e', 0.11, 0.022, 0.0, 0.03, -0.02, { rx: Math.PI / 2, arc: Math.PI * 1.1, detail: true, cast: false });
  kit.pop();
}

/* ------------------------------ Meeting room ------------------------------ */

function buildMeeting(kit: Kit): void {
  const t = P.meetingTable;
  kit.rbox('satin', PALETTE.walnut, t.w, 0.05, t.d, 0.025, t.x, t.h - 0.025, t.z);
  for (const s of [-1, 1]) {
    kit.box('satin', PALETTE.graphite, 0.08, t.h - 0.05, t.d - 0.5, t.x + s * (t.w / 2 - 0.5), (t.h - 0.05) / 2, t.z);
    kit.box('satin', PALETTE.graphite, 0.3, 0.03, t.d - 0.3, t.x + s * (t.w / 2 - 0.5), 0.015, t.z, { cast: false });
  }
  // laptops / notebooks / water bottles on the table
  kit.box('satin', PALETTE.metal, 0.3, 0.015, 0.21, t.x - 0.9, t.h + 0.008, t.z + 0.25, { ry: 0.2, detail: true });
  kit.box('matte', PALETTE.mustard, 0.18, 0.012, 0.25, t.x + 0.4, t.h + 0.006, t.z - 0.3, { ry: -0.3, detail: true });
  kit.cyl('gloss', PALETTE.water, 0.03, 0.03, 0.2, t.x + 1.0, t.h + 0.1, t.z + 0.1, { seg: 10, detail: true });
  kit.cyl('ceramic', PALETTE.cream, 0.08, 0.06, 0.12, t.x, t.h + 0.06, t.z, { seg: 12 });
  kit.ico('foliage', PALETTE.foliage[2], 0.1, t.x, t.h + 0.18, t.z, { detail1: true });
  for (const c of MEETING_CHAIRS) {
    kit.push(c.x, 0, c.z, c.yaw);
    officeChair(kit, PALETTE.graphiteSoft);
    kit.pop();
  }
  // TV on the left wall (screen texture is drawn by <WallDecor/>)
  kit.rbox('satin', PALETTE.charcoal, 0.05, P.tv.h + 0.06, P.tv.w + 0.06, 0.015, LEFT_WALL.x + 0.03, P.tv.y, P.tv.z);
  // whiteboard on the back wall, right of the meeting window
  const wbx = -6.85;
  kit.rbox('gloss', '#f7f7f4', 1.0, 0.75, 0.03, 0.01, wbx, 1.55, -9 + 0.02);
  kit.box('satin', PALETTE.metal, 1.0, 0.03, 0.06, wbx, 1.15, -9 + 0.04);
  kit.box('matte', '#3b7dd8', 0.36, 0.012, 0.002, wbx - 0.15, 1.75, -9 + 0.036, { rz: 0.05, detail: true });
  kit.box('matte', '#d84b3b', 0.24, 0.012, 0.002, wbx + 0.2, 1.62, -9 + 0.036, { rz: -0.2, detail: true });
  kit.box('matte', '#2f9e44', 0.42, 0.012, 0.002, wbx - 0.05, 1.45, -9 + 0.036, { detail: true });
  kit.box('matte', '#3b7dd8', 0.18, 0.012, 0.002, wbx + 0.25, 1.36, -9 + 0.036, { rz: 0.4, detail: true });
}

/* -------------------------------- Kitchen --------------------------------- */

function buildKitchen(kit: Kit): void {
  const c = P.counter;
  const front = c.z + c.d / 2;
  kit.box('satin', PALETTE.sage, c.w, c.h - 0.08, c.d - 0.04, c.x, (c.h - 0.08) / 2 + 0.04, c.z - 0.02);
  kit.box('satin', PALETTE.graphite, c.w - 0.04, 0.04, c.d - 0.1, c.x, 0.02, c.z - 0.06, { cast: false });
  kit.rbox('satin', PALETTE.oakLight, c.w + 0.04, 0.05, c.d + 0.03, 0.012, c.x, c.h - 0.025, c.z + 0.01);
  // cabinet doors + handles
  const doors = 8;
  for (let i = 0; i < doors; i++) {
    const dx = c.x - c.w / 2 + (i + 0.5) * (c.w / doors);
    kit.box('satin', '#9db39f', c.w / doors - 0.03, c.h - 0.2, 0.012, dx, (c.h - 0.08) / 2 + 0.04, front - 0.035, { cast: false });
    kit.box('metal', PALETTE.chrome, 0.012, 0.12, 0.02, dx + (i % 2 === 0 ? 0.22 : -0.22), c.h - 0.22, front - 0.02, { cast: false, detail: true });
  }
  // backsplash
  kit.box('ceramic', PALETTE.cream, c.w, 0.36, 0.02, c.x, c.h + 0.18, -9 + 0.01, { cast: false });
  // sink + faucet
  kit.box('metal', PALETTE.metal, 0.55, 0.012, 0.4, P.sinkX, c.h + 0.001, c.z + 0.02, { cast: false });
  kit.box('metal', '#5f6663', 0.48, 0.006, 0.33, P.sinkX, c.h + 0.006, c.z + 0.02, { cast: false });
  kit.cyl('metal', PALETTE.chrome, 0.015, 0.015, 0.3, P.sinkX, c.h + 0.15, c.z - 0.2, { seg: 8 });
  kit.torus('metal', PALETTE.chrome, 0.08, 0.013, P.sinkX, c.h + 0.3, c.z - 0.12, { arc: Math.PI, ry: Math.PI / 2, cast: false });
  // coffee machine
  const cm = P.coffeeMachineX;
  const cy = c.h;
  kit.rbox('satin', PALETTE.graphite, 0.4, 0.46, 0.38, 0.03, cm, cy + 0.23, c.z - 0.02);
  kit.rbox('metal', PALETTE.chrome, 0.32, 0.12, 0.02, 0.01, cm, cy + 0.38, front - 0.07);
  kit.box('satin', PALETTE.charcoal, 0.24, 0.2, 0.1, cm, cy + 0.14, front - 0.1, { cast: false });
  kit.box('metal', PALETTE.metal, 0.22, 0.015, 0.14, cm, cy + 0.02, front - 0.1, { cast: false });
  kit.cyl('ceramic', PALETTE.plasticWhite, 0.035, 0.03, 0.07, cm, cy + 0.06, front - 0.12, { seg: 12 });
  kit.cyl('satin', '#4a2f22', 0.11, 0.09, 0.14, cm - 0.06, cy + 0.53, c.z - 0.05, { seg: 14 });
  kit.sphere('glow', '#77DD77', 0.012, 0.012, 0.012, cm + 0.13, cy + 0.38, front - 0.058, { seg: 6 });
  // kettle + fruit bowl + jars
  kit.cyl('satin', PALETTE.cream, 0.08, 0.1, 0.2, 9.15, cy + 0.1, c.z - 0.05, { seg: 14, detail: true });
  kit.sphere('ceramic', PALETTE.teal, 0.17, 0.07, 0.17, 11.5, cy + 0.04, c.z, { seg: 14, detail: true });
  kit.sphere('satin', '#f29a3a', 0.05, 0.05, 0.05, 11.46, cy + 0.1, c.z + 0.03, { seg: 10, detail: true });
  kit.sphere('satin', '#e0473f', 0.048, 0.048, 0.048, 11.55, cy + 0.1, c.z - 0.04, { seg: 10, detail: true });
  kit.sphere('satin', '#f5d042', 0.045, 0.045, 0.045, 11.52, cy + 0.12, c.z + 0.06, { seg: 10, detail: true });
  for (let i = 0; i < 3; i++) kit.cyl('gloss', '#d9e6e1', 0.045, 0.045, 0.14 + i * 0.03, 7.45 + i * 0.12, cy + 0.07 + i * 0.015, c.z - 0.15, { seg: 10, detail: true });
  // fridge
  const f = P.fridge;
  kit.rbox('satin', PALETTE.plasticWhite, f.w, f.h, f.d, 0.04, f.x, f.h / 2, f.z);
  kit.box('satin', '#cfd0cb', f.w - 0.02, 0.012, 0.01, f.x, f.h * 0.62, f.z + f.d / 2 + 0.002, { cast: false });
  kit.box('metal', PALETTE.chrome, 0.025, 0.35, 0.03, f.x - f.w / 2 + 0.08, f.h * 0.8, f.z + f.d / 2 + 0.02);
  kit.box('metal', PALETTE.chrome, 0.025, 0.45, 0.03, f.x - f.w / 2 + 0.08, f.h * 0.38, f.z + f.d / 2 + 0.02);
  kit.box('matte', '#ffe07a', 0.07, 0.07, 0.004, f.x + 0.1, f.h * 0.75, f.z + f.d / 2 + 0.004, { cast: false, detail: true, rz: 0.1 });
  kit.box('matte', '#7FB8FF', 0.09, 0.06, 0.004, f.x - 0.08, f.h * 0.7, f.z + f.d / 2 + 0.004, { cast: false, detail: true, rz: -0.08 });
  // island + stools
  const is = P.island;
  kit.rbox('satin', PALETTE.walnut, is.w, is.h - 0.05, is.d, 0.02, is.x, (is.h - 0.05) / 2, is.z);
  kit.rbox('satin', PALETTE.oakLight, is.w + 0.12, 0.05, is.d + 0.14, 0.015, is.x, is.h - 0.025, is.z);
  kit.cyl('ceramic', PALETTE.blush, 0.04, 0.04, 0.09, is.x - 0.5, is.h + 0.045, is.z - 0.1, { seg: 12, detail: true });
  kit.cyl('ceramic', PALETTE.cream, 0.04, 0.04, 0.09, is.x + 0.6, is.h + 0.045, is.z + 0.05, { seg: 12, detail: true });
  for (const s of P.stools) {
    kit.cyl('satin', PALETTE.graphite, 0.18, 0.2, 0.025, s.x, 0.012, s.z, { seg: 16, cast: false });
    kit.cyl('metal', PALETTE.metal, 0.022, 0.022, 0.62, s.x, 0.32, s.z, { seg: 8 });
    kit.torus('metal', PALETTE.metal, 0.15, 0.01, s.x, 0.3, s.z, { rx: Math.PI / 2, cast: false, detail: true });
    kit.cyl('fabric', PALETTE.teal, 0.2, 0.19, 0.07, s.x, 0.63, s.z, { seg: 16 });
  }
  // water cooler
  const w = P.waterCooler;
  kit.rbox('satin', PALETTE.plasticWhite, 0.38, 1.0, 0.36, 0.03, w.x, 0.5, w.z);
  kit.box('satin', PALETTE.charcoal, 0.2, 0.16, 0.03, w.x, 0.78, w.z + 0.17, { cast: false });
  kit.box('glow', '#7FB8FF', 0.03, 0.03, 0.01, w.x - 0.05, 0.82, w.z + 0.187, { cast: false });
  kit.box('glow', '#FF8A8A', 0.03, 0.03, 0.01, w.x + 0.05, 0.82, w.z + 0.187, { cast: false });
  kit.cyl('gloss', PALETTE.water, 0.15, 0.15, 0.42, w.x, 1.24, w.z, { seg: 18 });
  kit.cyl('gloss', PALETTE.water, 0.06, 0.15, 0.08, w.x, 1.49, w.z, { seg: 18 });
}

/* --------------------------------- Decor ---------------------------------- */

function bookshelf(kit: Kit): void {
  const b = P.bookshelf;
  const rng = mulberry32(21);
  const x0 = b.x - b.w / 2;
  kit.box('satin', PALETTE.walnutDark, b.w, b.h, 0.02, b.x, b.h / 2, b.z - b.d / 2 + 0.01);
  for (const sx of [x0 + 0.02, x0 + b.w - 0.02, b.x]) kit.box('satin', PALETTE.walnut, 0.04, b.h, b.d, sx, b.h / 2, b.z);
  const levels = [0.04, 0.48, 0.92, 1.36, 1.8, b.h - 0.02];
  for (const y of levels) kit.box('satin', PALETTE.walnut, b.w, 0.04, b.d, b.x, y, b.z);
  // books
  for (let li = 0; li < levels.length - 1; li++) {
    const yBase = levels[li] + 0.02;
    for (const half of [0, 1]) {
      let x = (half === 0 ? x0 + 0.05 : b.x + 0.03) + rng() * 0.05;
      const end = half === 0 ? b.x - 0.03 : x0 + b.w - 0.05;
      const gapAt = rng() < 0.6 ? x + 0.25 + rng() * 0.4 : Infinity;
      let gapDone = false;
      while (x < end - 0.03) {
        if (!gapDone && x > gapAt) {
          gapDone = true;
          // a little ornament in the gap
          const kind = Math.floor(rng() * 3);
          if (kind === 0) {
            kit.cyl('ceramic', PALETTE.cream, 0.05, 0.04, 0.08, x + 0.07, yBase + 0.04, b.z, { seg: 10, detail: true });
            kit.ico('foliage', PALETTE.foliage[Math.floor(rng() * 6)], 0.07, x + 0.07, yBase + 0.12, b.z, { detail: true });
          } else if (kind === 1) {
            kit.sphere('gloss', PALETTE.mustard, 0.06, 0.06, 0.06, x + 0.07, yBase + 0.06, b.z, { seg: 12, detail: true });
          } else {
            kit.box('matte', PALETTE.books[Math.floor(rng() * 12)], 0.2, 0.03, 0.16, x + 0.1, yBase + 0.015, b.z, { detail: true });
            kit.box('matte', PALETTE.books[Math.floor(rng() * 12)], 0.18, 0.03, 0.15, x + 0.1, yBase + 0.045, b.z, { detail: true, ry: 0.1 });
          }
          x += 0.2;
          continue;
        }
        const bw = 0.03 + rng() * 0.04;
        const bh = 0.2 + rng() * 0.14;
        const tilt = rng() < 0.08 ? 0.18 : 0;
        kit.box('matte', PALETTE.books[Math.floor(rng() * PALETTE.books.length)], bw, bh, 0.2 + rng() * 0.08, x + bw / 2, yBase + bh / 2, b.z + 0.02, { rz: tilt, cast: false });
        x += bw + 0.004 + (tilt ? 0.04 : 0);
      }
    }
  }
}

function serverRack(kit: Kit): void {
  const r = P.serverRack;
  kit.rbox('satin', PALETTE.charcoal, r.w, r.h, r.d, 0.02, r.x, r.h / 2, r.z);
  const front = r.z + r.d / 2;
  kit.box('satin', '#111311', r.w - 0.08, r.h - 0.12, 0.01, r.x, r.h / 2, front + 0.002, { cast: false });
  for (let i = 0; i < 8; i++) {
    const y = 0.2 + i * 0.21;
    kit.box('satin', PALETTE.graphiteSoft, r.w - 0.12, 0.16, 0.02, r.x, y, front + 0.01, { cast: false });
    for (let v = 0; v < 6; v++) kit.box('matte', '#202421', 0.012, 0.1, 0.004, r.x - 0.05 + v * 0.03, y, front + 0.021, { cast: false, detail: true });
  }
  // feet + cable
  kit.cyl('satin', PALETTE.graphite, 0.15, 0.15, 0.02, r.x, r.h + 0.01, r.z, { seg: 12, cast: false });
}

function credenza(kit: Kit): void {
  const c = P.credenza;
  kit.rbox('satin', PALETTE.walnut, c.w, c.h - 0.1, c.d, 0.02, c.x, (c.h - 0.1) / 2 + 0.1, c.z);
  for (let i = 0; i < 3; i++) {
    const dx = c.x - c.w / 2 + (i + 0.5) * (c.w / 3);
    kit.box('satin', i === 1 ? PALETTE.mustard : PALETTE.walnutDark, c.w / 3 - 0.04, c.h - 0.18, 0.01, dx, (c.h - 0.1) / 2 + 0.1, c.z + c.d / 2 + 0.003, { cast: false });
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.cyl('satin', PALETTE.walnutDark, 0.02, 0.015, 0.1, c.x + sx * (c.w / 2 - 0.1), 0.05, c.z + sz * (c.d / 2 - 0.08), { seg: 8, cast: false });
  // decor on top
  kit.cyl('ceramic', PALETTE.terracotta, 0.09, 0.07, 0.16, c.x - 0.95, c.h + 0.08, c.z, { seg: 12 });
  kit.ico('foliage', PALETTE.foliage[1], 0.15, c.x - 0.95, c.h + 0.27, c.z, { detail1: true });
  kit.box('matte', PALETTE.teal, 0.28, 0.04, 0.2, c.x + 0.9, c.h + 0.02, c.z, { ry: 0.1 });
  kit.box('matte', PALETTE.cream, 0.26, 0.035, 0.19, c.x + 0.9, c.h + 0.058, c.z, { ry: -0.05 });
  kit.cyl('ceramic', PALETTE.cream, 0.05, 0.06, 0.24, c.x + 0.55, c.h + 0.12, c.z, { seg: 12, detail: true });
  kit.cyl('satin', PALETTE.walnutDark, 0.004, 0.004, 0.3, c.x + 0.55, c.h + 0.35, c.z, { seg: 4, detail: true, rz: 0.1 });
  kit.sphere('foliage', PALETTE.blush, 0.035, 0.035, 0.035, c.x + 0.57, c.h + 0.5, c.z, { seg: 8, detail: true });
}

const POT_COLORS = [PALETTE.terracotta, PALETTE.plasticWhite, PALETTE.mustard, PALETTE.graphite, PALETTE.sage, PALETTE.clay];
const SIZE_SCALE = { s: 0.6, m: 0.85, l: 1.2 } as const;

export function plant(kit: Kit, p: PlantPlacement): void {
  const k = SIZE_SCALE[p.size];
  const rng = mulberry32(Math.round(p.x * 100 + p.z * 7));
  const pot = POT_COLORS[p.variant % POT_COLORS.length];
  const fol = PALETTE.foliage;
  kit.push(p.x, 0, p.z, rng() * Math.PI * 2);
  const potH = 0.32 * k;
  const potR = 0.2 * k;
  switch (p.variant % 6) {
    case 0: {
      kit.cyl('ceramic', pot, potR, potR * 0.78, potH, 0, potH / 2, 0, { seg: 16 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        kit.ico('foliage', fol[i % fol.length], 0.17 * k, Math.cos(a) * 0.1 * k, potH + 0.2 * k + (i % 2) * 0.12 * k, Math.sin(a) * 0.1 * k, { detail1: true });
      }
      kit.ico('foliage', fol[3], 0.2 * k, 0, potH + 0.38 * k, 0, { detail1: true });
      break;
    }
    case 1: {
      kit.cyl('ceramic', pot, potR, potR, potH, 0, potH / 2, 0, { seg: 16 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const h = (0.45 + rng() * 0.35) * k;
        kit.cyl('foliage', fol[(i + 2) % fol.length], 0.0, 0.045 * k, h, Math.cos(a) * 0.07 * k, potH + h / 2, Math.sin(a) * 0.07 * k, { seg: 4, rx: Math.sin(a) * 0.15, rz: -Math.cos(a) * 0.15 });
      }
      break;
    }
    case 2: {
      kit.cyl('fabric', PALETTE.mustard, potR, potR * 0.85, potH, 0, potH / 2, 0, { seg: 14 });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const lean = 0.5 + rng() * 0.3;
        kit.sphere('foliage', fol[i % fol.length], 0.16 * k, 0.03 * k, 0.11 * k, Math.cos(a) * 0.2 * k, potH + 0.25 * k + rng() * 0.15 * k, Math.sin(a) * 0.2 * k, { seg: 8, ry: -a, rz: lean });
        kit.cyl('foliage', fol[0], 0.008, 0.01, 0.3 * k, Math.cos(a) * 0.08 * k, potH + 0.12 * k, Math.sin(a) * 0.08 * k, { seg: 4, cast: false, detail: true, ry: -a, rz: 0.4 });
      }
      break;
    }
    case 3: {
      kit.rbox('satin', PALETTE.graphite, potR * 1.8, potH, potR * 1.8, 0.02, 0, potH / 2, 0);
      kit.ico('foliage', fol[4], 0.28 * k, 0, potH + 0.22 * k, 0, { detail1: true, sy: 0.85 });
      kit.ico('foliage', fol[5], 0.16 * k, 0.12 * k, potH + 0.38 * k, 0.05 * k, { detail1: true });
      break;
    }
    case 4: {
      kit.cyl('ceramic', pot, potR, potR * 0.8, potH, 0, potH / 2, 0, { seg: 16 });
      kit.cyl('satin', PALETTE.walnut, 0.02 * k, 0.03 * k, 0.9 * k, 0, potH + 0.45 * k, 0, { seg: 6 });
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + rng();
        kit.ico('foliage', fol[(i + 1) % fol.length], (0.18 + rng() * 0.06) * k, Math.cos(a) * 0.16 * k, potH + (0.85 + rng() * 0.35) * k, Math.sin(a) * 0.16 * k, { detail1: true });
      }
      break;
    }
    default: {
      kit.cyl('ceramic', PALETTE.clay, potR, potR * 0.8, potH * 0.8, 0, potH * 0.4, 0, { seg: 16 });
      kit.cyl('foliage', '#6aa56a', 0.07 * k, 0.08 * k, 0.6 * k, 0, potH * 0.8 + 0.3 * k, 0, { seg: 10 });
      kit.sphere('foliage', '#6aa56a', 0.07 * k, 0.07 * k, 0.07 * k, 0, potH * 0.8 + 0.6 * k, 0, { seg: 10 });
      kit.cyl('foliage', '#78b078', 0.045 * k, 0.05 * k, 0.25 * k, 0.12 * k, potH * 0.8 + 0.35 * k, 0, { seg: 8, rz: -0.5 });
      kit.sphere('foliage', '#ff9ec7', 0.03 * k, 0.02 * k, 0.03 * k, 0, potH * 0.8 + 0.67 * k, 0, { seg: 8, detail: true });
    }
  }
  kit.pop();
}

function hangingLamps(kit: Kit): void {
  const top = WALL.height;
  for (const l of HANGING_LAMPS) {
    if (l.kind === 'dome') {
      const y = 2.35;
      kit.cyl('satin', PALETTE.charcoal, 0.006, 0.006, top - y, l.x, (top + y) / 2, l.z, { seg: 4, cast: false });
      kit.cyl('satin', PALETTE.sageDark, 0.06, 0.24, 0.2, l.x, y - 0.1, l.z, { seg: 20, cast: false });
      kit.sphere('glow', '#ffe2b0', 0.07, 0.05, 0.07, l.x, y - 0.2, l.z, { seg: 10 });
    } else if (l.kind === 'linear') {
      const y = 2.2;
      for (const s of [-1, 1]) kit.cyl('satin', PALETTE.charcoal, 0.006, 0.006, top - y, l.x + s * 0.9, (top + y) / 2, l.z, { seg: 4, cast: false });
      kit.rbox('satin', PALETTE.graphite, 2.2, 0.06, 0.12, 0.02, l.x, y, l.z, { cast: false });
      kit.box('glow', '#fff0d6', 2.1, 0.01, 0.08, l.x, y - 0.032, l.z);
    } else {
      const y = 2.25;
      kit.cyl('satin', PALETTE.charcoal, 0.006, 0.006, top - y, l.x, (top + y) / 2, l.z, { seg: 4, cast: false });
      kit.cyl('satin', PALETTE.walnut, 0.04, 0.04, 0.05, l.x, y + 0.02, l.z, { seg: 10, cast: false });
      kit.sphere('glow', '#ffdca8', 0.14, 0.14, 0.14, l.x, y - 0.13, l.z, { seg: 14 });
    }
  }
}

function coatRack(kit: Kit): void {
  const c = P.coatRack;
  kit.cyl('satin', PALETTE.walnutDark, 0.18, 0.2, 0.03, c.x, 0.015, c.z, { seg: 14, cast: false });
  kit.cyl('satin', PALETTE.walnut, 0.022, 0.025, 1.75, c.x, 0.9, c.z, { seg: 8 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    kit.cyl('satin', PALETTE.walnut, 0.012, 0.012, 0.18, c.x + Math.cos(a) * 0.07, 1.7, c.z + Math.sin(a) * 0.07, { seg: 6, rx: Math.sin(a) * 0.9, rz: -Math.cos(a) * 0.9, cast: false });
  }
  kit.rbox('fabric', PALETTE.mustard, 0.32, 0.7, 0.14, 0.06, c.x + 0.12, 1.3, c.z, { rz: 0.08, detail: true });
  kit.sphere('fabric', PALETTE.terracotta, 0.12, 0.07, 0.12, c.x - 0.08, 1.83, c.z + 0.04, { seg: 12, detail: true });
}

function pingPong(kit: Kit): void {
  const t = P.pingPong;
  const y = 0.76;
  kit.box('satin', '#2f7d6b', t.w, 0.03, t.d, t.x, y - 0.015, t.z);
  const lw = 0.02;
  kit.box('matte', '#f4f4ef', t.w, 0.002, lw, t.x, y + 0.001, t.z - t.d / 2 + lw / 2, { cast: false });
  kit.box('matte', '#f4f4ef', t.w, 0.002, lw, t.x, y + 0.001, t.z + t.d / 2 - lw / 2, { cast: false });
  kit.box('matte', '#f4f4ef', lw, 0.002, t.d, t.x - t.w / 2 + lw / 2, y + 0.001, t.z, { cast: false });
  kit.box('matte', '#f4f4ef', lw, 0.002, t.d, t.x + t.w / 2 - lw / 2, y + 0.001, t.z, { cast: false });
  kit.box('matte', '#f4f4ef', t.w, 0.002, 0.006, t.x, y + 0.001, t.z, { cast: false });
  kit.box('fabric', '#1d201e', 0.012, 0.15, t.d + 0.15, t.x, y + 0.075, t.z, { cast: false });
  kit.box('matte', '#f4f4ef', 0.014, 0.012, t.d + 0.15, t.x, y + 0.15, t.z, { cast: false });
  for (const s of [-1, 1]) kit.cyl('metal', PALETTE.metal, 0.01, 0.01, 0.17, t.x, y + 0.08, t.z + s * (t.d / 2 + 0.075), { seg: 6 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) kit.box('satin', PALETTE.graphite, 0.05, y - 0.03, 0.05, t.x + sx * (t.w / 2 - 0.3), (y - 0.03) / 2, t.z + sz * (t.d / 2 - 0.2));
    kit.box('satin', PALETTE.graphite, 0.04, 0.04, t.d - 0.4, t.x + sx * (t.w / 2 - 0.3), 0.15, t.z, { cast: false });
  }
}

function cafe(kit: Kit): void {
  const t = P.cafeTable;
  kit.cyl('satin', PALETTE.oak, t.r, t.r, 0.04, t.x, 0.74, t.z, { seg: 24 });
  kit.cyl('metal', PALETTE.graphite, 0.03, 0.03, 0.7, t.x, 0.37, t.z, { seg: 8 });
  kit.cyl('metal', PALETTE.graphite, 0.22, 0.24, 0.025, t.x, 0.012, t.z, { seg: 18, cast: false });
  kit.cyl('gloss', '#cfe3dc', 0.03, 0.04, 0.14, t.x + 0.1, 0.83, t.z, { seg: 10, detail: true });
  kit.sphere('foliage', '#ffb36b', 0.04, 0.03, 0.04, t.x + 0.1, 0.94, t.z, { seg: 8, detail: true });
  for (const c of CAFE_CHAIRS) {
    kit.push(c.x, 0, c.z, c.yaw);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.cyl('metal', PALETTE.graphite, 0.014, 0.014, 0.45, sx * 0.17, 0.225, sz * 0.17, { seg: 6 });
    kit.rbox('satin', PALETTE.sage, 0.42, 0.04, 0.42, 0.015, 0, 0.47, 0);
    kit.rbox('satin', PALETTE.sage, 0.42, 0.26, 0.03, 0.012, 0, 0.66, -0.2, { rx: -0.1 });
    kit.pop();
  }
}

/** Frames behind wall-mounted planes (posters, logo, clock). */
function wallFrames(kit: Kit): void {
  const lg = P.logo;
  kit.rbox('satin', PALETTE.charcoal, lg.w + 0.12, lg.h + 0.12, 0.05, 0.03, lg.x, lg.y, -9 + 0.025);
  for (const p of POSTERS) {
    if (p.wall === 'back') kit.rbox('satin', PALETTE.walnut, p.w + 0.06, p.h + 0.06, 0.03, 0.01, p.u, p.y, -9 + 0.015);
    else kit.rbox('satin', PALETTE.walnut, 0.03, p.h + 0.06, p.w + 0.06, 0.01, LEFT_WALL.x + 0.015, p.y, p.u);
  }
  // clock body (left wall, above the door)
  kit.cyl('satin', PALETTE.graphite, 0.27, 0.27, 0.05, LEFT_WALL.x + 0.025, P.clock.y, P.clock.z, { rz: Math.PI / 2, seg: 32, cast: false });
}

/** Posters: u is x on the back wall / z on the left wall. */
export const POSTERS: { wall: 'back' | 'left'; u: number; y: number; w: number; h: number; variant: number }[] = [
  { wall: 'left', u: 7.7, y: 1.7, w: 0.75, h: 1.03, variant: 0 },
  { wall: 'left', u: 1.5, y: 1.75, w: 0.62, h: 0.85, variant: 3 },
  { wall: 'back', u: 6.4, y: 2.0, w: 0.55, h: 0.75, variant: 2 },
  { wall: 'back', u: -12.3, y: 1.7, w: 0.6, h: 0.82, variant: 1 },
];

export function buildZones(kit: Kit): void {
  buildLounge(kit);
  buildMeeting(kit);
  buildKitchen(kit);
  bookshelf(kit);
  serverRack(kit);
  credenza(kit);
  coatRack(kit);
  pingPong(kit);
  cafe(kit);
  buildFrontArea(kit);
  hangingLamps(kit);
  wallFrames(kit);
  for (const p of P.plants) plant(kit, p);
}
