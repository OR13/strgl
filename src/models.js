// Everything on the battlefield is built from instanced boxes, cones, drums and
// blobs. A "pen" places parts relative to a unit or building origin.
import * as THREE from '../vendor/three.module.js';
import { GOOD } from './data.js';

const colors = new Map();
export const col = h => { let c = colors.get(h); if (!c) colors.set(h, c = new THREE.Color(h)); return c; };
const WHITE = new THREE.Color(1.1, 1.05, 0.95), tmp = new THREE.Color();

export class Batch {
  constructor(scene, geo, mat, max, shadow = true) {
    this.m = new THREE.InstancedMesh(geo, mat, max); this.max = max; this.n = 0;
    this.m.setColorAt(0, col('#ffffff')); this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.m.castShadow = shadow; this.m.receiveShadow = shadow; this.m.frustumCulled = false; this.m.count = 0;
    scene.add(this.m);
  }
  add(mat, c) { if (this.n >= this.max) return; mat.toArray(this.m.instanceMatrix.array, this.n * 16); c.toArray(this.m.instanceColor.array, this.n * 3); this.n++; }
  flush() {
    this.m.count = this.n;
    for (const [a, k] of [[this.m.instanceMatrix, 16], [this.m.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * k); a.needsUpdate = true; }
    this.n = 0;
  }
}

export function makeBatches(scene, max) {
  const lit = new THREE.MeshLambertMaterial({ flatShading: true }), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.9, 1.9) }), flat = new THREE.MeshBasicMaterial();
  const cone = new THREE.ConeGeometry(0.7071, 1, 4); cone.rotateY(Math.PI / 4);
  return {
    box: new Batch(scene, new THREE.BoxGeometry(1, 1, 1), lit, max),
    pyr: new Batch(scene, cone, lit, max >> 1),
    cone: new Batch(scene, new THREE.ConeGeometry(0.5, 1, 7), lit, max >> 1),
    drum: new Batch(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 8), lit, max >> 1),
    blob: new Batch(scene, new THREE.IcosahedronGeometry(0.5, 0), lit, max >> 1),
    glow: new Batch(scene, new THREE.BoxGeometry(1, 1, 1), glow, max >> 1, false),
    flat: new Batch(scene, new THREE.BoxGeometry(1, 1, 1), flat, max >> 1, false),
  };
}

export class Pen {
  constructor(b) {
    this.b = b; this.base = new THREE.Matrix4(); this.joint = new THREE.Matrix4(); this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); this.flash = 0;
  }
  at(x, y, z, ry = 0, s = 1, rx = 0) {
    this.base.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, 0, 'YXZ')), this.s.set(s, s, s)); this.joint.copy(this.base); return this;
  }
  // Following parts hang off a pivot, e.g. a hip or shoulder.
  bend(x, y, z, rx = 0, ry = 0, rz = 0) { this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(1, 1, 1)); this.joint.multiplyMatrices(this.base, this.m); return this; }
  flat() { this.joint.copy(this.base); return this; }
  put(k, x, y, z, w, h, d, c, rx = 0, ry = 0, rz = 0) {
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(w, h, d)); this.m.premultiply(this.joint);
    this.b[k].add(this.m, this.flash && k !== 'glow' ? tmp.copy(col(c)).lerp(WHITE, this.flash) : col(c)); return this;
  }
  box(...a) { return this.put('box', ...a); }
  glow(...a) { return this.put('glow', ...a); }
}

const TEAM = [{ main: '#2f6fe0', dark: '#1b3f92', trim: '#f2c84b' }, { main: '#d3301f', dark: '#7c1717', trim: '#2b2430' }];
const SKIN = ['#e8b588', '#7f9c4a'], STEEL = '#c3c9d6', IRON = '#5d5866', WOOD = '#7a4e2c';

