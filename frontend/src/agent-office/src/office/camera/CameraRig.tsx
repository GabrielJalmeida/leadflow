/**
 * Isometric orthographic camera (~31° elevation, 45° azimuth) with OrbitControls.
 * - zoom / rotate / pan with limits (never below the floor, bounded pan, min/max zoom)
 * - store camera commands (reset, zoom, ±45° rotation, pan) as smooth tweens
 * - follow mode: the orbit target tracks a character while the user can still zoom/rotate
 * - focus command: one smooth move + moderate zoom onto a character (tracks it while the tween
 *   runs, then leaves the camera free; never touches followKey)
 * - preview variant: gentle auto-rotation, no wheel zoom / pan (doesn't hijack page scroll)
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useOfficeStore, type CameraCommandType } from '../../state/store.ts';
import { useReducedMotion, useScene } from '../runtime.ts';
import { clamp, damp } from '../util/random.ts';

/** Orbit target of the default framing (app: nudged back-left so the cropped tips are balanced). */
const DEFAULT_TARGET = new THREE.Vector3(-0.6, 0.5, -0.7);
const PREVIEW_TARGET = new THREE.Vector3(0.4, 0.5, -0.4);
/** A slightly lower elevation than true isometric: the wide office fits 16:9 better and characters read taller. */
const DEFAULT_POLAR = THREE.MathUtils.degToRad(90 - 31);
const DEFAULT_AZIMUTH = Math.PI / 4;
const RADIUS = 48;
const PAN_BOUNDS = { minX: -11.5, maxX: 11.5, minZ: -8, maxZ: 8 };
const MIN_POLAR = THREE.MathUtils.degToRad(18);
const MAX_POLAR = THREE.MathUtils.degToRad(72);

/**
 * Default zoom (pixels per meter) for the viewport.
 * The projected diorama is ≈31.5 m wide and ≈19.5 m tall (incl. walls and slab) at the default angle.
 *  - app, landscape: framed ~1.2–1.25x closer than a full fit — only the empty tips of the diamond
 *    (back wall top, front floor corner, slab corners left/right) may be cropped;
 *  - app, portrait (phones): the whole width always fits;
 *  - preview (landing): full fit with a margin.
 */
function fitZoom(w: number, h: number, preview: boolean): number {
  const kw = preview ? 31 : w < h ? 32.5 : 30;
  const kh = preview ? 19.5 : 18.4;
  return Math.max(4, Math.min(w / kw, h / kh));
}

/** Zoom factors relative to the default framing. */
const FOLLOW_ZOOM = 1.55;
const FOCUS_ZOOM = 1.45;

interface Tween {
  t: number;
  dur: number;
  /** Agent key whose live position replaces `to.target` every frame (focus command). */
  track?: string;
  from: { target: THREE.Vector3; az: number; polar: number; zoom: number };
  to: { target: THREE.Vector3; az: number; polar: number; zoom: number };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function CameraRig() {
  const { crowd, variant } = useScene();
  const preview = variant === 'preview';
  const home = preview ? PREVIEW_TARGET : DEFAULT_TARGET;
  const controls = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const autoRotateSetting = useOfficeStore((s) => s.settings.autoRotate);
  const followKey = useOfficeStore((s) => s.followKey);
  const cameraCommand = useOfficeStore((s) => s.cameraCommand);
  const reduced = useReducedMotion();

  const fit = useRef(fitZoom(size.width, size.height, preview));
  const tween = useRef<Tween | null>(null);
  const handledNonce = useRef(useOfficeStore.getState().cameraCommand?.nonce ?? 0);
  const tmp = useRef({ v: new THREE.Vector3(), s: new THREE.Spherical(), desired: new THREE.Vector3() });
  const finePointer = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: fine)').matches : true;

