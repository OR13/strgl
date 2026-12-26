import { Sim } from './sim.js';
import { View } from './view.js';
import { TECH, HOTKEYS, FACTIONS, RULES, HEROES, UPGRADES } from './data.js';
import { makeRadial } from './radial.js';
import { W, H, REAR, ISLE } from './map.js';
import { mountHud, updateHud, mountPowers, powers } from './hud.js';
import { makeGuide } from './guide.js';
import { menuPages } from './menu.js';
import { play, wake, resetMatchAudio, sound, set, setShuffle, setMenuAudio, tune, watch, stat } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const LANE = ['north road', 'middle road', 'south road'];
const readSpeed=()=>{try{const n=Number(localStorage.getItem('strgl.speed'));return [1,2,4].includes(n)?n:1;}catch{return 1;}};
let sim, me = -1, speed = readSpeed(), lastSpeed = speed, acc = 0, rate = 1, started = false, alarmed = -99, over = false;

let view;
const loadScreen = $('#loading'), loadStatus = $('#load-status'), loadDetail = $('#load-detail');
const loadStages = $$('.load-stages li');
const stageText = [
  ['Loading renderer', 'Preparing the battlefield.'],
  ['Generating valley', 'Carving mountains, rivers and towns.'],
  ['Placing world', 'Building terrain, settlements and wildlife.'],
  ['Ready', 'The valley awaits.']
];
let loading = true;
// Give the browser a real paint between expensive synchronous phases. Two
// animation frames are not a fake timer: the first commits the stage, and the
// next starts work. In the background, there is no visible paint to wait for.
const afterPaint = () => new Promise(done => {
  if (document.hidden) setTimeout(done, 0);
  else requestAnimationFrame(() => requestAnimationFrame(done));
});
async function showStage(n) {
  loadScreen.dataset.stage = String(n);
  [loadStatus.textContent, loadDetail.textContent] = stageText[n];
  for (const [i,el] of loadStages.entries()) {
    el.classList.toggle('done', i < n);
    if (i === n) el.setAttribute('aria-current','step');
    else el.removeAttribute('aria-current');
  }
  await afterPaint();
}
function showLoadError(error, renderer = false) {
  console.error('strgl: loading failed', error);
  loadScreen.dataset.stage = 'error';
  loadStatus.textContent = 'Could not load the valley';
  loadDetail.textContent = renderer ? 'This game needs WebGL. Enable hardware acceleration and reload.' : 'The world could not be prepared. Reload to try again.';
  $('#load-retry').hidden = false;
  $('#load-retry').focus({ preventScroll:true });
}
function endLoading() {
  loading = false;
  loadScreen.hidden = true;
  $('#title').inert = false;
  then = null; acc = 0; // discard both the load time and any paused frame debt
  (menuUp() ? $('#sides button') : $('#menu')).focus({ preventScroll:true });
}
loadScreen.focus({ preventScroll:true });
await showStage(0);
mountHud();
let armed = null;
const cue = $('#power-cue');
function cancelPower() {
  armed = null;
  cue.hidden = true;
  $('#view').classList.remove('targeting');
}
function mayCast(id) {
  if (!started || !speed || over || menuUp() || powers[id]?.side !== me || !sim.castPower) return false;
  const state = sim.powerState?.(me, id);
  return state?.unlocked && state.ready;
}
const drawPowers = mountPowers(id => {
  if (fingers.size || swallowed.size || !mayCast(id)) return;
  if (armed === id) cancelPower();
  else {
    radial.close(); setFollow(false); armed = id;
    cue.textContent = `${powers[id].name} · Tap battlefield · ${powers[id].target}`;
    cue.hidden = false;
    $('#view').classList.add('targeting');
  }
  refresh();
}, side => {
  if(!started||!speed||over||menuUp()||me!==side)return;
  cancelPower();radial.close();
  if(sim.callDuel(side))refresh();
});
function castAt(id, event) {
  if (!mayCast(id)) return;
  const r = cv.getBoundingClientRect();
  view.cam.updateMatrixWorld();
  view.ray.setFromCamera({ x: 2 * (event.clientX - r.left) / r.width - 1, y: 1 - 2 * (event.clientY - r.top) / r.height }, view.cam);
  const {x,z:y}=view.landPointFromRay();
  if (!(x >= 0 && x < W && y >= 0 && y < H && sim.castPower(me, id, x, y))) {
    log(`${powers[id].name} · No valid target. ${powers[id].target}`, 'u');
  }
  refresh();
}
try { view = new View($('#view')); } catch (e) { showLoadError(e, true); throw e; }
// Tapping a building opens its radial menu: that building's own upgrades, bought there and nowhere else. It never pauses.
const radial = makeRadial({ root: $('#radial'), view, sim: () => sim, me: () => me, over: () => over,
  buy: (b, id) => { const ok = sim.buyAt(me, b, id); if (!ok) play('no'); refresh(); return ok; } });
