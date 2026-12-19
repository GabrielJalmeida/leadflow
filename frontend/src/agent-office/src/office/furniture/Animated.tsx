/**
 * Small animated props: server rack LEDs, coffee machine steam, the entrance door and the
 * ping-pong ball (only bounces while two characters are playing).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DOOR, LEFT_WALL, PING_PONG_POIS, PLACES, POI_BY_ID } from '../layout.ts';
import { PALETTE } from '../materials.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { softDotTexture } from '../textures.ts';
import { damp, mulberry32 } from '../util/random.ts';

/* ------------------------------- Server LEDs ------------------------------- */

export function ServerLeds({ glow }: { glow: number }) {
  const r = PLACES.serverRack;
  const UNITS = 8;
  const PER = 5;
  const count = UNITS * PER;
  const { mesh, base } = useMemo(() => {
    const geo = new THREE.BoxGeometry(0.02, 0.016, 0.006);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const m = new THREE.InstancedMesh(geo, mat, count);
    const base: THREE.Color[] = [];
    const tmp = new THREE.Object3D();
    let i = 0;
    for (let u = 0; u < UNITS; u++) {
      for (let k = 0; k < PER; k++) {
        tmp.position.set(r.x + 0.1 + k * 0.035, 0.2 + u * 0.21 + 0.03, r.z + r.d / 2 + 0.024);
        tmp.updateMatrix();
        m.setMatrixAt(i, tmp.matrix);
        const c = new THREE.Color(i % 7 === 3 ? '#ffd166' : i % 11 === 5 ? '#7FB8FF' : PALETTE.brand).multiplyScalar(glow > 1 ? 3 : 1.15);
        base.push(c);
        m.setColorAt(i, c);
        i++;
      }
    }
    m.instanceMatrix.needsUpdate = true;
    return { mesh: m, base };
  }, [count, r.d, r.x, r.z, glow]);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );

  const state = useRef({ t: 0, rng: mulberry32(99), on: new Uint8Array(count).fill(1) });
  const dim = useMemo(() => new THREE.Color(), []);

  useFrame((_, delta) => {
    if (!animationsOn()) return;
    const s = state.current;
    s.t += delta * animSpeed();
    if (s.t < 0.11) return;
    s.t = 0;
    for (let i = 0; i < count; i++) {
      // activity LEDs flicker, status LEDs (every 5th) stay mostly on
      const p = i % PER === 0 ? 0.03 : 0.35;
      if (s.rng() < p) s.on[i] = s.on[i] ? 0 : 1;
      dim.copy(base[i]).multiplyScalar(s.on[i] ? 1 : 0.12);
      mesh.setColorAt(i, dim);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}

/* ---------------------------------- Steam ---------------------------------- */

const PUFFS = 6;

export function Steam() {
  const c = PLACES.counter;
  const origin = useMemo(() => new THREE.Vector3(PLACES.coffeeMachineX, c.h + 0.1, c.z + c.d / 2 - 0.1), [c.d, c.h, c.z]);
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const mats = useMemo(
    () =>
      Array.from({ length: PUFFS }, () => new THREE.SpriteMaterial({ map: softDotTexture(), color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })),
    [],
  );
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  const t = useRef(0);

  useFrame((_, delta) => {
    const on = animationsOn();
    t.current += Math.min(delta, 0.1) * animSpeed();
    for (let i = 0; i < PUFFS; i++) {
      const s = sprites.current[i];
      if (!s) continue;
      s.visible = on;
      if (!on) continue;
      const life = 2.4;
      const p = ((t.current + (i * life) / PUFFS) % life) / life;
      s.position.set(origin.x + Math.sin(p * 6 + i) * 0.03, origin.y + p * 0.45, origin.z + p * 0.08);
      const sc = 0.06 + p * 0.16;
      s.scale.set(sc, sc, sc);
      mats[i].opacity = Math.sin(p * Math.PI) * 0.35;
    }
  });

  return (
    <group name="steam">
      {mats.map((m, i) => (
        <sprite
          key={i}
          ref={(el) => {
            sprites.current[i] = el;
          }}
          material={m}
        />
      ))}
    </group>
  );
}

/* ----------------------------------- Door ---------------------------------- */

export function Door() {
  const { crowd } = useScene();
  const leaf = useRef<THREE.Group>(null);
  const angle = useRef(0);
  const doorFrom = DOOR.z - DOOR.width / 2;

  useFrame((_, delta) => {
    let near = false;
    const list = crowd.list();
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.phase === 'entering' || s.phase === 'exiting') {
        if (s.phase === 'entering' && s.spawnDelay > 0.4) continue;
        near = true;
        break;
      }
      const dx = s.x - DOOR.spawn.x;
      const dz = s.z - DOOR.spawn.z;
      if (dx * dx + dz * dz < 1.2 * 1.2 && s.phase === 'walking') {
        near = true;
        break;
      }
    }
    const target = near ? 1.25 : 0;
    angle.current = animationsOn() ? damp(angle.current, target, 6, Math.min(delta, 0.1)) : 0;
    if (leaf.current) leaf.current.rotation.y = angle.current;
  });

  const w = DOOR.width - 0.04;
  const h = DOOR.height - 0.02;
  return (
    <group ref={leaf} position={[LEFT_WALL.x - 0.05, 0, doorFrom + 0.02]}>
      <mesh position={[0, h / 2, w / 2]} castShadow receiveShadow>
        <boxGeometry args={[0.05, h, w]} />
        <meshStandardMaterial color={PALETTE.walnut} roughness={0.6} />
      </mesh>
      <mesh position={[0.03, h / 2, w / 2]}>
        <boxGeometry args={[0.012, h - 0.3, w - 0.3]} />
        <meshStandardMaterial color={PALETTE.walnutDark} roughness={0.7} />
      </mesh>
      <mesh position={[0.06, 1.0, w - 0.12]}>
        <sphereGeometry args={[0.035, 12, 10]} />
        <meshStandardMaterial color={PALETTE.chrome} roughness={0.25} metalness={0.8} />
      </mesh>
    </group>
  );
}

