import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AgentSnapshot } from '../../../shared/protocol.ts';
import { animationsOn, animSpeed } from '../runtime.ts';
import type { AgentSim } from './crowd.ts';

const N = 40;
const LIFE = 1.9;
const COLORS = ['#77DD77', '#7FB8FF', '#FFB36B', '#E58CFF', '#FFE07A', '#FF9EC7', '#6EE7D8', '#ffffff'];

let sharedGeo: THREE.PlaneGeometry | null = null;
let sharedMat: THREE.MeshBasicMaterial | null = null;
const dummy = new THREE.Object3D();

/** Confetti burst played whenever the sim starts a celebration (state "done"). */
export function Confetti({ sim, height }: { sim: AgentSim<AgentSnapshot>; height: number }) {
  const mesh = useMemo(() => {
    sharedGeo ??= new THREE.PlaneGeometry(0.06, 0.035);
    sharedMat ??= new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    const m = new THREE.InstancedMesh(sharedGeo, sharedMat, N);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) m.setColorAt(i, c.set(COLORS[i % COLORS.length]));
    m.visible = false;
    m.frustumCulled = false;
    return m;
  }, []);
  useEffect(() => () => mesh.dispose(), [mesh]);

  const st = useRef({
    seen: sim.celebrateCount,
    t: -1,
    pos: new Float32Array(N * 3),
    vel: new Float32Array(N * 3),
    rot: new Float32Array(N * 3),
    spin: new Float32Array(N * 3),
  });

  useFrame((_, delta) => {
    const s = st.current;
    if (sim.celebrateCount !== s.seen) {
      s.seen = sim.celebrateCount;
      if (animationsOn()) {
        s.t = 0;
        for (let i = 0; i < N; i++) {
          const a = Math.random() * Math.PI * 2;
          const up = 2.4 + Math.random() * 1.6;
          const out = 0.6 + Math.random() * 1.3;
          s.pos[i * 3] = 0;
          s.pos[i * 3 + 1] = height;
          s.pos[i * 3 + 2] = 0;
          s.vel[i * 3] = Math.cos(a) * out;
          s.vel[i * 3 + 1] = up;
          s.vel[i * 3 + 2] = Math.sin(a) * out;
          s.rot[i * 3] = Math.random() * 6;
          s.rot[i * 3 + 1] = Math.random() * 6;
          s.rot[i * 3 + 2] = Math.random() * 6;
          s.spin[i * 3] = (Math.random() - 0.5) * 14;
          s.spin[i * 3 + 1] = (Math.random() - 0.5) * 14;
          s.spin[i * 3 + 2] = (Math.random() - 0.5) * 14;
        }
      }
    }
    if (s.t < 0) {
      mesh.visible = false;
      return;
    }
    const dt = Math.min(delta, 0.05) * animSpeed();
    s.t += dt;
    if (s.t > LIFE || !animationsOn()) {
      s.t = -1;
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    const shrink = s.t > LIFE - 0.4 ? (LIFE - s.t) / 0.4 : 1;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      s.vel[j + 1] -= 6.5 * dt;
      s.vel[j] *= 1 - 1.2 * dt;
      s.vel[j + 2] *= 1 - 1.2 * dt;
      if (s.vel[j + 1] < -1.2) s.vel[j + 1] = -1.2; // flutter
      s.pos[j] += s.vel[j] * dt;
      s.pos[j + 1] = Math.max(0.02, s.pos[j + 1] + s.vel[j + 1] * dt);
      s.pos[j + 2] += s.vel[j + 2] * dt;
      s.rot[j] += s.spin[j] * dt;
      s.rot[j + 1] += s.spin[j + 1] * dt;
      s.rot[j + 2] += s.spin[j + 2] * dt;
      dummy.position.set(s.pos[j], s.pos[j + 1], s.pos[j + 2]);
      dummy.rotation.set(s.rot[j], s.rot[j + 1], s.rot[j + 2]);
      dummy.scale.setScalar(shrink);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}
