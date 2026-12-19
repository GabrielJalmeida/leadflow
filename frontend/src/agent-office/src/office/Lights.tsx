/**
 * Lighting: warm late-afternoon sun through the left-wall windows (soft PCF shadows),
 * hemisphere + ambient fill, a cool front fill light, a couple of warm practical lights and a
 * Lightformer-based environment (no presets / no network).
 */
import { useEffect, useRef } from 'react';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { PLACES } from './layout.ts';
import type { QualityConfig } from './runtime.ts';

export function Lights({ config }: { config: QualityConfig }) {
  const sun = useRef<THREE.DirectionalLight>(null);

  useEffect(() => {
    const l = sun.current;
    if (!l) return;
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera as THREE.OrthographicCamera;
    cam.left = -22;
    cam.right = 22;
    cam.top = 18;
    cam.bottom = -18;
    cam.near = 1;
    cam.far = 70;
    cam.updateProjectionMatrix();
    l.shadow.bias = -0.0004;
    l.shadow.normalBias = 0.03;
    l.shadow.radius = config.quality === 'high' ? 5 : 3;
    l.shadow.mapSize.set(config.shadowMapSize, config.shadowMapSize);
    l.shadow.map?.dispose();
    l.shadow.map = null;
    l.shadow.needsUpdate = true;
  }, [config]);

  const lamp = PLACES.floorLamp;
  const island = PLACES.island;

  return (
    <>
      <ambientLight intensity={0.32} color="#fff4e6" />
      <hemisphereLight args={['#eef3ff', '#7a6450', 1.05]} />
      <directionalLight ref={sun} position={[-15, 13, 6]} intensity={3.3} color="#ffe2c2" castShadow={config.shadows} />
      <directionalLight position={[14, 10, 16]} intensity={0.55} color="#d6e4ff" />
      {config.pointLights && (
        <>
          <pointLight position={[lamp.x, 1.5, lamp.z]} intensity={2.6} distance={5.5} decay={2} color="#ffc98a" />
          <pointLight position={[island.x, 2.0, island.z]} intensity={2.2} distance={5} decay={2} color="#ffd9a0" />
        </>
      )}
      <Environment resolution={64} frames={1} environmentIntensity={0.55}>
        <color attach="background" args={['#2a2723']} />
        <Lightformer form="rect" intensity={2.2} color="#fff1dc" position={[0, 8, 0]} rotation-x={Math.PI / 2} scale={[20, 14, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#ffd9b0" position={[-10, 3, 0]} rotation-y={Math.PI / 2} scale={[14, 4, 1]} />
        <Lightformer form="rect" intensity={0.8} color="#cfe0ff" position={[10, 4, 6]} rotation-y={-Math.PI / 2} scale={[12, 5, 1]} />
        <Lightformer form="ring" intensity={1.2} color="#77dd77" position={[0, 4, -10]} scale={3} />
      </Environment>
    </>
  );
}
