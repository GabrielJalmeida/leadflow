/**
 * Global UI store (zustand). Single contract between:
 *  - data sources (src/data/*): write agents/activity/connection
 *  - the 3D office (src/office/*): reads agents, settings, selection, camera commands
 *  - the app shell (src/app/*): reads everything, dispatches UI actions
 */
import { create } from 'zustand';
import type { ActivityEntry, AgentSnapshot, OfficeSnapshot, ProviderId } from '../../shared/protocol.ts';

export type DataMode = 'live' | 'demo';
export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'offline';
export type Quality = 'low' | 'medium' | 'high';
export type Locale = 'en' | 'pt-BR';

export interface ConnectionInfo {
  mode: DataMode;
  status: ConnectionStatus;
  /** Epoch ms of the last message received from the data source. */
  lastMessageAt?: number;
  /** Epoch ms of the next reconnect attempt (live mode). */
  nextRetryAt?: number;
  attempts: number;
  serverVersion?: string;
  providers: ProviderId[];
}

export interface Settings {
  quality: Quality;
  animations: boolean;
  /** Global animation speed multiplier (0.5 .. 2). */
  animationSpeed: number;
  showLabels: boolean;
  autoRotate: boolean;
  locale: Locale;
  sidebarOpen: boolean;
}

export interface Filters {
  project: string | null;
  session: string | null;
}

export type CameraCommandType =
  | 'reset'
  | 'zoomIn'
  | 'zoomOut'
  | 'rotateLeft'
  | 'rotateRight'
  | 'panLeft'
  | 'panRight'
  | 'panUp'
  | 'panDown'
  /** Smoothly frame one agent (requires `key`) without enabling follow mode. */
  | 'focus';

export interface CameraCommand {
  type: CameraCommandType;
  /** Target agent key (only for 'focus'). */
  key?: string;
  /** Increments on every command so identical consecutive commands still trigger. */
  nonce: number;
}

export interface OfficeStore {
  connection: ConnectionInfo;
  agents: Record<string, AgentSnapshot>;
  activity: ActivityEntry[];
  selectedKey: string | null;
  followKey: string | null;
  hoveredKey: string | null;
  filters: Filters;
  settings: Settings;
  cameraCommand: CameraCommand | null;

  // data source actions
  setConnection: (patch: Partial<ConnectionInfo>) => void;
  applySnapshot: (snapshot: OfficeSnapshot) => void;
  upsertAgent: (agent: AgentSnapshot) => void;
  removeAgent: (key: string) => void;
  pushActivity: (entry: ActivityEntry) => void;
  clearAll: () => void;

  // UI actions
  select: (key: string | null) => void;
  follow: (key: string | null) => void;
  hover: (key: string | null) => void;
  setFilters: (patch: Partial<Filters>) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  camera: (type: CameraCommandType) => void;
  /** Frame an agent once with the camera (no follow). */
  focus: (key: string) => void;
}

const MAX_ACTIVITY = 300;
const SETTINGS_KEY = 'lf.office.3d.settings.v1';

function detectLocale(): Locale {
  try {
    const lang = (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase();
    return lang.startsWith('pt') ? 'pt-BR' : 'en';
  } catch {
    return 'en';
  }
}

function defaultQuality(): Quality {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    return coarse ? 'low' : 'medium';
  } catch {
    return 'medium';
  }
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'high',
  animations: true,
  animationSpeed: 1,
  showLabels: true,
  autoRotate: false,
  locale: 'en',
  sidebarOpen: true,
};

function loadSettings(): Settings {
  const base: Settings = { ...DEFAULT_SETTINGS, quality: defaultQuality(), locale: 'pt-BR' };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    return sanitizeSettings(JSON.parse(raw), base);
  } catch {
    return base;
  }
}

const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];
const LOCALES: readonly Locale[] = ['en', 'pt-BR'];

