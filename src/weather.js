// Cosmetic weather: a small seeded state machine, plus the shaders that draw it in view.js. Pure logic and text,
// with no imports, no DOM and no three.js, so the tests can run it in node. It never touches the simulation, the map
// or their dice: its only input is a dice of its own, rng(map.seed + WEATHER_SEED), so a match plays out the same
// whether the weather is on or off. The state machine always runs, so switching it off and on never changes the
// sequence; fx carries what is drawn, faded to calm over FADE seconds when it is switched off.
//
// Provenance: designed by Antigravity (ahu weather-build iteration-001), first drafted by GLM up to the GROUND_*
// shaders, then reviewed, corrected (rain wind direction, world-locked rain wrap, snapped rain quads, enable fade)
// and wired into view.js by Claude Opus.
export const WEATHER_SEED = 901; // away from makeGround's +5, plant's +77 and every other offset in the game
export const CALM_GRACE = 25, FLASH_DELAY = 2.5, FLASH_GAP = [22, 45], FLASH_LEN = 1.05, FADE = 2;
// Instance pools, kept sparse: rain streaks and splash slots, for desktop and for small or chunky-pixel screens.
export const CAPS = { rain: [200, 100], splash: [40, 20] };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// What each state asks for. rain is a 0..1 target, wind a 0..1 strength range, cloudDim the share of daylight kept.
// Only a storm has lightning; it is also the rarest state and never follows itself.
export const STATES = {
  clear: { rain: 0, wind: [0.08, 0.25], cloudDim: 1, dur: [75, 130], weight: 0.36 },
  breezy: { rain: 0, wind: [0.35, 0.68], cloudDim: 0.96, dur: [55, 100], weight: 0.24 },
  overcast: { rain: 0, wind: [0.22, 0.5], cloudDim: 0.84, dur: [45, 85], weight: 0.16 },
  rain: { rain: 0.6, wind: [0.4, 0.75], cloudDim: 0.78, dur: [50, 95], weight: 0.16 },
  storm: { rain: 1, wind: [0.7, 1], cloudDim: 0.7, dur: [35, 65], weight: 0.08 },
};
const DIM_SPAN = 1 - STATES.storm.cloudDim; // how far the dimmest storm is from clear, for the gentler night dimming

// One lightning pulse: a smooth rise, a rounded crest and a long fade, a single hump with no second flicker.
export function flashPulse(age) {
  if (!(age >= 0) || age >= FLASH_LEN) return 0;
  if (age < 0.22) { const u = age / 0.22; return u * u * (3 - 2 * u); }
  if (age < 0.33) return 1 - 0.08 * (0.5 - 0.5 * Math.cos((age - 0.22) / 0.11 * Math.PI));
  return 0.92 * Math.pow(1 - (age - 0.33) / 0.72, 2.4);
}