// The Main Menu owns the one real pause: no simulation tick runs while it is up, nor while its Guide is open over it.
const menuNav=menuPages();
const menuUp = () => $('#title').classList.contains('open'), paused = () => loading || started && menuUp();
// A trusted click/tap on a menu control unlocks the soundtrack; loading the page never does.
$('#title').addEventListener('click',e=>{if(e.isTrusted&&!loading&&menuUp())wake();},true);
// The Guide: read-only documentation scrolls (research, recruiting, heroes) opened from the Main Menu, before a match or
// while one is paused. Back returns to the menu, still paused; only Resume restarts the battle. Nothing is bought there.
const guide = makeGuide({ root: $('#guide'), sim: () => sim, me: () => me, live: () => started,
  onBack: () => { $('#title').inert = false; menuNav.show(); $('#guide-open').focus({ preventScroll: true }); } });
function openGuide(s, tab) {
  if (!menuUp()) openMenu('Paused. The towns run themselves; tap a building to choose what it learns.');
  radial.close(); keys.clear(); acc = 0; menuNav.show(); $('#title').inert = true; guide.open(s, tab);
}

// ---------- match setup ----------
const matchTimers = new Set();
function laterInMatch(callback, delay) {
  const timer = setTimeout(() => { matchTimers.delete(timer); callback(); }, delay);
  matchTimers.add(timer);
}
async function start(side, restart = false) {
  cancelPower();
  const fixed = +new URLSearchParams(location.search).get('seed');
  let seed = !restart && fixed > 0 ? fixed | 0 : (Math.random() * 1e6) | 0; // ?seed=N replays one battlefield
  if (restart && seed === sim.map.seed) seed++;
  for (const timer of matchTimers) clearTimeout(timer);
  matchTimers.clear();
  keys.clear(); fingers.clear(); swallowed.clear(); tap = null; moving = false;
  me = side; over = false; acc = 0; alarmed = -99;
  await showStage(1);
  const next = new Sim({ seed, human: side, rates: side < 0 ? [1, 1] : [0, 1].map(s => s === side ? 1 : rate) });
  await showStage(2);
  view.me = side; view.load(next); sim = next; setFollow(restart ? view.auto : true); setSpeed(speed); $('#log').replaceChildren(); // the menu's speed (0 included) carries into every new match
  document.documentElement.classList.toggle('evil', side === 1);
  frameSide(side, true);
  radial.close(); if (guide.isOpen()) guide.close(); refresh();
  if (started) log(side < 0 ? 'Tap any building to see its upgrades' : 'Tap your buildings to upgrade them · Menu pauses', 'u');
  window.strgl = { sim, view }; // handy in the console
  view.render(0, 0); // include first-frame shader compilation before declaring the world ready
  await showStage(3);
}
// Open on the player's own town; on a narrow (portrait) screen slide toward the keep so it is on screen to tap.
function frameSide(side, snap) {
  const k = side >= 0 && sim.sides[side].keep, kx = k && k.x + k.w / 2, reach = Math.max(0, view.zoom * view.lw / view.lh / 2 - 3.2);
  view.aim(k ? Math.max(kx - reach, Math.min(kx + reach, side ? W - REAR - 12 : REAR + 12)) : W / 2, H / 2, snap);
}
// Taking over (or handing back) a side of the battle already on the field: the same Sim instance, clock, seed, towns,
// research, armies and economy rates (fixed when the match began; a switch grants nothing and rebalances nothing).
// Only who decides changes: sim.human stops the AI choosing research, trades and god powers for that side, and hands
// them back to the AI on relinquish. Targeting, gestures, keys and stale frame time are dropped so nothing carries over.
function takeControl(side) {
  if (side === me) return;
  cancelPower(); radial.close(); if (guide.isOpen()) guide.close();
  keys.clear(); fingers.clear(); swallowed.clear(); tap = null; moving = false; acc = 0; cv.classList.remove('drag', 'pick');
  me = side; sim.human = side; view.me = side;
  document.documentElement.classList.toggle('evil', side === 1);
  if (side >= 0) { setFollow(false); frameSide(side, false); } // glide to the town now under your hand; watching keeps the camera
  tune(side >= 0 ? side : view.look.x / W > 0.5 ? 1 : 0, true);
  log(side < 0 ? 'Watching both towns · view only' : `You command ${FACTIONS[side].name} · tap your buildings to upgrade them`, 'u');
  refresh();
}
const live = () => started && !over;
// The menu's buttons say what they will do. Before a battle (or after one ends) a side or Just watch starts a new match;
// while one is under way they take over, switch or hand back a side of that same battle, and only Restart starts anew.
function labelMenu() {
  const on = live();
  $('#resume').hidden = !on || me < 0;
  $('#restart').hidden = !started;
  $('.menu-match').hidden = !started;
  $('#setup-hint').textContent='Choose the opposing town’s difficulty.';
  for (const b of $$('#sides button')) {
    const s = +b.dataset.side, n = FACTIONS[s].name, act = b.querySelector('.act');
    act.hidden = !on; act.textContent = !on ? '' : me === s ? `You control ${n} · Resume` : me < 0 ? `Take control: ${n}` : `Switch to ${n}`;
    b.classList.toggle('current', on && me === s); b.setAttribute('aria-pressed', String(on && me === s));
    b.setAttribute('aria-label', act.textContent || `New match as ${n}`);
  }
  const w = $('#watch'); w.textContent = !on ? 'Just watch' : me < 0 ? 'Resume watching' : 'Just watch';
  w.setAttribute('aria-pressed', String(on && me < 0));
  $('#match-note').hidden = !on;
}
function resume() { setMenuAudio(false); $('#title').classList.remove('open'); $('#field').inert = false; acc = 0; }
// Opening the menu freezes the battle at the tick it has reached (the speed setting itself is left alone, so Resume
// restores exactly what was running, a pause included); leftover frame time is dropped so nothing catches up later.
function openMenu(text) { setMenuAudio(true); cancelPower(); radial.close(); menuNav.show(); acc=0; $('#title').classList.add('open'); labelMenu(); $('#field').inert=true; if(text) $('#lead').textContent=text; }

