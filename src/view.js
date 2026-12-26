// Turns simulation state into a lit 3D scene, then hands it to the pixelizer.
import * as THREE from '../vendor/three.module.js';
import { Pixelizer } from './post.js';
import { makeBatches, Pen, drawUnit, drawBuilding, drawMine, drawTree, drawAnimal, TEAM } from './models.js';
import { W, H, TREE, idx, rng, distToLane, riverX, riverHalf, LANES, COURT } from './map.js';
import { GOOD, RULES } from './data.js';
import { WEAR } from './sim.js';

const PITCH = 0.92, PAD = 9, DAY = 210, KEEP_TOP = 4.4; // keep roofline in world units, for picking
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const blightAt = (x, y) => smooth(-2.5, 3.5, x - riverX(y));

export class View {
  constructor(canvas) {
    this.canvas = canvas;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.r.outputColorSpace = THREE.LinearSRGBColorSpace; // the pixelizer encodes sRGB itself
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap;
    this.pix = new Pixelizer(this.r);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#0b0a12');
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 140);
    this.sun = new THREE.DirectionalLight('#fff', 3); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.03;
    this.hemi = new THREE.HemisphereLight('#bcd4ff', '#5a4a38', 1.3);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.lamps = Array.from({ length: 6 }, () => { const l = new THREE.PointLight('#fff', 0, 9, 1.4); this.scene.add(l); return l; });
    this.dyn = makeBatches(this.scene, 7000); this.pen = new Pen(this.dyn);
    this.fixed = makeBatches(this.scene, 14000); this.fpen = new Pen(this.fixed);
    this.look = { x: W / 2, y: H / 2 }; this.goal = { x: W / 2, y: H / 2 }; this.zoom = 21; this.auto = true;
    this.ray = new THREE.Raycaster(); this.box = new THREE.Box3(); this.v3 = new THREE.Vector3(); this.cue = false;
    this.pixel = 3; this.bits = []; this.flashes = []; this.heat = []; this.shake = 0; this.t = 0; this.nextCut = 0; this.sway = [];
  }

  load(sim) {
    this.sim = sim; this.bits = []; this.flashes = []; this.heat = []; this.sway = [];
    if (this.ground) { this.scene.remove(this.ground, this.water); this.ground.geometry.dispose(); this.ground.material.map.dispose(); }
    this.makeGround(); this.plant();
  }

  // ---------- terrain ----------
  makeGround() {
    const map = this.sim.map, K = 12, gw = (W + PAD * 2) * K, gh = (H + PAD * 2) * K, r = rng(map.seed + 5);
    const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh;
    const g = cv.getContext('2d'), im = g.createImageData(gw, gh), hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
    const grass = ['#4b8038', '#558b3c', '#437534', '#639a44'].map(hex), ash = ['#54423f', '#5e4a44', '#4a3a3a', '#6b5349'].map(hex);
    const dirt = ['#a37c4e', '#96703f', '#b08a5a'].map(hex), clay = ['#7a5146', '#6d473f', '#875c4e'].map(hex), sand = ['#c4a872', '#b4965f'].map(hex);
    const n = (x, y) => Math.sin(x * 1.3 + Math.sin(y * 0.9) * 2) + Math.sin(y * 1.7 + Math.cos(x * 0.7) * 2);
    const flag = [['#8f93a0', '#7d818f', '#6a6e7c'], ['#5a4f55', '#4d4349', '#443a41']].map(l => l.map(hex)), courts = this.sim.layout.court;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = i / K - PAD + 0.5 / K, y = j / K - PAD + 0.5 / K, q = r(), wob = n(x, y) * 0.16 + (q - 0.5) * 0.3;
      const evil = blightAt(x, y) + (q - 0.5) * 0.5 > 0.5, lane = distToLane(x, y) + wob, shore = Math.abs(x - riverX(y)) - riverHalf + wob * 0.6;
      let set = evil ? ash : grass;
      if (shore < 0.45) set = sand; if (lane < 0.95) set = evil ? clay : dirt;
      const tuft = n(x * 2.1, y * 2.3); let k = q < 0.12 ? 2 : q > 0.93 ? set.length - 1 : tuft > 0.7 ? 1 : 0;
      let c = set[Math.min(k, set.length - 1)], turf = set === grass || set === ash ? 255 : 200; // alpha marks ground that can still be worn bare (never 0: a canvas drops the colour of clear pixels)
      // The forecourt before each keep's gate: a flagged apron at the gate, then a mown parade ground.
      for (const C of courts) {
        const u = (x - C.face) * C.dir, v = Math.abs(y - C.axis);
        if (u > 0 && u < 2.3 && v < 1.55) c = flag[C.dir < 0 ? 1 : 0][(u * 2.6 % 1 < 0.13 || (y - C.axis + 9) * 2.6 % 1 < 0.13) ? 2 : ((u * 2.6 | 0) + ((y - C.axis + 9) * 2.6 | 0)) & 1], turf = 200;
        else if (u > 0 && Math.max(u - COURT.depth + 1.6, v - COURT.half + 0.5) + wob * 1.6 < 0 && q > 0.62 && lane >= 0.95) c = (C.dir < 0 ? ash : grass)[3]; // kept short; the bare earth comes from the drilling itself
      }
      im.data.set([c[0], c[1], c[2], turf], (j * gw + i) * 4);
    }
    g.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(W + PAD * 2, H + PAD * 2, (W + PAD * 2) * 2, (H + PAD * 2) * 2); geo.rotateX(-Math.PI / 2); geo.translate(W / 2, 0, H / 2);
    const P = geo.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), d = Math.abs(x - riverX(z)) - riverHalf;
      P.setY(i, -0.9 * (1 - smooth(-0.7, 0.35, d)) + (d > 1.5 && distToLane(x, z) > 3 ? n(x, z) * 0.05 : 0));
    }
    geo.computeVertexNormals();
    // Worn ground: the sim's wear grid as a small texture, blended into the terrain in the shader. Grass is trodden
    // pale, then scuffed to bare earth pixel by pixel, then packed dark. Only the small texture is ever re-uploaded.
    const R = WEAR.res, lin = h => new THREE.Color(h);
    this.wearPx = new Uint8Array(W * R * H * R); this.wearRev = -1;
    this.wearTex?.dispose(); this.wearTex = new THREE.DataTexture(this.wearPx, W * R, H * R, THREE.RedFormat); this.wearTex.magFilter = this.wearTex.minFilter = THREE.LinearFilter; this.wearTex.needsUpdate = true;
    const mat = new THREE.MeshLambertMaterial({ map: tex }), wearTex = this.wearTex;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { wearMap: { value: wearTex }, wearA: { value: [lin('#7f9a4c'), lin('#6b5349')] }, wearB: { value: [lin('#a37c4e'), lin('#7a5146')] }, wearC: { value: [lin('#8a6538'), lin('#62403a')] }, cobA: { value: [lin('#9a958a'), lin('#5b5357')] }, cobB: { value: [lin('#b3ab98'), lin('#6e6266')] }, cobM: { value: [lin('#6d6658'), lin('#3a3236')] } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWear;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWear = (modelMatrix * vec4(transformed, 1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWear; uniform sampler2D wearMap; uniform vec3 wearA[2], wearB[2], wearC[2], cobA[2], cobB[2], cobM[2];').replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 wuv = vWear.xz / vec2(${W}., ${H}.);
          if (wuv.x > 0. && wuv.x < 1. && wuv.y > 0. && wuv.y < 1. && vWear.y > -.2) {
            float w = texture2D(wearMap, wuv).r, n = fract(sin(dot(floor(vWear.xz * 8.), vec2(12.9898, 78.233))) * 43758.5453);
            float e = step(.5, smoothstep(-2.5, 3.5, vWear.x - (32. + 3. * sin((vWear.z - ${H / 2}) * .27))) + (n - .5) * .5);
            if (diffuseColor.a > .9 && w > .05 + n * .18) diffuseColor.rgb = mix(wearA[0], wearA[1], e);
            if (diffuseColor.a > .9 && w > .18 + n * .42) diffuseColor.rgb = mix(wearB[0], wearB[1], e);
            if (w > .68 + n * .5) diffuseColor.rgb = mix(wearC[0], wearC[1], e);
            if (w > .985) { // cobbles: staggered rows of stones, each its own shade, in mortar; pale grey for Good, slate for Evil
              vec2 q = vWear.xz * vec2(4., 5.); q.x += step(1., mod(floor(q.y), 2.)) * .5; vec2 f = fract(q); float h = fract(sin(dot(floor(q), vec2(7.13, 31.7))) * 917.3);
              diffuseColor.rgb = f.x < .13 || f.y < .16 ? mix(cobM[0], cobM[1], e) : mix(mix(cobA[0], cobA[1], e), mix(cobB[0], cobB[1], e), h); }
          } diffuseColor.a = 1.; }`);
    };
    this.ground = new THREE.Mesh(geo, mat); this.ground.receiveShadow = true;
    this.waterU ||= { t: { value: 0 }, sun: { value: new THREE.Color() } };
    this.water ||= new THREE.Mesh(new THREE.PlaneGeometry(14, H + PAD * 2).rotateX(-Math.PI / 2).translate(W / 2, -0.3, H / 2), new THREE.ShaderMaterial({
      uniforms: this.waterU, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 p; uniform float t; uniform vec3 sun; void main(){
        vec2 q = floor(p.xz * 6.) / 6.; float a = sin(q.x * 3. + sin(q.y * 1.6 + t * .7) * 1.5) + sin(q.y * 3.4 - t * 1.6 + sin(q.x * 2.) * 1.2);
        vec3 c = mix(vec3(.018,.075,.25), vec3(.035,.16,.42), smoothstep(-1.2, 1., a)); c = mix(c, vec3(.3,.58,.85), step(1.72, a));
        gl_FragColor = vec4(c * sun, 1.); }` }));
    this.scene.add(this.ground, this.water);
  }
  // Trees and bridges only change when lumber is felled.
  plant() {
    const { cells, seed } = this.sim.map, p = this.fpen, r = rng(seed + 77);
    for (let y = -PAD; y < H + PAD; y++) for (let x = -PAD; x < W + PAD; x++) {
      const a = r(), b = r(), c = r(), d = r(), out = x < 0 || y < 0 || x >= W || y >= H;
      if (out ? Math.abs(x + 0.5 - riverX(y)) < riverHalf + 1 || a < 0.12 : cells[idx(x, y)] !== TREE) continue;
      drawTree(p, x + 0.5 + (b - 0.5) * 0.45, y + 0.5 + (c - 0.5) * 0.45, d * 6.28, a * 0.999, blightAt(x, y) + (d - 0.5) * 0.4, 0);
    }
    for (const L of LANES) {
      let y = L[2][1]; const x = riverX(y); p.at(x, 0, y);
      for (let i = -11; i <= 11; i++) p.box(i * 0.24, 0.08, 0, 0.25, 0.12, 2.9, i % 3 ? '#8a5d38' : '#75492c');
      for (const s of [-1, 1]) { p.box(0, 0.52, s * 1.42, 5.4, 0.1, 0.1, '#6a432b'); for (let i = -2; i <= 2; i++) p.box(i * 1.25, 0.2, s * 1.42, 0.17, 0.85, 0.17, '#5a3825'); }
    }
    // Each forecourt is marked out: banner poles at its mouth and by the gate, low stones along its edges.
    for (const [s, C] of this.sim.layout.court.entries()) {
      const at = (u, v) => p.at(C.face + C.dir * u, 0, C.axis + v), stone = s ? '#443a41' : '#8f93a0';
      for (const v of [-1, 1]) {
        for (const u of [3.6, 6.6, 9.6]) at(u, v * (COURT.half - 0.1)).box(0, 0.16, 0, 0.3, 0.32, 0.3, stone).box(0, 0.36, 0, 0.2, 0.1, 0.2, s ? '#5a4f55' : '#7d818f');
        for (const u of [0.9, COURT.depth - 1.7]) { at(u, v * (u < 2 ? 1.9 : COURT.half - 0.1)).box(0, 0.12, 0, 0.36, 0.24, 0.36, stone).box(0, 1.15, 0, 0.09, 2.1, 0.09, '#3a2c28').box(C.dir * 0.03, 1.72, 0.07, 0.07, 0.8, 0.46, TEAM[s].main).box(C.dir * 0.03, 1.28, 0.07, 0.07, 0.14, 0.3, TEAM[s].trim); }
      }
    }
    for (const b of Object.values(this.fixed)) b.flush();
  }

  // ---------- camera ----------
  resize(w, h) {
    this.cssW = w; this.cssH = h;
    const dpr = window.devicePixelRatio || 1, px = this.pixel ? Math.max(1, Math.round(this.pixel * dpr)) : 1;
    const lw = Math.max(2, Math.ceil(w * dpr / px)), lh = Math.max(2, Math.ceil(h * dpr / px));
    this.r.setPixelRatio(1); this.r.setSize(lw, lh, false); this.pix.setSize(lw, lh); this.lw = lw; this.lh = lh;
    this.canvas.style.width = lw * px / dpr + 'px'; this.canvas.style.height = lh * px / dpr + 'px';
    const u = this.pix.post.uniforms; u.usePal.value = u.outline.value = this.pixel ? 1 : 0;
    this.setZoom(this.zoom);
  }
  setPixel(p) { this.pixel = p; this.resize(this.cssW, this.cssH); }
  setZoom(z) { const asp = this.lw / this.lh; this.zoom = Math.max(9, Math.min(z, (H + 4) * Math.sin(PITCH), (W + 4) / asp)); this.pan(0, 0); }
  // Move by world units; clamps so the view never leaves the forest border.
  pan(dx, dy) {
    const hw = this.zoom * this.lw / this.lh / 2, hh = this.zoom / 2 / Math.sin(PITCH), c = (v, a, b) => a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v));
    this.goal.x = c(this.goal.x + dx, hw - 2, W + 2 - hw); this.goal.y = c(this.goal.y + dy, hh - 2, H + 2 - hh);
  }
  aim(x, y, snap) { this.goal.x = x; this.goal.y = y; this.pan(0, 0); if (snap) Object.assign(this.look, this.goal); }
  dragBy(px, py) { const k = this.zoom / this.cssH; this.pan(-px * k, -py * k / Math.sin(PITCH)); Object.assign(this.look, this.goal); }
  // ---------- picking ----------
  // Which side's keep is under a client-space point, or -1. A ray through the real camera is tested against each
  // keep's full-height volume, so the towers and roof count wherever they are drawn, at any pan, zoom or pixel scale.
  pick(cx, cy, pad = 0.15) {
    const r = this.canvas.getBoundingClientRect(); if (!this.sim || !r.width || !r.height) return -1;
    this.cam.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), this.cam);
    let best = -1, bd = Infinity;
    for (const b of this.sim.buildings) if (b.type === 'keep' && b.hp > 0) {
      this.box.min.set(b.x - pad, 0, b.y - pad); this.box.max.set(b.x + b.w + pad, KEEP_TOP, b.y + b.h + pad);
      const hit = this.ray.ray.intersectBox(this.box, this.v3), d = hit && hit.distanceTo(this.ray.ray.origin);
      if (hit && d < bd) { bd = d; best = b.s; }
    }
    return best;
  }
  // World point to client-space pixels (the inverse of pick).
  screen(x, y, z) { const r = this.canvas.getBoundingClientRect(), v = this.v3.set(x, y, z); this.cam.updateMatrixWorld(); v.project(this.cam); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  director() { // drift toward the busiest fight
    if (!this.auto || this.t < this.nextCut) return;
    this.nextCut = this.t + 2; const home = x => this.me < 0 || (x < W / 2) === (this.me === 0) ? 1 : 0.5; this.heat = this.heat.filter(h => this.t - h.t < 4);
    const near = (x, y) => this.heat.reduce((n, h) => n + (Math.hypot(h.x - x, h.y - y) < 6 ? h.k : 0), 0) * home(x);
    let best = null, bs = Math.max(5, near(this.goal.x, this.goal.y) * 1.5);
    for (let i = 0; i < this.heat.length; i += Math.max(1, this.heat.length >> 5)) { const h = this.heat[i], s = near(h.x, h.y); if (s > bs) { bs = s; best = h; } }
    if (best) this.aim(best.x, best.y);
  }

  // ---------- effects ----------
  bit(o) { if (this.bits.length < 900) this.bits.push({ vx: 0, vy: 0, vz: 0, g: 0, age: 0, life: 0.6, size: 0.12, c: '#fff', k: 'flat', ...o }); }
  burst(n, x, y, z, sp, o) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = sp * (0.4 + Math.random() * 0.6); this.bit({ x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (0.4 + Math.random()) * sp, g: 9, ...o, life: (o.life || 0.6) * (0.6 + Math.random() * 0.7) }); } }
  light(x, y, z, c, power, life) { this.flashes.push({ x, y, z, c, power, life, age: 0 }); }
  onEvent(e) {
    const hot = k => e.x != null && this.heat.push({ x: e.x, y: e.y, k, t: this.t });
    switch (e.type) {
      case 'hit': hot(1); this.burst(3, e.x, 0.8, e.y, 2, { c: e.wood ? '#cba56b' : '#fff0a0', life: 0.3, size: 0.09 }); break;
      case 'shoot': hot(0.4); break;
      case 'slam': this.shake = Math.max(this.shake, 0.12); this.burst(12, e.x, 0.2, e.y, 3, { c: e.s ? '#f58a4c' : '#fff0a0', k: 'glow', life: 0.4 }); this.light(e.x, 1, e.y, e.s ? '#ff7a30' : '#ffe9a0', 9, 0.3); break;
      case 'boom': hot(2); this.shake = Math.max(this.shake, e.big ? 0.3 : 0.05);
        this.burst(e.big ? 26 : 12, e.x, 0.4, e.y, e.big ? 5 : 3, { c: '#ff8a2a', k: 'glow', life: 0.45, size: e.big ? 0.26 : 0.18 }); this.burst(6, e.x, 0.5, e.y, 1.2, { c: '#443a38', g: -1, life: 1, size: 0.28 });
        this.light(e.x, 1.2, e.y, '#ff7a30', e.big ? 60 : 24, 0.4); break;
      case 'heal': hot(0.4);
        for (let i = 0; i < 5; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.7, y: 0.5 + Math.random() * 0.4, z: e.y + 0.3, vy: 1.3, life: 0.8, c: i % 2 ? '#c6ffb0' : '#fff0a0', k: 'glow', plus: i < 2, size: i < 2 ? 0.1 : 0.08 });
        for (let i = 1; i < 6; i++) this.bit({ x: lerp(e.fx, e.x, i / 6), y: 1.3, z: lerp(e.fy, e.y, i / 6), life: 0.2 + i * 0.03, c: '#fff0a0', k: 'glow', size: 0.07 });
        this.light(e.x, 1.4, e.y, '#fff2b0', 7, 0.4); break;
      case 'rise': this.burst(14, e.x, 0.3, e.y, 1.5, { c: '#ffe67a', k: 'glow', g: -3, life: 0.9 }); this.light(e.x, 1.4, e.y, '#ffe67a', 24, 0.7); break;
      case 'grace': for (const [x, y] of e.spots) for (let i = 0; i < 8; i++) this.bit({ x: x + (Math.random() - 0.5) * 0.3, y: 5 - i * 0.6, z: y, vy: -1, life: 0.9, c: '#fff0a0', k: 'glow', size: 0.16 }); if (e.spots[0]) this.light(e.spots[0][0], 3, e.spots[0][1], '#fff0b0', 60, 1); break;
      case 'death': hot(1); this.burst(9, e.x, 0.6, e.y, 2.2, { c: e.s ? '#7a9a3a' : '#bd3427', life: 0.7 }); this.burst(4, e.x, 0.6, e.y, 1.6, { c: e.s ? '#8f2320' : '#2a5bb4', life: 0.9, size: 0.18 }); break;
      case 'razed': hot(8); this.shake = 0.35; this.burst(40, e.x, 0.8, e.y, 4.5, { c: '#7c7a8a', life: 1.2, size: 0.3 }); this.burst(20, e.x, 0.8, e.y, 3, { c: '#ff8a2a', k: 'glow', life: 0.8, size: 0.24 }); this.burst(16, e.x, 0.6, e.y, 1.5, { c: '#3a3646', g: -1.2, life: 2.2, size: 0.45 }); this.light(e.x, 2, e.y, '#ff8a40', 90, 0.8); break;
      case 'repair': this.burst(5,e.x,.6,e.y,1.5,{c:'#ffd184',life:.35,size:.075}); this.burst(3,e.x,.4,e.y,.9,{c:'#b89b71',life:.45,size:.09}); break;
      case 'built': this.burst(16, e.x, 0.3, e.y, 2.5, { c: '#e6cb95', life: 0.7, size: 0.16 }); break;
      case 'meal': this.burst(e.first ? 9 : 3, e.x, 1.25, e.y, 1.1, { c: e.first ? '#fcc84a' : '#f6e7b0', life: 0.5, size: 0.07 }); break;
      case 'level': hot(1); this.burst(18, e.x, 0.4, e.y, 2, { c: '#ffe67a', k: 'glow', g: -3, life: 1 }); this.light(e.x, 1.6, e.y, '#ffe67a', 30, 0.8); break;
      case 'errand': { const c = { forge: '#ffb14a', armory: '#d2d3d8', tavern: '#fcc84a', farm: '#e3c877', temple: '#fff0a0', guild: '#c58cff', academy: '#ff9a3a' }[e.building]; if (c) this.burst(4, e.x, 1.1, e.y, 0.9, { c, life: 0.5, size: 0.07 }); break; }
      case 'thud': this.burst(3, e.x, 0.7, e.y, 1.2, { c: '#e3c877', life: 0.35, size: 0.08 }); break;
      case 'drill': for (let i = 0; i < 4; i++) this.bit({ x: e.x + (Math.random() - 0.5) * 0.4, y: 1.3 + i * 0.12, z: e.y + 0.2, vy: 1.1, life: 0.6, c: e.unit === 'wizard' ? '#ff9a3a' : '#fff0a0', k: 'glow', size: 0.08 }); break;
      case 'chop': this.burst(2, e.x, 0.8, e.y, 1.5, { c: e.gold ? '#fcc84a' : '#cba56b', life: 0.4, size: 0.08 }); break;
      case 'timber': this.burst(12, e.x, 1, e.y, 1.8, { c: '#6fa548', life: 0.8 }); this.plant(); break;
    }
  }

  // ---------- frame ----------
  render(alpha, dt) {
    const sim = this.sim, p = this.pen, t = this.t += dt, D = this.dyn;
    // Sunrise to moonlight and back.
    const ph = ((sim.time + 30) % DAY) / DAY, day = smooth(0, 0.08, ph) * (1 - smooth(0.62, 0.74, ph)), dusk = Math.max(smooth(0.5, 0.64, ph) * (1 - smooth(0.68, 0.76, ph)), smooth(0.96, 1, ph) + 1 - smooth(0, 0.1, ph)), night = 1 - day;
    this.night = night;
    const sc = this.sun.color.setRGB(lerp(0.36, 1, day), lerp(0.5, 0.93, day), lerp(1, 0.78, day)); sc.lerp(new THREE.Color(1, 0.5, 0.25), dusk * 0.5);
    this.sun.intensity = lerp(2.5, 3.5, day);
    this.hemi.intensity = lerp(1.5, 1.5, day); this.hemi.color.setRGB(lerp(0.3, 0.72, day), lerp(0.4, 0.82, day), 1);
    this.waterU.t.value = t; this.waterU.sun.value.setRGB(lerp(0.4, 1, day), lerp(0.45, 1, day), lerp(0.7, 1, day));

    // Camera, snapped to whole texels so pixels do not crawl.
    this.director();
    const e = 1 - Math.exp(-dt * (this.auto ? 1.6 : 9)); this.look.x += (this.goal.x - this.look.x) * e; this.look.y += (this.goal.y - this.look.y) * e;
    this.shake = Math.max(0, this.shake - dt * 0.8);
    const tx = this.zoom / this.lh, sp = Math.sin(PITCH), snap = v => Math.round(v / tx) * tx;
    const lx = snap(this.look.x + (Math.random() - 0.5) * this.shake), lz = snap((this.look.y + (Math.random() - 0.5) * this.shake) * sp) / sp;
    const C = this.cam, hh = this.zoom / 2, hw = hh * this.lw / this.lh; C.left = -hw; C.right = hw; C.top = hh; C.bottom = -hh; C.updateProjectionMatrix();
    C.position.set(lx, sp * 60, lz + Math.cos(PITCH) * 60); C.lookAt(lx, 0, lz);
    const az = lerp(-0.9, 0.9, ph), reach = Math.max(hw, hh * 1.4) + 5, S = this.sun.shadow.camera, st = reach * 2 / 2048;
    if (S.right !== reach) { S.left = S.bottom = -reach; S.right = S.top = reach; S.near = 1; S.far = 110; S.updateProjectionMatrix(); }
    this.sun.target.position.set(Math.round(lx / st) * st, 0, Math.round(lz / st) * st);
    this.sun.position.set(this.sun.target.position.x + Math.sin(az) * 30, 38, this.sun.target.position.z + 16);

    if (sim.wearRev !== this.wearRev) { // cobbles are full scale; worn earth stops just short of it
      this.wearRev = sim.wearRev; const w = sim.wear, P = sim.paved, px = this.wearPx, R = WEAR.res, WR = W * R;
      for (let i = 0; i < px.length; i++) px[i] = P[(((i / WR) | 0) / R | 0) * W + ((i % WR) / R | 0)] ? 255 : Math.min(246, w[i] * 255);
      this.wearTex.needsUpdate = true;
    }
    const lamps = this.flashes.map(f => ({ ...f, power: f.power * (1 - f.age / f.life) }));
    // Buildings
    for (const S of sim.sides) drawMine(p, S.mine, S.s, t);
    for (const b of sim.buildings) {
      drawBuilding(p, b, t, night);
      const bx = b.x + b.w / 2, bz = b.y + b.h / 2, f = b.hp / b.max;
      if (b.done && f < 0.55 && Math.random() < dt * 14 * (1 - f)) { const o = { x: bx + (Math.random() - 0.5) * b.w * 0.7, y: 1 + Math.random(), z: bz + 0.3 }; this.bit({ ...o, vy: 1.4, life: 0.6, c: '#ff8a2a', k: 'glow', size: 0.2 }); this.bit({ ...o, vy: 1.1, life: 1.6, c: '#3a3646', size: 0.3 }); }
      if (b.done && b.type === 'farm' && Math.random() < dt * 1.2) this.bit({ x: bx + 0.5, y: 1.9, z: bz - 0.5, vy: 0.7, vx: 0.25, life: 1.8, c: '#a5a5b1', size: 0.16 });
      if (b.done && b.type === 'tavern' && Math.random() < dt * 2.2) this.bit({ x: bx - 0.1, y: 2.2, z: bz - 0.5, vy: 0.75, vx: 0.2, life: 1.9, c: '#b3aeb8', size: 0.17 });
      if (b.done && b.type === 'tavern' && night > 0.3) lamps.push({ x: bx - 0.3, y: 1, z: bz + 1.2, c: '#ffb860', power: 2 + night * 7 });
      if (b.done && f < 0.999) this.bar(bx, b.type === 'keep' ? 4.6 : b.type === 'tower' ? 3.5 : 2.6, bz, b.w * 0.8, f, b.s);
      if (b.type === 'keep' && this.cue && b.s === this.me) p.at(bx, 5.5 + Math.sin(t * 3) * 0.12, bz, t * 1.5).glow(0, 0, 0, 0.34, 0.34, 0.34, '#fcc84a'); // research is affordable
      if (b.type === 'keep') lamps.push({ x: bx, y: 2.2, z: bz + 2.4, c: b.s ? '#ff5a24' : '#ffc060', power: 5 + night * 22 });
    }
    // Straw archery butts at the end of each parade ground, facing the town.
    for (const S of sim.sides) for (const b of sim.butts(S.s)) p.at(b.x, 0, b.y, S.s ? 0.9 : -0.9).box(0, 0.4, -0.12, 0.09, 0.8, 0.09, '#6b432a', 0.25).put('drum', 0, 0.72, 0, 0.72, 0.14, 0.72, '#d8c08a', Math.PI / 2).put('drum', 0, 0.72, 0.05, 0.46, 0.08, 0.46, S.s ? '#a33326' : '#2f5fa8', Math.PI / 2).put('drum', 0, 0.72, 0.08, 0.18, 0.06, 0.18, '#f6f1e2', Math.PI / 2);
    // Neutral camp remnants persist after the defenders are defeated.
    for(const c of sim.camps){p.at(c.x,0,c.y).box(0,.10,0,.72,.18,.72,'#514138').box(.65,.33,-.5,.76,.64,.65,'#69503a').put('pyr',.65,.86,-.5,.94,.48,.82,'#815740');if(!c.cleared)p.glow(0,.28,0,.23,.36,.23,'#ffad46');}
    // Farm animals
    for (const a of sim.animals) {
      const x = lerp(a.px, a.x, alpha), z = lerp(a.py, a.y, alpha); let turn = a.dir - (a.face ??= a.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.face += turn * Math.min(1, dt * 8);
      drawAnimal(p, a, x, 0, z, a.face, t);
    }
    // Units
    for (const u of sim.units) {
      const x = lerp(u.px, u.x, alpha), z = lerp(u.py, u.y, alpha), i = idx(Math.max(0, Math.min(W - 1, x | 0)), Math.max(0, Math.min(H - 1, z | 0)));
      let turn = u.dir - (u.face ??= u.dir); turn = Math.atan2(Math.sin(turn), Math.cos(turn)); u.face += turn * Math.min(1, dt * 12);
      const y = sim.map.bridge[i] ? 0.14 : 0; drawUnit(p, u, x, y, z, u.face, t);
      if (u.hp < u.max * 0.995 || ['champion','ranger','archmage'].includes(u.type)) this.bar(x, y + (['champion','ranger','archmage'].includes(u.type) ? 2.5 : u.type === 'heavy' ? 2.2 : 1.65), z, u.type === 'champion' ? 1.4 : 0.8, u.hp / u.max, u.s);
      if (u.level) for (let k = 0; k < u.level; k++) p.at(x, y + 2.82, z, 0, 1, -PITCH).put('flat', (k - (u.level - 1) / 2) * 0.2, 0, 0, 0.14, 0.14, 0.02, '#0b0a12').put('flat', (k - (u.level - 1) / 2) * 0.2, 0, 0.03, 0.09, 0.09, 0.02, '#fcc84a'); // one pip per hero level
      if (['champion','ranger','archmage'].includes(u.type)) lamps.push({ x, y: 2.6, z: z + 1, c: u.s ? '#ff5a24' : '#fff0b0', power: 3 + night * 6 });
    }
    // Projectiles
    for (const s of sim.shots) {
      const age = s.age + alpha * RULES.tick; if (age < 0) continue;
      const k = Math.min(1, age / s.life), x = lerp(s.x0, s.tx, k), z = lerp(s.y0, s.ty, k), arc = s.kind === 'meteor' ? 0 : s.kind === 'fireball' ? 1.4 : 0.7, y = lerp(s.h0, s.kind === 'meteor' ? 0 : 0.7, k) + Math.sin(k * Math.PI) * arc;
      const ry = Math.atan2(s.tx - s.x0, s.ty - s.y0), len = Math.hypot(s.tx - s.x0, s.ty - s.y0) || 1, rx = -Math.atan2(0.7 - s.h0 + Math.cos(k * Math.PI) * Math.PI * arc, len);
      p.at(x, y, z, ry, 1, rx);
      if (s.kind === 'arrow') p.put('flat', 0, 0, 0, 0.06, 0.06, 0.55, '#e6cb95').put('flat', 0, 0, 0.28, 0.1, 0.1, 0.12, '#f6f4ea');
      else if (s.kind === 'spear') p.put('flat', 0, 0, 0, 0.08, 0.08, 0.85, '#ab7e4c').put('flat', 0, 0, 0.45, 0.12, 0.12, 0.18, '#d2d3d8');
      else if (s.kind === 'smite') p.glow(0, 0, 0, 0.16, 0.16, 0.3, '#fff0a0');
      else {
        const b = s.kind === 'meteor' ? 0.7 : 0.3; p.glow(0, 0, 0, b, b, b, '#ff8a2a').glow(0, 0, 0, b * 0.6, b * 1.15, b * 1.15, '#ffd05a'); if (s.kind === 'meteor') p.box(0, 0, 0.1, b * 1.1, b * 0.8, b * 0.8, '#4b2e20');
        if (Math.random() < dt * 50) this.bit({ x, y, z, vy: 0.4, life: 0.4, c: '#ff7a22', k: 'glow', size: b * 0.5 }); lamps.push({ x, y, z, c: '#ff7a30', power: b * 34 });
      }
    }
    for (const f of sim.fires) { if (Math.random() < dt * 26) { const a = Math.random() * 6.28, q = Math.random() * f.r; this.bit({ x: f.x + Math.cos(a) * q, y: 0.1, z: f.y + Math.sin(a) * q, vy: 1.3, life: 0.5, c: Math.random() < 0.4 ? '#ffc23a' : '#ff6a1c', k: 'glow', size: 0.17 }); } lamps.push({ x: f.x, y: 0.6, z: f.y, c: '#ff6a20', power: 5 }); }
    // Particles
    for (const b of this.bits) {
      b.age += dt; b.vy -= b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < 0.05) { b.y = 0.05; b.vy = 0; b.vx *= 0.8; b.vz *= 0.8; }
      const s = b.size * (1 - 0.7 * b.age / b.life); p.at(b.x, b.y, b.z);
      if (b.plus) p.put(b.k, 0, 0, 0, s * 3, s, s, b.c).put(b.k, 0, 0, 0, s, s * 3, s, b.c); else p.put(b.k, 0, 0, 0, s, s, s, b.c);
    }
    this.bits = this.bits.filter(b => b.age < b.life);
    for (const f of this.flashes) f.age += dt; this.flashes = this.flashes.filter(f => f.age < f.life);
    for (const b of Object.values(D)) b.flush();
    lamps.sort((a, b) => b.power - a.power);
    this.lamps.forEach((l, i) => { const s = lamps[i]; l.intensity = s ? s.power : 0; if (s) { l.position.set(s.x, s.y, s.z); l.color.set(s.c); } });
    this.pix.render(this.scene, C);
  }
  bar(x, y, z, w, f, s) {
    f = Math.max(0.02, Math.min(1, f));
    this.pen.at(x, y, z, 0, 1, -PITCH).put('flat', 0, 0, 0, w + 0.1, 0.24, 0.02, '#0b0a12').put('flat', -w * (1 - f) / 2, 0, 0.04, w * f, 0.13, 0.02, s === GOOD ? '#3f82dd' : '#bd3427');
  }
}
export { blightAt };
