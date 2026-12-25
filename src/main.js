import { Sim } from './sim.js';
import { View, blightAt } from './view.js';
import { TECH, TECH_IDS, HOTKEYS, COLUMNS, FACTIONS, RULES, BUILDINGS } from './data.js';
import { W, H, TREE, WATER, idx, distToLane } from './map.js';
import { icon } from './icons.js';
import { play, wake, sound } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const LANE = ['north road', 'middle road', 'south road'];
let sim, me = -1, speed = 1, acc = 0, rate = 1, points = 0, tipId = null, alarmed = -99, over = false;

let view;
try { view = new View($('#view')); } catch (e) { $('#lead').textContent = 'strgl needs WebGL, which this browser has turned off.'; throw e; }

// ---------- match setup ----------
function start(side) {
  const seed = (Math.random() * 1e6) | 0;
  me = side; over = false; acc = 0; points = 0; alarmed = -99;
  sim = new Sim({ seed, human: side, rates: side < 0 ? [1, 1] : [0, 1].map(s => s === side ? 1 : rate) });
  view.me = side; view.load(sim); setFollow(true); setSpeed(1); $('#log').replaceChildren();
  document.documentElement.classList.toggle('evil', side === 1);
  view.aim(side === 1 ? W - 12 : side === 0 ? 12 : W / 2, H / 2, true);
  buildTree(); drawMini(); refresh();
  window.strgl = { sim, view }; // handy in the console
}
function openMenu(text) { $('#title').classList.add('open'); if (text) $('#lead').textContent = text; }

// ---------- upgrade panel ----------
const shown = () => me < 0 ? 0 : me;
function buildTree() {
  const s = shown(), box = $('#tree'); box.replaceChildren();
  for (const c of COLUMNS) { const h = document.createElement('h2'); h.textContent = c[s]; box.append(h); }
  const add = id => {
    const t = TECH[id], b = document.createElement('button'); b.className = 'tech' + (t.cap != null ? ' cap' : ''); b.dataset.id = id; b.setAttribute('aria-label', `${t.name[s]}, ${t.text[s]}`);
    const k = document.createElement('kbd'), e = document.createElement('em'); k.textContent = HOTKEYS[id]; e.textContent = t.cost; b.append(icon(id, s), k, e);
    let touch = false;
    b.onpointerdown = ev => { touch = ev.pointerType === 'touch' && tipId !== id; };
    b.onpointerenter = b.onfocus = () => { if (!touch) tip(id); };
    b.onclick = () => { const first = touch; touch = false; tip(id); if (!first) choose(id); }; // on touch: tap to read, tap again to buy
    box.append(b);
  };
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) add(TECH_IDS.find(i => TECH[i].row === row && TECH[i].col === col));
  add('c1'); add('c2');
  $('#foename').textContent = me < 0 ? 'Evil has learned' : 'Enemy has learned'; tip(null);
}
function tip(id) {
  tipId = id; const box = $('#tip'), s = shown(); box.replaceChildren();
  if (!id) { box.textContent = me < 0 ? 'Watching. Both towns choose their own upgrades.' : 'Your town builds and fights on its own. Spend points here to shape its army.'; return; }
  const t = TECH[id], b = document.createElement('b'), u = document.createElement('u'), st = sim.techState(s, id);
  b.textContent = t.name[s];
  u.textContent = st === 'owned' ? 'Learned' : st === 'locked' ? `Needs ${t.req.map(r => TECH[r].name[s]).join(t.any ? ' or ' : ' and ')}` : `Costs ${t.cost} point${t.cost > 1 ? 's' : ''}`;
  box.append(b, t.text[s], u);
}
function choose(id) {
  if (me < 0 || over || $('#title').classList.contains('open')) return;
  if (sim.buyTech(me, id)) { tip(id); refresh(); } else if (sim.techState(me, id) !== 'owned') play('no');
}