const host = (s, id) => FACTIONS[s].buildings[TECH[id].at];
// ---------- HUD ----------
const setText = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
function refresh() {
  if (armed && !mayCast(armed)) cancelPower();
  drawPowers(sim, started && speed && !over && !menuUp() ? me : -1, armed);
  updateHud(sim); // health, resource balances and learned upgrades
  const left = Math.max(0, Math.ceil(sim.waveAt - sim.time)), duelCount=sim.duelCountdown?.()||0;
  setText($('#wave'), `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}`);
  const duelButton=$('#duel-countdown');duelButton.hidden=!duelCount;
  if(duelCount){setText($('#duel-count'),duelCount);duelButton.setAttribute('aria-label',`Duel countdown ${duelCount}. Center camera on the duel`);}
  // One exclamation mark per own finished building with an upgrade the town can buy there right now.
  view.cues.clear(); if (me >= 0 && !over) for (const b of sim.buildings) if (sim.canUpgrade(me, b)) view.cues.add(b.id);
  radial.update();
  if (guide.isOpen()) guide.update(); // live figures on the open scroll, read only
}
function log(text, cls) {
  const li = document.createElement('li'); li.textContent = text; li.className = cls; $('#log').append(li); while ($('#log').children.length > 4) $('#log').firstChild.remove(); laterInMatch(() => li.remove(), 7000);
}
// ---------- events from the simulation ----------
const SOUND = { hit: 'hit', chop: null, shoot: 'shoot', boom: 'boom', slam: 'boom', heal: 'heal', razed: 'razed', built: 'built', wave: 'wave', grace: 'heal', rise: 'heal', level: 'heal' };
function drain() {
  for (const e of sim.events) {
    // One bad event must never abort the frame: neutral camps report s = 2, which has no FACTIONS entry.
    try {
      view.onEvent(e);
      const near = e.x == null || Math.abs(e.x - view.look.x) < view.zoom && Math.abs(e.y - view.look.y) < view.zoom;
      if (SOUND[e.type] && near) play(SOUND[e.type]);
      if (e.type === 'perform' && near) play(e.kind === 'beat' ? 'thump' : 'pluck');
      if (e.type === 'sig' && near && !e.land) play(e.s ? 'hex' : 'radiant'); // a hero's signature (the archmage's landing booms)
      const f = e.s != null && FACTIONS[e.s] || null, n = f ? f.name : 'Neutral', cls = e.s === 1 ? 'e' : e.s === 0 ? 'g' : 'u';
      if (e.type === 'wave' && f) log(`${n} sends ${e.n}${e.workers ? ` and ${e.workers} ${f.units.worker.toLowerCase()}${e.workers > 1 ? 's' : ''}` : ''} down the ${LANE[e.lane]}`, cls);
      if (e.type === 'tech' && f) { log(`${n} learned ${TECH[e.id].name[e.s]}`, e.s === me ? 'u' : cls); if (e.s === me) play('tech'); }
      if (e.type === 'upgrade' && f) { const u = UPGRADES[e.id.slice(3)]; if (u) { log(`${n} improves ${u.name[e.s]} · level ${e.level}`, e.s === me ? 'u' : cls); if (e.s === me) play('tech'); } }
      if (e.type === 'razed' && f && e.building !== 'keep') log(`${n} lost a ${f.buildings[e.building]}`, cls);
      if (e.type === 'alarm' && e.s === me && sim.time - alarmed > 20 && (alarmed = sim.time)) log('Your town is under attack', 'u');
      if (e.type === 'spawn' && f && HEROES[e.unit]) log(f.units[e.unit] + ' joins the battle', cls);
      if (e.type === 'heroChallenge') log(n+' challenges a rival hero',cls);
      if (e.type === 'duelOutcome') log(e.retreat?'Both armies withdraw to their towns':'The armies resume their march','u');
      if (e.type === 'foodSpoiled' && f) log(`${n} lost ${Math.floor(e.amount)} food to rot`, cls);
      if (e.type === 'campClear') log('Neutral camp defeated', 'u');
      if (e.type === 'level' && f) log(`${f.units[e.unit]} reaches level ${e.level}`, cls);
      if (e.type === 'built' && f && e.building === 'lodge') log(`${n} raises a ${f.buildings.lodge.toLowerCase()}`, cls);
      if (e.type === 'built' && f && e.building === 'fishery') log(`${n} raises a ${f.buildings.fishery.toLowerCase()} by the river road`, cls);
      if (e.type === 'built' && f && e.building === 'musichall') log(`${n} raises a ${f.buildings.musichall.toLowerCase()}`, cls);
      if (e.type === 'built' && f && e.building === 'tavern') log(`${n} opens a ${f.buildings.tavern.toLowerCase()}`, cls);
      if (e.type === 'meal' && e.first && f) log(`${f.units[e.unit]} sits down at the ${f.buildings.tavern.toLowerCase()}`, cls);
      if (e.type === 'win' && f) finish(e);
    } catch (err) { console.error('strgl: event failed', e, err); }
  }
  sim.events.length = 0;
}
function finish(e) {
  over = true; setFollow(false); view.aim(e.x, e.y); radial.update();
  const t = `${sim.time / 60 | 0}m ${sim.time % 60 | 0}s`;
  tune(-1); play(me < 0 || e.s === me ? 'win' : 'lose');
  laterInMatch(() => openMenu(me < 0 ? `${FACTIONS[e.s].name} won in ${t}. Pick a side.` : e.s === me ? `Victory in ${t}. Again?` : `Your keep fell after ${t}. Try again?`), 3500);
}

