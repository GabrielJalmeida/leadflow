/**
 * Crowd simulation: decides where every character goes and how it moves.
 *
 * Pure TypeScript (no three.js / React) so it can be unit-tested. The renderer reads the
 * public fields of each AgentSim every frame. One Crowd instance lives per OfficeCanvas and
 * survives store updates: sims are keyed by agent.key and never re-created on upsert.
 *
 * Behaviour summary (by engine state):
 *   working      -> walk to own desk chair, sit, type (no desk: overflow seat with a laptop)
 *   waiting      -> stand beside own desk, tapping a foot
 *   done         -> celebrate beside the desk (~3 s), then sit back and relax
 *   error        -> sit at the desk, slumped
 *   unknown      -> stand beside the desk, puzzled
 *   available    -> wander between points of interest (sofa, coffee, window, ...)
 *   disconnected -> walk to the exit area near the door, fade to a grey ghost
 *   (removed)    -> walk out through the door and fade away
 */
import type { AgentState } from '../../../shared/protocol.ts';
import { DESKS, DOOR, EXIT_SPOTS, POIS, PING_PONG_POIS, yawDir, type Poi, type PoiActivity, type Vec2 } from '../layout.ts';
import { findPath } from '../nav/astar.ts';
import type { NavGrid } from '../nav/grid.ts';
import { angleDelta, approach, clamp, hashString, mulberry32, pickWeighted, randRange } from '../util/random.ts';

export type Activity =
  | 'idle'
  | 'type'
  | 'laptop'
  | 'tap'
  | 'celebrate'
  | 'slump'
  | 'relax'
  | 'mug'
  | 'drink'
  | 'look'
  | 'read'
  | 'play'
  | 'puzzled';

export type Phase = 'entering' | 'rising' | 'walking' | 'settling' | 'idle' | 'exiting' | 'gone';

export interface Spot {
  /** Identity of the place (same id = same physical spot). */
  id: string;
  /** Walkable approach point. */
  x: number;
  z: number;
  yaw: number;
  seat: { x: number; z: number; y: number } | null;
  activity: Activity;
  /** Reservation token (POIs / exit spots) or null. */
  res: string | null;
  /** Wander dwell range (seconds) for POIs. */
  dwell?: [number, number];
}

export interface CrowdAgent {
  key: string;
  state: AgentState;
  deskIndex: number;
}

export const WALK_SPEED = 1.35;
const ACCEL = 3.2;
const TURN_RATE = 9;
const SIT_TIME = 0.45;
const SEPARATION = 0.6;
const CELEBRATE_SECONDS = 3.2;
/** Max seconds a removed agent may take to walk out before it simply fades away. */
const LEAVE_TIMEOUT = 20;
const INITIAL_SNAP_WINDOW = 1.5;
const GHOST_OPACITY = 0.45;

export class AgentSim<T extends CrowdAgent = CrowdAgent> {
  readonly key: string;
  data: T;
  state: AgentState;
  deskIndex: number;
  readonly rng: () => number;
  /** Stable per-agent random in [0,1) for animation offsets. */
  readonly seed: number;

  // Public pose data consumed by the renderer ---------------------------------
  x = DOOR.outside.x;
  z = DOOR.outside.z;
  yaw = Math.PI / 2;
  speed = 0;
  /** 0 standing .. 1 seated. */
  sit = 0;
  /** Hip height when seated (seat surface height). */
  seatY = 0.47;
  /** Walk cycle amplitude 0..1 (smoothed). */
  walk = 0;
  walkPhase = 0;
  activity: Activity = 'idle';
  /** Seconds (sim time) since the current activity started. */
  activityTime = 0;
  fade = 0;
  fadeTarget = 1;
  grey = 0;
  /** Spawn scale-in 0..1. */
  appear = 0;
  phase: Phase = 'entering';
  leaving = false;
  /** Seconds spent leaving; a safety net so a blocked exit never leaves a ghost behind. */
  leaveTime = 0;
  /** Celebration seconds left (state 'done'). */
  celebrateLeft = 0;
  /** Increments every time a celebration starts (renderer triggers confetti on change). */
  celebrateCount = 0;

