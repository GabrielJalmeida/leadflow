import { useOfficeStore } from '../state/store.ts';
import { CameraRig } from './camera/CameraRig.tsx';
import { Characters } from './characters/Characters.tsx';
import { PostFX } from './effects/PostFX.tsx';
import { Door, PingPongBall, ServerLeds, Steam } from './furniture/Animated.tsx';
import { Floor } from './furniture/Floor.tsx';
import { Screens } from './furniture/Screens.tsx';
import { StaticFurniture } from './furniture/StaticFurniture.tsx';
import { WallDecor } from './furniture/WallDecor.tsx';
import { Windows } from './furniture/Windows.tsx';
import { Lights } from './Lights.tsx';
import { BACKGROUND } from './materials.ts';
import { useScene } from './runtime.ts';

/** The whole office diorama. Must be rendered inside <Canvas> with a SceneContext provider. */
export function Scene() {
  const { config, variant } = useScene();
  const deselect = () => useOfficeStore.getState().select(null);
  return (
    <>
      <color attach="background" args={[BACKGROUND]} />
      <Lights config={config} />
      <CameraRig />
      <StaticFurniture detail={config.detail} glow={config.glow} />
      <Floor onEmptyClick={deselect} />
      <Windows glow={config.glow} />
      <WallDecor glow={config.glow} />
      <Screens glow={config.glow} />
      <ServerLeds glow={config.glow} />
      <Steam />
      <Door />
      <PingPongBall />
      <Characters />
      {config.postFx && <PostFX vignette={variant === 'app'} />}
    </>
  );
}