// ---------- input ----------
function setSpeed(v) {
  if (![0,1,2,4].includes(v)) return;
  speed=v;
  if(v>0){lastSpeed=v;try{localStorage.setItem('strgl.speed',String(v));}catch{/* private mode */}}
  $$('[data-speed]').forEach(b=>{const active=+b.dataset.speed===v;b.classList.toggle('on',active);b.setAttribute('aria-pressed',String(active));});
}
function setFollow(v) { view.auto = v; view.nextCut = 0; $('#follow').classList.toggle('on', v); }
const PIX = [3, 4, 2, 0];
const nextPixel = () => { view.setPixel(PIX[(PIX.indexOf(view.pixel) + 1) % 4]); $('#pixel').textContent = view.pixel ? `Pixels ${view.pixel}` : 'Raw 3D'; };
$$('[data-speed]').forEach(b => b.onclick = () => setSpeed(+b.dataset.speed));
$('#follow').onclick = () => setFollow(!view.auto);
$('#duel-countdown').onclick=()=>{if(!sim?.duelCountdown())return;setFollow(false);view.aim(ISLE.x,ISLE.y,true);};
$('#pixel').onclick = nextPixel;
// Sound effects and music are separate switches; each says on or off in words and is remembered on this device.
for (const [id, key, label] of [['#mute', 'on', 'Sound'], ['#music', 'music', 'Music']]) {
  const b = $(id), show = () => { b.classList.toggle('on', sound[key]); b.setAttribute('aria-pressed', sound[key]); b.textContent = `${label} ${sound[key] ? 'on' : 'off'}`; };
  b.onclick = () => { set(key, !sound[key]); show(); }; show();
}
const shuffleButton=$('#shuffle');
function showShuffle(){
  shuffleButton.classList.toggle('on',sound.shuffle);
  shuffleButton.setAttribute('aria-pressed',String(sound.shuffle));
  shuffleButton.textContent=sound.shuffle?'Shuffle music':'Faction music';
  shuffleButton.title='Music during battles (the menu always shuffles)';
  const caption=$('#music-caption');if(caption)caption.textContent='The menu always shuffles. Faction scores follow the side you play; Shuffle cycles the original tracks during battles.';
}
shuffleButton.onclick=()=>{setShuffle(!sound.shuffle);showShuffle();};
showShuffle();
// Weather is cosmetic and on by default; lightning flashes can be switched off on their own. Both are remembered here.
const wpref = k => { try { return localStorage.getItem('strgl.' + k) !== '0'; } catch { return true; } };
for (const [id, key, label, on, apply] of [['#weather', 'weather', 'Weather', wpref('weather'), v => { view.weatherOpts.enabled = v; }], ['#flashes', 'flashes', 'Flashes', wpref('flashes'), v => { view.weatherOpts.reducedFlashes = !v; }]]) {
  const b = $(id); let v = on;
  const show = () => { apply(v); b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); b.textContent = `${label} ${v ? 'on' : 'off'}`; };
  b.onclick = () => { v = !v; try { localStorage.setItem('strgl.' + key, v ? 1 : 0); } catch { /* private mode: the choice lasts for this visit */ } show(); }; show();
}
$('#menu').onclick = () => openMenu('Paused. The towns run themselves; tap a building to choose what it learns.');
const pickDiff = b => { rate = +b.dataset.rate; $$('#diff button').forEach(x => x.setAttribute('aria-checked', x === b)); };
$$('#diff button').forEach(b => b.onclick = () => pickDiff(b)); pickDiff($('#diff [data-rate="1"]'));
async function begin(side, restart = false) {
  if (loading) return; // synchronous gate blocks double taps and overlapping restarts
  loading = true;
  $('#title').inert = true; $('#field').inert = true;
  loadScreen.hidden = false; loadScreen.focus({ preventScroll:true });
  // A different hint per new battle, never a timer or an artificial wait.
  const tips = $$('.load-tip'), active = tips.findIndex(tip => !tip.hidden);
  tips.forEach((tip, i) => { tip.hidden = i !== (active + 1) % tips.length; });
  wake(); // preserve the user's gesture for audio
  if (restart) resetMatchAudio();
  started = true;
  try {
    await start(side, restart);
    resume();
    tune(side < 0 ? 0 : side, true);
    endLoading(); refresh();
  } catch (e) { showLoadError(e); }
}
$('#resume').onclick = () => { if (!loading) resume(); };
$('#restart').onclick = () => begin(me, true);
// The menu's Guide; each health orb is a shortcut to that town's research scroll (it opens the menu, so the battle pauses).
$('#guide-open').onclick = () => openGuide(Math.max(0, me));
for (const s of [0, 1]) $('#orb' + s).onclick = () => { if (started && !over) openGuide(s, 'research'); };
const choose = side => { if (loading) return; if (!live()) return begin(side); takeControl(side); resume(); }; // live: same battle, resumed at the selected speed
$$('#sides button').forEach(b => b.onclick = () => choose(+b.dataset.side)); $('#watch').onclick = () => choose(-1);

