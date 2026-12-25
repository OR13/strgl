import { Sim } from './sim.js';
import { View, blightAt } from './view.js';
import { TECH, TECH_IDS, HOTKEYS, FACTIONS, RULES, BUILDINGS, RESOURCES, LABELS, UNITS, HEROES } from './data.js';
import { W, H, TREE, WATER, idx, distToLane } from './map.js';
import { icon } from './icons.js';
import { play, wake, sound } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const LANE = ['north road', 'middle road', 'south road'];
let sim, me = -1, speed = 1, acc = 0, rate = 1, started = false, menuSpeed = 1, tipId = null, alarmed = -99, over = false;

let view;
try { view = new View($('#view')); } catch (e) { $('#lead').textContent = 'strgl needs WebGL, which this browser has turned off.'; throw e; }

// ---------- match setup ----------
function start(side) {
  const seed = (Math.random() * 1e6) | 0;
  me = side; over = false; acc = 0; alarmed = -99;
  sim = new Sim({ seed, human: side, rates: side < 0 ? [1, 1] : [0, 1].map(s => s === side ? 1 : rate) });
  view.me = side; view.load(sim); setFollow(true); setSpeed(1); $('#log').replaceChildren();
  document.documentElement.classList.toggle('evil', side === 1);
  view.aim(side === 1 ? W - 12 : side === 0 ? 12 : W / 2, H / 2, true);
  buildTree(); drawMini(); refresh();
  window.strgl = { sim, view }; // handy in the console
}
function openMenu(text) { menuSpeed=speed; $('#title').classList.add('open'); $('#resume').hidden=!started||over; if(text) $('#lead').textContent=text; }

// ---------- upgrade panel ----------
const shown = () => me < 0 ? 0 : me;
function price(c) { return RESOURCES.filter(k=>c[k]).map(k=>`${c[k]} ${LABELS[k].toLowerCase()}`).join(' · '); }
function buildTree() {
  const s=shown(), box=$('#tree'); box.replaceChildren();
  const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 100 100'); svg.setAttribute('preserveAspectRatio','none'); svg.classList.add('graph-edges'); svg.setAttribute('aria-hidden','true');
  const root={x:50,y:30};
  for(const id of TECH_IDS) { const t=TECH[id]; for(const req of (t.req.length?t.req:['root'])) {
    const from=req==='root'?root:TECH[req], edge=document.createElementNS(ns,'line');
    for(const [k,v] of Object.entries({x1:from.x,y1:from.y,x2:t.x,y2:t.y})) edge.setAttribute(k,v);
    edge.dataset.from=req; edge.dataset.to=id; svg.append(edge);
  }}
  box.append(svg); const hub=document.createElement('span');hub.className='graph-root';hub.textContent='Town';hub.setAttribute('aria-label','Town: sword barracks built automatically');box.append(hub);
  for(const id of TECH_IDS) {
    const t=TECH[id], b=document.createElement('button');
    b.className='tech'; b.dataset.id=id; b.style.left=t.x+'%'; b.style.top=t.y+'%';
    b.setAttribute('aria-label',`${t.name[s]}, ${t.text[s]}, ${price(t.cost)}`);
    const name=document.createElement('span'); name.className='node-name'; name.textContent=t.name[s];
    b.append(icon(id,s),name);
    b.onfocus=()=>tip(id); b.onpointerenter=e=>{if(e.pointerType!=='touch')tip(id);};
    b.onclick=()=>{tip(id);if(matchMedia('(max-width:760px)').matches)$('#tip').scrollIntoView({block:'nearest'});};
    box.append(b);
  }
  $('#foename').textContent=me<0?'Evil has learned':'Enemy has learned'; tip(null);
}
function tip(id) {
  tipId=id; const box=$('#tip'),s=shown(); box.replaceChildren();
  if(!id){box.textContent=me<0?'Watching both towns choose their research.':'Select a node to inspect its resource cost and prerequisites.';return;}
  const t=TECH[id], st=sim.techState(s,id), title=document.createElement('b'), details=document.createElement('p'), cost=document.createElement('u');
  title.textContent=t.name[s]; details.textContent=t.text[s];
  cost.textContent=st==='locked'?'Needs '+t.req.filter(r=>!sim.has(s,r)).map(r=>TECH[r].name[s]).join(' + '):st==='owned'?'Researched':price(t.cost);
  box.append(title,details,cost);
  if(t.building){const b=BUILDINGS[t.building], el=document.createElement('p'), actual=sim.buildings.find(x=>x.s===s&&x.type===t.building&&x.hp>0);el.className='build-note';el.textContent=`${FACTIONS[s].buildings[t.building]}: ${actual?(actual.done?'operational':Math.floor(actual.progress*100)+'% built'):st==='owned'?'awaiting construction':'construction costs '+price(b)+' · '+b.time+'s'}`;box.append(el);}
  if(st!=='owned'&&me>=0&&!over){const buy=document.createElement('button');buy.id='research';buy.textContent=st==='ready'?'Research':st==='saving'?'Need resources':'Locked';buy.disabled=st!=='ready';buy.onclick=()=>choose(id);box.append(buy);}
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
  for(const side of sim.sides) for(const k of RESOURCES) setText($(`#r${side.s}-${k}`),Math.floor(side[k]));
  setText($('#pop'),`${S.food}/${S.cap} units`);
  for(const [id,h] of Object.entries(HEROES)){
    const living=sim.units.some(u=>u.s===s&&u.type===id&&u.hp>0), training=sim.buildings.find(b=>b.s===s&&b.train===id), need=h.losses*((S.heroRecruitments[id]||0)+1), losses=S.losses[h.class]||0;
    const label=living?'Deployed':training?'Training '+Math.ceil(training.timer)+'s':losses>=need?(sim.completed(s,UNITS[id].building)?'Awaiting resources':'Awaiting '+FACTIONS[s].buildings[UNITS[id].building]):losses+'/'+need+' '+(h.class==='melee'?'swordsmen':FACTIONS[s].units[h.class].toLowerCase()+'s')+' fallen';
    setText($('#hero-'+id),h.names[s]+': '+label);
  }
  let changed=false;
  for(const b of $$('.tech')){const st=sim.techState(s,b.dataset.id);if(b.dataset.st!==st){b.className='tech '+st;b.dataset.st=st;changed=true;} b.classList.toggle('selected',tipId===b.dataset.id);}
  for(const e of $$('.graph-edges line'))e.classList.toggle('active',e.dataset.from==='root'||sim.has(s,e.dataset.from));
  if(tipId){const tr=TECH[tipId],build=tr.building&&sim.buildings.find(x=>x.s===s&&x.type===tr.building&&x.hp>0);const note=build?(build.done?'done':Math.floor(build.progress*100)):'none';if(changed||$('#tip').dataset.note!==String(note)){ $('#tip').dataset.note=String(note); tip(tipId); }}
  const key = [...F.tech].join(); if (key !== foeKey || !key) { foeKey = key; $('#foetech').replaceChildren(...[...F.tech].map(id => { const c = icon(id, 1 - s); c.title = `${TECH[id].name[1 - s]}: ${TECH[id].text[1 - s]}`; return c; })); }
  for (const k of sim.sides) $('#hp' + k.s).style.width = Math.max(0, k.keep.hp / k.keep.max) * 100 + '%';
  const left = Math.max(0, Math.ceil(sim.waveAt - sim.time)); setText($('#wave'), `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}`);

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
  for (const u of sim.units) { mini.fillStyle = u.s===2?'#bf9956':u.type === 'worker' ? '#d2d3d8' : u.s ? '#ff3b20' : '#2f8cff'; mini.fillRect(u.x | 0, u.y | 0, 1, 1); }
  const w = view.zoom * view.lw / view.lh, h = view.zoom / Math.sin(0.92); mini.strokeStyle = '#f6f4ea'; mini.lineWidth = 1; mini.strokeRect(Math.round(view.look.x - w / 2) + 0.5, Math.round(view.look.y - h / 2) + 0.5, Math.round(w) - 1, Math.round(h) - 1);
}

