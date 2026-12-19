/**
 * A* on the occupancy grid with 8-way moves (no corner cutting) + line-of-sight path smoothing.
 * Allocations happen only per path query (never per frame).
 */
import type { Vec2 } from '../layout.ts';
import type { NavGrid } from './grid.ts';

const SQRT2 = Math.SQRT2;
const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

/** Minimal binary min-heap keyed by f-score (stores cell indices). */
class MinHeap {
  private items: number[] = [];
  private keys: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: number, key: number): void {
    const items = this.items;
    const keys = this.keys;
    items.push(item);
    keys.push(key);
    let i = items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= key) break;
      items[i] = items[p];
      keys[i] = keys[p];
      i = p;
    }
    items[i] = item;
    keys[i] = key;
  }

  pop(): number {
    const items = this.items;
    const keys = this.keys;
    const top = items[0];
    const lastItem = items.pop()!;
    const lastKey = keys.pop()!;
    if (items.length > 0) {
      let i = 0;
      const n = items.length;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        let mk = lastKey;
        if (l < n && keys[l] < mk) {
          m = l;
          mk = keys[l];
        }
        if (r < n && keys[r] < mk) {
          m = r;
        }
        if (m === i) break;
        items[i] = items[m];
        keys[i] = keys[m];
        i = m;
      }
      items[i] = lastItem;
      keys[i] = lastKey;
    }
    return top;
  }
}

function octile(dc: number, dr: number): number {
  const ax = Math.abs(dc);
  const az = Math.abs(dr);
  return Math.max(ax, az) + (SQRT2 - 1) * Math.min(ax, az);
}

/**
 * Raw A* over cells. Returns the list of cell indices from start to goal (inclusive) or null.
 * Start/goal must be free cells.
 */
export function astarCells(grid: NavGrid, sc: number, sr: number, gc: number, gr: number): number[] | null {
  if (!grid.isFreeCell(sc, sr) || !grid.isFreeCell(gc, gr)) return null;
  const cols = grid.cols;
  const n = cols * grid.rows;
  const start = sr * cols + sc;
  const goal = gr * cols + gc;
  if (start === goal) return [start];

  const g = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const open = new MinHeap();
  g[start] = 0;
  open.push(start, octile(gc - sc, gr - sr));

  while (open.size > 0) {
    const cur = open.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cc = cur % cols;
    const cr = (cur - cc) / cols;
    for (const [dc, dr, cost] of DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (!grid.isFreeCell(nc, nr)) continue;
      // No corner cutting: diagonal moves need both orthogonal neighbours free.
      if (dc !== 0 && dr !== 0 && (!grid.isFreeCell(cc + dc, cr) || !grid.isFreeCell(cc, cr + dr))) continue;
      const ni = nr * cols + nc;
      if (closed[ni]) continue;
      const ng = g[cur] + cost;
      if (ng < g[ni]) {
        g[ni] = ng;
        came[ni] = cur;
        open.push(ni, ng + octile(gc - nc, gr - nr));
      }
    }
  }

  if (came[goal] === -1) return null;
  const out: number[] = [];
  for (let i = goal; i !== -1; i = came[i]) out.push(i);
  out.reverse();
  return out;
}

/** Greedy string-pulling: keep only waypoints needed to preserve line of sight. */
export function smoothPath(grid: NavGrid, pts: Vec2[]): Vec2[] {
  if (pts.length <= 2) return pts.slice();
  const out: Vec2[] = [pts[0]];
  let anchor = 0;
  while (anchor < pts.length - 1) {
    let next = anchor + 1;
    for (let j = pts.length - 1; j > anchor + 1; j--) {
      if (grid.lineOfSight(pts[anchor].x, pts[anchor].z, pts[j].x, pts[j].z)) {
        next = j;
        break;
      }
    }
    out.push(pts[next]);
    anchor = next;
  }
  return out;
}

export interface PathResult {
  /** World waypoints, excluding the start point, ending exactly at the requested goal. */
  points: Vec2[];
  /** Raw (unsmoothed) cell indices, useful for tests/debugging. */
  cells: number[];
}

/**
 * Find a walkable path between two world points. Start/goal snap to the nearest free cell when
 * they lie in a blocked cell (e.g. a character nudged against furniture).
 */
export function findPath(grid: NavGrid, from: Vec2, to: Vec2, smooth = true): PathResult | null {
  const s = grid.isWalkable(from.x, from.z) ? from : grid.nearestFree(from.x, from.z);
  const t = grid.isWalkable(to.x, to.z) ? to : grid.nearestFree(to.x, to.z);
  if (!s || !t) return null;
  const sc = grid.colOf(s.x);
  const sr = grid.rowOf(s.z);
  const gc = grid.colOf(t.x);
  const gr = grid.rowOf(t.z);
  const cells = astarCells(grid, sc, sr, gc, gr);
  if (!cells) return null;

  const cols = grid.cols;
  const pts: Vec2[] = [{ x: s.x, z: s.z }];
  for (let i = 1; i < cells.length - 1; i++) {
    const c = cells[i] % cols;
    const r = (cells[i] - c) / cols;
    pts.push({ x: grid.cellCenterX(c), z: grid.cellCenterZ(r) });
  }
  pts.push({ x: t.x, z: t.z });
  const smoothed = smooth ? smoothPath(grid, pts) : pts;
  const points = smoothed.slice(1);
  // If the goal was snapped, finish on the real target when it is reachable in a straight line.
  if (t !== to && grid.lineOfSight(t.x, t.z, to.x, to.z)) points.push({ x: to.x, z: to.z });
  if (points.length === 0) points.push({ x: t.x, z: t.z });
  return { points, cells };
}
