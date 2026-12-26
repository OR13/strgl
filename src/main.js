import { Sim, SOLDIERS } from './sim.js';
import { View } from './view.js';
import { TECH, TECH_IDS, HOTKEYS, FACTIONS, RULES, BUILDINGS, RESOURCES, LABELS, UNITS, HEROES, HERO_LEVELS, TAVERN, RECRUIT, WORKFORCE, ARMY_CAPS } from './data.js';
import { W, H } from './map.js';
import { icon } from './icons.js';
import { mountHud, updateHud } from './hud.js';
import { play, wake, sound, set, tune, watch, stat } from './audio.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const LANE = ['north road', 'middle road', 'south road'];
let sim, me = -1, speed = 1, acc = 0, rate = 1, started = false, menuSpeed = 1, tipId = null, alarmed = -99, over = false;

let view;
mountHud();
try { view = new View($('#view')); } catch (e) { $('#lead').textContent = 'strgl needs WebGL, which this browser has turned off.'; throw e; }

// ---------- match setup ----------
function start(side) {
  const fixed = +new URLSearchParams(location.search).get('seed'), seed = fixed > 0 ? fixed | 0 : (Math.random() * 1e6) | 0; // ?seed=N replays one battlefield
  me = side; over = false; acc = 0; alarmed = -99;
  sim = new Sim({ seed, human: side, rates: side < 0 ? [1, 1] : [0, 1].map(s => s === side ? 1 : rate) });
  view.me = side; view.load(sim); setFollow(true); setSpeed(1); $('#log').replaceChildren();
  document.documentElement.classList.toggle('evil', side === 1);
  // Open on the player's own town; on a narrow (portrait) screen slide toward the keep so it is on screen to tap.
  const k = side >= 0 && sim.sides[side].keep, kx = k && k.x + k.w / 2, reach = Math.max(0, view.zoom * view.lw / view.lh / 2 - 3.2);
  view.aim(k ? Math.max(kx - reach, Math.min(kx + reach, side ? W - 12 : 12)) : W / 2, H / 2, true);
  closeResearch(); refresh();
  if (started) log(side < 0 ? 'Tap the castle or the fortress to see its research' : `Tap your ${FACTIONS[side].buildings.keep.toLowerCase()} to research`, 'u');
  window.strgl = { sim, view }; // handy in the console
}
function openMenu(text) { closeResearch(); menuSpeed=speed; $('#title').classList.add('open'); $('#resume').hidden=!started||over; if(text) $('#lead').textContent=text; }

