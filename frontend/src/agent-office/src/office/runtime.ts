/**
 * Shared runtime for the 3D office: scene context (crowd + quality config) and motion
 * preferences readable from useFrame without React re-renders.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useOfficeStore, type Quality } from '../state/store.ts';
import type { Crowd } from './characters/crowd.ts';

export interface QualityConfig {
  quality: Quality;
  shadows: boolean;
  shadowMapSize: number;
  postFx: boolean;
  /** Small decorative items. */
  detail: boolean;
  dpr: [number, number];
  /** Emissive multiplier (HDR bloom on high). */
  glow: number;
  pointLights: boolean;
}

export function qualityConfig(q: Quality): QualityConfig {
  switch (q) {
    case 'low':
      return { quality: q, shadows: false, shadowMapSize: 512, postFx: false, detail: false, dpr: [1, 1], glow: 1, pointLights: false };
    case 'medium':
      return { quality: q, shadows: true, shadowMapSize: 1024, postFx: false, detail: true, dpr: [1, 1.5], glow: 1, pointLights: true };
    default:
      return { quality: 'high', shadows: true, shadowMapSize: 2048, postFx: true, detail: true, dpr: [1, 2], glow: 2.4, pointLights: true };
  }
}

export type Variant = 'app' | 'preview';

export interface SceneCtx {
  crowd: Crowd<AgentSnapshot>;
  config: QualityConfig;
  variant: Variant;
}

export const SceneContext = createContext<SceneCtx | null>(null);

export function useScene(): SceneCtx {
  const ctx = useContext(SceneContext);
  if (!ctx) throw new Error('useScene must be used inside <OfficeCanvas>');
  return ctx;
}

/* ----------------------------- reduced motion ------------------------------ */

const RM_QUERY = '(prefers-reduced-motion: reduce)';
let reduced = false;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const mq = window.matchMedia(RM_QUERY);
  reduced = mq.matches;
  mq.addEventListener?.('change', (e) => {
    reduced = e.matches;
    listeners.forEach((l) => l());
  });
}

export function prefersReducedMotion(): boolean {
  return reduced;
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => reduced,
    () => false,
  );
}

/** Animations enabled (setting on and no reduced-motion preference). Safe to call per frame. */
export function animationsOn(): boolean {
  return useOfficeStore.getState().settings.animations && !reduced;
}

/** Global animation speed multiplier (0.5 .. 2). Safe to call per frame. */
export function animSpeed(): number {
  const s = useOfficeStore.getState().settings.animationSpeed;
  return Number.isFinite(s) ? Math.min(2, Math.max(0.5, s)) : 1;
}