export class Weather {
  // rand: the weather's own dice, e.g. rng(map.seed + WEATHER_SEED).
  constructor(rand) {
    this.rand = rand;
    this.time = 0; this.rain = 0; this.windBase = 0; this.cloudDim = 1; this.gust = 0; this.windSpeed = 0; this.windFlow = 0; this.windX = 0; this.windZ = 0;
    this.wetness = 0; this.riverSwell = 0; this.wavePhase = 0; this.rainClock = 0; this.splashClock = 0; this.driftX = 0; this.driftZ = 0;
    this.flash = 0; this.flashAt = -1; this.flashCount = 0; this.justFlashed = false; this.nextFlashAt = Infinity; this.mix = 1;
    this.fx = { rain: 0, dim: 1, windX: 0, windZ: 0, wind: 0, flow: 0, wet: 0, swell: 0, flash: 0 }; // what view.js draws
    this.seedPhase = rand() * 1000;
    this.p0 = rand() * 6.283; this.p1 = rand() * 6.283; this.p2 = rand() * 6.283;
    this.heading0 = (rand() < 0.5 ? 0.25 : 0.75) * Math.PI + (rand() - 0.5) * 0.6; // near a screen diagonal, where slant reads best
    this.head = 0; this.enter(rand() < 0.65 ? 'clear' : 'breezy', true); // every match opens in calm weather
  }
  // Advances by a clamped dt, so a stalled tab resumes without skipping states or firing twice. Returns itself.
  step(dt, o = {}) {
    dt = clamp(dt || 0, 0, 0.1);
    const calm = !!o.reducedMotion;
    this.mix = clamp(this.mix + (o.enabled === false ? -dt : dt) / FADE, 0, 1);
    this.time += dt; this.justFlashed = false;
    if (this.time >= this.until) this.enter(this.pick());
    const k = smooth(0, 1, (this.time - this.since) / this.blendDur);
    this.rain = lerp(this.from.rain, this.to.rain, k); this.windBase = lerp(this.from.wind, this.to.wind, k); this.cloudDim = lerp(this.from.dim, this.to.dim, k);
    this.gust = 0.5 + 0.35 * Math.sin(this.time * 0.43 + this.p0) + 0.15 * Math.sin(this.time * 1.17 + this.p1);
    const strength = clamp(this.windBase * (0.55 + 0.9 * this.gust), 0, 1), slow = clamp(this.windBase * 0.6, 0, 1);
    const heading = this.heading0 + lerp(this.from.head, this.to.head, k) + 0.4 * Math.sin(this.time * 0.07 + this.p2), hx = Math.sin(heading), hz = Math.cos(heading);
    const blow = calm ? slow * 0.35 : strength, drift = calm ? slow * 0.25 : strength; // calm motion: a third of the slant, a quarter of the drift, no gusts
    this.windSpeed = strength; this.windFlow = calm ? 0 : strength; this.windX = hx * blow; this.windZ = hz * blow;
    this.driftX += hx * drift * dt * 3.8; this.driftZ += hz * drift * dt * 3.8;
    const dry = this.rain < 0.02;
    this.wetness = clamp(this.wetness + this.rain * dt / 28 - (dry ? dt / 95 : 0), 0, 1);
    this.riverSwell = clamp(this.riverSwell + this.rain * dt / 45 - (dry ? dt / 120 : 0), 0, 1);
    this.rainClock += dt * (calm ? 0.45 : 1);
    this.splashClock += dt * (calm ? 0.4 : 1) * (0.6 + 0.8 * this.rain);
    if (this.state === 'storm' && this.time >= this.nextFlashAt) this.fire();
    this.flash = o.reducedFlashes || calm || this.flashAt < 0 ? 0 : flashPulse(this.time - this.flashAt);
    const m = this.mix, fx = this.fx; // weather off: every drawn value eases to the old calm look
    fx.rain = this.rain * m; fx.dim = lerp(1, this.cloudDim, m); fx.windX = this.windX * m; fx.windZ = this.windZ * m; fx.wind = this.windSpeed * m;
    fx.flow = this.windFlow * m; fx.wet = this.wetness * m; fx.swell = this.riverSwell * m; fx.flash = this.flash * m;
    this.wavePhase += dt * (1 + fx.flow * 0.85); // only ever forward: a change in the wind speeds the waves, never reverses them
    return this;
  }
  fire() {
    this.flashAt = this.time; this.flashCount++; this.justFlashed = true;
    this.nextFlashAt = this.time + FLASH_GAP[0] + this.rand() * (FLASH_GAP[1] - FLASH_GAP[0]);
  }
  enter(name, first) {
    const S = STATES[name], r = this.rand;
    this.from = first ? { rain: 0, wind: 0, dim: 1, head: 0 } : { rain: this.rain, wind: this.windBase, dim: this.cloudDim, head: this.head };
    this.head = (r() - 0.5) * 0.8;
    this.to = { rain: S.rain, wind: S.wind[0] + r() * (S.wind[1] - S.wind[0]), dim: S.cloudDim, head: this.head };
    this.state = name; this.since = this.time; this.until = this.time + S.dur[0] + r() * (S.dur[1] - S.dur[0]); this.blendDur = 14 + r() * 10;
    if (name === 'storm') this.nextFlashAt = this.time + FLASH_DELAY + r() * 5; // never right on entering, and at most three a minute
  }
  pick() {
    const after = this.state === 'storm'; let x = this.rand() * (after ? 0.92 : 1);
    for (const [name, S] of Object.entries(STATES)) { if (name === 'storm' && after) continue; if ((x -= S.weight) < 0) return name; } // no storm follows a storm
    return 'clear';
  }
  // Every value another run must match exactly.
  sig() {
    return [this.mix, this.time, this.state, this.until, this.rain, this.windBase, this.cloudDim, this.gust, this.windX, this.windZ, this.wetness, this.riverSwell, this.wavePhase, this.rainClock, this.splashClock, this.driftX, this.driftZ, this.flash, this.flashAt, this.flashCount, this.nextFlashAt].join(',');
  }
}

