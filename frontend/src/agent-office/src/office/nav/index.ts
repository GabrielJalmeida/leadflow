import { NavGrid } from './grid.ts';

export { NavGrid } from './grid.ts';
export { astarCells, findPath, smoothPath, type PathResult } from './astar.ts';

let shared: NavGrid | null = null;

/** Lazily built shared grid for the office layout (layout is static). */
export function getNavGrid(): NavGrid {
  if (!shared) shared = new NavGrid();
  return shared;
}