  // Initial placement.
  useLayoutEffect(() => {
    const z = fitZoom(size.width, size.height, preview);
    fit.current = z;
    camera.zoom = z;
    camera.userData.baseZoom = z;
    camera.near = 0.1;
    camera.far = 400;
    placeCamera(camera, home, DEFAULT_AZIMUTH, DEFAULT_POLAR);
    camera.updateProjectionMatrix();
    controls.current?.target.copy(home);
    controls.current?.update();
    // run once on mount; resize handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera]);

  // Keep framing proportional on resize.
  useEffect(() => {
    const next = fitZoom(size.width, size.height, preview);
    const prev = fit.current;
    if (Math.abs(next - prev) < 1e-3) return;
    fit.current = next;
    camera.userData.baseZoom = next;
    camera.zoom = clamp(camera.zoom * (next / prev), next * 0.6, next * 5);
    camera.updateProjectionMatrix();
    invalidate();
  }, [size.width, size.height, preview, camera, invalidate]);

  // Bounded pan: clamp the orbit target (and shift the camera with it).
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const onChange = () => {
      const t = c.target;
      const cx = clamp(t.x, PAN_BOUNDS.minX, PAN_BOUNDS.maxX);
      const cz = clamp(t.z, PAN_BOUNDS.minZ, PAN_BOUNDS.maxZ);
      const cy = clamp(t.y, 0, 2);
      if (cx !== t.x || cy !== t.y || cz !== t.z) {
        camera.position.x += cx - t.x;
        camera.position.y += cy - t.y;
        camera.position.z += cz - t.z;
        t.set(cx, cy, cz);
      }
    };
    c.addEventListener('change', onChange);
    return () => c.removeEventListener('change', onChange);
  }, [camera]);

  const startTween = (to: Partial<Tween['to']>, dur = 0.7, track?: string) => {
    const c = controls.current;
    if (!c) return;
    const { s, v } = tmp.current;
    v.copy(camera.position).sub(c.target);
    s.setFromVector3(v);
    const from = { target: c.target.clone(), az: s.theta, polar: s.phi, zoom: camera.zoom };
    tween.current = {
      t: 0,
      dur: reduced ? 0.001 : dur,
      track,
      from,
      to: {
        target: to.target ?? from.target.clone(),
        az: to.az ?? from.az,
        polar: to.polar ?? from.polar,
        zoom: to.zoom ?? from.zoom,
      },
    };
  };