  // Internals -------------------------------------------------------------------
  spot: Spot | null = null;
  pending: Spot | null = null;
  path: Vec2[] = [];
  pathIdx = 0;
  phaseTime = 0;
  dwellLeft = 0;
  homeRes: string | null = null;
  lastPoi: string | null = null;
  stuckTime = 0;
  /** Set when separation pushed the sim; walking re-validates its line of sight. */
  nudged = false;
  /** Seconds to wait outside the door before walking in (staggered arrivals). */
  spawnDelay = 0;
  riseFrom: Vec2 = { x: 0, z: 0 };
  riseTo: Vec2 = { x: 0, z: 0 };
  settleFrom: Vec2 = { x: 0, z: 0 };

  constructor(data: T) {
    this.key = data.key;
    this.data = data;
    this.state = data.state;
    this.deskIndex = data.deskIndex;
    const h = hashString(data.key);
    this.rng = mulberry32(h);
    this.seed = (h % 10007) / 10007;
  }

  /** Desk index the character is currently seated at (for monitor screens), or -1. */
  get seatedDesk(): number {
    if (this.phase !== 'idle' || !this.spot) return -1;
    if (this.spot.id.startsWith('desk:') && this.spot.id.endsWith(':seat')) return this.deskIndex;
    return -1;
  }

  /** True while standing at its spot (not walking). */
  get settled(): boolean {
    return this.phase === 'idle';
  }
}

export interface CrowdUpdateOptions {
  /** settings.animations && !prefers-reduced-motion */
  animate: boolean;
  /** settings.animationSpeed (0.5 .. 2) */
  speed: number;
}

export class Crowd<T extends CrowdAgent = CrowdAgent> {
  private sims = new Map<string, AgentSim<T>>();
  /** Cached array view of sims (avoids per-frame allocations). */
  private arr: AgentSim<T>[] = [];
  private reservations = new Map<string, string>();
  /** Simulation clock in seconds (scaled by animation speed). */
  time = 0;
  private animate = true;
  private nextSpawnAt = 0;
  /** Bumped when the set of sims changes (added / gone) so React can re-render the list. */
  version = 0;
  onListChange: (() => void) | null = null;

  constructor(private readonly grid: NavGrid) {}

  get size(): number {
    return this.sims.size;
  }

  get(key: string): AgentSim<T> | undefined {
    return this.sims.get(key);
  }

  /** Current sims (cached array, do not mutate). */
  list(): readonly AgentSim<T>[] {
    return this.arr;
  }

  forEach(fn: (s: AgentSim<T>) => void): void {
    this.sims.forEach(fn);
  }

