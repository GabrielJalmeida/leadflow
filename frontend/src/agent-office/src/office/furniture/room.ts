/**
 * Room shell: floating slab, cut-away walls with window/door openings, frames, baseboards,
 * glass partition frames and LED strips. All static → Kit instancing.
 */
import { BACK_WALL, BACK_WALL_OPENINGS, DESK, DESK_CLUSTERS, DOOR, GLASS_WALLS, LEFT_WALL, LEFT_WALL_OPENINGS, MEETING_ROOM, SLAB, WALL, clusterRect, type Opening } from '../layout.ts';
import { BRAND, PALETTE } from '../materials.ts';
import type { Kit } from './kit.ts';

interface WallRect {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}

/** Split a wall run [from, to] into solid rectangles around its openings. */
export function wallPieces(from: number, to: number, openings: Opening[], height: number): WallRect[] {
  const out: WallRect[] = [];
  let cursor = from;
  for (const o of [...openings].sort((a, b) => a.from - b.from)) {
    if (o.from > cursor) out.push({ u0: cursor, u1: o.from, y0: 0, y1: height });
    if (o.bottom > 0) out.push({ u0: o.from, u1: o.to, y0: 0, y1: o.bottom });
    if (o.top < height) out.push({ u0: o.from, u1: o.to, y0: o.top, y1: height });
    cursor = o.to;
  }
  if (cursor < to) out.push({ u0: cursor, u1: to, y0: 0, y1: height });
  return out;
}

const T = WALL.thickness;
const H = WALL.height;

export function buildRoom(kit: Kit): void {
  // Floating slab (two tiers for a chunky diorama base)
  const sw = SLAB.maxX - SLAB.minX;
  const sd = SLAB.maxZ - SLAB.minZ;
  const scx = (SLAB.maxX + SLAB.minX) / 2;
  const scz = (SLAB.maxZ + SLAB.minZ) / 2;
  kit.box('matte', '#2b2723', sw, SLAB.thickness, sd, scx, -SLAB.thickness / 2 - 0.002, scz, { cast: false });
  kit.box('matte', '#1b1a18', sw - 0.5, 0.25, sd - 0.5, scx, -SLAB.thickness - 0.125, scz, { cast: false });
  // warm wood trim along the open front edges
  kit.box('satin', PALETTE.walnut, 0.06, 0.06, sd, SLAB.maxX - 0.03, -0.028, scz, { cast: false });
  kit.box('satin', PALETTE.walnut, sw, 0.06, 0.06, scx, -0.028, SLAB.maxZ - 0.03, { cast: false });

  // Back wall (z = -9, spans x). Body z ∈ [-9.2, -9.0].
  const bz = BACK_WALL.z - T / 2;
  for (const p of wallPieces(BACK_WALL.from, BACK_WALL.to, BACK_WALL_OPENINGS, H)) {
    kit.box('matte', PALETTE.wall, p.u1 - p.u0, p.y1 - p.y0, T, (p.u0 + p.u1) / 2, (p.y0 + p.y1) / 2, bz);
  }
  // Left wall (x = -13, spans z). Body x ∈ [-13.2, -13.0]; starts after the back wall.
  const lx = LEFT_WALL.x - T / 2;
  for (const p of wallPieces(BACK_WALL.z, LEFT_WALL.to, LEFT_WALL_OPENINGS, H)) {
    kit.box('matte', PALETTE.wallSage, T, p.y1 - p.y0, p.u1 - p.u0, lx, (p.y0 + p.y1) / 2, (p.u0 + p.u1) / 2);
  }

  // Wall caps (graphite) — make the cut-away read clearly.
  kit.box('satin', PALETTE.graphite, BACK_WALL.to - BACK_WALL.from + 0.04, 0.05, T + 0.04, (BACK_WALL.from + BACK_WALL.to) / 2, H + 0.025, bz, { cast: false });
  kit.box('satin', PALETTE.graphite, T + 0.04, 0.05, LEFT_WALL.to - BACK_WALL.z + 0.2, lx, H + 0.025, (BACK_WALL.z - 0.2 + LEFT_WALL.to) / 2, { cast: false });
  // Exposed wall ends (front)
  kit.box('satin', PALETTE.graphite, 0.02, H, T + 0.02, BACK_WALL.to + 0.01, H / 2, bz, { cast: false });
  kit.box('satin', PALETTE.graphite, T + 0.02, H, 0.02, lx, H / 2, LEFT_WALL.to + 0.01, { cast: false });

  // Baseboards (inner faces), skipping the door.
  kit.box('satin', PALETTE.graphiteSoft, BACK_WALL.to - LEFT_WALL.x, 0.09, 0.025, (LEFT_WALL.x + BACK_WALL.to) / 2, 0.045, BACK_WALL.z + 0.0125, { cast: false });
  const doorFrom = DOOR.z - DOOR.width / 2;
  const doorTo = DOOR.z + DOOR.width / 2;
  kit.box('satin', PALETTE.graphiteSoft, 0.025, 0.09, doorFrom - BACK_WALL.z, LEFT_WALL.x + 0.0125, 0.045, (BACK_WALL.z + doorFrom) / 2, { cast: false });
  kit.box('satin', PALETTE.graphiteSoft, 0.025, 0.09, LEFT_WALL.to - doorTo, LEFT_WALL.x + 0.0125, 0.045, (doorTo + LEFT_WALL.to) / 2, { cast: false });

  // Window frames
  for (const o of BACK_WALL_OPENINGS) windowFrame(kit, o, 'back');
  for (const o of LEFT_WALL_OPENINGS) if (o.kind === 'window') windowFrame(kit, o, 'left');

  // Door casing (inner face of the left wall)
  const cx = LEFT_WALL.x + 0.03;
  kit.box('satin', PALETTE.walnutDark, 0.06, DOOR.height + 0.08, 0.08, cx, (DOOR.height + 0.08) / 2, doorFrom - 0.04);
  kit.box('satin', PALETTE.walnutDark, 0.06, DOOR.height + 0.08, 0.08, cx, (DOOR.height + 0.08) / 2, doorTo + 0.04);
  kit.box('satin', PALETTE.walnutDark, 0.06, 0.08, DOOR.width + 0.16, cx, DOOR.height + 0.04, DOOR.z);
  // Exit sign above the door
  kit.rbox('satin', PALETTE.charcoal, 0.04, 0.16, 0.42, 0.02, cx + 0.01, DOOR.height + 0.32, DOOR.z);
  kit.box('glow', BRAND, 0.005, 0.07, 0.3, cx + 0.032, DOOR.height + 0.32, DOOR.z);
  // Dark vestibule behind the door opening (characters come from / go into it)
  kit.box('matte', '#121311', 1.2, DOOR.height + 0.3, DOOR.width + 0.4, LEFT_WALL.x - T - 0.25 - 0.6, (DOOR.height + 0.3) / 2, DOOR.z, { cast: false });

  // Meeting room glass partition frames
  const gy = 2.4;
  for (const g of GLASS_WALLS) {
    const alongX = g.maxX - g.minX > g.maxZ - g.minZ;
    const len = alongX ? g.maxX - g.minX : g.maxZ - g.minZ;
    const cxg = (g.minX + g.maxX) / 2;
    const czg = (g.minZ + g.maxZ) / 2;
    const w = alongX ? len : 0.07;
    const d = alongX ? 0.07 : len;
    kit.box('satin', PALETTE.graphite, w, 0.06, d, cxg, 0.03, czg);
    kit.box('satin', PALETTE.graphite, w, 0.05, d, cxg, gy, czg);
    // posts
    const posts = Math.max(1, Math.round(len / 1.4));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = alongX ? g.minX + t * len : cxg;
      const pz = alongX ? czg : g.minZ + t * len;
      kit.box('satin', PALETTE.graphite, 0.05, gy, 0.05, px, gy / 2, pz);
    }
    // frosted band
    kit.box('matte', '#dfe8e1', alongX ? len : 0.075, 0.18, alongX ? 0.075 : len, cxg, 1.2, czg, { cast: false });
  }
  // Header above the meeting doorway
  const dw = MEETING_ROOM.doorway;
  kit.box('satin', PALETTE.graphite, dw.to - dw.from, 0.05, 0.07, (dw.from + dw.to) / 2, gy, MEETING_ROOM.maxZ);

  // LED strips (brand green, sparingly): top of back wall + top of the left wall lounge section.
  kit.box('glow', BRAND, BACK_WALL.to - MEETING_ROOM.maxX - 0.2, 0.025, 0.02, (MEETING_ROOM.maxX + 0.1 + BACK_WALL.to) / 2, H - 0.12, BACK_WALL.z + 0.012);
  kit.box('glow', BRAND, 0.02, 0.025, LEFT_WALL.to - (MEETING_ROOM.maxZ + 0.1), LEFT_WALL.x + 0.012, H - 0.12, (MEETING_ROOM.maxZ + 0.1 + LEFT_WALL.to) / 2);

  // Desk cluster partitions (sage felt + green edge light)
  for (const c of DESK_CLUSTERS) {
    const r = clusterRect(c);
    const w = r.maxX - r.minX - 0.04;
    kit.rbox('fabric', PALETTE.sage, w, 0.44, 0.04, 0.015, c.cx, DESK.height + 0.22, c.cz);
    kit.box('glow', BRAND, w - 0.04, 0.012, 0.012, c.cx, DESK.height + 0.445, c.cz, { cast: false });
  }
}