// ---------- units ----------
export function drawUnit(p, u, x, y, z, dir, t) {
  const s = u.s, T = TEAM[s], skin = SKIN[s], walk = u.moving ? Math.sin(t * 11 + u.id) : 0;
  const sw = u.swing > 0 ? Math.sin((1 - u.swing / 0.35) * Math.PI) : 0, bob = u.moving ? Math.abs(walk) * 0.05 : Math.sin(t * 2.5 + u.id) * 0.012;
  const big = { worker: 0.95, melee: 1.15, ranged: 1.08, caster: 1.1, heavy: 1.15, champion: 1.75 }[u.type] * (s && u.type === 'melee' ? 1.08 : 1);
  p.flash = u.flash > 0 ? 0.45 : 0;
  p.at(x, y + bob, z, dir, big);
  const legs = c => { p.bend(-0.12, 0.3, 0, walk * 0.7).box(0, -0.15, 0, 0.15, 0.3, 0.18, c); p.bend(0.12, 0.3, 0, -walk * 0.7).box(0, -0.15, 0, 0.15, 0.3, 0.18, c); p.flat(); };
  const head = (y, c = skin) => p.box(0, y, 0.02, 0.3, 0.28, 0.3, c);
  const arm = (side, a, c) => p.bend(side * 0.27, 0.66, 0, a).box(0, -0.12, 0.03, 0.13, 0.3, 0.15, c);

  switch (u.type) {
    case 'worker': {
      legs(s ? '#4a3a30' : '#5b4630');
      p.box(0, 0.47, 0, 0.36, 0.36, 0.26, s ? '#a83426' : '#5f86b8'); head(0.8);
      if (!s) p.box(0, 0.95, 0.02, 0.42, 0.07, 0.42, '#d9b45a').box(0, 1.0, 0, 0.24, 0.1, 0.24, '#d9b45a');
      else p.box(-0.18, 0.9, 0, 0.07, 0.16, 0.07, '#d8cfae').box(0.18, 0.9, 0, 0.07, 0.16, 0.07, '#d8cfae');
      arm(-1, walk * 0.6, skin); arm(1, -0.5 - sw * 1.9, skin); p.box(0, -0.28, 0.22, 0.06, 0.06, 0.55, WOOD).box(0, -0.28, 0.48, 0.07, 0.3, 0.1, STEEL);
      if (u.carry) { p.flat(); if (u.carryKind === 'gold') p.box(0, 0.62, -0.26, 0.34, 0.32, 0.24, '#e8a92c').glow(0, 0.8, -0.26, 0.16, 0.08, 0.14, '#ffd94f'); else p.box(0, 0.62, -0.26, 0.7, 0.18, 0.18, '#8a5a30').box(0, 0.78, -0.26, 0.6, 0.15, 0.15, '#a06d3c'); }
      break;
    }
    case 'melee': {
      legs(s ? '#3b2f2a' : '#4a5470');
      p.box(0, 0.52, 0, 0.44, 0.42, 0.3, T.main).box(0, 0.38, 0, 0.46, 0.08, 0.32, T.trim);
      if (!s) { head(0.88, STEEL); p.box(0, 0.86, 0.17, 0.2, 0.06, 0.04, '#1c1b26').box(0, 1.08, -0.03, 0.08, 0.16, 0.3, T.main); }
      else { head(0.86); p.box(0, 0.98, 0, 0.36, 0.16, 0.36, T.main).box(-0.24, 1.05, 0, 0.09, 0.24, 0.09, '#e9e0c0', 0, 0, 0.5).box(0.24, 1.05, 0, 0.09, 0.24, 0.09, '#e9e0c0', 0, 0, -0.5); p.box(-0.26, 0.72, 0, 0.24, 0.16, 0.36, T.main).box(0.26, 0.72, 0, 0.24, 0.16, 0.36, T.main); }
      arm(-1, -0.7, s ? skin : STEEL); if (!s) p.box(-0.06, -0.2, 0.2, 0.36, 0.44, 0.08, T.main).box(-0.06, -0.2, 0.25, 0.1, 0.3, 0.04, T.trim);
      arm(1, 0.2 - 1.0 - sw * 1.6, s ? skin : STEEL);
      if (!s) p.box(0, -0.24, 0.42, 0.06, 0.09, 0.72, '#eef2fa').box(0, -0.24, 0.1, 0.24, 0.08, 0.07, T.trim);
      else p.box(0, -0.24, 0.3, 0.07, 0.07, 0.7, WOOD).box(0, -0.18, 0.58, 0.07, 0.42, 0.26, '#aab0bd');
      break;
    }
    case 'ranged': {
      legs(s ? '#3b2f2a' : '#5b4630');
      p.box(0, 0.5, 0, 0.36, 0.42, 0.26, s ? '#8f2a1f' : '#2f7a55').box(0, 0.36, 0, 0.38, 0.07, 0.28, T.main); head(0.84);
      if (!s) p.box(0, 0.96, -0.04, 0.36, 0.14, 0.36, T.main).box(0, 0.82, -0.14, 0.36, 0.3, 0.1, T.main).box(0.16, 0.62, -0.18, 0.14, 0.42, 0.12, WOOD, 0, 0, 0.25);
      else p.box(0, 0.96, -0.06, 0.34, 0.12, 0.3, T.main).box(0, 1.1, -0.04, 0.1, 0.26, 0.38, T.main).box(0, 0.6, -0.18, 0.1, 0.8, 0.06, '#c9a46a', 0, 0, 0.6);
      if (!s) { arm(-1, -1.45, skin); p.box(0, -0.3, 0.02, 0.07, 0.08, 0.5, '#b0793e').box(0, -0.24, 0.3, 0.07, 0.07, 0.22, '#b0793e', 0.8).box(0, -0.24, -0.26, 0.07, 0.07, 0.22, '#b0793e', -0.8); arm(1, -1.3 + sw * 0.8, skin); }
      else { arm(-1, walk * 0.5 - 0.3, skin); arm(1, -2.3 + sw * 2, skin); p.box(0, -0.28, 0.1, 0.06, 0.06, 1.0, '#c9a46a').box(0, -0.28, 0.65, 0.11, 0.08, 0.2, '#d6dbe6'); }
      break;
    }
    case 'caster': {
      const robe = s ? '#4a1f5e' : '#eee9d8';
      p.put('pyr', 0, 0.42, 0, 0.62, 0.9, 0.52, robe).box(0, 0.62, 0, 0.36, 0.24, 0.26, robe).box(0, 0.44, 0.16, 0.12, 0.6, 0.12, T.main, -0.25); head(0.88, s ? '#b9b0a0' : skin);
      if (!s) p.box(0, 1.03, -0.02, 0.34, 0.1, 0.34, '#f2c84b'); else p.put('pyr', 0, 1.14, -0.04, 0.42, 0.42, 0.42, '#2b1638').glow(-0.07, 0.89, 0.18, 0.06, 0.05, 0.03, '#ff5a2a').glow(0.07, 0.89, 0.18, 0.06, 0.05, 0.03, '#ff5a2a');
      arm(-1, -0.4 - sw * 1.4, robe); arm(1, -0.8 - sw * 0.7, robe);
      p.flat().box(0.36, 0.6, 0.3, 0.07, 1.15, 0.07, s ? '#2b2430' : '#b88a3a');
      if (s) p.glow(0.36, 1.24, 0.3, 0.2 + sw * 0.15, 0.2 + sw * 0.15, 0.2, '#ff7a22'); else p.glow(0.36, 1.24, 0.3, 0.08, 0.28, 0.08, '#fff3a8').glow(0.36, 1.27, 0.3, 0.24, 0.08, 0.08, '#fff3a8');
      break;
    }
    case 'heavy': {
      const fur = s ? '#5a4238' : '#e9e6df', g = Math.sin(t * 13 + u.id) * (u.moving ? 0.8 : 0);
      for (const [lx, lz, a] of [[-0.17, 0.32, g], [0.17, 0.32, -g], [-0.17, -0.32, -g], [0.17, -0.32, g]]) p.bend(lx, 0.36, lz, a).box(0, -0.18, 0, 0.13, 0.36, 0.14, fur);
      p.flat().box(0, 0.5, 0, 0.42, 0.36, 0.95, fur).box(0, 0.54, -0.05, 0.47, 0.34, 0.5, T.main);
      if (!s) p.box(0, 0.82, 0.5, 0.2, 0.44, 0.24, fur, 0.5).box(0, 1.0, 0.68, 0.22, 0.2, 0.4, STEEL).box(0, 0.94, 0.4, 0.08, 0.4, 0.12, T.dark, 0.5);
      else p.box(0, 0.56, 0.6, 0.36, 0.36, 0.4, '#6d5145').box(-0.18, 0.5, 0.82, 0.08, 0.26, 0.08, '#f0e8cc', -0.4).box(0.18, 0.5, 0.82, 0.08, 0.26, 0.08, '#f0e8cc', -0.4).box(0, 0.8, 0.1, 0.1, 0.14, 0.9, '#2b1f1c');
      p.box(0, 0.98, -0.06, 0.38, 0.42, 0.28, s ? skin : STEEL).box(0, 0.9, -0.06, 0.4, 0.12, 0.3, T.main).box(0, 1.33, -0.04, 0.27, 0.27, 0.27, s ? skin : STEEL);
      if (!s) p.box(0, 1.52, -0.1, 0.08, 0.2, 0.32, T.main); else p.box(0, 1.44, -0.04, 0.32, 0.14, 0.32, T.main).box(0, 1.56, -0.04, 0.08, 0.2, 0.08, '#f0e8cc');
      p.bend(0.27, 1.08, 0, -0.2 - sw * 0.5);
      if (!s) p.box(0.02, -0.1, 0.45 + sw * 0.3, 0.07, 0.07, 1.6, '#d8b06a').box(0.02, -0.1, 1.3 + sw * 0.3, 0.1, 0.1, 0.24, '#f4f6fc').box(0.02, 0, 1.0 + sw * 0.3, 0.04, 0.2, 0.3, T.main);
      else p.bend(0.27, 1.08, 0, -0.4 - sw * 1.6).box(0, 0, 0.35, 0.08, 0.08, 0.8, WOOD).box(0, 0, 0.8, 0.28, 0.28, 0.28, IRON);
      break;
    }
    case 'champion': {
      if (!s) {
        const f = Math.sin(t * 4) * 0.25, fl = 0.22 + Math.sin(t * 2.4) * 0.06; p.at(x, y + fl, z, dir, big);
        p.put('pyr', 0, 0.4, 0, 0.6, 0.85, 0.5, '#f4f1e6').box(0, 0.66, 0, 0.42, 0.34, 0.28, '#f2c84b').box(0, 0.5, 0.16, 0.12, 0.5, 0.08, T.main); head(0.98); p.box(0, 1.1, -0.05, 0.32, 0.12, 0.3, '#f7dd8a');
        p.glow(0, 1.34, 0, 0.36, 0.05, 0.08, '#ffe67a').glow(-0.17, 1.34, -0.1, 0.05, 0.05, 0.26, '#ffe67a').glow(0.17, 1.34, -0.1, 0.05, 0.05, 0.26, '#ffe67a').glow(0, 1.34, -0.22, 0.36, 0.05, 0.05, '#ffe67a');
        for (const k of [-1, 1]) p.bend(k * 0.12, 0.8, -0.18, 0, k * 0.35, k * (0.35 + f)).box(k * 0.38, 0.12, 0, 0.7, 0.24, 0.07, '#ffffff').box(k * 0.46, -0.1, 0, 0.5, 0.26, 0.06, '#d5e4f7').box(k * 0.3, -0.28, 0, 0.3, 0.2, 0.05, '#aac7ee');
        arm(1, -0.8 - sw * 1.7, '#f2c84b'); p.glow(0, -0.24, 0.5, 0.08, 0.1, 0.9, '#fff6c0').box(0, -0.24, 0.08, 0.28, 0.1, 0.08, '#c98f2b'); arm(-1, -0.4, '#f2c84b');
      } else {
        p.bend(-0.18, 0.34, 0, walk * 0.6).box(0, -0.17, 0, 0.22, 0.36, 0.26, '#4b1a18'); p.bend(0.18, 0.34, 0, -walk * 0.6).box(0, -0.17, 0, 0.22, 0.36, 0.26, '#4b1a18');
        p.flat().box(0, 0.66, 0, 0.64, 0.54, 0.42, '#a52a20').box(0, 0.6, 0.2, 0.3, 0.36, 0.06, '#d2593a').box(0, 0.4, 0, 0.6, 0.1, 0.44, '#2b2430').box(0, 1.05, 0.06, 0.34, 0.3, 0.34, '#c03726');
        p.glow(-0.08, 1.08, 0.24, 0.08, 0.06, 0.03, '#ffe04a').glow(0.08, 1.08, 0.24, 0.08, 0.06, 0.03, '#ffe04a').glow(0, 0.68, 0.24, 0.12, 0.2, 0.02, '#ff8a2a');
        for (const k of [-1, 1]) { p.flat().box(k * 0.24, 1.24, 0.02, 0.1, 0.3, 0.1, '#2b2430', 0, 0, -k * 0.6).box(k * 0.33, 1.42, 0.02, 0.08, 0.2, 0.08, '#e9e0c0', 0, 0, k * 0.2); p.bend(k * 0.2, 0.85, -0.22, 0, k * 0.4, k * (0.5 + Math.sin(t * 3) * 0.15)).box(k * 0.3, 0.14, 0, 0.5, 0.34, 0.05, '#5c1720'); }
        for (const k of [-1, 1]) p.bend(k * 0.42, 0.82, 0, -0.3 - sw * (k > 0 ? 2.1 : 1.2)).box(0, -0.2, 0.04, 0.22, 0.5, 0.24, '#a52a20').box(0, -0.48, 0.08, 0.26, 0.16, 0.28, '#2b2430');
      }
    }
  }
  p.flash = 0; p.flat();
}

