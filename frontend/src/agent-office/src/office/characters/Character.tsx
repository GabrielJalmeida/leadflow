/**
 * A stylized procedural character (rounded body, big head, blinking eyes, hair/accessory
 * variants) animated from its AgentSim every frame. Never re-created on store upserts:
 * the component is keyed by agent.key and only its props (latest snapshot) change.
 */
import { createRef, memo, useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { AgentSnapshot } from '../../../shared/protocol.ts';
import { useOfficeStore } from '../../state/store.ts';
import { pingPongPhase } from '../furniture/Animated.tsx';
import { BRAND } from '../materials.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { badgeTexture, blobShadowTexture, glyphTexture, ringTexture, type BadgeKind } from '../textures.ts';
import { approach, clamp } from '../util/random.ts';
import { AgentLabel } from './AgentLabel.tsx';
import { Confetti } from './Confetti.tsx';
import type { AgentSim } from './crowd.ts';
import { ARM_LEN, charGeo, HEAD_OFFSET, HEAD_R, HIP_Y, LEG_X, NECK_Y, SHOULDER_X, SHOULDER_Y } from './geometry.ts';
import { lookFor, type Look } from './look.ts';

const GLYPHS = ['</>', '{ }', '01', '=>'];
const SUBAGENT_SCALE = 0.86;
/** Stylized proportions: characters are a bit oversized relative to furniture for readability. */
const CHARACTER_SCALE = 1.32;

interface CharMats {
  shirt: THREE.MeshStandardMaterial;
  list: THREE.MeshStandardMaterial[];
  base: THREE.Color[];
  pants: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  hair: THREE.MeshStandardMaterial;
  hat: THREE.MeshStandardMaterial;
  shoes: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  cheek: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  prop: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  book: THREE.MeshStandardMaterial;
  paddle: THREE.MeshStandardMaterial;
  laptop: THREE.MeshStandardMaterial;
  laptopScreen: THREE.MeshBasicMaterial;
  shadow: THREE.MeshBasicMaterial;
  ringSel: THREE.MeshBasicMaterial;
  ringHover: THREE.MeshBasicMaterial;
  ringErr: THREE.MeshBasicMaterial;
  badge: THREE.SpriteMaterial;
  toolBadge: THREE.SpriteMaterial;
  glyphs: THREE.SpriteMaterial[];
}

function createMats(color: string, look: Look): CharMats {
  const std = (c: string, rough = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 });
  const shirt = std(color, 0.75);
  const pants = std(look.pants, 0.85);
  const skin = std(look.skin, 0.6);
  const hair = std(look.hairColor, 0.8);
  const hat = std(look.hatColor, 0.9);
  const shoes = std(look.shoes, 0.6);
  const dark = std('#1b1d1c', 0.35);
  const white = std('#ffffff', 0.3);
  const cheek = std('#f0968a', 0.8);
  const accent = std('#2b2f2c', 0.5);
  const prop = std('#c7714d', 0.35);
  const paper = std('#f2f1ec', 0.8);
  const book = std('#4e7f78', 0.8);
  const paddle = std('#d84b3b', 0.6);
  const laptop = std('#a9b0ad', 0.35);
  const list = [shirt, pants, skin, hair, hat, shoes, dark, white, cheek, accent, prop, paper, book, paddle, laptop];
  const laptopScreen = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const flat = (c: string, map: THREE.Texture, opacity: number) =>
    new THREE.MeshBasicMaterial({ color: c, map, transparent: true, opacity, depthWrite: false, toneMapped: false });
  return {
    shirt,
    list,
    base: list.map((m) => m.color.clone()),
    pants,
    skin,
    hair,
    hat,
    shoes,
    dark,
    white,
    cheek,
    accent,
    prop,
    paper,
    book,
    paddle,
    laptop,
    laptopScreen,
    shadow: new THREE.MeshBasicMaterial({ color: '#000000', map: blobShadowTexture(), transparent: true, opacity: 0.3, depthWrite: false }),
    ringSel: flat(BRAND, ringTexture(), 0.95),
    ringHover: flat('#ffffff', ringTexture(), 0.5),
    ringErr: flat('#ff4d4d', ringTexture(), 0.9),
    badge: new THREE.SpriteMaterial({ map: badgeTexture('waiting'), transparent: true, depthWrite: false, toneMapped: false }),
    toolBadge: new THREE.SpriteMaterial({ map: badgeTexture('toolError'), transparent: true, depthWrite: false, toneMapped: false }),
    glyphs: GLYPHS.map((g) => new THREE.SpriteMaterial({ map: glyphTexture(g), color, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })),
  };
}

