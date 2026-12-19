/**
 * Kit: a tiny procedural "modeling" API that batches every static furniture part into
 * InstancedMeshes keyed by (geometry, finish, shadow flags). Hundreds of boxes/cylinders
 * become a few dozen draw calls. Per-part color goes into instanceColor.
 *
 *   const kit = new Kit({ detail: true, glow: 2.4 });
 *   kit.push(x, 0, z, yaw);           // enter a local frame
 *   kit.box('satin', '#d8b58a', w, h, d, 0, h / 2, 0);
 *   kit.pop();
 *   const meshes = kit.build();
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { finishMaterial, type Finish } from '../materials.ts';

export interface PartOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  /** Casts shadows (default true; small parts default to false via `small`). */
  cast?: boolean;
  receive?: boolean;
  /** Decorative detail: skipped on low quality. */
  detail?: boolean;
}

interface Batch {
  geometry: THREE.BufferGeometry;
  finish: Finish;
  cast: boolean;
  receive: boolean;
  matrices: number[];
  colors: number[];
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

export const unitBox = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
export const unitSphere = (seg = 16) => geo(`sphere:${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.75))));
export const unitIco = (detail = 0) => geo(`ico:${detail}`, () => new THREE.IcosahedronGeometry(1, detail));
/** Unit-height cylinder with bottom radius 1 and top radius `ratio`. */
export const unitCyl = (ratio = 1, seg = 16) => {
  const r = Math.round(ratio * 100) / 100;
  return geo(`cyl:${r}:${seg}`, () => new THREE.CylinderGeometry(r, 1, 1, seg));
};
export const roundedBox = (w: number, h: number, d: number, radius: number) => {
  const k = `rbox:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${radius.toFixed(3)}`;
  return geo(k, () => new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, Math.min(w, h, d) / 2 - 1e-4)));
};
export const unitTorus = (tube: number, arc = Math.PI * 2) => {
  const k = `torus:${tube.toFixed(3)}:${arc.toFixed(3)}`;
  return geo(k, () => new THREE.TorusGeometry(1, tube, 8, 24, arc));
};

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export class Kit {
  readonly detail: boolean;
  readonly glow: number;
  private batches = new Map<string, Batch>();
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  constructor(opts: { detail: boolean; glow: number }) {
    this.detail = opts.detail;
    this.glow = opts.glow;
  }

  /** Enter a local frame translated by (x, y, z) and rotated by yaw around +Y. */
  push(x: number, y: number, z: number, yaw = 0): this {
    const top = this.stack[this.stack.length - 1];
    const local = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    this.stack.push(top.clone().multiply(local));
    return this;
  }

  pop(): this {
    if (this.stack.length > 1) this.stack.pop();
    return this;
  }

  /** Generic part: geometry transformed by position/rotation/scale in the current frame. */
  part(geometry: THREE.BufferGeometry, geoKey: string, finish: Finish, color: THREE.ColorRepresentation, x: number, y: number, z: number, sx: number, sy: number, sz: number, o: PartOpts = {}): this {
    if (o.detail && !this.detail) return this;
    const cast = o.cast ?? finish !== 'glow';
    const receive = o.receive ?? finish !== 'glow';
    const key = `${geoKey}|${finish}|${cast ? 1 : 0}${receive ? 1 : 0}`;
    let b = this.batches.get(key);
    if (!b) {
      b = { geometry, finish, cast, receive, matrices: [], colors: [] };
      this.batches.set(key, b);
    }
    _e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    _q.setFromEuler(_e);
    _p.set(x, y, z);
    _s.set(sx, sy, sz);
    _m.compose(_p, _q, _s).premultiply(this.stack[this.stack.length - 1]);
    for (let i = 0; i < 16; i++) b.matrices.push(_m.elements[i]);
    _c.set(color);
    if (finish === 'glow') _c.multiplyScalar(this.glow);
    b.colors.push(_c.r, _c.g, _c.b);
    return this;
  }

  box(f: Finish, color: THREE.ColorRepresentation, w: number, h: number, d: number, x: number, y: number, z: number, o?: PartOpts): this {
    return this.part(unitBox(), 'box', f, color, x, y, z, w, h, d, o);
  }

  /** Rounded box (geometry cached per size). */
  rbox(f: Finish, color: THREE.ColorRepresentation, w: number, h: number, d: number, r: number, x: number, y: number, z: number, o?: PartOpts): this {
    const g = roundedBox(w, h, d, r);
    const k = `rbox:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}`;
    return this.part(g, k, f, color, x, y, z, 1, 1, 1, o);
  }

  /** Cylinder standing on +Y, centered at (x, y, z). */
  cyl(f: Finish, color: THREE.ColorRepresentation, rTop: number, rBottom: number, h: number, x: number, y: number, z: number, o?: PartOpts & { seg?: number }): this {
    const ratio = rBottom > 0 ? rTop / rBottom : 1;
    const seg = o?.seg ?? 16;
    return this.part(unitCyl(ratio, seg), `cyl:${Math.round(ratio * 100) / 100}:${seg}`, f, color, x, y, z, rBottom, h, rBottom, o);
  }

  sphere(f: Finish, color: THREE.ColorRepresentation, rx: number, ry: number, rz: number, x: number, y: number, z: number, o?: PartOpts & { seg?: number }): this {
    const seg = o?.seg ?? 16;
    return this.part(unitSphere(seg), `sphere:${seg}`, f, color, x, y, z, rx, ry, rz, o);
  }

  ico(f: Finish, color: THREE.ColorRepresentation, r: number, x: number, y: number, z: number, o?: PartOpts & { detail1?: boolean; sy?: number }): this {
    const d = o?.detail1 ? 1 : 0;
    return this.part(unitIco(d), `ico:${d}`, f, color, x, y, z, r, r * (o?.sy ?? 1), r, o);
  }

  torus(f: Finish, color: THREE.ColorRepresentation, radius: number, tube: number, x: number, y: number, z: number, o?: PartOpts & { arc?: number }): this {
    const rel = tube / radius;
    const arc = o?.arc ?? Math.PI * 2;
    return this.part(unitTorus(rel, arc), `torus:${rel.toFixed(3)}:${arc.toFixed(3)}`, f, color, x, y, z, radius, radius, radius, o);
  }

  /** Create the InstancedMeshes. Caller owns them (dispose() on unmount). */
  build(): THREE.InstancedMesh[] {
    const out: THREE.InstancedMesh[] = [];
    for (const b of this.batches.values()) {
      const count = b.colors.length / 3;
      const mesh = new THREE.InstancedMesh(b.geometry, finishMaterial(b.finish), count);
      mesh.instanceMatrix.array.set(b.matrices);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(b.colors), 3);
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      out.push(mesh);
    }
    return out;
  }
}