// ---------- HUD ----------
const setText = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
let foeKey = '';
function refresh() {
  const s = shown(), S = sim.sides[s], F = sim.sides[1 - s];
  setText($('#gold'), S.gold | 0); setText($('#wood'), S.wood | 0); setText($('#food'), `${S.food}/${S.cap}`);
  setText($('#insight'), Math.floor(S.insight + 1e-6)); $('#next i').style.width = (S.insight % 1) * 100 + '%';
  for (const b of $$('.tech')) { const st = sim.techState(s, b.dataset.id); if (b.dataset.st !== st) { b.classList.remove('owned', 'ready', 'saving', 'locked'); b.classList.add(st === 'ready' && me < 0 ? 'saving' : st); b.dataset.st = st; if (tipId === b.dataset.id) tip(tipId); } }
  const key = [...F.tech].join(); if (key !== foeKey || !key) { foeKey = key; $('#foetech').replaceChildren(...[...F.tech].map(id => { const c = icon(id, 1 - s); c.title = `${TECH[id].name[1 - s]}: ${TECH[id].text[1 - s]}`; return c; })); }
  for (const k of sim.sides) $('#hp' + k.s).style.width = Math.max(0, k.keep.hp / k.keep.max) * 100 + '%';
  const left = Math.max(0, Math.ceil(sim.waveAt - sim.time)); setText($('#wave'), `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}`);
  if (me >= 0 && Math.floor(S.insight) > points && !over) play('point'); points = Math.floor(S.insight);
}
function log(text, cls) {
  const li = document.createElement('li'); li.textContent = text; li.className = cls; $('#log').append(li); while ($('#log').children.length > 4) $('#log').firstChild.remove(); setTimeout(() => li.remove(), 7000);
}
const mini = $('#mini').getContext('2d');
let miniBase, miniVer = -1;
function drawMini() {
  if (miniVer !== sim.version || !miniBase || miniBase.sim !== sim) {
    miniVer = sim.version; miniBase = mini.createImageData(W, H); miniBase.sim = sim;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = sim.map.cells[idx(x, y)], e = blightAt(x + 0.5, y + 0.5) > 0.5, r = distToLane(x + 0.5, y + 0.5) < 1;
      miniBase.data.set([...(c === WATER ? [42, 91, 180] : c === TREE ? (e ? [58, 32, 40] : [28, 66, 36]) : r ? (e ? [122, 81, 70] : [163, 124, 78]) : e ? [84, 66, 63] : [79, 135, 58]), 255], (y * W + x) * 4);
    }
  }
  mini.putImageData(miniBase, 0, 0);
  for (const b of sim.buildings) { mini.fillStyle = b.s ? '#e2553a' : '#6cb0f2'; mini.fillRect(b.x, b.y, b.w, b.h); }
  for (const u of sim.units) { mini.fillStyle = u.type === 'worker' ? '#d2d3d8' : u.s ? '#ff3b20' : '#2f8cff'; mini.fillRect(u.x | 0, u.y | 0, 1, 1); }
  const w = view.zoom * view.lw / view.lh, h = view.zoom / Math.sin(0.92); mini.strokeStyle = '#f6f4ea'; mini.lineWidth = 1; mini.strokeRect(Math.round(view.look.x - w / 2) + 0.5, Math.round(view.look.y - h / 2) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
}

// ---------- events from the simulation ----------
const SOUND = { hit: 'hit', chop: null, shoot: 'shoot', boom: 'boom', slam: 'boom', heal: 'heal', razed: 'razed', built: 'built', wave: 'wave', grace: 'heal', rise: 'heal' };
function drain() {
  for (const e of sim.events) {
    view.onEvent(e);
    const near = e.x == null || Math.abs(e.x - view.look.x) < view.zoom && Math.abs(e.y - view.look.y) < view.zoom;
    if (SOUND[e.type] && near) play(SOUND[e.type]);
    const n = e.s != null && FACTIONS[e.s].name, cls = e.s ? 'e' : 'g';
    if (e.type === 'wave') log(`${n} sends ${e.n} down the ${LANE[e.lane]}`, cls);
    if (e.type === 'tech') { log(`${n} learned ${TECH[e.id].name[e.s]}`, e.s === me ? 'u' : cls); if (e.s === me) play('tech'); }
    if (e.type === 'razed' && e.building !== 'keep') log(`${n} lost a ${FACTIONS[e.s].buildings[e.building]}`, cls);
    if (e.type === 'alarm' && e.s === me && sim.time - alarmed > 20 && (alarmed = sim.time)) log('Your town is under attack', 'u');
    if (e.type === 'win') finish(e);
  }
  sim.events.length = 0;
}
function finish(e) {
  over = true; setFollow(false); view.aim(e.x, e.y);
  const t = `${sim.time / 60 | 0}m ${sim.time % 60 | 0}s`;
  play(me < 0 || e.s === me ? 'win' : 'lose');
  const g = sim; setTimeout(() => { if (sim === g) openMenu(me < 0 ? `${FACTIONS[e.s].name} won in ${t}. Pick a side.` : e.s === me ? `Victory in ${t}. Again?` : `Your keep fell after ${t}. Try again?`); }, 3500);
}

