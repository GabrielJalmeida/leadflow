import { useEffect, useMemo, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { matchesFilters, useOfficeStore } from '../../state/store.ts';
import { animationsOn, animSpeed, useScene } from '../runtime.ts';
import { Character } from './Character.tsx';
import { LabelLayout, LabelLayoutContext } from './labelLayout.ts';

/**
 * Keeps the crowd simulation in sync with the store and renders one <Character> per sim.
 * Characters stay mounted while they walk out of the door after being removed from the store.
 */
export function Characters() {
  const { crowd, variant, config } = useScene();
  const agents = useOfficeStore((s) => s.agents);
  const filters = useOfficeStore((s) => s.filters);
  const showLabels = useOfficeStore((s) => s.settings.showLabels);
  const [, setVersion] = useState(0);
  const [labels] = useState(() => new LabelLayout());
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);

  useEffect(() => {
    crowd.onListChange = () => setVersion((v) => v + 1);
    return () => {
      crowd.onListChange = null;
    };
  }, [crowd]);

  const visible = useMemo(() => Object.values(agents).filter((a) => variant === 'preview' || matchesFilters(a, filters)), [agents, filters, variant]);

  useEffect(() => {
    const keys = new Set(visible.map((a) => a.key));
    // Filtered out (still in the store): hide instantly. Removed from the store: walk out.
    for (const s of crowd.list()) if (!keys.has(s.key) && agents[s.key]) crowd.drop(s.key);
    crowd.sync(visible);
  }, [visible, agents, crowd]);

  // Simulation step runs before the characters read their poses (negative priority).
  useFrame((_, delta) => {
    crowd.update(delta, { animate: animationsOn(), speed: animSpeed() });
  }, -1);

  // Label layout after characters moved (default priority, after the simulation step).
  useFrame((_, delta) => {
    const zoom = (camera as { zoom?: number }).zoom ?? 1;
    const base = (camera.userData.baseZoom as number | undefined) ?? zoom;
    labels.update(camera, size.width, size.height, zoom, base, Math.min(delta, 0.1));
  });

  return (
    <LabelLayoutContext.Provider value={labels}>
      <group name="characters">
        {crowd.list().map((sim) => (
          <Character key={sim.key} sim={sim} agent={agents[sim.key] ?? sim.data} showLabels={showLabels} shadows={config.shadows} />
        ))}
      </group>
    </LabelLayoutContext.Provider>
  );
}