// Light multipliers for a cloudy or flashing sky, written into out so render() allocates nothing. Clouds dim the sun
// fully by day but only half as much by night, so a night storm stays readable; lightning adds a capped lift.
export function lightFactors(fx, day, out = {}) {
  const cloud = 1 - fx.dim;
  out.sun = 1 - cloud * lerp(0.5, 1, day); out.hemi = 1 - cloud * lerp(0.35, 0.55, day); out.cool = clamp(cloud / DIM_SPAN, 0, 1) * 0.35;
  out.flashSun = fx.flash * lerp(0.28, 0.48, day); out.flashHemi = fx.flash * lerp(0.22, 0.35, day); out.flashTint = fx.flash * 0.45;
  return out;
}
// How many rain streaks to draw from a pool of cap: none when dry, the whole (sparse) pool in a full storm.
export const rainCount = (cap, rain) => Math.round(cap * smooth(0.01, 1, rain));
// The river's course as a 1-row texture for the splash shader: riverX sampled at n texel centres over [z0, z0 + span],
// stored as 16 bits in red and green between min and min + range.
export function riverTable(riverX, z0, span, n = 64) {
  const xs = Array.from({ length: n }, (_, i) => riverX(z0 + (i + 0.5) / n * span)), min = Math.min(...xs), range = Math.max(...xs) - min || 1, data = new Uint8Array(n * 4);
  xs.forEach((x, i) => { const v = Math.round((x - min) / range * 65535); data.set([v >> 8, v & 255, 0, 255], i * 4); });
  return { data, min, range, n };
}

// ---------- shaders (GLSL ES 3 through three's usual defines; everything is drawn in linear space before the pixelizer) ----------
// Rain: one static instanced quad. Each streak is placed from its slot and the clocks, wrapped around the camera, and
// drawn as a crisp one-pixel slanted dash: both ends are snapped to logical pixels and the fragment keeps the one pixel
// column of each row that the dash passes through, so there is nothing sub-pixel to shimmer.
export const RAIN_VERT = `
attribute vec4 aSeed; attribute float aMisc;
uniform vec2 uLook, uBox, uDrift, uWind, uRes; uniform float uClock, uLen, uCot;
varying vec4 vEnds;
float wrap(float v, float b) { return mod(v + b * 0.5, b) - b * 0.5; }
void main() {
  float H = 14.0, y = H - mod(aSeed.y * H + uClock * (9.0 + 6.0 * aSeed.w), H), lean = y * uCot;
  // World-locked: each streak lives at its seeded spot plus the wind's drift, wrapped into a box round the camera. A drop
  // y high is drawn y * cot(pitch) further up the screen, so its box is pushed that far toward the camera.
  vec2 base = vec2(aSeed.x * uBox.x, aSeed.z * uBox.y) + uDrift;
  vec3 head = vec3(uLook.x + wrap(base.x - uLook.x, uBox.x), y, uLook.y + lean + wrap(base.y - uLook.y - lean, uBox.y));
  vec3 tail = head + vec3(-uWind.x * 0.35, 1.0, -uWind.y * 0.35) * (uLen * (0.6 + 0.8 * aMisc)); // trails upwind, as it falls downwind
  vec4 hc = projectionMatrix * viewMatrix * vec4(head, 1.0), tc = projectionMatrix * viewMatrix * vec4(tail, 1.0); // orthographic: w is 1
  vec2 hr = 0.5 * uRes, hs = (floor(hc.xy * hr) + 0.5) / hr, ts = (floor(tc.xy * hr) + 0.5) / hr;
  vec2 xy = vec2(mix(hs.x, ts.x, position.y) + position.x * 4.0 / uRes.x, mix(hs.y - 1.0 / uRes.y, ts.y + 1.0 / uRes.y, position.y));
  gl_Position = vec4(xy, mix(hc.z, tc.z, position.y), 1.0); vEnds = vec4(hs, ts);
}`;
export const RAIN_FRAG = `
uniform vec2 uRes; uniform vec3 uColDay, uColNight; uniform float uNight, uAlpha;
varying vec4 vEnds;
void main() {
  vec2 hp = (vEnds.xy * 0.5 + 0.5) * uRes, tp = (vEnds.zw * 0.5 + 0.5) * uRes;
  float dy = tp.y - hp.y;
  if (dy < 0.5) discard;
  float k = (floor(gl_FragCoord.y) + 0.5 - hp.y) / dy;
  if (k < 0.0 || k > 1.0) discard;
  float x = hp.x + k * (tp.x - hp.x);
  if (abs(gl_FragCoord.x - (floor(x) + 0.5)) > 0.5) discard;
  gl_FragColor = vec4(mix(uColDay, uColNight, uNight), uAlpha * (1.0 - 0.8 * k));
}`;

