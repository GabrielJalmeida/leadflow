import { useEffect, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import type { AgentSnapshot, AgentState } from '../../../shared/protocol.ts';
import { useT } from '../../i18n/index.ts';
import { useOfficeStore } from '../../state/store.ts';
import type { AgentSim } from './crowd.ts';
import { useLabelLayout, type LabelEntry } from './labelLayout.ts';

const STATE_TEXT: Record<AgentState, string> = {
  available: 'text-state-available',
  working: 'text-state-working',
  waiting: 'text-state-waiting',
  done: 'text-state-done',
  error: 'text-state-error',
  disconnected: 'text-state-disconnected',
  unknown: 'text-state-unknown',
};

const STATE_DOT: Record<AgentState, string> = {
  available: 'bg-state-available',
  working: 'bg-state-working',
  waiting: 'bg-state-waiting',
  done: 'bg-state-done',
  error: 'bg-state-error',
  disconnected: 'bg-state-disconnected',
  unknown: 'bg-state-unknown',
};

const COMPACT_Z: [number, number] = [30, 10];
const EXPANDED_Z: [number, number] = [40, 31];

/** States that need the user's attention keep their text even in the compact tag. */
const LOUD_STATES: ReadonlySet<AgentState> = new Set(['waiting', 'error']);

interface Props {
  agent: AgentSnapshot;
  sim: AgentSim<AgentSnapshot>;
  selected: boolean;
  hovered: boolean;
  /** Anchor height above the floor (character root space). */
  y: number;
}

/**
 * Floating HTML name tag above a character.
 *  - compact (default): color dot, name and a state dot — several agents at one desk cluster
 *    stay readable; waiting/error also keep their state text (they need attention);
 *  - expanded (selected or hovered): name · state text · current tool.
 * Position/scale/opacity are driven by the shared LabelLayout (overlap-free stacking).
 */
export function AgentLabel({ agent, sim, selected, hovered, y }: Props) {
  const t = useT();
  const layout = useLabelLayout();
  const anchor = useRef<THREE.Group>(null);
  const inner = useRef<HTMLDivElement>(null);
  const entry = useRef<LabelEntry | null>(null);
  const dirty = useRef(true);

  const expanded = selected || hovered;
  const showState = expanded || LOUD_STATES.has(agent.state);
  const showTool = expanded && agent.state === 'working' && !!agent.currentTool;
  const name = agent.name.length > 22 ? `${agent.name.slice(0, 21)}…` : agent.name;
  const stateText = agent.stateReason || t(`state.${agent.state}`);

  // Content changed → re-measure on the next frame.
  useEffect(() => {
    dirty.current = true;
  }, [name, stateText, showState, showTool, agent.currentTool, selected]);

  useEffect(
    () => () => {
      if (entry.current && layout) layout.unregister(entry.current);
      entry.current = null;
    },
    [layout],
  );

  // Register lazily: Html renders its children in a separate root, so the element may appear a frame later.
  useFrame(() => {
    const el = inner.current;
    const a = anchor.current;
    if (!el || !a || !layout) return;
    if (!entry.current) {
      entry.current = layout.register({
        key: agent.key,
        anchor: a,
        el,
        w: el.offsetWidth,
        h: el.offsetHeight,
        opacity: () => sim.fade * (sim.state === 'disconnected' || sim.leaving ? 1.3 : 1),
      });
      dirty.current = false;
    } else if (dirty.current) {
      entry.current.w = el.offsetWidth;
      entry.current.h = el.offsetHeight;
      dirty.current = false;
    }
  });

  return (
    <group ref={anchor} position={[0, y, 0]}>
      {/* Expanded (hovered/selected) tags render above the compact ones. */}
      <Html zIndexRange={expanded ? EXPANDED_Z : COMPACT_Z} pointerEvents="none">
        <div style={{ transform: 'translate(-50%, -100%)' }}>
          <div ref={inner} style={{ transformOrigin: '50% 100%' }} className="flex flex-col items-center">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                useOfficeStore.getState().select(agent.key);
              }}
              onPointerEnter={() => useOfficeStore.getState().hover(agent.key)}
              onPointerLeave={() => {
                const st = useOfficeStore.getState();
                if (st.hoveredKey === agent.key) st.hover(null);
              }}
              className={`lf3-label pointer-events-auto flex cursor-pointer select-none items-center gap-1.5 whitespace-nowrap rounded-full border bg-ink-900/85 px-2.5 py-1 font-sans text-[11px] leading-none text-ink-100 shadow-lg shadow-black/40 backdrop-blur-sm transition-colors ${
                selected ? 'border-brand/80 ring-1 ring-brand/40' : hovered ? 'border-white/30' : 'border-white/10'
              }`}
              aria-label={`${agent.name} — ${stateText}`}
            >
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: agent.color, boxShadow: `0 0 6px ${agent.color}` }} />
              <span className="font-medium">{name}</span>
              {showState ? (
                <span className={`font-medium ${STATE_TEXT[agent.state]}`}>· {stateText}</span>
              ) : (
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATE_DOT[agent.state]}`} title={stateText} />
              )}
              {showTool && <span className="max-w-30 truncate font-mono text-[10px] text-ink-300">{agent.currentTool}</span>}
            </button>
            <span className="-mt-px h-1.5 w-px bg-white/25" />
          </div>
        </div>
      </Html>
    </group>
  );
}
