/** WebGL capability check for the 3D office. */

let cached: boolean | undefined;

/**
 * Best-effort WebGL capability check. The probe context is released right away
 * (browsers cap live contexts and drop the oldest one, which could be the real scene's),
 * and the answer is cached so the probe runs at most once per page.
 */
export function detectWebGL(): boolean {
  if (cached !== undefined) return cached;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext("webgl2") as WebGLRenderingContext | null;
    if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
    cached = !!gl;
  } catch {
    cached = false;
  }
  return cached;
}

/** Test hook: forget the cached answer. */
export function resetWebGLDetection(): void {
  cached = undefined;
}