/* ------------------------------ Ping-pong ball ----------------------------- */

export const PING_PONG_PERIOD = 1.5;

/** Phase 0..1 of the rally: the left player hits at 0, the right player at 0.5. */
export function pingPongPhase(time: number): number {
  return (time / PING_PONG_PERIOD) % 1;
}

export function PingPongBall() {
  const { crowd } = useScene();
  const ball = useRef<THREE.Mesh>(null);
  const t = PLACES.pingPong;
  const left = POI_BY_ID[PING_PONG_POIS[0]].approach.x + 0.38;
  const right = POI_BY_ID[PING_PONG_POIS[1]].approach.x - 0.38;

  useFrame(() => {
    const m = ball.current;
    if (!m) return;
    const a = crowd.reservedBy(`poi:${PING_PONG_POIS[0]}`);
    const b = crowd.reservedBy(`poi:${PING_PONG_POIS[1]}`);
    const sa = a ? crowd.get(a) : undefined;
    const sb = b ? crowd.get(b) : undefined;
    const playing = !!sa && !!sb && sa.settled && sb.settled && sa.activity === 'play' && sb.activity === 'play' && animationsOn();
    m.visible = playing;
    if (!playing) return;
    const ph = pingPongPhase(crowd.time);
    const toRight = ph < 0.5;
    const u = toRight ? ph * 2 : (ph - 0.5) * 2;
    const xa = toRight ? left : right;
    const xb = toRight ? right : left;
    const ub = 0.68;
    let y: number;
    if (u < ub) {
      const s = u / ub;
      y = 0.95 * (1 - s) + 0.78 * s + 0.22 * Math.sin(Math.PI * s);
    } else {
      const s = (u - ub) / (1 - ub);
      y = 0.78 * (1 - s) + 0.93 * s + 0.12 * Math.sin(Math.PI * s);
    }
    m.position.set(xa + (xb - xa) * u, y, t.z + Math.sin(ph * Math.PI * 2) * 0.22);
  });

  return (
    <mesh ref={ball} visible={false} castShadow>
      <sphereGeometry args={[0.022, 10, 8]} />
      <meshStandardMaterial color="#fff6e8" roughness={0.4} />
    </mesh>
  );
}
