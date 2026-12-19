/**
 * <OfficeCanvas variant="app" | "preview" /> — the 3D office.
 * Reads everything from the store (agents, settings, selection, camera commands).
 * Everything is procedural (no downloaded models, textures or fonts at runtime).
 */
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { AgentSnapshot } from '../../shared/protocol.ts';
import { useLocale } from '../i18n/index.ts';
import { useOfficeStore } from '../state/store.ts';
import { Crowd } from './characters/crowd.ts';
import { BACKGROUND } from './materials.ts';
import { getNavGrid } from './nav/index.ts';
import { qualityConfig, SceneContext, type SceneCtx, type Variant } from './runtime.ts';
import { Scene } from './Scene.tsx';
import { officeString, type OfficeStringKey } from './strings.ts';
import { detectWebGL } from './webgl.ts';

export interface OfficeCanvasProps {
  variant: Variant;
  className?: string;
}

function Fallback({ title, body, onRetry }: { title: OfficeStringKey; body: OfficeStringKey; onRetry?: () => void }) {
  const locale = useLocale();
  return (
    <div role="alert" className="flex h-full w-full items-center justify-center bg-ink-950 p-6">
      <div className="max-w-md rounded-2xl border border-white/10 bg-ink-900/80 p-6 text-center shadow-xl">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-xl border border-brand/30 bg-brand/10 font-mono text-lg text-brand">3D</div>
        <h2 className="font-sans text-lg font-semibold text-ink-100">{officeString(locale, title)}</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-300">{officeString(locale, body)}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-5 rounded-lg border border-brand/40 bg-brand/15 px-4 py-2 font-mono text-sm text-brand transition-colors hover:bg-brand/25"
          >
            {officeString(locale, 'retry')}
          </button>
        )}
      </div>
    </div>
  );
}

interface BoundaryProps {
  children: ReactNode;
  onReset: () => void;
}

class SceneErrorBoundary extends Component<BoundaryProps, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[agent-office-3d] 3D scene error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <Fallback
          title="crashTitle"
          body="crashBody"
          onRetry={() => {
            this.setState({ error: null });
            this.props.onReset();
          }}
        />
      );
    }
    return this.props.children;
  }
}

export default function OfficeCanvas({ variant, className }: OfficeCanvasProps) {
  const quality = useOfficeStore((s) => s.settings.quality);
  const locale = useLocale();
  const config = useMemo(() => qualityConfig(quality), [quality]);
  // One crowd per OfficeCanvas: survives quality changes (canvas remount) and store updates.
  const [crowd] = useState(() => new Crowd<AgentSnapshot>(getNavGrid()));
  const [webgl] = useState(() => (typeof document === 'undefined' ? false : detectWebGL()));
  const [generation, setGeneration] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [inView, setInView] = useState(true);
  const wrap = useRef<HTMLDivElement>(null);

  const ctx = useMemo<SceneCtx>(() => ({ crowd, config, variant }), [crowd, config, variant]);

  // Dev-only debugging handle (inspect the crowd simulation from the console).
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __agentOffice?: { crowd: typeof crowd } };
    w.__agentOffice = { crowd };
    return () => {
      if (w.__agentOffice?.crowd === crowd) delete w.__agentOffice;
    };
  }, [crowd]);

  // Pause rendering while the canvas is scrolled out of view (landing page preview).
  useEffect(() => {
    const el = wrap.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => setInView(entries.some((e) => e.isIntersecting)), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Watch the live canvas for a lost WebGL context. The listener is attached through the
  // canvas ref so React removes it in the same commit that unmounts the <Canvas>, before
  // R3F's deferred teardown calls gl.forceContextLoss() on the old canvas. Otherwise a
  // quality change, a Retry or a scene crash would fire 'webglcontextlost' from the
  // discarded canvas and replace the new scene (or the crash screen) with this fallback.
  const watchCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    if (!canvas) return;
    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    return () => canvas.removeEventListener('webglcontextlost', onLost);
  }, []);

  if (!webgl) {
    return (
      <div className={`relative h-full w-full ${className ?? ''}`}>
        <Fallback title="noWebglTitle" body="noWebglBody" />
      </div>
    );
  }

  const reset = () => {
    setContextLost(false);
    setGeneration((g) => g + 1);
  };

  return (
    <div ref={wrap} className={`relative isolate h-full w-full overflow-hidden bg-ink-950 ${className ?? ''}`}>
      {contextLost ? (
        <Fallback title="crashTitle" body="contextLostBody" onRetry={reset} />
      ) : (
        <SceneErrorBoundary onReset={reset}>
          <Canvas
            key={`${quality}:${generation}`}
            orthographic
            dpr={config.dpr}
            shadows={config.shadows ? { enabled: true, type: THREE.PCFShadowMap } : false}
            frameloop={inView ? 'always' : 'never'}
            camera={{ position: [30, 30, 30], zoom: 30, near: 0.1, far: 400 }}
            gl={{ antialias: !config.postFx, powerPreference: 'high-performance', alpha: false, stencil: false }}
            ref={watchCanvas}
            role="img"
            aria-label={officeString(locale, 'canvasLabel')}
            style={{ touchAction: variant === 'preview' ? 'pan-y' : 'none' }}
            onCreated={({ gl }) => {
              gl.setClearColor(BACKGROUND, 1);
            }}
          >
            <SceneContext.Provider value={ctx}>
              <Scene />
            </SceneContext.Provider>
          </Canvas>
        </SceneErrorBoundary>
      )}
    </div>
  );
}