  // Camera commands from the UI.
  useEffect(() => {
    if (!cameraCommand || cameraCommand.nonce === handledNonce.current) return;
    handledNonce.current = cameraCommand.nonce;
    const c = controls.current;
    if (!c) return;
    const { s, v } = tmp.current;
    v.copy(camera.position).sub(c.target);
    s.setFromVector3(v);
    const az = s.theta;
    const f = fit.current;
    const zoomMin = f * (preview ? 0.9 : 0.6);
    const zoomMax = f * (preview ? 1.8 : 5);
    const type: CameraCommandType = cameraCommand.type;
    const viewW = size.width / camera.zoom;
    const step = viewW * 0.18;
    const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    const forward = new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az));
    switch (type) {
      case 'reset':
        useOfficeStore.getState().follow(null);
        startTween({ target: home.clone(), az: nearestAngle(az, DEFAULT_AZIMUTH), polar: DEFAULT_POLAR, zoom: f }, 0.9);
        break;
      case 'zoomIn':
        startTween({ zoom: clamp(camera.zoom * 1.35, zoomMin, zoomMax) }, 0.35);
        break;
      case 'zoomOut':
        startTween({ zoom: clamp(camera.zoom / 1.35, zoomMin, zoomMax) }, 0.35);
        break;
      case 'rotateLeft':
        startTween({ az: az + Math.PI / 4 }, 0.6);
        break;
      case 'rotateRight':
        startTween({ az: az - Math.PI / 4 }, 0.6);
        break;
      case 'panLeft':
        startTween({ target: c.target.clone().addScaledVector(right, -step) }, 0.4);
        break;
      case 'panRight':
        startTween({ target: c.target.clone().addScaledVector(right, step) }, 0.4);
        break;
      case 'panUp':
        startTween({ target: c.target.clone().addScaledVector(forward, step) }, 0.4);
        break;
      case 'panDown':
        startTween({ target: c.target.clone().addScaledVector(forward, -step) }, 0.4);
        break;
      case 'focus': {
        const sim = cameraCommand.key ? crowd.get(cameraCommand.key) : undefined;
        if (!sim) break;
        startTween({ target: new THREE.Vector3(sim.x, 0.6, sim.z), zoom: clamp(Math.max(camera.zoom, f * FOCUS_ZOOM), zoomMin, zoomMax) }, 0.9, sim.key);
        break;
      }
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraCommand]);

  // Entering follow mode zooms in a little for a closer look.
  useEffect(() => {
    if (!followKey) return;
    const f = fit.current;
    if (camera.zoom < f * (FOLLOW_ZOOM - 0.15)) startTween({ zoom: f * FOLLOW_ZOOM }, 0.8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followKey]);

  useFrame((_, deltaRaw) => {
    const c = controls.current;
    if (!c) return;
    const delta = Math.min(deltaRaw, 0.1);
    const f = fit.current;
    c.minZoom = f * (preview ? 0.9 : 0.6);
    c.maxZoom = f * (preview ? 1.8 : 5);

    const tw = tween.current;
    if (tw) {
      tw.t += delta;
      const k = ease(clamp(tw.t / tw.dur, 0, 1));
      const tracked = tw.track ? crowd.get(tw.track) : undefined;
      if (tracked) tw.to.target.set(tracked.x, 0.6, tracked.z);
      const { desired } = tmp.current;
      desired.lerpVectors(tw.from.target, tw.to.target, k);
      desired.x = clamp(desired.x, PAN_BOUNDS.minX, PAN_BOUNDS.maxX);
      desired.z = clamp(desired.z, PAN_BOUNDS.minZ, PAN_BOUNDS.maxZ);
      c.target.copy(desired);
      placeCamera(camera, desired, tw.from.az + (tw.to.az - tw.from.az) * k, tw.from.polar + (tw.to.polar - tw.from.polar) * k);
      camera.zoom = tw.from.zoom + (tw.to.zoom - tw.from.zoom) * k;
      camera.updateProjectionMatrix();
      if (tw.t >= tw.dur) tween.current = null;
    }

    // Follow a character: move target and camera together (keeps user's angle/zoom).
    const fk = useOfficeStore.getState().followKey;
    const sim = fk ? crowd.get(fk) : undefined;
    if (sim) {
      const { desired } = tmp.current;
      desired.set(clamp(sim.x, PAN_BOUNDS.minX, PAN_BOUNDS.maxX), 0.6, clamp(sim.z, PAN_BOUNDS.minZ, PAN_BOUNDS.maxZ));
      const nx = damp(c.target.x, desired.x, 4, delta);
      const ny = damp(c.target.y, desired.y, 4, delta);
      const nz = damp(c.target.z, desired.z, 4, delta);
      camera.position.x += nx - c.target.x;
      camera.position.y += ny - c.target.y;
      camera.position.z += nz - c.target.z;
      c.target.set(nx, ny, nz);
    }
  });

  const autoRotate = preview ? !reduced : autoRotateSetting;

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.55}
      zoomSpeed={0.9}
      panSpeed={0.9}
      zoomToCursor={!preview}
      screenSpacePanning={false}
      minPolarAngle={MIN_POLAR}
      maxPolarAngle={MAX_POLAR}
      enableZoom={!preview}
      enablePan={!preview}
      enableRotate={!preview || finePointer}
      autoRotate={autoRotate}
      autoRotateSpeed={preview ? 0.35 : 0.5}
    />
  );
}

function placeCamera(camera: THREE.Camera, target: THREE.Vector3, az: number, polar: number): void {
  const p = clamp(polar, MIN_POLAR, MAX_POLAR);
  camera.position.set(
    target.x + RADIUS * Math.sin(p) * Math.sin(az),
    target.y + RADIUS * Math.cos(p),
    target.z + RADIUS * Math.sin(p) * Math.cos(az),
  );
  camera.lookAt(target);
}

/** The angle equivalent to `target` (mod 2π) closest to `from`, for shortest rotations. */
function nearestAngle(from: number, target: number): number {
  const twoPi = Math.PI * 2;
  let d = (target - from) % twoPi;
  if (d > Math.PI) d -= twoPi;
  if (d < -Math.PI) d += twoPi;
  return from + d;
}
