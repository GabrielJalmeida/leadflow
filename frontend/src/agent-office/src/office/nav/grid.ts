/**
 * Occupancy grid for character navigation.
 * Built once from the walkable floor bounds, the walls and every obstacle footprint in
 * layout.ts, each inflated by the character radius so a path through free cells keeps the
 * whole body clear of furniture.
 */
import { AGENT_RADIUS, FLOOR, FRONT_EDGE_MARGIN, OBSTACLES, type Rect, type Vec2 } from '../layout.ts';

export interface NavGridOptions {
  cellSize?: number;
  radius?: number;
  obstacles?: Rect[];
}

export class NavGrid {
  readonly cell: number;
  readonly cols: number;
  readonly rows: number;
  readonly originX: number;
  readonly originZ: number;
  /** 1 = blocked, 0 = free. Index = row * cols + col. */
  readonly blocked: Uint8Array;

  constructor(opts: NavGridOptions = {}) {
    this.cell = opts.cellSize ?? 0.2;
    const radius = opts.radius ?? AGENT_RADIUS;
    const obstacles = opts.obstacles ?? OBSTACLES;
    this.originX = FLOOR.minX;
    this.originZ = FLOOR.minZ;
    this.cols = Math.round((FLOOR.maxX - FLOOR.minX) / this.cell);
    this.rows = Math.round((FLOOR.maxZ - FLOOR.minZ) / this.cell);
    this.blocked = new Uint8Array(this.cols * this.rows);

    // Walls are on the min sides (inner faces at FLOOR.minX / FLOOR.minZ); front sides are open.
    const minX = FLOOR.minX + radius;
    const minZ = FLOOR.minZ + radius;
    const maxX = FLOOR.maxX - FRONT_EDGE_MARGIN;
    const maxZ = FLOOR.maxZ - FRONT_EDGE_MARGIN;

    for (let r = 0; r < this.rows; r++) {
      const z = this.originZ + (r + 0.5) * this.cell;
      for (let c = 0; c < this.cols; c++) {
        const x = this.originX + (c + 0.5) * this.cell;
        let b = x < minX || x > maxX || z < minZ || z > maxZ;
        if (!b) {
          for (const o of obstacles) {
            if (x > o.minX - radius && x < o.maxX + radius && z > o.minZ - radius && z < o.maxZ + radius) {
              b = true;
              break;
            }
          }
        }
        this.blocked[r * this.cols + c] = b ? 1 : 0;
      }
    }
  }

  colOf(x: number): number {
    return Math.floor((x - this.originX) / this.cell);
  }

  rowOf(z: number): number {
    return Math.floor((z - this.originZ) / this.cell);
  }

  inBounds(c: number, r: number): boolean {
    return c >= 0 && r >= 0 && c < this.cols && r < this.rows;
  }

  isFreeCell(c: number, r: number): boolean {
    return this.inBounds(c, r) && this.blocked[r * this.cols + c] === 0;
  }

  /** True when the world point lies in a free cell. */
  isWalkable(x: number, z: number): boolean {
    return this.isFreeCell(this.colOf(x), this.rowOf(z));
  }

  cellCenterX(c: number): number {
    return this.originX + (c + 0.5) * this.cell;
  }

  cellCenterZ(r: number): number {
    return this.originZ + (r + 0.5) * this.cell;
  }

  /**
   * Straight-line visibility between two world points: walks every grid cell the segment
   * touches (Amanatides–Woo traversal, corner touches count both neighbours) and requires all
   * of them to be free.
   */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    let c = this.colOf(ax);
    let r = this.rowOf(az);
    const ec = this.colOf(bx);
    const er = this.rowOf(bz);
    if (!this.isFreeCell(c, r)) return false;
    const dx = bx - ax;
    const dz = bz - az;
    const stepC = dx > 0 ? 1 : dx < 0 ? -1 : 0;
    const stepR = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    const tDeltaC = stepC !== 0 ? this.cell / Math.abs(dx) : Infinity;
    const tDeltaR = stepR !== 0 ? this.cell / Math.abs(dz) : Infinity;
    const nextBoundaryX = this.originX + (stepC > 0 ? c + 1 : c) * this.cell;
    const nextBoundaryZ = this.originZ + (stepR > 0 ? r + 1 : r) * this.cell;
    let tMaxC = stepC !== 0 ? (nextBoundaryX - ax) / dx : Infinity;
    let tMaxR = stepR !== 0 ? (nextBoundaryZ - az) / dz : Infinity;
    let guard = this.cols + this.rows + 4;
    while ((c !== ec || r !== er) && guard-- > 0) {
      if (Math.abs(tMaxC - tMaxR) < 1e-9) {
        // passing exactly through a corner: both side cells must be free
        if (!this.isFreeCell(c + stepC, r) || !this.isFreeCell(c, r + stepR)) return false;
        c += stepC;
        r += stepR;
        tMaxC += tDeltaC;
        tMaxR += tDeltaR;
      } else if (tMaxC < tMaxR) {
        c += stepC;
        tMaxC += tDeltaC;
      } else {
        r += stepR;
        tMaxR += tDeltaR;
      }
      if (tMaxC > 1 + 1e-9 && tMaxR > 1 + 1e-9 && (c !== ec || r !== er)) {
        // numerical safety: we've passed the end point
        return this.isFreeCell(c, r) && this.isFreeCell(ec, er);
      }
      if (!this.isFreeCell(c, r)) return false;
    }
    return true;
  }

  /** Nearest free cell center to a world point (spiral search). Returns null if none within maxRadius meters. */
  nearestFree(x: number, z: number, maxRadius = 3): Vec2 | null {
    const c0 = this.colOf(x);
    const r0 = this.rowOf(z);
    if (this.isFreeCell(c0, r0)) return { x: this.cellCenterX(c0), z: this.cellCenterZ(r0) };
    const maxRing = Math.ceil(maxRadius / this.cell);
    for (let ring = 1; ring <= maxRing; ring++) {
      let best: Vec2 | null = null;
      let bestD = Infinity;
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const c = c0 + dc;
          const r = r0 + dr;
          if (!this.isFreeCell(c, r)) continue;
          const cx = this.cellCenterX(c);
          const cz = this.cellCenterZ(r);
          const d = (cx - x) ** 2 + (cz - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = { x: cx, z: cz };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }
}