// Splashes: one static instanced pool of flat quads. Every half second each slot lands somewhere new around the camera,
// snapped to the water shader's grid, on dry ground or on the river; its course is read from a tiny texture filled from
// the real riverX, so nothing here repeats map.js. A slot with nothing to show collapses to a point.
export const SPLASH_VERT = `
attribute vec4 aSeed;
uniform vec2 uLook, uBox, uRiverX, uRiverZ; uniform float uClock, uSeedPhase, uRain, uSwell, uHalf, uPitch, uTexel;
uniform sampler2D uRiver;
varying vec2 vPx; varying float vK, vWater;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float age = fract(uClock * 2.0 + aSeed.y), cyc = floor(uClock * 2.0 + aSeed.y), n = cyc * 7.31 + aSeed.x * 97.7 + uSeedPhase;
  vec2 c = floor((uLook + (vec2(hash(n), hash(n + 1.37)) - 0.5) * uBox) * 6.0) / 6.0;
  vec4 rv = texelFetch(uRiver, ivec2(int(clamp(floor((c.y - uRiverZ.x) / uRiverZ.y * 64.0), 0.0, 63.0)), 0), 0);
  float d = abs(c.x - (uRiverX.x + (rv.r * 65280.0 + rv.g * 255.0) / 65535.0 * uRiverX.y));
  float water = step(d, uHalf - 0.2), show = step(hash(n + 2.11), uRain * 0.9) * max(water, step(uHalf + 0.55, d));
  vec3 center = vec3(c.x, mix(0.07, -0.28 + uSwell * 0.03, water), c.y); float h = 4.5 * uTexel;
  vec3 pos = center + vec3(position.x * h, 0.0, position.y * h / uPitch);
  gl_Position = projectionMatrix * viewMatrix * vec4(mix(center, pos, show), 1.0);
  vPx = position.xy * 4.5; vK = age; vWater = water;
}`;
export const SPLASH_FRAG = `
uniform vec3 uColGround, uColWater; uniform float uAlpha;
varying vec2 vPx; varying float vK, vWater;
void main() {
  vec2 a = abs(vPx); float r = floor(vK * 2.0 + 1.0); // the splash grows from a 3x3 tick to a 5x5 one
  float ring = step(abs(max(a.x, a.y) - r), 0.75);
  float arms = max(step(abs(a.x - r), 0.75) * step(a.y, 0.75), step(abs(a.y - r), 0.75) * step(a.x, 0.75));
  if (mix(arms, ring, vWater) < 0.5) discard;
  gl_FragColor = vec4(mix(uColGround, uColWater, vWater), uAlpha * (1.0 - vK));
}`;