// A press that stays put is a tap, and a tap on a building opens its radial. Anything that travels past the
// slop, lasts too long or involves a second finger is camera movement and never opens anything.
// While a radial menu is open, a press on the map only closes it: that whole gesture (every finger of it, until all are
// lifted) neither pans, pinches nor opens anything, so a dismissal can never turn into a click on the battlefield.
const cv = $('#view'), fingers = new Map(), swallowed = new Set(); let pinch = 0, tap = null, moving = false;
const slop = e => e.pointerType === 'mouse' ? 5 : 12;
cv.onpointerdown = e => {
  if (e.pointerType !== 'mouse') e.preventDefault(); // no compatibility mouse events: they would steal focus from the menu a tap opens
  if (radial.isOpen() || swallowed.size) { radial.close(); swallowed.add(e.pointerId); cv.setPointerCapture(e.pointerId); tap = null; return; }
  cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0;
  tap = fingers.size === 1 && (e.pointerType !== 'mouse' || e.button === 0) ? { id: e.pointerId, x: e.clientX, y: e.clientY, power: armed, t: performance.now() } : null;
  moving = fingers.size > 1 || !tap; if (moving) cancelPower(); cv.classList.toggle('drag', moving); cv.classList.remove('pick');
};
cv.onpointermove = e => {
  if (swallowed.has(e.pointerId)) return;
  const f = fingers.get(e.pointerId);
  if (!f) { if (e.pointerType === 'mouse') cv.classList.toggle('pick', !!view.pickBuilding(e.clientX, e.clientY)); return; }
  if (!moving) { if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= slop(e)) return; moving = true; cancelPower(); tap = null; cv.classList.add('drag'); }
  const dx = e.clientX - f[0], dy = e.clientY - f[1]; f[0] = e.clientX; f[1] = e.clientY;
  if (view.auto && Math.abs(dx) + Math.abs(dy) > 0) setFollow(false);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) view.setZoom(view.zoom * pinch / d); pinch = d; }
  view.dragBy(dx / fingers.size, dy / fingers.size);
};
cv.onpointerup = cv.onpointercancel = e => {
  if (swallowed.delete(e.pointerId)) return;
  const shortTap = e.type === 'pointerup' && tap?.id === e.pointerId && !moving &&
    performance.now() - tap.t < 700 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= slop(e);
  const id = tap?.power;
  const cast = shortTap && id && armed === id && document.elementFromPoint(e.clientX, e.clientY) === cv;
  const hit = shortTap && !id ? view.pickBuilding(e.clientX, e.clientY, e.pointerType === 'mouse' ? 0.15 : 0.45) : null;
  if (id) cancelPower();
  if (cast) castAt(id, e);
  fingers.delete(e.pointerId); pinch = 0; tap = null; if (!fingers.size) { moving = false; cv.classList.remove('drag'); }
  if (hit && !paused()) { setFollow(false); radial.open(hit); }
  else if (e.pointerType === 'mouse' && !fingers.size) cv.classList.toggle('pick', !!view.pickBuilding(e.clientX, e.clientY));
};
cv.addEventListener('wheel', e => { e.preventDefault(); cancelPower(); view.setZoom(view.zoom * Math.exp(Math.sign(e.deltaY) * Math.min(0.15, Math.abs(e.deltaY) * 0.004))); }, { passive: false });