// ---------- research screen ----------
// Opened by clicking a keep on the battlefield. `panel` is the faction on show (-1 when closed); only the player's own is buyable.
// Two steps, always: the first activation of a node only selects it and shows its details (tipId); a second activation of
// that same selected node buys it. Hover and focus never select, so nothing is spent by passing over or tabbing through.
let panel = -1, opened = 0, armed = 0, press = null;
const shown = () => panel < 0 ? Math.max(0, me) : panel, mine = () => panel >= 0 && panel === me && !over;
function price(c) { return RESOURCES.filter(k=>c[k]).map(k=>`${c[k]} ${LABELS[k].toLowerCase()}`).join(' · '); }
function openResearch(s) {
  if ($('#title').classList.contains('open')) return;
  const el = $('#research-panel'), f = FACTIONS[s];
  panel = s; opened = performance.now(); tipId = null; el.className = 'open ' + f.id; el.dataset.side = s; el.dataset.mode = mine() ? 'own' : 'readonly';
  setText($('#rp-title'), `${f.name} ${f.buildings.keep.toLowerCase()} research`);
  buildTree(); refresh(); $('#rp-close').focus({ preventScroll: true });
}
function closeResearch() { if (panel < 0) return; panel = -1; tipId = null; $('#research-panel').className = ''; $('#rp-close').blur(); }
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
  box.append(svg); const hub=document.createElement('span');hub.className='graph-root';hub.textContent=FACTIONS[s].buildings.keep;hub.setAttribute('aria-label',FACTIONS[s].buildings.keep+': sword barracks built automatically');box.append(hub);
  for(const id of TECH_IDS) {
    const t=TECH[id], b=document.createElement('button');
    b.className='tech'; b.dataset.id=id; b.style.left=t.x+'%'; b.style.top=t.y+'%';
    b.setAttribute('aria-label',`${t.name[s]}, ${t.text[s]}, ${price(t.cost)}`);
    const name=document.createElement('span'); name.className='node-name'; name.textContent=t.name[s];
    b.append(icon(id,s),name);
    b.setAttribute('aria-pressed','false');
    b.onpointerdown=e=>{press={id,x:e.clientX,y:e.clientY,type:e.pointerType,ok:true};}; b.onpointercancel=()=>{if(press)press.ok=false;};
    b.onkeydown=e=>{if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault();}; // a held key is one activation, not two
    b.onclick=e=>activate(id,e);
    box.append(b);
  }
  const list=$('#hero-list'); list.replaceChildren();
  for(const [id,h] of Object.entries(HEROES)){
    const row=document.createElement('div'),name=document.createElement('b'),what=document.createElement('span'),state=document.createElement('em'),u=UNITS[id];
    row.className='hero'; row.id='hero-'+id; name.textContent=h.names[s];
    what.className='hero-what'; what.dataset.ability=`${h.ability}. ${FACTIONS[s].buildings[u.building]}`; what.textContent=`${what.dataset.ability} · ${price(sim.unitCost(s,id))}`;
    row.append(icon({champion:'a1',ranger:'h1',archmage:'m2'}[id],s),name,what,state); list.append(row);
  }
  // One line per class the town can train: its name and what the next one really costs (filled in by refresh()).
  const troops=$('#recruit-list'); troops.replaceChildren();
  for(const type of ['worker',...SOLDIERS]){const li=document.createElement('li'),name=document.createElement('b'),count=document.createElement('em'),cost=document.createElement('span');li.dataset.type=type;name.textContent=FACTIONS[s].units[type];count.className='count';li.append(name,count,cost);troops.append(li);}
  tip(null);
}
// Everything from here to choose() is research-only: selection, details, two-step purchase.
function costRow(c, S, check) {
  const ul=document.createElement('ul'); ul.className='resources cost'; ul.setAttribute('aria-label','Cost');
  for(const k of ['grain','gold','wood','gems']) if(c[k]) { // same order as the resource row above the tree
    const li=document.createElement('li'),i=document.createElement('i'),sr=document.createElement('span'),n=document.createElement('b');
    li.title=LABELS[k]; li.dataset.k=k; li.dataset.n=c[k]; i.className=k; i.setAttribute('aria-hidden','true'); sr.className='sr'; sr.textContent=LABELS[k]; n.textContent=c[k];
    li.classList.toggle('short',check&&S[k]<c[k]); li.append(i,sr,n); ul.append(li);
  }
  return ul;
}
function tip(id) {
  if(panel<0) return;
  tipId=id; const box=$('#tip'),s=shown(),S=sim.sides[s]; box.replaceChildren(); box.dataset.st='';
  const note=mine()?'':over?'The battle is over.':me<0?`Spectating: ${FACTIONS[s].name} chooses its own research.`:`Enemy research: view only.`;
  if(!id){box.textContent=mine()?'Tap a node to see its cost and prerequisites. Tap it again to research it.':note+' Tap a node to inspect its cost and prerequisites.';return;}
  const t=TECH[id], st=sim.techState(s,id), title=document.createElement('b'), details=document.createElement('p'), reqs=document.createElement('p'), act=document.createElement('p');
  box.dataset.st=st; title.textContent=t.name[s]; details.textContent=t.text[s];
  reqs.className='reqs'; reqs.append(t.req.length?'Requires ':'No prerequisites');
  t.req.forEach((r,i)=>{const el=document.createElement('span');el.className=sim.has(s,r)?'met':'unmet';el.textContent=TECH[r].name[s];if(i)reqs.append(' + ');reqs.append(el);});
  box.append(title,details,costRow(t.cost,S,mine()&&st!=='owned'),reqs);
  if(t.building){const b=BUILDINGS[t.building], el=document.createElement('p'), actual=sim.buildings.find(x=>x.s===s&&x.type===t.building&&x.hp>0);el.className='build-note';const role=SOLDIERS.find(u=>UNITS[u].building===t.building),head=role&&sim.census(s);el.textContent=`${FACTIONS[s].buildings[t.building]}: ${actual?(actual.done?'operational':Math.floor(actual.progress*100)+'% built'):st==='owned'?'awaiting construction':'construction costs '+price(b)+' · '+b.time+'s'}${role?` · trains ${FACTIONS[s].units[role].toLowerCase()}s, at most ${ARMY_CAPS[role]} (${head.roles[role]} now), ${price(sim.unitCost(s,role))} each`:''}`;box.append(el);}
  act.id='rp-act'; act.className=st==='owned'?'owned':mine()?st:'readonly';
  act.textContent=st==='owned'?'Researched':!mine()?note:st==='ready'?'Tap again to research':st==='saving'?'Not enough resources yet':'Locked: needs '+t.req.filter(r=>!sim.has(s,r)).map(r=>TECH[r].name[s]).join(' + ');
  box.append(act);
}
// One activation of a node: a click, a tap, or Enter/Space on the focused node. A pointer click that travelled (a drag or
// a scroll released over a node) or was cancelled does nothing, and a touch that fires twice in a moment is still one tap.
function activate(id, e) {
  if (panel < 0) return;
  const now = performance.now(), byPointer = !!(e && e.detail), p = byPointer ? press : null; press = null;
  // A pointer click counts only if it was pressed on this very node and stayed put. The tap that opened the screen from
  // the map also lands a click on whatever node appeared under the finger: it has no press here, so it selects nothing.
  if (byPointer && (!p || p.id !== id || !p.ok || now - opened < 350 || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12)) return;
  if (tipId !== id) { armed = now; tip(id); refresh(); if (matchMedia('(max-width:760px)').matches) $('#tip').scrollIntoView({ block: 'nearest' }); return; } // first: select, never buy
  if (!mine() || ((!p || p.type !== 'mouse') && now - armed < 300)) return;
  choose(id);
}
// Buys for the player only, never for the faction merely on show.
function choose(id) {
  if (me < 0 || over || $('#title').classList.contains('open') || (panel >= 0 && panel !== me)) return;
  if (sim.buyTech(me, id)) { tip(id); refresh(); } else if (sim.techState(me, id) !== 'owned') play('no');
}