// The river: the same pixel-snapped waves as before, now advected by a phase the wind speeds up, crossed by a chop
// running along the wind, pocked by quantized rain rings and glinting under lightning. With no wind, rain or flash,
// flow is the old clock and the result is the old water, pixel for pixel.
export const WATER_FRAG = `
varying vec3 p; uniform float flow, rain, flash; uniform vec2 wind; uniform vec3 sun;
void main(){
  vec2 q = floor(p.xz * 6.) / 6., wd = length(wind) > 1e-4 ? normalize(wind) : vec2(.7, .7); float wMag = length(wind);
  float a = sin(q.x * 3. + sin(q.y * 1.6 + flow * .7 + wind.x * .35) * 1.5) + sin(q.y * 3.4 - flow * 1.6 + sin(q.x * 2.) * 1.2) + .22 * wMag * sin(dot(q, wd) * 7.5 - flow * 3.2);
  vec2 cg = q * 1.25, id = floor(cg), fc = fract(cg) - .5;
  float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453), ph = fract(flow * .9 + h);
  float rd = length(fc - (vec2(fract(h * 13.7), fract(h * 29.3)) - .5) * .45);
  float rp = step(.08, rain) * step(h, rain * .85) * step(abs(rd - ph * .42), .055) * (1. - ph);
  float crest = step(mix(1.72, 1.58, clamp(wMag + rain * .4, 0., 1.)), a);
  vec3 base = mix(vec3(.018,.075,.25), vec3(.035,.16,.42), smoothstep(-1.2, 1., a));
  vec3 c = mix(base, vec3(.3,.58,.85), clamp(crest + rp * .75, 0., 1.));
  c += vec3(.45, .62, .9) * flash * (.16 + .35 * crest);
  gl_FragColor = vec4(c * sun, 1.); }`;

// The ground, patched into its Lambert material: wet ground darkens, flat ground away from the lanes mirrors the sky in
// its puddles, rain rings open in them and lightning glints across them. aShore is filled by view.js from makeGround.
export const GROUND_VERT_DECL = 'attribute float aShore; varying float vShore; varying vec3 vWPos;\n';
export const GROUND_VERT_MAIN = 'vShore = aShore; vWPos = position;\n';
export const GROUND_FRAG_DECL = 'uniform float uWet, uRain, uLightning, uTime; varying float vShore; varying vec3 vWPos;\n';
export const GROUND_FRAG_MAIN = `
  // Rare, independently jittered depressions: each potential spot has its own centre, scale,
  // rotational orientation and ragged rim. No periodic sine lattice of equally sized pools.
  vec2 pw = vWPos.xz / 3.6;
  vec2 pi = floor(pw), pf = fract(pw);
  float pa = fract(sin(dot(pi, vec2(127.1,311.7))) * 43758.5453);
  float pb = fract(sin(dot(pi, vec2(269.5,183.3))) * 43758.5453);
  float pc = fract(sin(dot(pi, vec2(419.2,79.7))) * 43758.5453);
  vec2 centre = vec2(.29+.42*pb,.29+.42*pc), offset = pf-centre;
  float turn = pa*6.2831853;
  vec2 ellipse = mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*offset;
  vec2 radius = vec2(.08+.16*pc,.055+.13*pb);
  float rag = .06*sin(ellipse.x*58.+pc*15.)+.065*sin(ellipse.y*44.+pb*13.);
  float basin = length(ellipse/radius)+rag;
  float flatMask = smoothstep(-.04,0.,vWPos.y)*(1.-smoothstep(.07,.42,vWPos.y))*smoothstep(.35,1.2,vShore);
  float pud = step(pa,.22)*(1.-smoothstep(.70,1.07,basin))*flatMask*smoothstep(.30,.85,uWet);
  diffuseColor.rgb *= mix(1.0, 0.84, clamp(uWet * (0.65 + 0.35 * flatMask), 0.0, 1.0));
  float pr = 0.0;
  if (uRain > 0.1 && pud > 0.05) { float h = fract(pb*17.31+pc*2.71); float ph = fract(uTime * 1.2 + h); float d = length(ellipse/radius)*.42; pr = step(h, uRain * 0.6) * step(abs(d - ph * 0.4), 0.06) * (1.0 - ph); }
  vec3 skyCol = vec3(0.22, 0.30, 0.44) + vec3(0.42, 0.54, 0.72) * uLightning;
  diffuseColor.rgb = mix(diffuseColor.rgb, skyCol, pud * (0.18 + 0.22 * uLightning + 0.16 * pr));
`;

// Trees and bridges, patched into the fixed batches' material: anything above trunk height leans with the wind and,
// unless motion is reduced, sways a little. Trunks, bridge decks and rails all stay below the 0.75 threshold.
export const SWAY_DECL = 'uniform vec2 uSway; uniform float uSwayT;\n';
export const SWAY_MAIN = 'mvPosition.xz += uSway * smoothstep(0.75, 2.4, mvPosition.y) * (0.7 + 0.3 * sin(uSwayT + mvPosition.x * 0.7 + mvPosition.z * 0.5));\n';
