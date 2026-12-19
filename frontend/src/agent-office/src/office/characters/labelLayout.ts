/**
 * Screen-space layout for character name tags: labels that would overlap are stacked
 * upwards (smoothly), and all labels scale gently with the camera zoom. One pass per frame
 * for all labels; DOM writes only happen when a value actually changes.
 */
import { createContext, useContext } from 'react';
import * as THREE from 'three';
import { clamp, damp } from '../util/random.ts';

export interface LabelEntry {
  key: string;
  anchor: THREE.Object3D;
  el: HTMLDivElement;
  /** Unscaled size in CSS px (measured after content changes). */
  w: number;
  h: number;
  /** Opacity source (0..1), e.g. the character fade. */
  opacity: () => number;
  // runtime
  sx: number;
  sy: number;
  dy: number;
  targetDy: number;
  shownOpacity: number;
  shownTransform: string;
  visible: boolean;
}

const _v = new THREE.Vector3();
const GAP = 4;

export class LabelLayout {
  private entries: LabelEntry[] = [];
  private order: LabelEntry[] = [];

  register(e: Omit<LabelEntry, 'sx' | 'sy' | 'dy' | 'targetDy' | 'shownOpacity' | 'shownTransform' | 'visible'>): LabelEntry {
    const entry: LabelEntry = { ...e, sx: 0, sy: 0, dy: 0, targetDy: 0, shownOpacity: -1, shownTransform: '', visible: true };
    this.entries = this.entries.filter((x) => x.key !== e.key).concat(entry);
    this.order = this.entries.slice();
    return entry;
  }

  unregister(entry: LabelEntry): void {
    this.entries = this.entries.filter((x) => x !== entry);
    this.order = this.entries.slice();
  }

  update(camera: THREE.Camera, width: number, height: number, zoom: number, baseZoom: number, delta: number): void {
    // Follows the camera zoom gently; on small viewports (low base zoom, e.g. phones) tags shrink
    // a bit so they don't cover the whole office.
    const viewport = clamp(Math.sqrt(baseZoom / 34), 0.72, 1);
    const scale = Math.round(clamp(Math.sqrt(zoom / baseZoom) * viewport, 0.6, 1.18) * 100) / 100;
    const list = this.order;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      _v.setFromMatrixPosition(e.anchor.matrixWorld).project(camera);
      e.sx = (_v.x * 0.5 + 0.5) * width;
      e.sy = (-_v.y * 0.5 + 0.5) * height;
      const op = Math.round(clamp(e.opacity(), 0, 1) * 100) / 100;
      e.visible = op > 0.05 && _v.z < 1;
      if (op !== e.shownOpacity) {
        e.shownOpacity = op;
        e.el.style.opacity = String(op);
        e.el.style.visibility = e.visible ? 'visible' : 'hidden';
      }
    }
    // Nearest-to-camera labels (lowest on screen) keep their spot; others stack above them.
    list.sort(byScreenY);
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.visible) {
        e.targetDy = 0;
        continue;
      }
      const w = e.w * scale;
      const h = e.h * scale;
      let dy = 0;
      for (let pass = 0; pass < 4; pass++) {
        let moved = false;
        for (let j = 0; j < i; j++) {
          const o = list[j];
          if (!o.visible) continue;
          const ow = o.w * scale;
          const oh = o.h * scale;
          const oBottom = o.sy + o.targetDy;
          const oTop = oBottom - oh;
          const bottom = e.sy + dy;
          const top = bottom - h;
          const overlapX = Math.abs(e.sx - o.sx) < (w + ow) / 2 + GAP;
          const overlapY = top < oBottom + GAP && bottom > oTop - GAP;
          if (overlapX && overlapY) {
            dy = oTop - GAP - e.sy;
            moved = true;
          }
        }
        if (!moved) break;
      }
      e.targetDy = dy;
    }
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      e.dy = Math.abs(e.dy - e.targetDy) < 0.5 ? e.targetDy : damp(e.dy, e.targetDy, 12, delta);
      const tf = `translateY(${Math.round(e.dy)}px) scale(${scale})`;
      if (tf !== e.shownTransform) {
        e.shownTransform = tf;
        e.el.style.transform = tf;
      }
    }
  }
}

function byScreenY(a: LabelEntry, b: LabelEntry): number {
  return b.sy - a.sy;
}

export const LabelLayoutContext = createContext<LabelLayout | null>(null);

export function useLabelLayout(): LabelLayout | null {
  return useContext(LabelLayoutContext);
}