function disposeMats(m: CharMats) {
  m.list.forEach((x) => x.dispose());
  [m.laptopScreen, m.shadow, m.ringSel, m.ringHover, m.ringErr, m.badge, m.toolBadge, ...m.glyphs].forEach((x) => x.dispose());
}

/** Reusable pose record (allocation-free blending). */
interface Pose {
  legL: number;
  legR: number;
  armLx: number;
  armLz: number;
  armRx: number;
  armRz: number;
  bodyY: number;
  bodyRx: number;
  bodyRy: number;
  bodyRz: number;
  headRx: number;
  headRy: number;
  headRz: number;
  eyes: number;
}

function neutral(p: Pose): Pose {
  p.legL = p.legR = 0;
  p.armLx = p.armRx = 0;
  p.armLz = 0.08;
  p.armRz = -0.08;
  p.bodyY = p.bodyRx = p.bodyRy = p.bodyRz = 0;
  p.headRx = p.headRy = p.headRz = 0;
  p.eyes = 1;
  return p;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => t * t * (3 - 2 * t);
function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function badgeFor(state: AgentSnapshot['state']): BadgeKind | null {
  switch (state) {
    case 'waiting':
      return 'waiting';
    case 'error':
      return 'error';
    case 'unknown':
      return 'unknown';
    case 'done':
      return 'done';
    default:
      return null;
  }
}

interface Props {
  sim: AgentSim<AgentSnapshot>;
  agent: AgentSnapshot;
  showLabels: boolean;
  shadows: boolean;
}

export const Character = memo(function Character({ sim, agent, showLabels, shadows }: Props) {
  const key = agent.key;
  const selected = useOfficeStore((s) => s.selectedKey === key);
  const hovered = useOfficeStore((s) => s.hoveredKey === key);
  const { crowd } = useScene();
  const look = useMemo(() => lookFor(key), [key]);
  const g = charGeo();
  const mats = useMemo(() => createMats(agent.color, look), [agent.color, look]);
  useEffect(() => () => disposeMats(mats), [mats]);
  const baseScale = CHARACTER_SCALE * look.height * (agent.kind === 'subagent' ? SUBAGENT_SCALE : 1);

  const rig = useMemo(
    () => ({
      root: createRef<THREE.Group>(),
      figure: createRef<THREE.Group>(),
      body: createRef<THREE.Group>(),
      torso: createRef<THREE.Group>(),
      legL: createRef<THREE.Group>(),
      legR: createRef<THREE.Group>(),
      armL: createRef<THREE.Group>(),
      armR: createRef<THREE.Group>(),
      head: createRef<THREE.Group>(),
      eyeL: createRef<THREE.Group>(),
      eyeR: createRef<THREE.Group>(),
      mug: createRef<THREE.Group>(),
      cup: createRef<THREE.Group>(),
      paddle: createRef<THREE.Group>(),
      book: createRef<THREE.Group>(),
      laptop: createRef<THREE.Group>(),
      badge: createRef<THREE.Sprite>(),
      toolBadge: createRef<THREE.Sprite>(),
      glyphs: GLYPHS.map(() => createRef<THREE.Sprite>()),
      shadow: createRef<THREE.Mesh>(),
      ringSel: createRef<THREE.Mesh>(),
      ringHover: createRef<THREE.Mesh>(),
      ringErr: createRef<THREE.Mesh>(),
    }),
    [],
  );

  const anim = useRef({
    t: Math.random() * 10,
    w: 0,
    blinkIn: 1 + Math.random() * 3,
    blinkT: -1,
    fade: -1,
    grey: -1,
    transparent: false,
    badge: null as BadgeKind | null,
    p: neutral({} as Pose),
    q: neutral({} as Pose),
  });

  // Selection glow on the shirt.
  useEffect(() => {
    mats.shirt.emissive.set(selected ? agent.color : '#000000');
    mats.shirt.emissiveIntensity = selected ? 0.22 : 0;
  }, [selected, agent.color, mats]);

  // Reset the hover cursor if we unmount while hovered.
  useEffect(
    () => () => {
      const st = useOfficeStore.getState();
      if (st.hoveredKey === key) {
        st.hover(null);
        document.body.style.cursor = '';
      }
    },
    [key],
  );

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useOfficeStore.getState().select(key);
  };
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    useOfficeStore.getState().hover(key);
    document.body.style.cursor = 'pointer';
  };
  const onOut = () => {
    const st = useOfficeStore.getState();
    if (st.hoveredKey === key) st.hover(null);
    document.body.style.cursor = '';
  };

  useFrame((_, deltaRaw) => {
    const root = rig.root.current;
    const figure = rig.figure.current;
    const body = rig.body.current;
    if (!root || !figure || !body) return;
    const s = sim;
    const st = anim.current;
    const animate = animationsOn();
    const delta = Math.min(deltaRaw, 0.1);
    const dt = animate ? delta * animSpeed() : 0;
    st.t += dt;
    const t = st.t;

    root.position.set(s.x, 0, s.z);
    root.rotation.y = s.yaw;
    const ap = animate ? easeOutBack(clamp(s.appear, 0, 1)) : 1;
    figure.scale.setScalar(baseScale * (0.55 + 0.45 * ap));

    // ---- walk pose (P) ---------------------------------------------------------
    const P = neutral(st.p);
    const a = s.walk;
    const ph = s.walkPhase;
    const sw = Math.sin(ph);
    P.legL = sw * 0.62 * a;
    P.legR = -P.legL;
    P.armLx = -sw * 0.5 * a;
    P.armRx = sw * 0.5 * a;
    P.bodyY = Math.abs(Math.cos(ph)) * 0.04 * a;
    P.bodyRx = 0.07 * a;
    P.bodyRz = sw * 0.03 * a;

    // ---- activity pose (Q), blended in once settled ---------------------------
    st.w = approach(st.w, s.phase === 'idle' || s.phase === 'settling' ? 1 : 0, animate ? delta * 4 : 1);
    const Q = neutral(st.q);
    const at = s.activityTime;
    const breath = animate ? Math.sin(t * 2.1) * 0.012 : 0;
    let showMug = false;
    let showCup = false;
    let showBook = false;
    let showPaddle = false;
    let showLaptop = false;
    let typing = false;
    switch (s.activity) {
      case 'type':
      case 'laptop': {
        const lap = s.activity === 'laptop';
        showLaptop = lap;
        typing = true;
        const k = animate ? 0.08 : 0;
        Q.armLx = (lap ? -0.9 : -1.15) + Math.sin(t * 17) * k;
        Q.armRx = (lap ? -0.9 : -1.15) + Math.sin(t * 17 + 1.7) * k;
        Q.armLz = -0.22;
        Q.armRz = 0.22;
        Q.headRx = (lap ? 0.25 : 0.1) + Math.sin(t * 1.3) * 0.03;
        Q.bodyRx = 0.08;
        break;
      }
      case 'tap':
        Q.legR = animate ? -0.16 * Math.max(0, Math.sin(t * 9)) : 0;
        Q.armLz = 0.6;
        Q.armRz = -0.6;
        Q.armLx = Q.armRx = 0.35;
        Q.headRy = Math.sin(t * 0.9) * 0.35;
        Q.bodyRz = Math.sin(t * 0.6) * 0.03;
        break;
      case 'puzzled':
        Q.headRz = 0.28 + Math.sin(t * 1.2) * 0.05;
        Q.armRx = -2.55;
        Q.armRz = 0.42 + (animate ? Math.sin(t * 10) * 0.08 : 0);
        Q.headRy = Math.sin(t * 0.5) * 0.2;
        break;
      case 'celebrate': {
        Q.eyes = 0.35;
        if (animate && at < 2.6) {
          const u = (at / 0.55) % 1;
          Q.bodyY = Math.max(0, Math.sin(Math.PI * u)) * 0.32;
          if (at < 0.9) Q.bodyRy = smooth(at / 0.9) * Math.PI * 2;
          Q.armLz = 2.5 + Math.sin(t * 12) * 0.25;
          Q.armRz = -(2.5 + Math.sin(t * 12 + 1) * 0.25);
        } else {
          Q.armLz = 2.3 + (animate ? Math.sin(t * 5) * 0.2 : 0);
          Q.armRz = -2.3 - (animate ? Math.sin(t * 5 + 1) * 0.2 : 0);
        }
        Q.armLx = Q.armRx = -0.2;
        break;
      }
      case 'slump':
        Q.bodyRx = 0.38;
        Q.headRx = 0.5;
        Q.armLx = Q.armRx = -0.75;
        Q.armLz = -0.1;
        Q.armRz = 0.1;
        Q.eyes = 0.45;
        Q.bodyY = Math.sin(t * 0.8) * 0.01;
        break;
      case 'relax':
        Q.bodyRx = -0.12;
        Q.armLx = Q.armRx = 2.55;
        Q.armLz = 0.45;
        Q.armRz = -0.45;
        Q.headRx = -0.12;
        Q.eyes = 0.75;
        break;
      case 'mug':
      case 'drink': {
        const period = s.activity === 'mug' ? 4.5 : 3.5;
        const p = at % period;
        const sip = animate && p < 1 ? Math.sin(Math.PI * p) : 0;
        showMug = s.activity === 'mug';
        showCup = s.activity === 'drink';
        Q.armRx = -1.25 - sip * 0.75;
        Q.armRz = 0.25;
        Q.headRx = -0.18 * sip;
        Q.armLx = 0.05;
        Q.headRy = Math.sin(t * 0.4) * 0.15;
        break;
      }
      case 'look':
        Q.armLx = Q.armRx = 0.4;
        Q.armLz = -0.12;
        Q.armRz = 0.12;
        Q.headRy = Math.sin(t * 0.45) * 0.3;
        Q.headRx = -0.05;
        Q.bodyRz = Math.sin(t * 0.5) * 0.025;
        break;
      case 'read':
        showBook = true;
        Q.armLx = Q.armRx = -1.05;
        Q.armLz = -0.3;
        Q.armRz = 0.3;
        Q.headRx = 0.32;
        break;
      case 'play': {
        showPaddle = true;
        const hit = s.spot?.id === 'poi:pingpong-1' ? 0 : 0.5;
        if (animate) {
          const pp = pingPongPhase(crowd.time);
          let d = Math.abs(pp - hit);
          d = Math.min(d, 1 - d);
          const swing = Math.exp(-((d / 0.07) ** 2));
          Q.armRx = -0.5 - swing * 1.1;
          Q.armRz = -0.35 - swing * 0.5;
          Q.bodyRy = -swing * 0.4;
          Q.bodyY = -0.02 + Math.abs(Math.sin(pp * Math.PI * 2)) * 0.015;
        } else {
          Q.armRx = -0.6;
          Q.armRz = -0.35;
        }
        Q.armLx = -0.4;
        Q.legL = 0.12;
        Q.legR = -0.12;
        break;
      }
      default:
        Q.armLx = Math.sin(t * 0.9) * 0.04;
        Q.armRx = -Q.armLx;
        Q.headRy = Math.sin(t * 0.37) * 0.25;
        Q.bodyRz = Math.sin(t * 0.6) * 0.015;
    }
    const w = smooth(clamp(st.w, 0, 1));
    P.legL = lerp(P.legL, Q.legL, w);
    P.legR = lerp(P.legR, Q.legR, w);
    P.armLx = lerp(P.armLx, Q.armLx, w);
    P.armRx = lerp(P.armRx, Q.armRx, w);
    P.armLz = lerp(P.armLz, Q.armLz, w);
    P.armRz = lerp(P.armRz, Q.armRz, w);
    P.bodyY = lerp(P.bodyY, Q.bodyY, w);
    P.bodyRx = lerp(P.bodyRx, Q.bodyRx, w);
    P.bodyRy = lerp(P.bodyRy, Q.bodyRy, w);
    P.bodyRz = lerp(P.bodyRz, Q.bodyRz, w);
    P.headRx = lerp(P.headRx, Q.headRx, w);
    P.headRy = lerp(P.headRy, Q.headRy, w);
    P.headRz = lerp(P.headRz, Q.headRz, w);
    P.eyes = lerp(P.eyes, Q.eyes, w);

    // ---- sitting ----------------------------------------------------------------
    const sit = smooth(clamp(s.sit, 0, 1));
    const seatOffset = (s.seatY + 0.05) / baseScale - HIP_Y;
    P.legL = lerp(P.legL, -1.45, sit);
    P.legR = lerp(P.legR, -1.45, sit);
    P.bodyY += sit * seatOffset;

    // ---- apply ----------------------------------------------------------------
    body.position.y = P.bodyY;
    body.rotation.set(P.bodyRx, P.bodyRy, P.bodyRz);
    rig.torso.current?.scale.set(1, 1 + breath, 1);
    rig.legL.current?.rotation.set(P.legL, 0, 0);
    rig.legR.current?.rotation.set(P.legR, 0, 0);
    rig.armL.current?.rotation.set(P.armLx, 0, P.armLz);
    rig.armR.current?.rotation.set(P.armRx, 0, P.armRz);
    rig.head.current?.rotation.set(P.headRx, P.headRy, P.headRz);

    // blink
    let eyes = P.eyes;
    if (animate) {
      st.blinkIn -= delta;
      if (st.blinkIn <= 0 && st.blinkT < 0) {
        st.blinkT = 0;
        st.blinkIn = 2.2 + Math.random() * 3.5;
      }
      if (st.blinkT >= 0) {
        st.blinkT += delta;
        if (st.blinkT > 0.14) st.blinkT = -1;
        else eyes = Math.min(eyes, 0.1);
      }
    }
    rig.eyeL.current?.scale.set(1, eyes, 1);
    rig.eyeR.current?.scale.set(1, eyes, 1);

    // props
    const settledEnough = st.w > 0.5;
    if (rig.mug.current) rig.mug.current.visible = showMug && settledEnough;
    if (rig.cup.current) rig.cup.current.visible = showCup && settledEnough;
    if (rig.book.current) rig.book.current.visible = showBook && settledEnough;
    if (rig.paddle.current) rig.paddle.current.visible = showPaddle && settledEnough;
    if (rig.laptop.current) rig.laptop.current.visible = showLaptop && sit > 0.6;

    // ---- fade / grey (only when changed) ------------------------------------
    const fade = clamp(s.fade, 0, 1);
    if (Math.abs(fade - st.fade) > 0.004 || Math.abs(s.grey - st.grey) > 0.004) {
      st.fade = fade;
      st.grey = s.grey;
      const transparent = fade < 0.995;
      for (let i = 0; i < mats.list.length; i++) {
        const m = mats.list[i];
        const c = mats.base[i];
        const lum = (0.3 * c.r + 0.59 * c.g + 0.11 * c.b) * 0.85;
        m.color.setRGB(lerp(c.r, lum, s.grey), lerp(c.g, lum, s.grey), lerp(c.b, lum, s.grey));
        m.opacity = fade;
        if (m.transparent !== transparent) {
          m.transparent = transparent;
          m.depthWrite = !transparent;
          m.needsUpdate = true;
        }
      }
      root.visible = fade > 0.01;
    }

    // ---- shadow + rings ----------------------------------------------------------
    const jump = Math.max(0, P.bodyY - sit * seatOffset);
    if (rig.shadow.current) {
      const k = 1 - Math.min(0.6, jump * 1.6);
      rig.shadow.current.scale.set(0.95 * k * baseScale, 0.95 * k * baseScale, 1);
      mats.shadow.opacity = (shadows ? 0.22 : 0.34) * fade * k;
    }
    const pulse = animate ? Math.sin(t * 4) : 0;
    if (rig.ringSel.current) {
      rig.ringSel.current.visible = selected;
      const k = 1.25 + pulse * 0.05;
      rig.ringSel.current.scale.set(k, k, 1);
      mats.ringSel.opacity = (0.85 + pulse * 0.15) * Math.max(0.4, fade);
    }
    if (rig.ringHover.current) rig.ringHover.current.visible = hovered && !selected;
    if (rig.ringErr.current) {
      const err = s.state === 'error';
      rig.ringErr.current.visible = err;
      if (err) {
        const k = 1.05 + (animate ? (Math.sin(t * 5) * 0.5 + 0.5) * 0.25 : 0.1);
        rig.ringErr.current.scale.set(k, k, 1);
        mats.ringErr.opacity = 0.55 + (animate ? Math.sin(t * 5) * 0.35 : 0.3);
      }
    }

    // ---- emblems ----------------------------------------------------------------
    const kind = badgeFor(s.state);
    const badge = rig.badge.current;
    if (badge) {
      if (kind !== st.badge) {
        st.badge = kind;
        if (kind) {
          mats.badge.map = badgeTexture(kind);
          mats.badge.needsUpdate = true;
        }
      }
      badge.visible = kind !== null;
      if (kind) {
        let y = 1.68;
        let sc = 0.34;
        let op = 1;
        if (kind === 'waiting') y += Math.sin(t * 3) * 0.05;
        else if (kind === 'error') sc *= 1 + (animate ? Math.sin(t * 6) * 0.12 : 0);
        else if (kind === 'unknown') {
          y += Math.sin(t * 1.6) * 0.03;
          op = 0.85;
        } else if (kind === 'done') {
          sc *= s.activity === 'celebrate' && animate ? 1 + Math.max(0, 1 - s.activityTime * 2) * 0.4 : 1;
        }
        badge.position.y = y;
        badge.scale.set(sc, sc, 1);
        mats.badge.opacity = op * fade;
      }
    }
    const tb = rig.toolBadge.current;
    if (tb) {
      const on = s.state !== 'error' && agent.toolErrorUntil !== undefined && agent.toolErrorUntil > Date.now();
      tb.visible = on;
      if (on) {
        const k = 0.2 * (1 + (animate ? Math.sin(t * 7) * 0.1 : 0));
        tb.scale.set(k, k, 1);
        mats.toolBadge.opacity = fade;
      }
    }
    // typing particles
    const glyphsOn = typing && animate && st.w > 0.8 && s.state === 'working';
    for (let i = 0; i < rig.glyphs.length; i++) {
      const sp = rig.glyphs[i].current;
      if (!sp) continue;
      sp.visible = glyphsOn;
      if (!glyphsOn) continue;
      const life = 1.7;
      const p = ((t + i * (life / rig.glyphs.length)) % life) / life;
      const lap = s.activity === 'laptop';
      const side = ((i * 37) % 7) / 7 - 0.5;
      sp.position.set(side * 0.4 + Math.sin(p * 4 + i) * 0.04, (lap ? 0.95 : 1.05) + p * 0.55, lap ? 0.3 : 0.42);
      sp.scale.set(0.2, 0.1, 1);
      mats.glyphs[i].opacity = Math.sin(Math.PI * p) * 0.9 * fade;
    }
  });

  const hairCapRot: [number, number, number] = [-0.5, 0, 0];
  const headY = HEAD_OFFSET;

  return (
    <group ref={rig.root} name={`agent:${key}`}>
      {/* floor decals */}
      <mesh ref={rig.shadow} geometry={g.ring} material={mats.shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} renderOrder={1} />
      <mesh ref={rig.ringErr} geometry={g.ring} material={mats.ringErr} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]} visible={false} renderOrder={2} />
      <mesh ref={rig.ringHover} geometry={g.ring} material={mats.ringHover} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]} scale={[1.15, 1.15, 1]} visible={false} renderOrder={2} />
      <mesh ref={rig.ringSel} geometry={g.ring} material={mats.ringSel} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} visible={false} renderOrder={3} />

      {/* invisible hit volume for pointer events */}
      <mesh geometry={g.hit} visible={false} onClick={onClick} onPointerOver={onOver} onPointerOut={onOut} />

      <group ref={rig.figure}>
        <group ref={rig.body}>
          {/* legs */}
          <group ref={rig.legL} position={[LEG_X, HIP_Y, 0]}>
            <mesh geometry={g.leg} material={mats.pants} castShadow={shadows} />
            <mesh geometry={g.sphere} material={mats.shoes} position={[0, -0.33, 0.035]} scale={[0.075, 0.05, 0.11]} castShadow={shadows} />
          </group>
          <group ref={rig.legR} position={[-LEG_X, HIP_Y, 0]}>
            <mesh geometry={g.leg} material={mats.pants} castShadow={shadows} />
            <mesh geometry={g.sphere} material={mats.shoes} position={[0, -0.33, 0.035]} scale={[0.075, 0.05, 0.11]} castShadow={shadows} />
          </group>
          {/* torso */}
          <group ref={rig.torso} position={[0, 0.37, 0]}>
            <mesh geometry={g.torso} material={mats.shirt} position={[0, 0.29, 0]} scale={[1, 1, 0.86]} castShadow={shadows} />
            <mesh geometry={g.belt} material={mats.pants} position={[0, 0.06, 0]} scale={[1, 1, 0.86]} />
            {/* little ID badge */}
            <mesh geometry={g.box} material={mats.white} position={[0.09, 0.4, 0.176]} scale={[0.05, 0.065, 0.012]} />
          </group>
          {/* arms */}
          <group ref={rig.armL} position={[SHOULDER_X, SHOULDER_Y, 0]}>
            <mesh geometry={g.arm} material={mats.shirt} castShadow={shadows} />
            <mesh geometry={g.sphere} material={mats.skin} position={[0, -ARM_LEN, 0]} scale={0.06} />
          </group>
          <group ref={rig.armR} position={[-SHOULDER_X, SHOULDER_Y, 0]}>
            <mesh geometry={g.arm} material={mats.shirt} castShadow={shadows} />
            <mesh geometry={g.sphere} material={mats.skin} position={[0, -ARM_LEN, 0]} scale={0.06} />
            {/* hand props */}
            <group ref={rig.mug} position={[0, -ARM_LEN - 0.02, 0.06]} rotation={[1.25, 0, 0]} visible={false}>
              <mesh geometry={g.mug} material={mats.prop} />
            </group>
            <group ref={rig.cup} position={[0, -ARM_LEN - 0.02, 0.05]} rotation={[1.25, 0, 0]} visible={false}>
              <mesh geometry={g.mug} material={mats.paper} scale={[0.8, 0.9, 0.8]} />
            </group>
            <group ref={rig.paddle} position={[0, -ARM_LEN - 0.08, 0.02]} visible={false}>
              <mesh geometry={g.paddle} material={mats.paddle} rotation={[0, 0, Math.PI / 2]} position={[0, -0.06, 0]} />
              <mesh geometry={g.box} material={mats.book} scale={[0.02, 0.08, 0.03]} />
            </group>
          </group>
          {/* book held with both hands */}
          <group ref={rig.book} position={[0, 0.7, 0.27]} rotation={[-0.6, 0, 0]} visible={false}>
            <mesh geometry={g.box} material={mats.book} scale={[0.22, 0.02, 0.16]} />
            <mesh geometry={g.box} material={mats.paper} position={[0, 0.012, 0]} scale={[0.2, 0.006, 0.15]} />
          </group>
          {/* laptop on the lap */}
          <group ref={rig.laptop} position={[0, HIP_Y + 0.09, 0.24]} visible={false}>
            <mesh geometry={g.box} material={mats.laptop} scale={[0.32, 0.016, 0.22]} />
            <group position={[0, 0.008, 0.11]} rotation={[0.3, 0, 0]}>
              <mesh geometry={g.box} material={mats.laptop} position={[0, 0.1, 0]} scale={[0.32, 0.2, 0.012]} />
              <mesh geometry={g.box} material={mats.laptopScreen} position={[0, 0.1, -0.007]} scale={[0.29, 0.17, 0.002]} />
            </group>
          </group>
          {/* head */}
          <group ref={rig.head} position={[0, NECK_Y, 0]}>
            <mesh geometry={g.head} material={mats.skin} position={[0, headY, 0]} scale={[1, 0.95, 0.96]} castShadow={shadows} />
            {/* face */}
            <group ref={rig.eyeL} position={[0.09, headY + 0.035, HEAD_R * 0.93]}>
              <mesh geometry={g.sphere} material={mats.dark} scale={[0.036, 0.05, 0.02]} />
              <mesh geometry={g.sphere} material={mats.white} position={[0.011, 0.018, 0.016]} scale={0.011} />
            </group>
            <group ref={rig.eyeR} position={[-0.09, headY + 0.035, HEAD_R * 0.93]}>
              <mesh geometry={g.sphere} material={mats.dark} scale={[0.036, 0.05, 0.02]} />
              <mesh geometry={g.sphere} material={mats.white} position={[0.011, 0.018, 0.016]} scale={0.011} />
            </group>
            <mesh geometry={g.sphere} material={mats.cheek} position={[0.15, headY - 0.04, HEAD_R * 0.84]} scale={[0.04, 0.024, 0.012]} />
            <mesh geometry={g.sphere} material={mats.cheek} position={[-0.15, headY - 0.04, HEAD_R * 0.84]} scale={[0.04, 0.024, 0.012]} />
            <mesh geometry={g.smile} material={mats.dark} position={[0, headY - 0.06, HEAD_R * 0.95]} rotation={[0, 0, Math.PI]} />
            <Hair look={look} mats={mats} headY={headY} capRot={hairCapRot} />
            {look.accessory === 'headset' && (
              <group position={[0, headY, 0]}>
                <mesh geometry={g.band} material={mats.accent} />
                <mesh geometry={g.cup} material={mats.accent} position={[HEAD_R + 0.01, 0, 0]} rotation={[0, 0, Math.PI / 2]} />
                <mesh geometry={g.cup} material={mats.accent} position={[-HEAD_R - 0.01, 0, 0]} rotation={[0, 0, Math.PI / 2]} />
                <mesh geometry={g.box} material={mats.accent} position={[HEAD_R - 0.02, -0.1, 0.12]} rotation={[0.5, -0.5, 0]} scale={[0.012, 0.012, 0.2]} />
                <mesh geometry={g.sphere} material={mats.shirt} position={[HEAD_R - 0.08, -0.15, 0.2]} scale={0.022} />
              </group>
            )}
            {look.accessory === 'glasses' && (
              <group position={[0, headY + 0.035, HEAD_R * 0.97]}>
                <mesh geometry={g.rim} material={mats.dark} position={[0.09, 0, 0]} />
                <mesh geometry={g.rim} material={mats.dark} position={[-0.09, 0, 0]} />
                <mesh geometry={g.box} material={mats.dark} scale={[0.08, 0.01, 0.01]} />
              </group>
            )}
          </group>
          {/* emblems (sprites face the camera) */}
          <sprite ref={rig.badge} material={mats.badge} position={[0, 1.68, 0]} scale={[0.34, 0.34, 1]} visible={false} renderOrder={10} />
          <sprite ref={rig.toolBadge} material={mats.toolBadge} position={[0.24, 1.5, 0]} scale={[0.2, 0.2, 1]} visible={false} renderOrder={10} />
          {rig.glyphs.map((r, i) => (
            <sprite key={i} ref={r} material={mats.glyphs[i]} visible={false} renderOrder={9} />
          ))}
        </group>
      </group>
      <Confetti sim={sim} height={1.5 * baseScale} />
      {showLabels && <AgentLabel agent={agent} sim={sim} selected={selected} hovered={hovered} y={2.0 * baseScale + 0.04} />}
    </group>
  );
});

