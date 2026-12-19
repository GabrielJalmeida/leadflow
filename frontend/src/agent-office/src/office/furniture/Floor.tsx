import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { DESK_CLUSTERS, FLOOR, PLACES } from '../layout.ts';
import { carpetTexture, doorMatTexture, loungeRugTexture, tileTexture, woodFloorTexture, workspaceRugTexture } from '../textures.ts';

interface FloorProps {
  /** Click on empty floor (not after a drag). */
  onEmptyClick: () => void;
}

const ROT: [number, number, number] = [-Math.PI / 2, 0, 0];

/** Rugs under the desk clusters (covers desks, chairs and the walkway around them). */
const WORKSPACE_RUGS = DESK_CLUSTERS.map((c) => {
  const minX = Math.min(...c.xs) - 1.3;
  const maxX = Math.max(...c.xs) + 1.3;
  return { x: (minX + maxX) / 2, z: c.cz, w: maxX - minX, d: 3.8 };
});

/** Wood floor + zone overlays (kitchen tiles, meeting carpet, rugs). Receives shadows. */
export function Floor({ onEmptyClick }: FloorProps) {
  const tex = useMemo(
    () => ({ wood: woodFloorTexture(), tile: tileTexture(), carpet: carpetTexture(), rug: loungeRugTexture(), mat: doorMatTexture(), work: workspaceRugTexture() }),
    [],
  );
  const w = FLOOR.maxX - FLOOR.minX;
  const d = FLOOR.maxZ - FLOOR.minZ;
  const k = PLACES.kitchenFloor;
  const m = PLACES.meetingFloor;
  const r = PLACES.loungeRug;
  const dm = PLACES.doorMat;

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    // ignore clicks that end a drag (orbit/pan)
    if (e.delta > 6) return;
    onEmptyClick();
  };

  return (
    <group name="floor">
      <mesh rotation={ROT} position={[(FLOOR.minX + FLOOR.maxX) / 2, 0, (FLOOR.minZ + FLOOR.maxZ) / 2]} receiveShadow onClick={onClick}>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={tex.wood} roughness={0.72} metalness={0} />
      </mesh>
      <mesh rotation={ROT} position={[(k.minX + k.maxX) / 2, 0.003, (k.minZ + k.maxZ) / 2]} receiveShadow>
        <planeGeometry args={[k.maxX - k.minX, k.maxZ - k.minZ]} />
        <meshStandardMaterial map={tex.tile} roughness={0.45} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh rotation={ROT} position={[(m.minX + m.maxX) / 2, 0.003, (m.minZ + m.maxZ) / 2]} receiveShadow>
        <planeGeometry args={[m.maxX - m.minX, m.maxZ - m.minZ]} />
        <meshStandardMaterial map={tex.carpet} roughness={0.98} polygonOffset polygonOffsetFactor={-1} />
      </mesh>
      <mesh rotation={ROT} position={[r.x, 0.008, r.z]} receiveShadow>
        <planeGeometry args={[r.w, r.d]} />
        <meshStandardMaterial map={tex.rug} roughness={0.98} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
      {WORKSPACE_RUGS.map((wr, i) => (
        <mesh key={i} rotation={ROT} position={[wr.x, 0.006, wr.z]} receiveShadow>
          <planeGeometry args={[wr.w, wr.d]} />
          <meshStandardMaterial map={tex.work} roughness={0.96} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      ))}
      <mesh rotation={ROT} position={[dm.x, 0.008, dm.z]} receiveShadow>
        <planeGeometry args={[dm.w, dm.d]} />
        <meshStandardMaterial map={tex.mat} roughness={0.98} polygonOffset polygonOffsetFactor={-2} />
      </mesh>
    </group>
  );
}