/** Accept only well-typed values from storage; anything else falls back to the defaults. */
export function sanitizeSettings(raw: unknown, base: Settings): Settings {
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
  const speed = typeof r.animationSpeed === 'number' && Number.isFinite(r.animationSpeed) ? Math.min(2, Math.max(0.5, r.animationSpeed)) : base.animationSpeed;
  return {
    quality: QUALITIES.includes(r.quality as Quality) ? (r.quality as Quality) : base.quality,
    animations: bool(r.animations, base.animations),
    animationSpeed: speed,
    showLabels: bool(r.showLabels, base.showLabels),
    autoRotate: bool(r.autoRotate, base.autoRotate),
    locale: LOCALES.includes(r.locale as Locale) ? (r.locale as Locale) : base.locale,
    sidebarOpen: bool(r.sidebarOpen, base.sidebarOpen),
  };
}

function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // storage unavailable (private mode) — ignore
  }
}

export const useOfficeStore = create<OfficeStore>()((set, get) => ({
  connection: { mode: 'demo', status: 'idle', attempts: 0, providers: [] },
  agents: {},
  activity: [],
  selectedKey: null,
  followKey: null,
  hoveredKey: null,
  filters: { project: null, session: null },
  settings: typeof window === 'undefined' ? DEFAULT_SETTINGS : loadSettings(),
  cameraCommand: null,

  setConnection: (patch) => set((s) => ({ connection: { ...s.connection, ...patch } })),

  applySnapshot: (snapshot) =>
    set(() => {
      const agents: Record<string, AgentSnapshot> = {};
      for (const a of snapshot.agents) agents[a.key] = a;
      const { selectedKey, followKey } = get();
      return {
        agents,
        activity: snapshot.activity.slice(0, MAX_ACTIVITY),
        selectedKey: selectedKey && agents[selectedKey] ? selectedKey : null,
        followKey: followKey && agents[followKey] ? followKey : null,
      };
    }),

  upsertAgent: (agent) => set((s) => ({ agents: { ...s.agents, [agent.key]: agent } })),

  removeAgent: (key) =>
    set((s) => {
      if (!s.agents[key]) return {};
      const agents = { ...s.agents };
      delete agents[key];
      return {
        agents,
        selectedKey: s.selectedKey === key ? null : s.selectedKey,
        followKey: s.followKey === key ? null : s.followKey,
        hoveredKey: s.hoveredKey === key ? null : s.hoveredKey,
      };
    }),

  pushActivity: (entry) =>
    set((s) => {
      if (s.activity.length && s.activity[0].id === entry.id) return {};
      const activity = [entry, ...s.activity];
      if (activity.length > MAX_ACTIVITY) activity.length = MAX_ACTIVITY;
      return { activity };
    }),

  // Filters refer to projects/sessions of the previous source, so they are reset too.
  clearAll: () =>
    set({
      agents: {},
      activity: [],
      selectedKey: null,
      followKey: null,
      hoveredKey: null,
      filters: { project: null, session: null },
    }),

  select: (key) => set({ selectedKey: key }),
  follow: (key) => set({ followKey: key }),
  hover: (key) => set({ hoveredKey: key }),
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  updateSettings: (patch) =>
    set((s) => {
      const settings = { ...s.settings, ...patch };
      saveSettings(settings);
      return { settings };
    }),
  camera: (type) => set((s) => ({ cameraCommand: { type, nonce: (s.cameraCommand?.nonce ?? 0) + 1 } })),
  focus: (key) => set((s) => ({ cameraCommand: { type: 'focus', key, nonce: (s.cameraCommand?.nonce ?? 0) + 1 } })),
}));

/** True when an agent passes the current project/session filters. */
export function matchesFilters(agent: AgentSnapshot, filters: Filters): boolean {
  if (filters.project && agent.projectName !== filters.project) return false;
  if (filters.session && agent.sessionId !== filters.session) return false;
  return true;
}