// A research hotkey opens the radial menu of the building that sells it, with that upgrade previewed and Confirm focused:
// buying still takes the separate Enter / Space on Confirm. No host standing, no menu: the log says what is missing.
const hostOf = (s, type) => sim.buildings.find(b => b.s === s && b.type === type && b.done && b.hp > 0) || null;
function hotkey(id) {
  if (me < 0 || over) return;
  const b = hostOf(me, TECH[id].at);
  if (!b) { log(`${TECH[id].name[me]} is bought at a finished ${host(me, id).toLowerCase()}`, 'u'); play('no'); return; }
  if (radial.building !== b || radial.selected !== id) { setFollow(false); view.aim(b.x + b.w / 2, b.y + b.h / 2); radial.open(b, id); }
}
// B steps through your finished buildings, opening each one's radial menu: the keyboard way to every local upgrade.
function cycle() {
  if (me < 0) return;
  const own = sim.buildings.filter(b => b.s === me && b.done && b.hp > 0 && sim.offers(b.type).length).sort((p, q) => p.x - q.x || p.y - q.y);
  if (!own.length) return;
  const b = own[(own.indexOf(radial.building) + 1) % own.length]; setFollow(false); view.aim(b.x + b.w / 2, b.y + b.h / 2); radial.open(b);
}
const keys = new Set(), byKey = Object.fromEntries(Object.entries(HOTKEYS).map(([id, k]) => [k, id]));
addEventListener('keydown', e => {
  if (loading) { if ($('#load-retry').hidden && (e.key === 'Tab' || e.key === 'Escape' || e.key === ' ' || e.key.startsWith('Arrow'))) e.preventDefault(); return; }
  if (guide.isOpen()) { if (e.key === 'Escape') { e.preventDefault(); guide.close(); } return; } // Escape: back to the menu, still paused
  if(menuUp()){if(e.key==='Escape'&&menuNav.page!=='home'){e.preventDefault();menuNav.show();}return;}
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { if (armed) cancelPower(); else if (radial.isOpen()) radial.close(); else if (started) openMenu(); return; }
  if (armed && (e.key.startsWith('Arrow') || byKey[e.key.toUpperCase()] || ['B', ' '].includes(e.key.toUpperCase()))) cancelPower();
  if (e.key.startsWith('Arrow')) { keys.add(e.key); setFollow(false); e.preventDefault(); return; }
  if (e.repeat) return;
  const k = e.key.toUpperCase();
  if (byKey[k]) hotkey(byKey[k]);
  else if (k === 'B') cycle();
  else if (k === 'P') nextPixel();
  else if (k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (speed) { lastSpeed = speed; setSpeed(0); } else setSpeed(lastSpeed); }
});
addEventListener('keyup', e => keys.delete(e.key)); addEventListener('blur', () => keys.clear());

