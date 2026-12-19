/**
 * Animated monitor screens. One small canvas per desk (two slots for dual-monitor desks),
 * redrawn at a low rate depending on what the desk owner is doing:
 *   off      – no agent / disconnected (dark glass)
 *   saver    – agent around but not working (calm drifting blobs in the agent color)
 *   code     – working & seated (scrolling code tinted with the agent color + terminal)
 *   prompt   – waiting (dimmed code + amber dialog)
 *   error    – red banner + red trace lines
 *   done     – green check
 */
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DESKS } from '../layout.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { mulberry32 } from '../util/random.ts';
import { deskMonitors, MONITOR_BEZEL, MONITOR_DEPTH } from './workspace.ts';

type Mode = 'off' | 'saver' | 'code' | 'prompt' | 'error' | 'done';

const CW = 256;
const SLOT_H = 160;
const CH = SLOT_H * 2;

interface DeskScreen {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  mode: Mode | null;
  color: string;
  dual: boolean;
  /** seconds until next redraw */
  wait: number;
  t: number;
  scroll: number;
}

const FPS: Record<Mode, number> = { off: 0, saver: 4, code: 9, prompt: 4, error: 3, done: 3 };

const geoCache = new Map<string, THREE.PlaneGeometry>();
/** Plane whose UVs map to one half (slot) of the desk canvas. */
function slotGeometry(w: number, h: number, slot: 0 | 1): THREE.PlaneGeometry {
  const key = `${w.toFixed(3)}:${h.toFixed(3)}:${slot}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const v = uv.getY(i);
      uv.setY(i, slot === 0 ? 0.5 + v * 0.5 : v * 0.5);
    }
    uv.needsUpdate = true;
    geoCache.set(key, g);
  }
  return g;
}

function hexA(hex: string, a: number): string {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
}

/* --------------------------------- painters -------------------------------- */

function drawOff(ctx: CanvasRenderingContext2D, y0: number) {
  ctx.fillStyle = '#0b0d0c';
  ctx.fillRect(0, y0, CW, SLOT_H);
  const g = ctx.createLinearGradient(0, y0, CW, y0 + SLOT_H);
  g.addColorStop(0, 'rgba(255,255,255,0.05)');
  g.addColorStop(0.4, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, CW, SLOT_H);
}

function drawSaver(ctx: CanvasRenderingContext2D, y0: number, color: string, t: number, seed: number) {
  ctx.fillStyle = '#0d1210';
  ctx.fillRect(0, y0, CW, SLOT_H);
  for (let i = 0; i < 3; i++) {
    const px = CW * (0.5 + 0.38 * Math.sin(t * (0.13 + i * 0.05) + seed * 6 + i * 2));
    const py = y0 + SLOT_H * (0.5 + 0.35 * Math.cos(t * (0.11 + i * 0.04) + seed * 3 + i));
    const r = 60 + i * 14;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, hexA(i === 1 ? '#77DD77' : color, 0.32));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y0, CW, SLOT_H);
  }
  // tiny prompt mark
  ctx.fillStyle = hexA(color, 0.6);
  const bx = 18 + ((t * 9 + seed * 100) % (CW - 50));
  ctx.fillRect(bx, y0 + SLOT_H - 26, 10, 3);
}

/** Pseudo code: deterministic tokens per line index. */
function drawCode(ctx: CanvasRenderingContext2D, y0: number, color: string, scroll: number, seed: number, dim = 1, tint?: string) {
  ctx.fillStyle = '#0f1411';
  ctx.fillRect(0, y0, CW, SLOT_H);
  // tab bar
  ctx.fillStyle = '#171d19';
  ctx.fillRect(0, y0, CW, 16);
  ctx.fillStyle = hexA(color, 0.9 * dim);
  ctx.fillRect(8, y0 + 5, 6, 6);
  ctx.fillStyle = `rgba(231,234,231,${0.45 * dim})`;
  ctx.fillRect(18, y0 + 6, 42, 4);
  ctx.fillStyle = `rgba(154,162,154,${0.3 * dim})`;
  ctx.fillRect(72, y0 + 6, 30, 4);
  const lineH = 11;
  const top = y0 + 20;
  const visible = Math.ceil((SLOT_H - 20) / lineH) + 1;
  const first = Math.floor(scroll / lineH);
  const offset = scroll % lineH;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, CW, SLOT_H - 20);
  ctx.clip();
  for (let i = 0; i < visible; i++) {
    const n = first + i;
    const y = top + i * lineH - offset;
    const rng = mulberry32((n * 2654435761) ^ Math.floor(seed * 1e6));
    // gutter
    ctx.fillStyle = `rgba(111,119,111,${0.5 * dim})`;
    ctx.fillRect(6, y + 3, 10 + (n % 3) * 2, 4);
    if (rng() < 0.12) continue; // blank line
    let x = 26 + Math.floor(rng() * 4) * 12;
    const tokens = 1 + Math.floor(rng() * 5);
    for (let k = 0; k < tokens && x < CW - 12; k++) {
      const w = 8 + Math.floor(rng() * 42);
      const r = rng();
      let fill: string;
      if (tint) fill = hexA(tint, (r < 0.5 ? 0.85 : 0.45) * dim);
      else if (r < 0.3) fill = hexA(color, 0.95 * dim);
      else if (r < 0.42) fill = `rgba(255,209,102,${0.75 * dim})`;
      else if (r < 0.5) fill = `rgba(127,184,255,${0.7 * dim})`;
      else fill = `rgba(231,234,231,${0.55 * dim})`;
      ctx.fillStyle = fill;
      ctx.fillRect(x, y + 2, w, 6);
      x += w + 5;
    }
  }
  ctx.restore();
}

function drawTerminal(ctx: CanvasRenderingContext2D, y0: number, color: string, t: number, seed: number) {
  ctx.fillStyle = '#0a0c0b';
  ctx.fillRect(0, y0, CW, SLOT_H);
  const lineH = 12;
  const count = Math.floor(t * 1.6);
  const rows = Math.floor((SLOT_H - 30) / lineH);
  for (let i = 0; i < rows; i++) {
    const n = count - rows + i;
    if (n < 0) continue;
    const rng = mulberry32(n * 7919 + Math.floor(seed * 1e5));
    const y = y0 + 8 + i * lineH;
    const isCmd = rng() < 0.3;
    ctx.fillStyle = isCmd ? hexA('#77DD77', 0.95) : 'rgba(111,119,111,0.8)';
    ctx.fillRect(8, y + 3, isCmd ? 6 : 4, 5);
    ctx.fillStyle = isCmd ? 'rgba(231,234,231,0.8)' : 'rgba(154,162,154,0.55)';
    ctx.fillRect(20, y + 3, 30 + rng() * 150, 5);
  }
  // progress bar
  const p = (t * 0.17 + seed) % 1;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(8, y0 + SLOT_H - 16, CW - 16, 6);
  ctx.fillStyle = hexA(color, 0.95);
  ctx.fillRect(8, y0 + SLOT_H - 16, (CW - 16) * p, 6);
}

function drawPrompt(ctx: CanvasRenderingContext2D, y0: number, color: string, t: number, seed: number) {
  drawCode(ctx, y0, color, seed * 400, seed, 0.3);
  const w = 150;
  const h = 78;
  const x = (CW - w) / 2;
  const y = y0 + (SLOT_H - h) / 2 + 6;
  ctx.fillStyle = '#1c1f1c';
  ctx.fillRect(x, y, w, h);
  const blink = Math.sin(t * 4) > -0.2;
  ctx.strokeStyle = blink ? '#ffd166' : 'rgba(255,209,102,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.arc(x + 24, y + 26, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1c1f1c';
  ctx.fillRect(x + 22, y + 19, 4, 8);
  ctx.fillRect(x + 22, y + 30, 4, 4);
  ctx.fillStyle = 'rgba(231,234,231,0.7)';
  ctx.fillRect(x + 44, y + 20, 86, 5);
  ctx.fillRect(x + 44, y + 30, 60, 5);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(x + w - 62, y + h - 22, 48, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(x + w - 120, y + h - 22, 48, 12);
}

function drawError(ctx: CanvasRenderingContext2D, y0: number, color: string, t: number, seed: number) {
  drawCode(ctx, y0, color, seed * 400, seed, 0.6, '#ff6b6b');
  const pulse = 0.75 + 0.25 * Math.sin(t * 5);
  ctx.fillStyle = `rgba(255,95,95,${0.9 * pulse})`;
  ctx.fillRect(0, y0 + 16, CW, 18);
  ctx.fillStyle = '#ffffff';
  // ✕ mark
  ctx.save();
  ctx.translate(14, y0 + 25);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-6, -1.5, 12, 3);
  ctx.fillRect(-1.5, -6, 3, 12);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(28, y0 + 22, 90, 5);
}

function drawDone(ctx: CanvasRenderingContext2D, y0: number, color: string, seed: number) {
  drawCode(ctx, y0, color, seed * 400, seed, 0.35);
  const cx = CW / 2;
  const cy = y0 + SLOT_H / 2 + 6;
  ctx.fillStyle = 'rgba(119,221,119,0.95)';
  ctx.beginPath();
  ctx.arc(cx, cy, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0d2a0d';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 13, cy + 1);
  ctx.lineTo(cx - 3, cy + 11);
  ctx.lineTo(cx + 14, cy - 10);
  ctx.stroke();
}

function paint(s: DeskScreen, mode: Mode, seed: number) {
  const { ctx, color, t, dual } = s;
  const slots = dual ? 2 : 1;
  for (let slot = 0; slot < slots; slot++) {
    const y0 = slot * SLOT_H;
    const second = slot === 1;
    switch (mode) {
      case 'off':
        drawOff(ctx, y0);
        break;
      case 'saver':
        drawSaver(ctx, y0, color, t + (second ? 3 : 0), seed + slot * 0.3);
        break;
      case 'code':
        if (second) drawTerminal(ctx, y0, color, t, seed);
        else drawCode(ctx, y0, color, s.scroll, seed);
        break;
      case 'prompt':
        if (second) drawCode(ctx, y0, color, seed * 300, seed + 0.5, 0.3);
        else drawPrompt(ctx, y0, color, t, seed);
        break;
      case 'error':
        if (second) drawTerminal(ctx, y0, '#ff5f5f', 0, seed);
        else drawError(ctx, y0, color, t, seed);
        break;
      case 'done':
        if (second) drawTerminal(ctx, y0, '#77DD77', 3, seed);
        else drawDone(ctx, y0, color, seed);
        break;
    }
  }
  s.texture.needsUpdate = true;
}

/* -------------------------------- component -------------------------------- */

export function Screens({ glow }: { glow: number }) {
  const { crowd } = useScene();

  const screens = useMemo<DeskScreen[]>(
    () =>
      DESKS.map((d) => {
        const canvas = document.createElement('canvas');
        canvas.width = CW;
        canvas.height = CH;
        const ctx = canvas.getContext('2d')!;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        const material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
        material.color.setScalar(glow > 1 ? 1.9 : 1);
        return { canvas, ctx, texture, material, mode: null, color: '#77DD77', dual: d.monitors === 2, wait: 0, t: 0, scroll: 0 };
      }),
    [glow],
  );

  useEffect(
    () => () => {
      for (const s of screens) {
        s.texture.dispose();
        s.material.dispose();
      }
    },
    [screens],
  );

  useFrame((_, delta) => {
    const animate = animationsOn();
    const dt = Math.min(delta, 0.1) * animSpeed();
    for (let i = 0; i < screens.length; i++) {
      const s = screens[i];
      const owner = crowd.deskOwner(i);
      let mode: Mode = 'off';
      let color = s.color;
      if (owner && owner.state !== 'disconnected') {
        color = owner.data.color;
        switch (owner.state) {
          case 'working':
            mode = owner.seatedDesk === i ? 'code' : 'saver';
            break;
          case 'waiting':
            mode = 'prompt';
            break;
          case 'error':
            mode = 'error';
            break;
          case 'done':
            mode = 'done';
            break;
          default:
            mode = 'saver';
        }
      }
      const changed = mode !== s.mode || color !== s.color;
      s.color = color;
      if (animate) {
        s.t += dt;
        if (mode === 'code') s.scroll += dt * 26;
      }
      s.wait -= dt;
      const fps = FPS[mode];
      if (changed || (animate && fps > 0 && s.wait <= 0)) {
        s.mode = mode;
        s.wait = fps > 0 ? 1 / fps : Infinity;
        paint(s, mode, DESKS[i].slot * 0.137 + 0.05);
      }
    }
  });

  return (
    <group name="screens">
      {DESKS.map((d, i) => (
        <group key={d.index} position={[d.x, 0, d.z]} rotation={[0, d.yaw, 0]}>
          {deskMonitors(d).map((m) => (
            <group key={m.slot} position={[m.x, m.y, m.z]} rotation={[0, m.ry, 0]}>
              <mesh
                position={[0, 0, -(MONITOR_DEPTH / 2 + 0.0015)]}
                rotation={[0, Math.PI, 0]}
                geometry={slotGeometry(m.w - MONITOR_BEZEL * 2, m.h - MONITOR_BEZEL * 2, m.slot)}
                material={screens[i].material}
              />
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}