function Hair({ look, mats, headY, capRot }: { look: Look; mats: CharMats; headY: number; capRot: [number, number, number] }) {
  const g = charGeo();
  switch (look.hair) {
    case 'bald':
      return null;
    case 'beanie':
      return (
        <group position={[0, headY, 0]}>
          <mesh geometry={g.hairCap} material={mats.hat} rotation={[-0.32, 0, 0]} scale={1.04} />
          <mesh geometry={g.sphere} material={mats.hat} position={[0, HEAD_R + 0.05, -0.04]} scale={0.06} />
        </group>
      );
    case 'cap':
      return (
        <group position={[0, headY, 0]}>
          <mesh geometry={g.hairCap} material={mats.hat} rotation={[-0.4, 0, 0]} scale={1.03} />
          <mesh geometry={g.brim} material={mats.hat} position={[0, 0.11, 0.2]} rotation={[0.25, 0, 0]} scale={[1, 1, 0.9]} />
        </group>
      );
    case 'curly':
      return (
        <group position={[0, headY, 0]}>
          <mesh geometry={g.hairCap} material={mats.hair} rotation={capRot} />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const a = (i / 7) * Math.PI * 2;
            return <mesh key={i} geometry={g.sphere} material={mats.hair} position={[Math.cos(a) * 0.17, 0.19, Math.sin(a) * 0.17 - 0.03]} scale={0.085} />;
          })}
        </group>
      );
    case 'bun':
      return (
        <group position={[0, headY, 0]}>
          <mesh geometry={g.hairCap} material={mats.hair} rotation={capRot} />
          <mesh geometry={g.sphere} material={mats.hair} position={[0, 0.25, -0.1]} scale={0.1} />
        </group>
      );
    case 'long':
      return (
        <group position={[0, headY, 0]}>
          <mesh geometry={g.hairCap} material={mats.hair} rotation={capRot} />
          <mesh geometry={g.sphere} material={mats.hair} position={[0, -0.12, -0.12]} scale={[0.25, 0.26, 0.16]} />
        </group>
      );
    default:
      return (
        <group position={[0, headY, 0]}>
          <mesh geometry={g.hairCap} material={mats.hair} rotation={capRot} />
        </group>
      );
  }
}
