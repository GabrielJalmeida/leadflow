import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

/**
 * High-quality post-processing: bloom only on HDR emissives (screens, LEDs, lamps — boosted
 * above 1.0) thanks to the luminance threshold, then ACES tone mapping and SMAA.
 */
export function PostFX({ vignette }: { vignette: boolean }) {
  const bloom = <Bloom mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.25} intensity={0.55} radius={0.68} />;
  const tone = <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />;
  if (vignette) {
    return (
      <EffectComposer multisampling={0} enableNormalPass={false}>
        {bloom}
        {tone}
        <Vignette offset={0.32} darkness={0.42} />
        <SMAA />
      </EffectComposer>
    );
  }
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {bloom}
      {tone}
      <SMAA />
    </EffectComposer>
  );
}