// ---------- HUD ----------
const setText = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
function refresh() {
  updateHud(sim); // health orbs and learned upgrades; resource counts live on the research screen only
  const left = Math.max(0, Math.ceil(sim.waveAt - sim.time)); setText($('#wave'), `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}`);
  view.cue = me >= 0 && !over && TECH_IDS.some(id => sim.techState(me, id) === 'ready');
  if (panel < 0) return;
  const s = shown(), S = sim.sides[s];
  setText($('#rp-mode'), mine() ? 'Your town' : over ? 'Battle over' : me < 0 ? 'Spectating · view only' : 'Enemy town · view only');
  setText($('#pop'),`${S.food}/${S.cap} units`);
  const L=HERO_LEVELS.xp, pct=v=>Math.round(v*100);
  for(const k of RESOURCES) setText($('#rp-'+k),Math.floor(S[k]));
  for(const [id,h] of Object.entries(HEROES)){
    const hero=sim.units.find(u=>u.s===s&&u.type===id&&u.hp>0), living=!!hero, training=sim.buildings.find(b=>b.s===s&&b.train===id), need=h.losses*((S.heroRecruitments[id]||0)+1), losses=S.losses[h.class]||0;
    const top=hero&&hero.level>=L.length;
    const label=living?`Deployed · level ${hero.level}${top?' (max)':` · ${Math.floor(hero.xp)}/${L[hero.level]} xp`} · ${hero.kills} kills, ${hero.assists} assists · ${hero.meal?'eating at the '+FACTIONS[s].buildings.tavern.toLowerCase():hero.state!=='guard'?'on campaign':hero.rest?'resting':'in town'}`
      :training?'Training '+Math.ceil(training.timer)+'s':losses>=need?(!sim.tavern(s)?'Awaiting '+FACTIONS[s].buildings.tavern.toLowerCase():sim.completed(s,UNITS[id].building)?'Awaiting resources':'Awaiting '+FACTIONS[s].buildings[UNITS[id].building]):losses+'/'+need+' '+(h.class==='melee'?'swordsmen':FACTIONS[s].units[h.class].toLowerCase()+'s')+' fallen';
    const row=$('#hero-'+id), what=row.querySelector('.hero-what'); setText(row.lastChild,label); row.classList.toggle('live',living);
    setText(what,`${what.dataset.ability} · ${price(sim.unitCost(s,id))}`); // the price a recruitment would really be charged now
  }
  // Recruitment: the figures come from sim.unitCost(), the same call recruit() debits, so what is shown is what is paid.
  const pctNow=sim.recruitPct(s), head=sim.census(s), toNext=RECRUIT.every-S.recruited%RECRUIT.every, wk=FACTIONS[s].units.worker.toLowerCase();
  setText($('#recruit-rules'),`Every ${RECRUIT.every} soldiers or heroes a town recruits raise the price of the next by ${RECRUIT.stepPct}%, up to +${RECRUIT.maxPct-100}%. ${S.recruited} recruited so far: prices are at +${pctNow-100}%${pctNow>=RECRUIT.maxPct?', the limit':`, next rise in ${toNext}`}. ${FACTIONS[s].units.worker}s always cost the same.`);
  $('#recruit').dataset.pct=pctNow; $('#recruit').dataset.recruited=S.recruited;
  // Each class shows how many it has alive or in training against its cap (sim.census() and ARMY_CAPS, as recruit() checks them).
  for(const li of $$('#recruit-list li')){const type=li.dataset.type,c=sim.unitCost(s,type),has=type==='worker'||sim.roleOpen(s,type),cap=type==='worker'?WORKFORCE.target:ARMY_CAPS[type],n=type==='worker'?head.workers:head.roles[type],block=type==='worker'?(n>=cap?'class full':null):sim.armyBlock(s,type,head);
    li.dataset.cost=JSON.stringify(c); li.dataset.n=n; li.dataset.cap=cap; li.classList.toggle('none',!has); li.classList.toggle('full',has&&!!block); li.classList.toggle('short',has&&!block&&mine()&&RESOURCES.some(k=>S[k]<c[k]));
    setText(li.querySelector('.count'),`${n}/${cap}`);
    setText(li.lastChild,!has?`${price(c)} · no ${FACTIONS[s].buildings[UNITS[type].building].toLowerCase()}`:block&&block!=='class full'?`${price(c)} · ${block}`:price(c));}
  setText($('#recruit-notes'),`Army ${head.army}/${RULES.armyCap} · no class may fill it: each has its own cap, and the last free places wait for any class the town can train but has none of. ${head.workers}/${WORKFORCE.target} ${wk}s, ${head.town} at work. Up to ${WORKFORCE.waveMax} ${wk}s march with each wave and share its dangers, never leaving fewer than ${WORKFORCE.min} at work; the lost are retrained at the price above. One of each building per town, except farms and watchtowers.`);
  const tav=sim.buildings.find(b=>b.s===s&&b.type==='tavern'&&b.hp>0), tn=FACTIONS[s].buildings.tavern;
  setText($('#tavern-stat'),`${tn}: ${tav?(tav.done?`open · ${Math.round(tav.hp)}/${Math.round(tav.max)} hp`:Math.floor(tav.progress*100)+'% built'):`none standing · ${price(BUILDINGS.tavern)} · ${BUILDINGS.tavern.time}s, built automatically`}. Heroes are recruited only while it stands. A meal costs ${TAVERN.food} food, takes ${TAVERN.time}s, restores ${Math.round(TAVERN.heal*TAVERN.time*100)}% health; ${TAVERN.cooldown}s between meals.`);
  setText($('#hero-rules'),`Kills earn experience, assists ${pct(HERO_LEVELS.assist)}%. Each level adds ${pct(HERO_LEVELS.hp)}% health and ${pct(HERO_LEVELS.dmg)}% damage, up to level ${L.length} (+${pct(HERO_LEVELS.hp*(L.length-1))}% / +${pct(HERO_LEVELS.dmg*(L.length-1))}%).`);
  let changed=false;
  for(const b of $$('.tech')){const st=sim.techState(s,b.dataset.id);if(b.dataset.st!==st){b.className='tech '+st;b.dataset.st=st;changed=true;} b.classList.toggle('selected',tipId===b.dataset.id);b.setAttribute('aria-pressed',tipId===b.dataset.id);}
  for(const li of $$('#tip .cost li'))li.classList.toggle('short',mine()&&$('#tip').dataset.st!=='owned'&&S[li.dataset.k]<+li.dataset.n);
  for(const e of $$('.graph-edges line'))e.classList.toggle('active',e.dataset.from==='root'||sim.has(s,e.dataset.from));
  if(tipId){const tr=TECH[tipId],build=tr.building&&sim.buildings.find(x=>x.s===s&&x.type===tr.building&&x.hp>0);const note=(build?(build.done?'done':Math.floor(build.progress*100)):'none')+(over?'x':'');if(changed||$('#tip').dataset.note!==String(note)){ $('#tip').dataset.note=String(note); tip(tipId); }}
}
function log(text, cls) {
  const li = document.createElement('li'); li.textContent = text; li.className = cls; $('#log').append(li); while ($('#log').children.length > 4) $('#log').firstChild.remove(); setTimeout(() => li.remove(), 7000);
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
      const f = e.s != null && FACTIONS[e.s] || null, n = f ? f.name : 'Neutral', cls = e.s === 1 ? 'e' : e.s === 0 ? 'g' : 'u';
      if (e.type === 'wave' && f) log(`${n} sends ${e.n}${e.workers ? ` and ${e.workers} ${f.units.worker.toLowerCase()}${e.workers > 1 ? 's' : ''}` : ''} down the ${LANE[e.lane]}`, cls);
      if (e.type === 'tech' && f) { log(`${n} learned ${TECH[e.id].name[e.s]}`, e.s === me ? 'u' : cls); if (e.s === me) play('tech'); }
      if (e.type === 'razed' && f && e.building !== 'keep') log(`${n} lost a ${f.buildings[e.building]}`, cls);
      if (e.type === 'alarm' && e.s === me && sim.time - alarmed > 20 && (alarmed = sim.time)) log('Your town is under attack', 'u');
      if (e.type === 'spawn' && f && HEROES[e.unit]) log(f.units[e.unit] + ' joins the battle', cls);
      if (e.type === 'campClear') log('Neutral camp defeated', 'u');
      if (e.type === 'level' && f) log(`${f.units[e.unit]} reaches level ${e.level}`, cls);
      if (e.type === 'built' && f && e.building === 'lodge') log(`${n} raises a ${f.buildings.lodge.toLowerCase()}`, cls);
      if (e.type === 'built' && f && e.building === 'tavern') log(`${n} opens a ${f.buildings.tavern.toLowerCase()}`, cls);
      if (e.type === 'meal' && e.first && f) log(`${f.units[e.unit]} sits down at the ${f.buildings.tavern.toLowerCase()}`, cls);
      if (e.type === 'win' && f) finish(e);
    } catch (err) { console.error('strgl: event failed', e, err); }
  }
  sim.events.length = 0;
}
function finish(e) {
  over = true; setFollow(false); view.aim(e.x, e.y); if (panel >= 0) { $('#research-panel').dataset.mode = 'readonly'; tip(tipId); }
  const t = `${sim.time / 60 | 0}m ${sim.time % 60 | 0}s`;
  tune(-1); play(me < 0 || e.s === me ? 'win' : 'lose');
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
// Sound effects and music are separate switches; each says on or off in words and is remembered on this device.
for (const [id, key, label] of [['#mute', 'on', 'Sound'], ['#music', 'music', 'Music']]) {
  const b = $(id), show = () => { b.classList.toggle('on', sound[key]); b.setAttribute('aria-pressed', sound[key]); b.textContent = `${label} ${sound[key] ? 'on' : 'off'}`; };
  b.onclick = () => { set(key, !sound[key]); show(); }; show();
}
$('#menu').onclick = () => openMenu('The towns run themselves. Tap your castle to choose what they learn.');
const pickDiff = b => { rate = +b.dataset.rate; $$('#diff button').forEach(x => x.setAttribute('aria-checked', x === b)); };
$$('#diff button').forEach(b => b.onclick = () => pickDiff(b)); pickDiff($('#diff [data-rate="1"]'));
const begin=side=>{wake();$('#title').classList.remove('open');started=true;start(side);tune(side<0?0:side,true);}; // your faction's score; a spectator opens on Good's and then follows the camera
$('#resume').onclick=()=>{$('#title').classList.remove('open');};
$$('#sides button').forEach(b => b.onclick = () => begin(+b.dataset.side)); $('#watch').onclick = () => begin(-1);

// A press that stays put is a tap, and a tap on a keep opens that faction's research. Anything that travels past the
// slop, lasts too long or involves a second finger is camera movement and never opens anything.
const cv = $('#view'), fingers = new Map(); let pinch = 0, tap = null, moving = false;
const slop = e => e.pointerType === 'mouse' ? 5 : 12;
cv.onpointerdown = e => {
  if (e.pointerType !== 'mouse') e.preventDefault(); // no compatibility mouse events: they would steal focus from the research screen a tap opens
  cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0;
  tap = fingers.size === 1 && (e.pointerType !== 'mouse' || e.button === 0) ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() } : null;
  moving = fingers.size > 1 || !tap; cv.classList.toggle('drag', moving); cv.classList.remove('pick');
};
cv.onpointermove = e => {
  const f = fingers.get(e.pointerId);
  if (!f) { if (e.pointerType === 'mouse') cv.classList.toggle('pick', view.pick(e.clientX, e.clientY) >= 0); return; }
  if (!moving) { if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= slop(e)) return; moving = true; tap = null; cv.classList.add('drag'); }
  const dx = e.clientX - f[0], dy = e.clientY - f[1]; f[0] = e.clientX; f[1] = e.clientY;
  if (view.auto && Math.abs(dx) + Math.abs(dy) > 0) setFollow(false);
  if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) view.setZoom(view.zoom * pinch / d); pinch = d; }
  view.dragBy(dx / fingers.size, dy / fingers.size);
};
cv.onpointerup = cv.onpointercancel = e => {
  const hit = e.type === 'pointerup' && tap && tap.id === e.pointerId && !moving && performance.now() - tap.t < 700 ? view.pick(e.clientX, e.clientY, e.pointerType === 'mouse' ? 0.15 : 0.45) : -1;
  fingers.delete(e.pointerId); pinch = 0; tap = null; if (!fingers.size) { moving = false; cv.classList.remove('drag'); }
  if (hit >= 0) openResearch(hit);
  else if (e.pointerType === 'mouse' && !fingers.size) cv.classList.toggle('pick', view.pick(e.clientX, e.clientY) >= 0);
};
cv.addEventListener('wheel', e => { e.preventDefault(); view.setZoom(view.zoom * Math.exp(Math.sign(e.deltaY) * Math.min(0.15, Math.abs(e.deltaY) * 0.004))); }, { passive: false });
$('#rp-close').onclick = closeResearch;
$('#research-panel').onclick = e => { if (e.target === e.currentTarget && performance.now() - opened > 350) closeResearch(); }; // tap outside the sheet

