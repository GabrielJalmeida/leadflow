import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BACK_WALL, BACK_WALL_OPENINGS, GLASS_WALLS, LEFT_WALL, LEFT_WALL_OPENINGS, WALL } from '../layout.ts';
import { skyTexture } from '../textures.ts';

/**
 * Window glass + bright daylight panels behind each window, and the meeting room glass panes.
 * None of these cast shadows, so the sun shines through the window openings.
 */
export function Windows({ glow }: { glow: number }) {
  const mats = useMemo(() => {
    const sky = new THREE.MeshBasicMaterial({ map: skyTexture(), toneMapped: false });
    sky.color.setScalar(glow > 1 ? 1.35 : 1);
    const glass = new THREE.MeshStandardMaterial({
      color: '#d4ecf7',
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const partition = new THREE.MeshStandardMaterial({
      color: '#e3f1f4',
      transparent: true,
      opacity: 0.12,
      roughness: 0.08,
      metalness: 0.05,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    return { sky, glass, partition };
  }, [glow]);
  useEffect(
    () => () => {
      mats.sky.dispose();
      mats.glass.dispose();
      mats.partition.dispose();
    },
    [mats],
  );

  const T = WALL.thickness;
  const windows = [
    ...BACK_WALL_OPENINGS.filter((o) => o.kind === 'window').map((o) => ({ o, wall: 'back' as const })),
    ...LEFT_WALL_OPENINGS.filter((o) => o.kind === 'window').map((o) => ({ o, wall: 'left' as const })),
  ];

  return (
    <group name="windows">
      {windows.map(({ o, wall }, i) => {
        const w = o.to - o.from;
        const h = o.top - o.bottom;
        const mid = (o.from + o.to) / 2;
        const y = (o.top + o.bottom) / 2;
        const glassPos: [number, number, number] = wall === 'back' ? [mid, y, BACK_WALL.z - T / 2] : [LEFT_WALL.x - T / 2, y, mid];
        const skyPos: [number, number, number] = wall === 'back' ? [mid, y - 0.3, BACK_WALL.z - T - 0.4] : [LEFT_WALL.x - T - 0.4, y - 0.3, mid];
        const rotY = wall === 'back' ? 0 : Math.PI / 2;
        return (
          <group key={i}>
            <mesh position={glassPos} rotation={[0, rotY, 0]} material={mats.glass} renderOrder={2}>
              <planeGeometry args={[w, h]} />
            </mesh>
            <mesh position={skyPos} rotation={[0, rotY, 0]} material={mats.sky}>
              <planeGeometry args={[w + 1.2, h + 1.4]} />
            </mesh>
          </group>
        );
      })}
      {GLASS_WALLS.map((g, i) => {
        const alongX = g.maxX - g.minX > g.maxZ - g.minZ;
        const len = alongX ? g.maxX - g.minX : g.maxZ - g.minZ;
        return (
          <mesh
            key={`g${i}`}
            position={[(g.minX + g.maxX) / 2, 1.22, (g.minZ + g.maxZ) / 2]}
            rotation={[0, alongX ? 0 : Math.PI / 2, 0]}
            material={mats.partition}
            renderOrder={2}
          >
            <planeGeometry args={[len, 2.36]} />
          </mesh>
        );
      })}
    </group>
  );
}