// ---------- input ----------
function setSpeed(v) { speed = v; $$('[data-speed]').forEach(b => b.classList.toggle('on', +b.dataset.speed === v)); }
function setFollow(v) { view.auto = v; view.nextCut = 0; $('#follow').classList.toggle('on', v); }
const PIX = [3, 4, 2, 0];
const nextPixel = () => { view.setPixel(PIX[(PIX.indexOf(view.pixel) + 1) % 4]); $('#pixel').textContent = view.pixel ? `Pixels ${view.pixel}` : 'Raw 3D'; };
$$('[data-speed]').forEach(b => b.onclick = () => setSpeed(+b.dataset.speed));
$('#follow').onclick = () => setFollow(!view.auto);
$('#pixel').onclick = nextPixel;
$('#mute').onclick = () => { sound.on = !sound.on; $('#mute').classList.toggle('on', sound.on); };
$('#mute').classList.add('on');
$('#menu').onclick = () => openMenu('The towns run themselves. You choose what they learn.');
const pickDiff = b => { rate = +b.dataset.rate; $$('#diff button').forEach(x => x.setAttribute('aria-checked', x === b)); };
$$('#diff button').forEach(b => b.onclick = () => pickDiff(b)); pickDiff($('#diff [data-rate="1"]'));
const begin = side => { wake(); $('#title').classList.remove('open'); start(side); };
$$('#sides button').forEach(b => b.onclick = () => begin(+b.dataset.side)); $('#watch').onclick = () => begin(-1);

const cv = $('#view'), fingers = new Map(); let pinch = 0;
cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); cv.classList.add('drag'); pinch = 0; };
cv.onpointermove = e => {
  const f = fingers.get(e.pointerId); if (!f) return;
  const dx = e.clientX - f[0], dy = e.clientY - f[1]; f[0] = e.clientX; f[1] = e.clientY;
  if (view.auto && Math.abs(dx) + Math.abs(dy) > 0) setFollow(false);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) view.setZoom(view.zoom * pinch / d); pinch = d; }
  view.dragBy(dx / fingers.size, dy / fingers.size);
};
cv.onpointerup = cv.onpointercancel = e => { fingers.delete(e.pointerId); pinch = 0; if (!fingers.size) cv.classList.remove('drag'); };
cv.addEventListener('wheel', e => { e.preventDefault(); view.setZoom(view.zoom * Math.exp(Math.sign(e.deltaY) * Math.min(0.15, Math.abs(e.deltaY) * 0.004))); }, { passive: false });
const jump = e => { const r = e.target.getBoundingClientRect(); setFollow(false); view.aim((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); };
$('#mini').onpointerdown = e => { e.target.setPointerCapture(e.pointerId); jump(e); }; $('#mini').onpointermove = e => { if (e.buttons) jump(e); };

const keys = new Set(), byKey = Object.fromEntries(Object.entries(HOTKEYS).map(([id, k]) => [k, id]));
let lastSpeed = 1;
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || $('#title').classList.contains('open')) return;
  if (e.key.startsWith('Arrow')) { keys.add(e.key); setFollow(false); e.preventDefault(); return; }
  if (e.repeat) return;
  const k = e.key.toUpperCase();
  if (byKey[k]) choose(byKey[k]);
  else if (k === 'P') nextPixel();
  else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (speed) { lastSpeed = speed; setSpeed(0); } else setSpeed(lastSpeed); }
});
addEventListener('keyup', e => keys.delete(e.key)); addEventListener('blur', () => keys.clear());

// ---------- loop ----------
const fit = () => { const r = $('#field').getBoundingClientRect(); view.resize(r.width, r.height); };
new ResizeObserver(fit).observe($('#field')); fit();
let then = performance.now(), hud = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - then) / 1000); then = now;
  const k = dt * view.zoom * 0.9; if (keys.size) view.pan((keys.has('ArrowRight') - keys.has('ArrowLeft')) * k, (keys.has('ArrowDown') - keys.has('ArrowUp')) * k);
  acc += dt * speed;
  while (acc >= RULES.tick) { sim.step(); acc -= RULES.tick; }
  drain();
  view.render(acc / RULES.tick, dt * (speed ? 1 : 0));
  if ((hud += dt) > 0.12) { hud = 0; refresh(); drawMini(); }
  requestAnimationFrame(frame);
}
start(-1); $('#title').classList.add('open');
for (let i = 0; i < 1500; i++) { sim.step(); sim.events.length = 0; } // the menu opens on a town already at work
view.plant();
requestAnimationFrame(frame);
