/**
 * Art direction palette + shared materials.
 * Cozy stylized office: warm woods, off-white & graphite walls, muted sage/teal accents and the
 * brand green (#77DD77) used sparingly for LEDs and highlights.
 * Materials are module-level singletons (shared across meshes; three uploads them per renderer).
 */
import * as THREE from 'three';

export const BRAND = '#f5b54c';
export const BACKGROUND = '#191a1d';

export const PALETTE = {
  floorWood: '#c49a6c',
  oak: '#d8b58a',
  oakLight: '#e6cba4',
  walnut: '#8b5e3f',
  walnutDark: '#5f3f2b',
  wall: '#ece6db',
  wallWarm: '#e4d9c8',
  wallSage: '#a9bca8',
  graphite: '#2b2f2c',
  graphiteSoft: '#3b403c',
  charcoal: '#1d201e',
  cream: '#f4eee2',
  sage: '#8fa98c',
  sageDark: '#5f7d64',
  teal: '#4e7f78',
  tealDark: '#3b625d',
  mustard: '#dba744',
  terracotta: '#c7714d',
  clay: '#b8674a',
  blush: '#e8a99a',
  metal: '#a9b0ad',
  chrome: '#d7dcda',
  plasticWhite: '#f2f1ec',
  screenOff: '#0d100e',
  water: '#8fc7e8',
  foliage: ['#5f8f5a', '#6f9e5f', '#4f7d4f', '#7fae6a', '#57875f', '#8bb874'],
  books: ['#c7714d', '#dba744', '#4e7f78', '#8fa98c', '#e8a99a', '#7fb8ff', '#3b403c', '#f4eee2', '#b39dff', '#f5b54c', '#ff8a8a', '#5f3f2b'],
  brand: BRAND,
} as const;

export type Finish = 'matte' | 'satin' | 'gloss' | 'metal' | 'fabric' | 'foliage' | 'ceramic' | 'glow';

const cache = new Map<Finish, THREE.Material>();

/** White-based materials: per-instance color comes from InstancedMesh.instanceColor. */
export function finishMaterial(f: Finish): THREE.Material {
  let m = cache.get(f);
  if (m) return m;
  switch (f) {
    case 'matte':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.86, metalness: 0 });
      break;
    case 'satin':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.55, metalness: 0.02 });
      break;
    case 'gloss':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.05 });
      break;
    case 'ceramic':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0 });
      break;
    case 'metal':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35, metalness: 0.75 });
      break;
    case 'fabric':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.97, metalness: 0 });
      break;
    case 'foliage':
      m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0, flatShading: true });
      break;
    case 'glow':
      m = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
      break;
  }
  cache.set(f, m);
  return m;
}

/** Emissive boost: with post-processing (HDR + bloom) glowing things are pushed above 1.0. */
export function glowBoost(postFx: boolean): number {
  return postFx ? 2.4 : 1;
}