// ---------- events from the simulation ----------
const SOUND = { hit: 'hit', chop: null, shoot: 'shoot', boom: 'boom', slam: 'boom', heal: 'heal', razed: 'razed', built: 'built', wave: 'wave', grace: 'heal', rise: 'heal' };
function drain() {
  for (const e of sim.events) {
    // One bad event must never abort the frame: neutral camps report s = 2, which has no FACTIONS entry.
    try {
      view.onEvent(e);
      const near = e.x == null || Math.abs(e.x - view.look.x) < view.zoom && Math.abs(e.y - view.look.y) < view.zoom;
      if (SOUND[e.type] && near) play(SOUND[e.type]);
      const f = e.s != null && FACTIONS[e.s] || null, n = f ? f.name : 'Neutral', cls = e.s === 1 ? 'e' : e.s === 0 ? 'g' : 'u';
      if (e.type === 'wave' && f) log(`${n} sends ${e.n} down the ${LANE[e.lane]}`, cls);
      if (e.type === 'tech' && f) { log(`${n} learned ${TECH[e.id].name[e.s]}`, e.s === me ? 'u' : cls); if (e.s === me) play('tech'); }
      if (e.type === 'razed' && f && e.building !== 'keep') log(`${n} lost a ${f.buildings[e.building]}`, cls);
      if (e.type === 'alarm' && e.s === me && sim.time - alarmed > 20 && (alarmed = sim.time)) log('Your town is under attack', 'u');
      if (e.type === 'spawn' && f && HEROES[e.unit]) log(f.units[e.unit] + ' joins the battle', cls);
      if (e.type === 'campClear') log('Neutral camp defeated', 'u');
      if (e.type === 'win' && f) finish(e);
    } catch (err) { console.error('strgl: event failed', e, err); }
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
const begin=side=>{wake();$('#title').classList.remove('open');started=true;start(side);};
$('#resume').onclick=()=>{$('#title').classList.remove('open');};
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
  if (byKey[k]) { tip(byKey[k]); choose(byKey[k]); }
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
  acc += dt * (started && $('#title').classList.contains('open') ? 0 : speed);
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
globalThis.__strgl = { get sim() { return sim; } }; // read-only handle for the browser regression test