function windowFrame(kit: Kit, o: Opening, wall: 'back' | 'left'): void {
  const w = o.to - o.from;
  const h = o.top - o.bottom;
  const mid = (o.from + o.to) / 2;
  const ym = (o.top + o.bottom) / 2;
  const depth = T + 0.04;
  const f = 0.06;
  const place = (u: number, y: number, du: number, dy: number, dd: number, color: string, inset = 0) => {
    if (wall === 'back') kit.box('satin', color, du, dy, dd, u, y, BACK_WALL.z - T / 2 + inset);
    else kit.box('satin', color, dd, dy, du, LEFT_WALL.x - T / 2 + inset, y, u);
  };
  place(mid, o.top - f / 2, w, f, depth, PALETTE.graphite);
  place(mid, o.bottom + f / 2, w, f, depth, PALETTE.graphite);
  place(o.from + f / 2, ym, f, h, depth, PALETTE.graphite);
  place(o.to - f / 2, ym, f, h, depth, PALETTE.graphite);
  // mullions
  const panes = Math.max(1, Math.round(w / 1.1));
  for (let i = 1; i < panes; i++) place(o.from + (i * w) / panes, ym, 0.035, h, 0.06, PALETTE.graphite);
  place(mid, o.bottom + h * 0.68, w, 0.03, 0.06, PALETTE.graphite);
  // inner sill (deeper on the lounge window so the cat fits)
  const sillDepth = wall === 'left' ? 0.3 : 0.16;
  place(mid, o.bottom - 0.02, w + 0.16, 0.04, sillDepth, PALETTE.oak, sillDepth / 2);
}