// ---------- loop ----------
const fit = () => { const r = $('#field').getBoundingClientRect(); view.resize(r.width, r.height); };
new ResizeObserver(fit).observe($('#field')); fit();
let then = null, hud = 0, titleTicksLeft = 1500;
function warmTitle() {
  const deadline = performance.now() + 4;
  let timber = false;
  for (let i = 0; i < 32 && titleTicksLeft; i++) {
    sim.step();
    timber ||= sim.events.some(e => e.type === 'timber');
    sim.events.length = 0;
    titleTicksLeft--;
    if (performance.now() >= deadline) break;
  }
  if (timber || !titleTicksLeft) view.plant();
}
function frame(now) {
  if (loading) { then = null; requestAnimationFrame(frame); return; }
  const first = then === null;
  const dt = first ? 0 : Math.min(0.1, (now - then) / 1000); then = now;
  const k = dt * view.zoom * 0.9; if (keys.size) view.pan((keys.has('ArrowRight') - keys.has('ArrowLeft')) * k, (keys.has('ArrowDown') - keys.has('ArrowUp')) * k);
  const frozen = paused(); // the menu's pause: zero ticks, AI and clocks included; wall time spent here is never caught up
  if (!started && titleTicksLeft) {
    // Paint once before warming. Warmup owns the title clock until its last tick.
    if (!first) warmTitle();
  } else {
    if (frozen) acc = 0; else acc += dt * speed;
    while (acc >= RULES.tick) { sim.step(); acc -= RULES.tick; }
    drain();
  }
  if (me < 0 && started && !over) watch(view.look.x / W);
  view.render(acc / RULES.tick, frozen ? 0 : dt * (speed ? 1 : 0)); radial.follow();
  if ((hud += dt) > 0.12) { hud = 0; refresh(); }
  requestAnimationFrame(frame);
}
try {
  await start(-1);
  $('#title').classList.add('open'); labelMenu();
  endLoading();
} catch (e) { showLoadError(e); }
requestAnimationFrame(frame);
globalThis.__strgl = { get sim() { return sim; }, get view() { return view; }, get speed() { return speed; }, get panel() { return guide.isOpen() ? guide.side : -1; }, get guide() { return { open: guide.isOpen(), side: guide.side, tab: guide.tab, zoom: guide.zoom, selected: guide.selected }; }, get radial() { return radial; }, get paused() { return paused(); }, get loading() { return loading; }, get me() { return me; }, get audio() { return stat(); } }; // read-only handle for the browser regression test