// ---------- buildings (origin = footprint centre, front faces +z / camera) ----------
const STONE = ['#9da1ac', '#5a4f55'], STONE2 = ['#7d818f', '#443a41'], ROOF = ['#2f63cc', '#8a231c'], ROOF2 = ['#1f469c', '#5a1717'], WALL = ['#d9c79c', '#6b4a35'], BEAM = ['#6b432a', '#2e2226'];
const spikes = (p, y, r, n = 4) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + 0.78; p.put('cone', Math.cos(a) * r, y, Math.sin(a) * r, 0.2, 0.7, 0.2, '#e3d9b8', Math.sin(a) * -0.3, 0, Math.cos(a) * -0.3); } };

export function drawBuilding(p, b, t, night) {
  const s = b.s, x = b.x + b.w / 2, z = b.y + b.h / 2, lit = night > 0.35 || s, win = s ? '#ff7a2a' : '#ffd873';
  p.flash = b.flash > 0 ? 0.14 : 0;
  if (!b.done) { // foundations rise inside scaffolding
    const g = Math.max(0.12, b.progress), w = b.w * 0.8, d = b.h * 0.8;
    p.at(x, 0, z).box(0, 0.05, 0, b.w * 0.95, 0.12, b.h * 0.95, '#6a5240').box(0, g * 0.6, 0, w, g * 1.2, d, b.type === 'farm' ? WALL[s] : STONE[s]);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.box(i * b.w * 0.45, 0.8, j * b.h * 0.45, 0.1, 1.6, 0.1, '#a5794a');
    p.box(0, 1.1, b.h * 0.45, b.w * 0.95, 0.08, 0.1, '#a5794a').box(0, 1.1, -b.h * 0.45, b.w * 0.95, 0.08, 0.1, '#a5794a'); p.flash = 0; return;
  }
  p.at(x, 0, z);
  const window_ = (wx, wy, wz, w = 0.2, h = 0.28) => lit ? p.glow(wx, wy, wz, w, h, 0.06, win) : p.box(wx, wy, wz, w, h, 0.06, '#26283a');
  const door = (dx, dz, w = 0.5, h = 0.65) => p.box(dx, h / 2, dz, w + 0.14, h + 0.12, 0.08, BEAM[s]).box(dx, h / 2, dz + 0.03, w, h, 0.08, '#1a141a');
  const flag = (fx, fy, fz) => { p.box(fx, fy + 0.45, fz, 0.07, 0.9, 0.07, '#3a2c28'); for (let i = 0; i < 3; i++) p.box(fx + 0.17 + i * 0.2, fy + 0.72 + Math.sin(t * 5 + fx - i * 1.1) * 0.05, fz, 0.21, 0.32 - i * 0.05, 0.06, TEAM[s].main); };
  const gable = (gx, gy, gz, w, h, d, c, c2) => { // stepped pitched roof, ridge along x
    for (let i = 0; i < 4; i++) p.box(gx, gy + h * (i + 0.5) / 4, gz, w - i * 0.05, h / 4 + 0.01, d * (1 - i / 4.4), i % 2 ? c : c2);
  };
  switch (b.type) {
    case 'keep': {
      p.box(0, 0.12, 0, 3, 0.24, 3, STONE2[s]).box(0, 0.95, 0, 2.3, 1.7, 2.1, STONE[s]).box(0, 1.85, 0, 2.45, 0.2, 2.25, STONE2[s]);
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const tx = i * 1.15, tz = j * 1.05; p.put('drum', tx, 1.2, tz, 0.85, 2.4, 0.85, STONE[s]).put('drum', tx, 2.4, tz, 1.0, 0.25, 1.0, STONE2[s]);
        if (!s) p.put('cone', tx, 2.98, tz, 1.05, 1.0, 1.05, ROOF[s]); else { p.put('cone', tx, 3.0, tz, 0.6, 1.2, 0.6, '#2b2430'); }
        if (j > 0) window_(tx, 1.7, tz + 0.42, 0.14, 0.3);
      }
      p.box(0, 2.4, -0.1, 1.2, 1.3, 1.1, STONE[s]).put('pyr', 0, 3.5, -0.1, 1.45, 1.1, 1.35, ROOF[s]); window_(-0.28, 2.6, 0.47); window_(0.28, 2.6, 0.47); flag(0, 3.95, -0.1);
      door(0, 1.06, 0.8, 1.0); p.box(0, 1.35, 1.1, 0.5, 0.5, 0.06, TEAM[s].main);
      if (s) { spikes(p, 1.9, 1.75); p.box(0, 1.6, 1.14, 0.6, 0.5, 0.2, '#e3d9b8').glow(-0.14, 1.64, 1.26, 0.13, 0.13, 0.04, '#ff5a1a').glow(0.14, 1.64, 1.26, 0.13, 0.13, 0.04, '#ff5a1a'); }
      break;
    }
    case 'farm': {
      if (!s) { p.box(0, 0.05, 0, 1.9, 0.08, 1.9, '#8a6a3a'); for (let i = 0; i < 4; i++) p.box(-0.45 + i * 0.32, 0.18, 0.62, 0.14, 0.26, 0.5, i % 2 ? '#e0b740' : '#c6db63'); }
      else { p.box(0, 0.05, 0, 1.9, 0.08, 1.9, '#3f2c26'); p.box(-0.4, 0.2, 0.6, 0.42, 0.26, 0.28, '#c98074').box(-0.66, 0.24, 0.6, 0.14, 0.18, 0.2, '#e0a090').box(0.35, 0.2, 0.7, 0.42, 0.26, 0.28, '#b06a60'); }
      p.box(0, 0.5, -0.3, 1.45, 0.85, 1.0, WALL[s]).box(0, 0.88, -0.3, 1.5, 0.1, 1.05, BEAM[s]); door(-0.3, 0.2, 0.32, 0.5); window_(0.35, 0.5, 0.21);
      gable(0, 0.92, -0.3, 1.75, 0.85, 1.35, s ? '#7a5a34' : '#c9963e', s ? '#5c4228' : '#a87830'); p.box(0.5, 1.6, -0.5, 0.24, 0.6, 0.24, STONE2[s]);
      break;
    }
    case 'barracks': {
      p.box(0, 0.08, 0, 2.9, 0.14, 1.9, STONE2[s]).box(0, 0.7, -0.15, 2.4, 1.2, 1.3, s ? WALL[1] : STONE[0]);
      for (const i of [-1.18, -0.4, 0.4, 1.18]) p.box(i, 0.7, 0.52, 0.12, 1.2, 0.1, BEAM[s]);
      gable(0, 1.28, -0.15, 2.75, 0.95, 1.7, ROOF[s], ROOF2[s]); door(0, 0.52, 0.55, 0.8); window_(-0.8, 0.8, 0.53); window_(0.8, 0.8, 0.53); flag(-1.2, 1.9, -0.15);
      p.box(1.2, 0.5, 0.8, 0.08, 0.9, 0.08, WOOD).box(1.2, 0.65, 0.84, 0.42, 0.42, 0.1, TEAM[s].main).box(1.2, 0.65, 0.88, 0.15, 0.15, 0.1, s ? '#e3d9b8' : '#f2c84b');
      if (s) for (const i of [-1.4, 1.4]) p.put('cone', i, 1.0, 0.6, 0.25, 1.5, 0.25, '#e3d9b8', 0, 0, -i * 0.2);
      break;
    }
    case 'temple': {
      if (!s) {
        p.box(0, 0.08, 0, 1.9, 0.14, 1.9, STONE2[0]).box(0, 0.7, -0.05, 1.1, 1.2, 1.6, '#ece6d4'); 
        for (let i = 0; i < 4; i++) p.box(0, 1.35 + i * 0.2, -0.05, 1.4 * (1 - i / 4.4), 0.21, 1.75, i % 2 ? ROOF[0] : ROOF2[0]);
        p.box(0, 1.1, 0.6, 0.6, 2.0, 0.5, '#f6f1e2').put('pyr', 0, 2.55, 0.6, 0.75, 0.95, 0.65, ROOF[0]).glow(0, 3.25, 0.6, 0.08, 0.5, 0.08, '#fff0a0').glow(0, 3.32, 0.6, 0.32, 0.08, 0.08, '#fff0a0'); door(0, 0.86, 0.32, 0.6); p.glow(0, 1.5, 0.87, 0.26, 0.4, 0.05, '#8fd0ff');
      } else {
        p.box(0, 0.12, 0, 1.95, 0.24, 1.95, STONE2[1]).box(0, 0.36, 0, 1.4, 0.26, 1.4, STONE[1]).box(0, 0.62, 0, 0.8, 0.3, 0.8, '#2b2430');
        for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.put('cone', i * 0.75, 1.05, j * 0.75, 0.36, 1.9, 0.36, '#3b2a4a', j * -0.18, 0, i * 0.18).glow(i * 0.75, 0.6, j * 0.75 + 0.18, 0.08, 0.2, 0.04, '#c050d8');
        const f = 1 + Math.sin(t * 9 + b.id) * 0.18; p.glow(0, 0.95 * f, 0, 0.5, 0.5 * f, 0.5, '#ff6a1c').glow(0, 1.25 * f, 0, 0.3, 0.4 * f, 0.3, '#ffc23a');
      }
      break;
    }
    case 'stable': {
      p.box(0, 0.05, 0, 2.95, 0.1, 1.95, s ? '#3f2c26' : '#9a7a48').box(-0.4, 0.65, -0.3, 2.0, 1.15, 1.1, WALL[s]);
      gable(-0.4, 1.2, -0.3, 2.3, 0.8, 1.5, ROOF[s], ROOF2[s]); door(-0.85, 0.26, 0.5, 0.75); door(0.05, 0.26, 0.5, 0.75);
      for (let i = 0; i < 4; i++) p.box(0.75 + i * 0.2, 0.35, 0.85, 0.07, 0.6, 0.07, WOOD); p.box(1.05, 0.45, 0.85, 0.8, 0.07, 0.07, WOOD);
      p.box(1.05, 0.25, -0.1, 0.5, 0.4, 0.5, s ? '#8f8674' : '#e0b740'); if (s) p.box(-0.4, 1.5, 0.5, 0.44, 0.36, 0.2, '#e3d9b8').put('cone', -0.7, 1.7, 0.5, 0.16, 0.5, 0.16, '#e3d9b8', 0, 0, 0.7).put('cone', -0.1, 1.7, 0.5, 0.16, 0.5, 0.16, '#e3d9b8', 0, 0, -0.7);
      break;
    }
    case 'tower': {
      p.box(0, 0.1, 0, 1, 0.2, 1, STONE2[s]).put('drum', 0, 1.05, 0, 0.8, 1.9, 0.8, STONE[s]).put('drum', 0, 2.05, 0, 1.05, 0.3, 1.05, STONE2[s]); window_(0, 1.4, 0.4, 0.13, 0.3);
      if (!s) { for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.box(i * 0.33, 2.4, j * 0.33, 0.09, 0.5, 0.09, WOOD); p.put('cone', 0, 2.95, 0, 1.25, 0.75, 1.25, ROOF[0]); }
      else p.box(0, 2.48, 0, 0.66, 0.56, 0.6, '#e3d9b8').box(0, 2.15, 0.12, 0.4, 0.18, 0.44, '#cfc4a0').glow(-0.15, 2.5, 0.31, 0.16, 0.16, 0.04, '#ff5a1a').glow(0.15, 2.5, 0.31, 0.16, 0.16, 0.04, '#ff5a1a').put('cone', -0.4, 2.8, 0, 0.16, 0.5, 0.16, '#2b2430', 0, 0, 0.6).put('cone', 0.4, 2.8, 0, 0.16, 0.5, 0.16, '#2b2430', 0, 0, -0.6);
    }
  }
  p.flash = 0;
}

