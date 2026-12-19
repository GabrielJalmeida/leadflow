/**
 * Shared character geometries (created once, reused by every character).
 * Proportions (standing, meters, local space facing +z):
 *   hip pivot y = 0.40 · torso 0.37..0.95 · shoulder pivots y = 0.84 · neck pivot y = 0.93
 *   head center y = 1.18 (radius 0.26) · total height ≈ 1.44
 */
import * as THREE from 'three';

export const HIP_Y = 0.4;
export const SHOULDER_Y = 0.84;
export const SHOULDER_X = 0.215;
export const NECK_Y = 0.93;
export const HEAD_R = 0.26;
export const HEAD_OFFSET = 0.25;
export const LEG_X = 0.088;
export const ARM_LEN = 0.3;

let cache: ReturnType<typeof create> | null = null;

function create() {
  const leg = new THREE.CapsuleGeometry(0.068, 0.2, 4, 10);
  leg.translate(0, -0.168, 0);
  const arm = new THREE.CapsuleGeometry(0.055, 0.17, 4, 8);
  arm.translate(0, -0.14, 0);
  const torso = new THREE.CapsuleGeometry(0.2, 0.18, 6, 16);
  const belt = new THREE.CylinderGeometry(0.206, 0.2, 0.12, 16);
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const head = new THREE.SphereGeometry(HEAD_R, 28, 20);
  const hairCap = new THREE.SphereGeometry(HEAD_R + 0.016, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const smile = new THREE.TorusGeometry(0.032, 0.008, 6, 14, Math.PI);
  const band = new THREE.TorusGeometry(HEAD_R + 0.03, 0.016, 6, 24, Math.PI);
  const cup = new THREE.CylinderGeometry(0.065, 0.065, 0.05, 14);
  const rim = new THREE.TorusGeometry(0.05, 0.008, 6, 16);
  const brim = new THREE.CylinderGeometry(0.17, 0.17, 0.018, 18);
  const mug = new THREE.CylinderGeometry(0.045, 0.042, 0.1, 12);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const paddle = new THREE.CylinderGeometry(0.08, 0.08, 0.015, 16);
  const ring = new THREE.PlaneGeometry(1, 1);
  const hit = new THREE.CylinderGeometry(0.36, 0.36, 1.6, 8);
  hit.translate(0, 0.8, 0);
  return { leg, arm, torso, belt, sphere, head, hairCap, smile, band, cup, rim, brim, mug, box, paddle, ring, hit };
}

export function charGeo() {
  if (!cache) cache = create();
  return cache;
}