// A research hotkey takes the same two steps as a tap: the first press opens your research on that node, the second buys it.
function hotkey(id) {
  if (me < 0 || over || (panel >= 0 && panel !== me)) return;
  if (panel < 0) openResearch(me);
  if (tipId !== id) { tip(id); refresh(); $(`.tech[data-id="${id}"]`).focus({ preventScroll: true }); } else choose(id);
}
const keys = new Set(), byKey = Object.fromEntries(Object.entries(HOTKEYS).map(([id, k]) => [k, id]));
let lastSpeed = 1;
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || $('#title').classList.contains('open')) return;
  if (e.key === 'Escape') { closeResearch(); return; }
  if (e.key.startsWith('Arrow')) { keys.add(e.key); setFollow(false); e.preventDefault(); return; }
  if (e.repeat) return;
  const k = e.key.toUpperCase();
  if (byKey[k]) hotkey(byKey[k]);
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
  drain(); if (me < 0 && started && !over) watch(view.look.x / W);
  view.render(acc / RULES.tick, dt * (speed ? 1 : 0));
  if ((hud += dt) > 0.12) { hud = 0; refresh(); }
  requestAnimationFrame(frame);
}
start(-1); $('#title').classList.add('open');
for (let i = 0; i < 1500; i++) { sim.step(); sim.events.length = 0; } // the menu opens on a town already at work
view.plant();
requestAnimationFrame(frame);
globalThis.__strgl = { get sim() { return sim; }, get view() { return view; }, get speed() { return speed; }, get panel() { return panel; }, get audio() { return stat(); } }; // read-only handle for the browser regression test