  /** Sim seated at / owning a desk (not leaving), for monitor screens. */
  deskOwner(index: number): AgentSim<T> | undefined {
    const arr = this.arr;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      if (!s.leaving && s.deskIndex === index) return s;
    }
    return undefined;
  }

  isReserved(res: string): boolean {
    return this.reservations.has(res);
  }

  reservedBy(res: string): string | undefined {
    return this.reservations.get(res);
  }

  /**
   * Reconcile with the current list of visible agents. Agents missing from the list start
   * walking out of the door (use drop() for instant removal, e.g. filtered out).
   */
  sync(agents: T[]): void {
    let changed = false;
    const seen = new Set<string>();
    for (const a of agents) {
      seen.add(a.key);
      let s = this.sims.get(a.key);
      if (!s) {
        s = new AgentSim(a);
        this.sims.set(a.key, s);
        changed = true;
        this.spawn(s);
        continue;
      }
      s.data = a;
      if (s.leaving) {
        // came back before finishing the exit walk
        s.leaving = false;
        s.state = a.state;
        s.deskIndex = a.deskIndex;
        if (s.phase === 'exiting') s.phase = 'walking';
        this.onAgentChanged(s);
        continue;
      }
      if (s.state !== a.state || s.deskIndex !== a.deskIndex) {
        const prev = s.state;
        s.state = a.state;
        s.deskIndex = a.deskIndex;
        if (a.state === 'done' && prev !== 'done') {
          s.celebrateLeft = CELEBRATE_SECONDS;
        }
        this.onAgentChanged(s);
      }
    }
    for (const s of this.sims.values()) {
      if (!seen.has(s.key) && !s.leaving) this.beginLeave(s);
    }
    if (changed) this.bump();
  }

  /** Remove a sim immediately (no exit walk). */
  drop(key: string): void {
    const s = this.sims.get(key);
    if (!s) return;
    this.releaseAll(s);
    this.sims.delete(key);
    this.bump();
  }

  clear(): void {
    this.sims.clear();
    this.reservations.clear();
    this.bump();
  }

  update(dtReal: number, opts: CrowdUpdateOptions): void {
    const dt = Math.min(dtReal, 0.1) * clamp(opts.speed, 0.25, 3);
    this.time += dt;
    this.animate = opts.animate;
    let gone = false;
    for (const s of this.arr) {
      if (opts.animate) this.step(s, dt);
      else this.snapStep(s, dt);
      if (s.phase === 'gone') gone = true;
    }
    if (opts.animate) this.separate(dt);
    if (gone) {
      for (const s of [...this.sims.values()]) {
        if (s.phase === 'gone') {
          this.releaseAll(s);
          this.sims.delete(s.key);
        }
      }
      this.bump();
    }
  }

  /* ------------------------------- lifecycle ------------------------------- */

  private bump(): void {
    this.arr = [...this.sims.values()];
    this.version++;
    this.onListChange?.();
  }

  private spawn(s: AgentSim<T>): void {
    const snap = !this.animate || this.time < INITIAL_SNAP_WINDOW;
    if (snap) {
      // Already in the office when the page opened: appear directly at the target spot.
      const spot = this.desiredSpot(s);
      this.placeAt(s, spot);
      s.appear = 0;
      s.fade = 0;
      return;
    }
    s.phase = 'entering';
    // Stagger arrivals so a burst of new agents walks in as a little queue.
    const at = Math.max(this.time, this.nextSpawnAt);
    s.spawnDelay = at - this.time;
    this.nextSpawnAt = at + 0.8;
    s.x = DOOR.outside.x;
    s.z = DOOR.outside.z;
    s.yaw = Math.PI / 2;
    s.pending = this.desiredSpot(s);
    this.reserve(s.pending.res, s.key);
  }

  private beginLeave(s: AgentSim<T>): void {
    s.leaving = true;
    s.leaveTime = 0;
    this.releaseHome(s);
    const door: Spot = { id: 'door', x: DOOR.spawn.x, z: DOOR.spawn.z, yaw: -Math.PI / 2, seat: null, activity: 'idle', res: null };
    if (!this.animate) {
      s.phase = 'gone';
      return;
    }
    this.setGoal(s, door);
  }

  private onAgentChanged(s: AgentSim<T>): void {
    if (s.leaving) return;
    if (s.deskIndex >= 0 || s.state === 'disconnected') this.releaseHome(s);
    const spot = this.desiredSpot(s);
    this.setGoal(s, spot);
  }

  /* ------------------------------ goal choice ------------------------------ */

  private home(s: AgentSim<T>): { seat: Spot; side: Spot; desk: boolean } {
    if (s.deskIndex >= 0 && s.deskIndex < DESKS.length) {
      const d = DESKS[s.deskIndex];
      const f = yawDir(d.yaw);
      return {
        desk: true,
        seat: {
          id: `desk:${d.index}:seat`,
          x: d.seat.x,
          z: d.seat.z,
          yaw: d.yaw,
          seat: { x: d.seat.x + f.x * 0.05, z: d.seat.z + f.z * 0.05, y: 0.47 },
          activity: 'type',
          res: null,
        },
        side: { id: `desk:${d.index}:side`, x: d.side.x, z: d.side.z, yaw: d.sideYaw, seat: null, activity: 'idle', res: null },
      };
    }
    // No desk: reserve an overflow seat (meeting room), else any free seat, else a loiter spot.
    let poi = s.homeRes ? POIS.find((p) => `poi:${p.id}` === s.homeRes) : undefined;
    if (!poi) {
      poi =
        POIS.find((p) => p.overflow && !this.isReserved(`poi:${p.id}`)) ??
        POIS.find((p) => p.seat && p.wander && !this.isReserved(`poi:${p.id}`)) ??
        POIS.find((p) => !this.isReserved(`poi:${p.id}`)) ??
        POIS[0];
      s.homeRes = `poi:${poi.id}`;
      this.reservations.set(s.homeRes, s.key);
    }
    const seat = this.poiSpot(poi, 'laptop');
    seat.res = null; // held through homeRes
    const back = yawDir(poi.yaw);
    let side: Spot = { ...seat, id: `${seat.id}:side`, seat: null };
    if (poi.seat) {
      const bx = poi.approach.x - back.x * 0.6;
      const bz = poi.approach.z - back.z * 0.6;
      if (this.grid.isWalkable(bx, bz)) side = { ...side, x: bx, z: bz };
    }
    return { desk: false, seat, side };
  }

  private poiSpot(p: Poi, activity?: Activity): Spot {
    return {
      id: `poi:${p.id}`,
      x: p.approach.x,
      z: p.approach.z,
      yaw: p.yaw,
      seat: p.seat ? { ...p.seat } : null,
      activity: activity ?? poiActivity(p.activity),
      res: `poi:${p.id}`,
      dwell: p.dwell,
    };
  }

  private desiredSpot(s: AgentSim<T>): Spot {
    if (s.state === 'disconnected') return this.exitSpot(s);
    if (s.state === 'available') return this.wanderSpot(s);
    const h = this.home(s);
    switch (s.state) {
      case 'working':
        return { ...h.seat, activity: h.desk ? 'type' : 'laptop' };
      case 'error':
        return { ...h.seat, activity: 'slump' };
      case 'waiting':
        return { ...h.side, activity: 'tap' };
      case 'unknown':
        return { ...h.side, activity: 'puzzled' };
      case 'done':
      default:
        return s.celebrateLeft > 0 ? { ...h.side, activity: 'celebrate' } : { ...h.seat, activity: 'relax' };
    }
  }

  private exitSpot(s: AgentSim<T>): Spot {
    const yaw = -Math.PI / 2;
    if (s.spot?.res?.startsWith('exit:') && this.reservedBy(s.spot.res) === s.key) return s.spot;
    for (let i = 0; i < EXIT_SPOTS.length; i++) {
      const res = `exit:${i}`;
      if (!this.isReserved(res)) {
        const e = EXIT_SPOTS[i];
        return { id: res, x: e.x, z: e.z, yaw, seat: null, activity: 'idle', res };
      }
    }
    // All exit spots taken: stand somewhere free near the door.
    const ang = s.rng() * Math.PI * 2;
    const p = this.grid.nearestFree(-10.5 + Math.cos(ang) * 1.2, -1.6 + Math.sin(ang) * 1.6) ?? DOOR.spawn;
    return { id: `exit:extra:${s.key}`, x: p.x, z: p.z, yaw, seat: null, activity: 'idle', res: null };
  }

  private wanderSpot(s: AgentSim<T>): Spot {
    const candidates = POIS.filter((p) => p.wander && p.id !== s.lastPoi && !this.isReserved(`poi:${p.id}`));
    const partnerWaiting = (id: string) => {
      const other = id === PING_PONG_POIS[0] ? PING_PONG_POIS[1] : PING_PONG_POIS[0];
      return this.isReserved(`poi:${other}`);
    };
    const poi = pickWeighted(s.rng, candidates, (p) => {
      if (p.activity === 'idle') return 0.6;
      if (p.activity === 'play') return partnerWaiting(p.id) ? 6 : 0.8;
      if (p.activity === 'relax') return 2.2;
      return 1.6;
    });
    if (!poi) {
      const h = this.home(s);
      return { ...h.side, activity: 'idle' };
    }
    return this.poiSpot(poi);
  }

  /* ------------------------------ reservations ----------------------------- */

  private reserve(res: string | null, key: string): void {
    if (res) this.reservations.set(res, key);
  }

  private release(res: string | null | undefined, key: string): void {
    if (res && this.reservations.get(res) === key) this.reservations.delete(res);
  }

  private releaseHome(s: AgentSim<T>): void {
    if (s.homeRes) {
      this.release(s.homeRes, s.key);
      s.homeRes = null;
    }
  }

  private releaseAll(s: AgentSim<T>): void {
    for (const [res, key] of [...this.reservations]) if (key === s.key) this.reservations.delete(res);
    s.homeRes = null;
  }

  /* ------------------------------- movement -------------------------------- */

  private setGoal(s: AgentSim<T>, spot: Spot): void {
    const cur = s.pending ?? s.spot;
    if (cur && cur.id === spot.id) {
      // Same physical place: only the activity changes.
      if (s.pending) s.pending = spot;
      else s.spot = spot;
      if (s.phase === 'idle' || s.phase === 'settling') this.setActivity(s, spot.activity);
      if (spot.dwell && spot.res) s.dwellLeft = randRange(s.rng, spot.dwell[0], spot.dwell[1]);
      return;
    }
    // release previous reservations (pending or current)
    if (s.pending && s.pending.res !== spot.res) this.release(s.pending.res, s.key);
    if (s.spot && s.spot.res !== spot.res) this.release(s.spot.res, s.key);
    this.reserve(spot.res, s.key);
    if (s.spot?.res?.startsWith('poi:')) s.lastPoi = s.spot.res.slice(4);

    if (!this.animate) {
      this.placeAt(s, spot);
      return;
    }
    if (s.phase === 'entering' || s.phase === 'rising') {
      s.pending = spot;
      return;
    }
    if ((s.phase === 'idle' || s.phase === 'settling') && s.sit > 0.02 && s.spot) {
      s.phase = 'rising';
      s.phaseTime = 0;
      s.pending = spot;
      s.riseFrom = { x: s.x, z: s.z };
      s.riseTo = { x: s.spot.x, z: s.spot.z };
      return;
    }
    s.pending = null;
    s.spot = spot;
    this.plan(s);
  }

  private setActivity(s: AgentSim<T>, a: Activity): void {
    if (s.activity === a) return;
    s.activity = a;
    s.activityTime = 0;
    if (a === 'celebrate') s.celebrateCount++;
  }

  private plan(s: AgentSim<T>): void {
    const spot = s.spot!;
    const res = findPath(this.grid, { x: s.x, z: s.z }, { x: spot.x, z: spot.z });
    s.stuckTime = 0;
    if (!res) {
      this.placeAt(s, spot);
      return;
    }
    s.path = res.points;
    s.pathIdx = 0;
    s.phase = 'walking';
    s.phaseTime = 0;
  }

  /** Snap a sim to a spot, fully settled. */
  private placeAt(s: AgentSim<T>, spot: Spot): void {
    s.pending = null;
    s.spot = spot;
    this.reserve(spot.res, s.key);
    if (spot.seat) {
      s.x = spot.seat.x;
      s.z = spot.seat.z;
      s.sit = 1;
      s.seatY = spot.seat.y;
    } else {
      s.x = spot.x;
      s.z = spot.z;
      s.sit = 0;
    }
    s.yaw = spot.yaw;
    s.speed = 0;
    s.walk = 0;
    s.path = [];
    s.phase = 'idle';
    s.phaseTime = 0;
    this.setActivity(s, spot.activity);
    if (spot.dwell) s.dwellLeft = randRange(s.rng, spot.dwell[0], spot.dwell[1]);
    s.fadeTarget = s.state === 'disconnected' ? GHOST_OPACITY : 1;
  }

  /** Non-animated mode: everything snaps; no wandering. */
  private snapStep(s: AgentSim<T>, dt: number): void {
    s.activityTime += dt;
    s.fadeTarget = s.leaving ? 0 : s.state === 'disconnected' ? GHOST_OPACITY : 1;
    s.fade = s.fadeTarget;
    s.grey = s.state === 'disconnected' || s.leaving ? 1 : 0;
    s.appear = 1;
    s.walk = 0;
    if (s.leaving) {
      s.phase = 'gone';
      return;
    }
    const target = s.pending ?? s.spot;
    if (s.phase !== 'idle' && target) this.placeAt(s, target);
    if (s.state === 'done' && s.activity === 'celebrate') {
      s.celebrateLeft -= dt;
      if (s.celebrateLeft <= 0) this.setGoal(s, this.desiredSpot(s));
    }
  }

  private step(s: AgentSim<T>, dt: number): void {
    s.phaseTime += dt;
    s.activityTime += dt;

    // Fades / greying
    const ghost = s.state === 'disconnected' || s.leaving;
    s.fadeTarget = s.phase === 'exiting' ? 0 : ghost && s.phase === 'idle' ? GHOST_OPACITY : 1;
    s.fade = approach(s.fade, s.fadeTarget, dt * 1.6);
    s.grey = approach(s.grey, ghost ? 1 : 0, dt * 1.2);
    s.appear = approach(s.appear, 1, dt * 1.8);

    let moving = false;
    if (s.leaving && s.phase !== 'exiting' && s.phase !== 'gone') {
      s.leaveTime += dt;
      const nearDoor = Math.hypot(DOOR.spawn.x - s.x, DOOR.spawn.z - s.z) < 0.8;
      if (nearDoor || s.leaveTime > LEAVE_TIMEOUT) {
        s.sit = 0;
        s.phase = 'exiting';
        s.phaseTime = 0;
      }
    }
    switch (s.phase) {
      case 'entering': {
        if (s.spawnDelay > 0) {
          s.spawnDelay -= dt;
          s.fade = 0;
          s.appear = 0;
          break;
        }
        moving = this.moveTowards(s, DOOR.spawn.x, DOOR.spawn.z, dt, false);
        if (!moving) {
          s.phase = 'walking';
          const next = s.pending ?? this.desiredSpot(s);
          s.pending = null;
          s.spot = next;
          this.reserve(next.res, s.key);
          this.plan(s);
        }
        break;
      }
      case 'rising': {
        const t = clamp(s.phaseTime / SIT_TIME, 0, 1);
        s.sit = 1 - t;
        s.x = s.riseFrom.x + (s.riseTo.x - s.riseFrom.x) * t;
        s.z = s.riseFrom.z + (s.riseTo.z - s.riseFrom.z) * t;
        if (t >= 1) {
          s.sit = 0;
          const next = s.pending;
          s.pending = null;
          if (next) {
            s.spot = next;
            this.plan(s);
          } else {
            s.phase = 'idle';
          }
        }
        break;
      }
      case 'walking': {
        const target = s.path[s.pathIdx];
        if (!target) {
          this.arrive(s);
          break;
        }
        if (s.nudged) {
          s.nudged = false;
          if (!this.grid.lineOfSight(s.x, s.z, target.x, target.z)) {
            this.plan(s);
            break;
          }
        }
        const last = s.pathIdx >= s.path.length - 1;
        moving = this.moveTowards(s, target.x, target.z, dt, last);
        // Switch to the next waypoint slightly early (rounder turns) only when the shortcut is clear.
        const next = last ? null : s.path[s.pathIdx + 1];
        const early = next !== null && Math.hypot(target.x - s.x, target.z - s.z) < 0.12 && this.grid.lineOfSight(s.x, s.z, next.x, next.z);
        if (!moving || early) {
          if (last) this.arrive(s);
          else s.pathIdx++;
        }
        // Stuck detection (e.g. blocked by another character): re-plan.
        if (s.speed < 0.15) s.stuckTime += dt;
        else s.stuckTime = 0;
        if (s.stuckTime > 2.5 && s.spot) this.plan(s);
        break;
      }
      case 'settling': {
        const spot = s.spot!;
        const t = clamp(s.phaseTime / SIT_TIME, 0, 1);
        s.yaw += clamp(angleDelta(s.yaw, spot.yaw), -TURN_RATE * 0.7 * dt, TURN_RATE * 0.7 * dt);
        if (spot.seat) {
          s.seatY = spot.seat.y;
          s.sit = t;
          s.x = s.settleFrom.x + (spot.seat.x - s.settleFrom.x) * t;
          s.z = s.settleFrom.z + (spot.seat.z - s.settleFrom.z) * t;
        }
        if (t >= 1 && Math.abs(angleDelta(s.yaw, spot.yaw)) < 0.03) {
          s.yaw = spot.yaw;
          s.phase = 'idle';
          s.phaseTime = 0;
          this.setActivity(s, spot.activity);
          if (spot.dwell) s.dwellLeft = randRange(s.rng, spot.dwell[0], spot.dwell[1]);
          // A celebration that was queued while walking restarts its timer on arrival.
          if (spot.activity === 'celebrate' && s.celebrateLeft <= 0) s.celebrateLeft = CELEBRATE_SECONDS;
        }
        break;
      }
      case 'idle': {
        const spot = s.spot;
        if (spot && !spot.seat) {
          // drift back to the exact spot if separation nudged us
          const dx = spot.x - s.x;
          const dz = spot.z - s.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.01) {
            const k = Math.min(1, (dt * 0.8) / d);
            s.x += dx * k;
            s.z += dz * k;
          }
        }
        if (s.state === 'available' && spot?.res?.startsWith('poi:')) {
          s.dwellLeft -= dt;
          if (s.dwellLeft <= 0) this.setGoal(s, this.wanderSpot(s));
        } else if (s.state === 'available' && !spot?.res) {
          // waiting for a POI to free up
          s.dwellLeft -= dt;
          if (s.dwellLeft <= 0) {
            s.dwellLeft = 3;
            const next = this.wanderSpot(s);
            if (next.res) this.setGoal(s, next);
          }
        }
        if (s.activity === 'celebrate') {
          s.celebrateLeft -= dt;
          if (s.celebrateLeft <= 0 && s.state === 'done') this.setGoal(s, this.desiredSpot(s));
        }
        break;
      }
      case 'exiting': {
        moving = this.moveTowards(s, DOOR.outside.x, DOOR.outside.z, dt, false);
        if (!moving || s.fade <= 0.001) s.phase = 'gone';
        break;
      }
      case 'gone':
        break;
    }

    // Walk cycle
    const walkTarget = moving ? clamp(s.speed / WALK_SPEED, 0, 1) : 0;
    s.walk = approach(s.walk, walkTarget, dt * 5);
    s.walkPhase += dt * (s.speed * 7.2);
  }

  private arrive(s: AgentSim<T>): void {
    const spot = s.spot;
    s.speed = 0;
    if (!spot) {
      s.phase = 'idle';
      return;
    }
    if (s.leaving && spot.id === 'door') {
      s.phase = 'exiting';
      s.phaseTime = 0;
      return;
    }
    s.phase = 'settling';
    s.phaseTime = 0;
    s.settleFrom = { x: s.x, z: s.z };
    if (!spot.seat) {
      s.x = spot.x;
      s.z = spot.z;
    }
  }

  /**
   * Accelerate towards a point and turn to face the movement direction.
   * Returns false once the point is reached.
   */
  private moveTowards(s: AgentSim<T>, tx: number, tz: number, dt: number, arriveSlow: boolean): boolean {
    const dx = tx - s.x;
    const dz = tz - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.03) {
      if (arriveSlow) {
        s.x = tx;
        s.z = tz;
      }
      return false;
    }
    const desiredYaw = Math.atan2(dx, dz);
    const err = angleDelta(s.yaw, desiredYaw);
    s.yaw += clamp(err, -TURN_RATE * dt, TURN_RATE * dt);
    const align = Math.max(0.25, Math.cos(Math.min(Math.abs(err), Math.PI / 2)));
    let maxV = WALK_SPEED * align;
    if (arriveSlow) maxV = Math.min(maxV, Math.sqrt(2 * ACCEL * dist) + 0.05);
    s.speed = s.speed < maxV ? Math.min(maxV, s.speed + ACCEL * dt) : Math.max(maxV, s.speed - ACCEL * 1.5 * dt);
    const stepLen = Math.min(dist, s.speed * dt);
    s.x += (dx / dist) * stepLen;
    s.z += (dz / dist) * stepLen;
    return true;
  }

  /** Keep walking characters from overlapping each other (seated ones are anchors). */
  private separate(dt: number): void {
    const arr = this.arr;
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.leaving || a.phase === 'exiting' || a.phase === 'entering' || a.phase === 'gone') continue;
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        if (b.leaving || b.phase === 'exiting' || b.phase === 'entering' || b.phase === 'gone') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= SEPARATION * SEPARATION || d2 < 1e-8) continue;
        const d = Math.sqrt(d2);
        const overlap = (SEPARATION - d) / SEPARATION;
        const aMov = a.phase === 'walking';
        const bMov = b.phase === 'walking';
        if (!aMov && !bMov) continue;
        const push = overlap * 1.6 * dt;
        const nx = dx / d;
        const nz = dz / d;
        // Sidestep to the right of one's heading as well, so head-on walkers pass each other.
        if (aMov) this.nudge(a, -nx * push + Math.cos(a.yaw) * push * 0.6, -nz * push - Math.sin(a.yaw) * push * 0.6, bMov ? 0.5 : 1);
        if (bMov) this.nudge(b, nx * push + Math.cos(b.yaw) * push * 0.6, nz * push - Math.sin(b.yaw) * push * 0.6, aMov ? 0.5 : 1);
      }
    }
  }

  private nudge(s: AgentSim<T>, dx: number, dz: number, k: number): void {
    const nx = s.x + dx * k;
    const nz = s.z + dz * k;
    if (this.grid.isWalkable(nx, nz)) {
      s.x = nx;
      s.z = nz;
      s.nudged = true;
    }
  }
}

function poiActivity(a: PoiActivity): Activity {
  switch (a) {
    case 'work':
      return 'laptop';
    case 'arcade':
      return 'type';
    default:
      return a;
  }
}