export function drawMine(p, m, s, t) {
  p.at(m.x + 1, 0, m.y + 1).put('blob', -0.2, 0.5, -0.2, 2.1, 1.9, 1.8, '#7c7468').put('blob', 0.55, 0.35, 0.2, 1.3, 1.2, 1.3, '#655d55').put('blob', -0.6, 0.3, 0.4, 1.1, 1.0, 1.0, '#8a8174');
  p.box(0, 0.4, 0.82, 0.8, 0.8, 0.2, '#6b432a').box(0, 0.36, 0.9, 0.56, 0.66, 0.16, '#100c12');
  const g = Math.sin(t * 3 + s) > 0.6; p.box(-0.7, 0.75, 0.75, 0.26, 0.22, 0.2, '#e8a92c').box(0.75, 0.6, 0.72, 0.3, 0.24, 0.24, '#fcc84a').box(0.2, 1.3, 0.4, 0.24, 0.2, 0.24, '#e8a92c'); if (g) p.glow(0.75, 0.74, 0.8, 0.1, 0.1, 0.1, '#fff0a0');
}

// Trees blend from summer green to blasted snags as x crosses the river.
export function drawTree(p, x, z, ry, k, blight, y) {
  p.at(x, y, z, ry, 0.85 + k * 0.4);
  if (blight < 0.5) {
    const c = [['#2c6e34', '#3d8a3c'], ['#377a2e', '#54963e'], ['#1f5a35', '#2f7a42']][(k * 97 | 0) % 3];
    p.box(0, 0.25, 0, 0.2, 0.5, 0.2, '#5d3c26');
    if (k > 0.45) p.put('cone', 0, 0.85, 0, 1.15, 0.9, 1.15, c[0]).put('cone', 0, 1.35, 0, 0.9, 0.85, 0.9, c[1]).put('cone', 0, 1.8, 0, 0.55, 0.7, 0.55, c[1]);
    else p.put('blob', 0, 1.0, 0, 1.2, 1.15, 1.2, c[0]).put('blob', 0.12, 1.4, 0.08, 0.8, 0.7, 0.8, c[1]);
  } else if (k > 0.4) {
    p.box(0, 0.55, 0, 0.2, 1.1, 0.2, '#3a2a2a').box(0.2, 1.15, 0, 0.12, 0.7, 0.12, '#3a2a2a', 0, 0, -0.6).box(-0.18, 1.05, 0.05, 0.1, 0.6, 0.1, '#453232', 0.2, 0, 0.7).box(0.05, 1.35, -0.1, 0.1, 0.6, 0.1, '#453232', -0.4);
    if (k > 0.72) p.put('blob', 0.05, 1.5, 0, 0.9, 0.6, 0.9, '#5e2a2c');
  } else p.box(0, 0.25, 0, 0.18, 0.5, 0.18, '#2e2224').put('cone', 0, 0.85, 0, 1.0, 1.0, 1.0, '#4a2a34').put('cone', 0, 1.45, 0, 0.7, 0.9, 0.7, '#63343a');
}
export { TEAM, GOOD };
