// The pixelizer. The 3D scene renders into a tiny target; this pass adds
// 1px outlines, bloom and a fixed VGA-style palette, then scales up unfiltered.
import * as THREE from '../vendor/three.module.js';

export const PALETTE = [
  '0b0a12', '17141f', '252231', '3a3646', '565365', '7c7a8a', 'a5a5b1', 'd2d3d8', 'f6f4ea',
  '0c1a16', '12281c', '1a3a22', '27502a', '386b30', '4f873a', '6fa548', '99c25d', 'c6db83',
  '1c1210', '311e18', '4b2e20', '6a432b', '8a5d38', 'ab7e4c', 'cba56b', 'e6cb95',
  '3a1016', '611619', '8f2320', 'bd3427', 'e2553a', 'f58a4c',
  // Warm skin/rose shades keep pigs from being quantised to purple spell colours.
  '9e6263', 'cb8580', 'edaaa7', 'ffd0c3',
  '7a3a10', 'b8621a', 'e59429', 'fcc84a', 'fff0a0',
  '0d1530', '142552', '1c3c80', '2a5bb4', '3f82dd', '6cb0f2', 'aadcf8',
  '0f2b3a', '17495a', '24707c', '3f9c9a',
  '2a1338', '48205a', '71347f', 'a656a4', 'd98fc4',
  '2c2526', '443a38', '625450', '85756c', 'aa9a8a',
];

const vs = `varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const N = PALETTE.length;

const POST = `
precision highp float;
varying vec2 v;
uniform sampler2D tCol, tDep, tBloom; uniform vec2 px; uniform float range, dither, usePal, outline, bloom, vignette;
uniform vec3 pal[${N}], palLab[${N}];
float dep(vec2 o){ return texture2D(tDep, v + o * px).x * range; }
vec3 toLab(vec3 c){ // Oklab
  vec3 l = pow(max(mat3(.4122,.2119,.0883,.5363,.6807,.2817,.0515,.1074,.6300) * c, 0.), vec3(1./3.));
  return mat3(.2105,1.9780,.0259,.7936,-2.4286,.7828,-.0041,.4506,-.8087) * l;
}
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, 0.), vec3(1./2.4)) - .055, step(.0031308, c)); }
float bayer(vec2 p){
  vec2 a = mod(floor(p), 2.), b = mod(floor(p * .5), 2.);
  float lo = a.x * 2. + a.y * 3. - a.x * a.y * 4., hi = b.x * 2. + b.y * 3. - b.x * b.y * 4.;
  return (lo * 4. + hi + .5) / 16. - .5;
}
void main(){
  vec3 c = texture2D(tCol, v).rgb;
  float d = dep(vec2(0.));
  float n = min(min(dep(vec2(1.,0.)), dep(vec2(-1.,0.))), min(dep(vec2(0.,1.)), dep(vec2(0.,-1.))));
  c *= mix(1., .34, outline * smoothstep(.45, .7, d - n));
  c += texture2D(tBloom, v).rgb * bloom;
  c *= 1. - vignette * dot(v - .5, v - .5);
  c = c / (1. + max(max(c.r, max(c.g, c.b)) - 1., 0.) * .8);
  if (usePal > .5) {
    vec3 L = toLab(c);
    L.x += bayer(gl_FragCoord.xy) * dither;
    float bd = 1e9; vec3 best = c;
    for (int i = 0; i < ${N}; i++) { vec3 q = palLab[i] - L; q.yz *= 1.5; float e = dot(q, q); if (e < bd) { bd = e; best = pal[i]; } }
    c = best;
  }
  gl_FragColor = vec4(toSRGB(c), 1.);
}`;

const BLUR = `
precision highp float; varying vec2 v; uniform sampler2D t; uniform vec2 dir; uniform float cut;
void main(){ vec3 s = vec3(0.); float w = 0.;
  for (int i = -4; i <= 4; i++) { float k = exp(-float(i*i) / 7.); vec3 c = texture2D(t, v + dir * float(i)).rgb; s += min(max(c - cut, 0.), vec3(3.)) * k; w += k; }
  gl_FragColor = vec4(s / w, 1.); }`;

const COPY = `precision highp float; varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, v); }`;

export class Pixelizer {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    const o = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.scene3d = new THREE.WebGLRenderTarget(4, 4, { ...o, depthTexture: new THREE.DepthTexture(4, 4) });
    this.b1 = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.b2 = this.b1.clone();
    this.out = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    const lin = PALETTE.map(h => new THREE.Color('#' + h)); // stored linear
    const lab = lin.map(({ r, g, b }) => {
      const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
      return new THREE.Vector3(.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s);
    });
    this.post = mat(POST, {
      tCol: { value: this.scene3d.texture }, tDep: { value: this.scene3d.depthTexture }, tBloom: { value: this.b2.texture }, px: { value: new THREE.Vector2() },
      range: { value: 100 }, dither: { value: 0.045 }, usePal: { value: 1 }, outline: { value: 1 }, bloom: { value: 0.6 }, vignette: { value: 0.35 },
      pal: { value: lin.map(c => new THREE.Vector3(c.r, c.g, c.b)) }, palLab: { value: lab },
    });
    this.blur = mat(BLUR, { t: { value: null }, dir: { value: new THREE.Vector2() }, cut: { value: 0 } });
    this.copy = mat(COPY, { t: { value: this.out.texture } });
  }
  setSize(w, h) {
    this.w = w; this.h = h;
    this.scene3d.setSize(w, h); this.out.setSize(w, h);
    this.b1.setSize(w >> 1, h >> 1); this.b2.setSize(w >> 1, h >> 1);
    this.post.uniforms.px.value.set(1 / w, 1 / h);
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.quad, this.cam); }
  render(scene, camera) {
    const b = this.blur.uniforms;
    this.post.uniforms.range.value = camera.far - camera.near;
    this.r.setRenderTarget(this.scene3d); this.r.render(scene, camera);
    b.t.value = this.scene3d.texture; b.dir.value.set(1 / this.b1.width, 0); b.cut.value = 0.95; this.pass(this.blur, this.b1);
    b.t.value = this.b1.texture; b.dir.value.set(0, 1 / this.b1.height); b.cut.value = 0; this.pass(this.blur, this.b2);
    this.pass(this.post, this.out);
    this.pass(this.copy, null);
  }
}
