import * as data from './data.js';
// The Guide: game documentation written on paper scrolls, opened from the Main Menu (before a match, or while a match is
// paused behind the menu). Three scrolls: Research, Recruiting and Heroes, each for either faction. Everything printed
// here is derived from data.js, and during a match the live figures come from the same read-only Sim calls the radial
// menus use (techState, unitCost, census, armyBlock ...). The Guide never buys, recruits, selects or spawns anything:
// every purchase stays on a building's own radial menu on the battlefield.
import { TECH, TECH_IDS, researchFor, researchTier, GROUPS, HOTKEYS, FACTIONS, RULES, BUILDINGS, BUILDING_DESCRIPTIONS, UNITS, HEROES, HERO_LEVELS, XP, TAVERN, RECRUIT, recruitPct, WORKFORCE, ARMY_CAPS, UPGRADES, UPGRADE_IDS, SPELLS, JOBS, reqOk } from './data.js';
import { icon, displayResources, resourceLabels, costResources } from './icons.js';

export const TABS = [['research', 'Research'], ['recruiting', 'Recruiting'], ['heroes', 'Heroes']];
export const CLASSES = ['worker', 'melee', 'pike', 'ranged', 'caster', 'wizard', 'heavy', 'bard'];
export const GRAPH = { w: 1000, h: 680, pad: 70, zooms: [1, 1.25, 1.5] }; // graph size in CSS px at zoom 1; labels never shrink
const UNIT_ICON = { worker: 't1', melee: 'a1', pike: 'h2', ranged: 'h1', caster: 'm1', wizard: 'm2', heavy: 'a3', bard: 'm4' };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const setText = (e, v) => { v = v == null ? '' : String(v); if (e.textContent !== v) e.textContent = v; };
export const price = c => c ? costResources.filter(k => c[k]).map(k => `${c[k]} ${resourceLabels[k].toLowerCase()}`).join(' · ') || 'free' : '';
const pct = v => Math.round(v * 100);
const plural = n => /s$/.test(n) ? n : /man$/.test(n) ? n.replace(/man$/, 'men') : n === 'Cavalry' ? n : n + 's';
// The production research that raises a building, if any (the sword barracks and the keep are built without research).
const techFor = type => TECH_IDS.find(id => TECH[id].building === type && /^(Build|Plant|Dig)\b/.test(TECH[id].text[0])) || null;
const groupOf = id => TECH[id].group && GROUPS[TECH[id].group];

// A row of cost cells (icon, name, figure). `short`: resources the shown town lacks right now, marked red.
function costCells(c, short) {
  const ul = el('ul', 'resources cost gd-cost'); ul.setAttribute('aria-label', 'Cost');
  for (const k of displayResources) if (c && c[k]) {
    const li = el('li'), i = el('i', k), sr = el('span', 'sr', resourceLabels[k]), n = el('b', null, c[k]);
    li.title = resourceLabels[k]; li.dataset.k = k; li.dataset.n = c[k]; i.setAttribute('aria-hidden', 'true');
    li.classList.toggle('short', !!short && (short[k] ?? 0) < c[k]); li.append(i, sr, n); ul.append(li);
  }
  return ul;
}
const dl = rows => { const d = el('dl', 'gd-facts'); for (const [k, v] of rows) if (v != null && v !== '') d.append(el('dt', null, k), el('dd', null, v)); return d; };
const section = (title, ...kids) => { const s = el('section', 'gd-sec'), h = el('h3', null, title); s.append(h, ...kids); return s; };
const para = (text, cls) => el('p', cls, text);

export function makeGuide({ root, sim, me, live, onBack }) {
  // root: #guide. sim(): the Sim, me(): the player's side (-1 spectating), live(): true while a match is under way (paused
  // behind the menu), so live figures are shown; false on the title screen, where only the rules are printed.
  let side = 0, tab = 'research', zoom = 1, sel = null, opened = false, drag = null;
  const back = root.querySelector('#gd-back'), tabs = root.querySelector('#gd-tabs'), sides = root.querySelector('#gd-sides'), page = root.querySelector('#gd-page'), status = root.querySelector('#gd-status');
  const tabBtns = TABS.map(([id, name]) => {
    const b = el('button', 'gd-tab', name); b.type = 'button'; b.id = 'gd-tab-' + id; b.dataset.tab = id;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'gd-page'); b.onclick = () => show(id, true); tabs.append(b); return b;
  });
  tabs.addEventListener('keydown', e => { // arrow keys move between tabs (and select them), Home/End jump
    const i = TABS.findIndex(t => t[0] === tab), n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[e.key];
    if (n == null) return; e.preventDefault(); show(TABS[(n + TABS.length) % TABS.length][0], true);
  });
  const sideBtns = [0, 1].map(s => { const b = el('button', 'gd-side ' + FACTIONS[s].id, FACTIONS[s].name); b.type = 'button'; b.dataset.side = s; b.onclick = () => pick(s); sides.append(b); return b; });
  back.onclick = () => close();
  // Nothing in the Guide reaches the battlefield or the page behind it: the paper scrolls itself, and only itself.
  root.addEventListener('wheel', e => { if (!page.contains(e.target)) e.preventDefault(); }, { passive: false });
  root.addEventListener('contextmenu', e => e.preventDefault());

  const g = () => sim(), on = () => !!live() && !!g();
  const mine = () => on() && side === me();
  const F = () => FACTIONS[side];

  function open(s = Math.max(0, me()), t = 'research') {
    side = s === 1 ? 1 : 0; tab = TABS.some(x => x[0] === t) ? t : 'research'; sel = null; opened = true;
    root.hidden = false; root.classList.add('open'); render(); back.focus({ preventScroll: true });
  }
  function close() {
    if (!opened) return; opened = false; drag = null; root.classList.remove('open'); root.hidden = true; page.replaceChildren();
    if (onBack) onBack();
  }
  function pick(s) { if (s === side) return; side = s; sel = null; render(); sideBtns[s].focus({ preventScroll: true }); }
  function show(t, focus) { if (t !== tab) { tab = t; sel = null; render(); } if (focus) tabBtns[TABS.findIndex(x => x[0] === t)].focus({ preventScroll: true }); }

  // ---------- the page ----------
  function render() {
    root.dataset.side = side; root.dataset.tab = tab; root.dataset.live = on() ? 'live' : 'rules'; root.className = 'open ' + F().id;
    tabBtns.forEach(b => { const a = b.dataset.tab === tab; b.setAttribute('aria-selected', a); b.tabIndex = a ? 0 : -1; b.classList.toggle('on', a); });
    sideBtns.forEach((b, s) => { b.setAttribute('aria-pressed', s === side); b.classList.toggle('on', s === side); });
    page.setAttribute('aria-labelledby', 'gd-tab-' + tab);
    page.replaceChildren(...(tab === 'research' ? research() : tab === 'recruiting' ? recruiting() : heroes()));
    page.scrollTop = 0; update();
  }
  function intro(title, lines) {
    const head = el('header', 'gd-head'), h = el('h2', null, `${F().name}: ${title}`); head.append(h);
    for (const l of lines) head.append(para(l));
    if (on()) { const t = el('p', 'gd-live'); t.id = 'gd-live'; const r = costCells(Object.fromEntries(displayResources.map(k => [k, '0']))); r.id = 'gd-res'; r.setAttribute('aria-label', 'Treasury, read only'); head.append(t, r); }
    return head;
  }

  // ---------- Research ----------
  function research() {
    const s = side, f = F(), out = [intro('Research', [
      `Research is bought only on the battlefield, at the building that sells it: tap the building, pick the upgrade on its ring, then Confirm. This scroll only explains; nothing here can be bought or chosen.`,
      `Lines are prerequisites; a dotted line marks an either-or prerequisite, where one of the pair will do. Good and Evil have different paths to forestry, baking and war mastery. Research that raises a building needs that building standing to take effect.`])];
    // A collapsed field notebook keeps the main research tree uncluttered.
    // Each faction has its own model descriptions; no controls buy anything.
    const notebook=el('details','gd-building-notes'), summary=el('summary',null,'Building designs');
    const entries=el('dl','gd-building-list');
    for(const [kind,descriptions] of Object.entries(BUILDING_DESCRIPTIONS)){
      const title=el('dt',null,f.buildings[kind]),body=el('dd',null,descriptions[s]);title.dataset.building=kind;body.dataset.building=kind;entries.append(title,body);
    }
    notebook.append(summary,entries);out.push(notebook);
    // The graph: TECH coordinates on a large sheet that scrolls and pans inside its frame; zoom spreads the nodes, never shrinks text.
    const wrap = el('section', 'gd-sec gd-graph-sec'), bar = el('div', 'gd-zoom'), vp = el('div', 'gd-graph'), sheet = el('div', 'gd-sheet');
    wrap.append(el('h3', null, 'The research tree'), bar, vp);
    vp.id = 'gd-graph'; vp.tabIndex = 0; vp.setAttribute('role', 'group'); vp.setAttribute('aria-label', 'Research tree: scroll or drag to pan, arrow keys scroll');
    const zLabel = el('span', 'gd-zl');
    for (const [txt, d, label] of [['−', -1, 'Zoom out'], ['+', 1, 'Zoom in']]) { const b = el('button', 'gd-z', txt); b.type = 'button'; b.dataset.z = d; b.setAttribute('aria-label', label); b.onclick = () => setZoom(GRAPH.zooms[Math.max(0, Math.min(GRAPH.zooms.length - 1, GRAPH.zooms.indexOf(zoom) + d))], vp, sheet, zLabel); bar.append(b); }
    bar.append(zLabel);
    if (on()) { const leg = el('ul', 'gd-legend'); for (const [k, t] of [['owned', 'Researched'], ['ready', 'Affordable now'], ['saving', 'Saving up'], ['locked', 'Locked'], ['excluded', 'Forfeited']]) { const li = el('li', 'tech-chip ' + k, t); leg.append(li); } bar.append(leg); }
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), rootAt = { x: 50, y: 30 };
    svg.classList.add('gd-edges'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none');
    for (const id of TECH_IDS) { const t = researchFor(s,id); for (const r of (t.req.length ? t.req : ['root'])) for (const req of [r].flat()) {
      const from = req === 'root' ? rootAt : TECH[req], line = document.createElementNS(ns, 'line');
      for (const [k, v] of Object.entries({ x1: from.x, y1: from.y, x2: t.x, y2: t.y })) line.setAttribute(k, v);
      line.setAttribute('vector-effect', 'non-scaling-stroke'); line.dataset.from = req; line.dataset.to = id; if (Array.isArray(r)) line.classList.add('or'); svg.append(line);
    } }
    const hub = el('span', 'gd-root', f.buildings.keep); hub.style.setProperty('--x', rootAt.x); hub.style.setProperty('--y', rootAt.y);
    sheet.append(svg, hub);
    for (const id of TECH_IDS) {
      const t = researchFor(s,id), b = el('button', 'tech'); b.type = 'button'; b.dataset.id = id; b.style.setProperty('--x', t.x); b.style.setProperty('--y', t.y);
      b.setAttribute('aria-label', `${t.name[s]}, tier ${researchTier(s,id)}, ${price(t.cost)}`); b.setAttribute('aria-pressed', 'false');
      b.append(icon(id, s), el('span', 'node-name', t.name[s]));
      b.onclick = () => inspect(id, true); sheet.append(b);
    }
    vp.append(sheet); setZoom(zoom, vp, sheet, zLabel, true); panByMouse(vp);
    const note = el('div', 'gd-note'); note.id = 'gd-note'; note.setAttribute('aria-live', 'polite'); wrap.append(note);
    out.push(wrap);
    // Every research, tier by tier, as plain reading.
    const tiers = [...new Set(TECH_IDS.map(id => researchTier(s,id)))].sort((a, b) => a - b), list = section('Every research, by tier',
      para('A tier is one more than the highest tier among its prerequisites (an either-or pair counts its lower member). Tier-1 research needs nothing but the gold, wood, food, gems and stone.'));
    for (const n of tiers) { const h = el('h4', null, `Tier ${n}`), grid = el('div', 'gd-cards'); for (const id of TECH_IDS.filter(i => researchTier(s,i) === n)) grid.append(techCard(id)); list.append(h, grid); }
    out.push(list);
    const ex = section('Exclusive choices');
    for (const G of Object.values(GROUPS)) {
      const opts = Object.entries(G.options);
      ex.append(para(`${G.name}: ${opts.map(([id, u]) => `${TECH[id].name[s]} (${plural(f.units[u]).toLowerCase()})`).join(' or ')}. Researching one forfeits the other for the rest of the battle: its building can't be raised and its soldiers can't be trained or have places held for them.`));
    }
    ex.append(para(`Some research also needs a building finished at least once: ${TECH_IDS.filter(id => TECH[id].after).map(id => `${TECH[id].name[s]} needs a finished ${f.buildings[TECH[id].after].toLowerCase()}`).join('; ')}. Losing that building later doesn't undo it.`));
    out.push(ex);
    out.push(upgradesSection());
    return out;
  }
  function techCard(id) {
    const s = side, f = F(), t = researchFor(s,id), c = el('article', 'gd-card'), h = el('h5'); c.dataset.id = id;
    h.append(icon(id, s), el('span', null, t.name[s])); c.append(h, para(t.text[s]), costCells(t.cost));
    const req = t.req.length ? t.req.map(r => [r].flat().map(k => TECH[k].name[s]).join(' or ')).join(' + ') : 'none';
    const b = t.building && BUILDINGS[t.building];
    c.append(dl([['Requires', req + (t.after ? ` + a finished ${f.buildings[t.after].toLowerCase()}` : '')], ['Bought at', f.buildings[t.at]],
      ['Building', b ? `${f.buildings[t.building]}: construction ${price(b)} · ${b.time}s · ${b.hp} hp` : null],
      ['Choice', groupOf(id) ? `${groupOf(id).name}: forfeits ${Object.keys(groupOf(id).options).filter(o => o !== id).map(o => TECH[o].name[s]).join(', ')}` : null],
      ['Hotkey', HOTKEYS[id] ? `${HOTKEYS[id]} opens the ${f.buildings[t.at].toLowerCase()}'s ring in battle` : null]]));
    if (on()) { const st = el('p', 'gd-state'); st.dataset.id = id; c.append(st); }
    return c;
  }
  function upgradesSection() {
    const s = side, f = F(), sec = section('Building upgrades',
      para('Each finished building also sells its own upgrades on its ring, one level at a time. Each level costs the base price plus a share of it per level already owned, up to a ceiling. An upgrade works only while a finished building of its kind stands.'));
    const grid = el('div', 'gd-cards');
    for (const k of UPGRADE_IDS) {
      const U = UPGRADES[k], c = el('article', 'gd-card'), h = el('h5'); c.dataset.up = k;
      h.append(icon('up:' + k, s), el('span', null, U.name[s])); c.append(h, para(U.text[s]), costCells(U.cost));
      c.append(dl([['Bought at', f.buildings[U.at]], ['Levels', U.max == null ? 'no limit' : String(U.max)], ['Price rise', `+${U.stepPct}% of base per level owned, at most ${U.maxPct}%`],
        ['Requires', U.req.length ? U.req.map(r => TECH[r].name[s]).join(' + ') : null]]));
      if (on()) { const st = el('p', 'gd-state'); st.dataset.up = k; c.append(st); }
      grid.append(c);
    }
    sec.append(grid); return sec;
  }
  function setZoom(z, vp, sheet, label, first) {
    const cx = first ? 0.5 : (vp.scrollLeft + vp.clientWidth / 2) / (sheet.offsetWidth || 1), cy = first ? 0.3 : (vp.scrollTop + vp.clientHeight / 2) / (sheet.offsetHeight || 1);
    zoom = z; sheet.style.width = GRAPH.w * z + 'px'; sheet.style.height = GRAPH.h * z + 'px'; sheet.style.setProperty('--pad', GRAPH.pad + 'px');
    setText(label, `${Math.round(z * 100)}%`); vp.parentElement?.querySelectorAll('.gd-z').forEach(b => { b.disabled = (+b.dataset.z < 0 && z === GRAPH.zooms[0]) || (+b.dataset.z > 0 && z === GRAPH.zooms.at(-1)); });
    requestAnimationFrame(() => { vp.scrollLeft = cx * sheet.offsetWidth - vp.clientWidth / 2; vp.scrollTop = cy * sheet.offsetHeight - vp.clientHeight / 2; });
  }
  // A mouse can drag the sheet to pan; touch and pens use the frame's own native scrolling.
  function panByMouse(vp) {
    vp.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('button')) return; drag = { x: e.clientX, y: e.clientY, l: vp.scrollLeft, t: vp.scrollTop }; vp.setPointerCapture(e.pointerId); vp.classList.add('drag'); });
    vp.addEventListener('pointermove', e => { if (!drag) return; vp.scrollLeft = drag.l - (e.clientX - drag.x); vp.scrollTop = drag.t - (e.clientY - drag.y); });
    const end = () => { drag = null; vp.classList.remove('drag'); }; vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
  }
  // Selecting a node only explains it. A repeated tap, a double tap or Enter on a selected node does exactly the same.
  function inspect(id, scroll) {
    sel = id; const s = side, f = F(), t = researchFor(s,id), box = page.querySelector('#gd-note'); if (!box) return;
    box.replaceChildren(); box.dataset.id = id;
    const head = el('b', null, t.name[s]), reqs = el('p', 'reqs');
    reqs.append(t.req.length ? 'Requires ' : 'No prerequisites');
    t.req.forEach((r, i) => { if (i) reqs.append(' + '); [r].flat().forEach((k, j) => { const sp = el('span', on() ? (g().has(s, k) ? 'met' : 'unmet') : 'req', TECH[k].name[s]); if (j) reqs.append(' or '); reqs.append(sp); }); });
    if (t.after) reqs.append(` + a finished ${f.buildings[t.after].toLowerCase()}`);
    box.append(head, para(t.text[s]), costCells(t.cost, on() && mine() ? g().sides[s] : null), reqs, para(`Bought at the ${f.buildings[t.at].toLowerCase()}, on its ring in battle.`, 'build-note'));
    if (t.building) { const b = BUILDINGS[t.building]; box.append(para(`${f.buildings[t.building]}: construction ${price(b)} · ${b.time}s · ${b.hp} hp.`, 'build-note')); }
    if (groupOf(id)) box.append(para(`Exclusive choice (${groupOf(id).name.toLowerCase()}): one per battle.`, 'build-note'));
    const act = el('p'); act.id = 'gd-act'; box.append(act);
    update(); if (scroll && matchMedia('(max-width:760px)').matches) box.scrollIntoView({ block: 'nearest' });
  }
  function techLine(id) {
    const G = g(), s = side, f = F(), t = researchFor(s,id), st = G.techState(s, id), S = G.sides[s];
    if (st === 'owned') { const b = t.building && G.buildings.find(x => x.s === s && x.type === t.building && x.hp > 0); return [st, `Researched${t.building ? ` · ${f.buildings[t.building]} ${b ? (b.done ? 'standing' : Math.floor(b.progress * 100) + '% built') : 'not standing'}` : ''}`]; }
    if (st === 'excluded') return [st, `Forfeited: ${TECH[G.forfeit(s, id)].name[s]} was chosen`];
    if (st === 'locked') return [st, 'Locked: needs ' + [...t.req.filter(r => !reqOk(k => G.has(s, k), r)).map(r => [r].flat().map(k => TECH[k].name[s]).join(' or ')), ...(t.after && !S.built.has(t.after) ? [`a finished ${f.buildings[t.after].toLowerCase()}`] : [])].join(' + ')];
    return [st, st === 'ready' ? (mine() ? `Affordable now · resume, tap the ${f.buildings[t.at].toLowerCase()} and confirm there` : 'Affordable now') : 'Saving up: not enough resources yet'];
  }

  // ---------- Recruiting ----------
  function recruiting() {
    const s = side, f = F(), wk = f.units.worker, out = [intro('Recruiting', [
      `Towns train their own troops: each class at its own finished building, paying its price and waiting its training time. This scroll only explains; nothing here can be recruited.`])];
    out.push(section('The rules of the muster',
      para(`Army: at most ${RULES.armyCap} ordinary soldiers alive or in training, counted in bodies. No class can fill it alone: each has its own cap, shown below. While a class the town could train right now has nobody, the last free places are held for it, one each; a class whose building is missing, unfinished or forfeited holds nothing back. Heroes are outside this count, one of each kind.`),
      para(`Rising prices: every ${RECRUIT.every} soldiers or heroes a town recruits raise the price of the next by ${RECRUIT.stepPct}% (gold, wood, food, gems and stone, rounded up), to at most ${RECRUIT.maxPct}% of the base price. ${plural(wk)} always cost the base price.`),
      para(`Workforce: the ${f.buildings.keep.toLowerCase()} trains ${plural(wk).toLowerCase()}, up to ${WORKFORCE.target} (one more for each staffed building at work). A town with fewer than ${WORKFORCE.min} at work holds back a ${wk.toLowerCase()}'s price and bed before any soldier. Up to ${WORKFORCE.waveMax} march with each wave, never leaving fewer than ${WORKFORCE.min} at work.`),
      para(`Beds: every unit takes beds (shown below); farms and the ${f.buildings.keep.toLowerCase()} provide them (${BUILDINGS.farm.food} a farm, ${BUILDINGS.keep.food} the ${f.buildings.keep.toLowerCase()}). With Military drill researched and the forge standing, soldiers' and heroes' gold and wood cost 15% less.${s === 0 ? ` A racked bow from the fletcher's yard covers ${JOBS.range.save} wood of the next archer.` : ''}`),
      para(`One of each building per town, standing or under construction; only farms and watchtowers repeat. A destroyed building may be built again at full price.`)));
    const cards = el('div', 'gd-cards gd-units');
    for (const type of CLASSES) {
      const u = UNITS[type], c = el('article', 'gd-card'), h = el('h5'), bt = u.building, B = BUILDINGS[bt], tid = techFor(bt); c.dataset.type = type;
      h.append(icon(UNIT_ICON[type], s), el('span', null, f.units[type])); c.append(h);
      c.append(para('Base price', 'gd-k'), costCells(u));
      const how = type === 'worker' ? `Trained at the ${f.buildings.keep.toLowerCase()} from the start` : bt === 'barracks' ? `${f.buildings.barracks}: built automatically, construction ${price(B)} · ${B.time}s` : `${f.buildings[bt]}: research ${tid ? TECH[tid].name[s] : '?'}, then construction ${price(B)} · ${B.time}s`;
      const ex = Object.values(GROUPS).find(G => Object.values(G.options).includes(type));
      c.append(dl([['Trained at', how], ['Training', `${u.time}s`], ['Beds', String(u.food)], ['Cap', type === 'worker' ? `${WORKFORCE.target} (+1 per staffed building)` : String(ARMY_CAPS[type])],
        ['Health', String(u.hp)], ['Damage', u.dmg ? `${u.dmg} every ${u.cd}s` : 'none: support only'], ['Range', `${u.range} cells`],
        ['Choice', ex ? `${ex.name}: forfeited if the other option is researched` : null]]));
      if (on()) { const st = el('p', 'gd-state'); st.dataset.type = type; c.append(st); }
      cards.append(c);
    }
    out.push(section('Every class', cards));
    const tb = el('table', 'gd-table'), cap = el('caption', null, 'Price of the next soldier or hero, by how many the town has recruited'), hr = el('tr');
    hr.append(el('th', null, 'Recruited'), el('th', null, 'Price'), el('th', null, f.units.melee));
    const thead = el('thead'); thead.append(hr); const tbody = el('tbody');
    for (let n = 0; ; n += RECRUIT.every) {
      const p = recruitPct(n), r = el('tr'), cost = {};
      for (const k of costResources) {
        if (UNITS.melee[k]) cost[k] = Math.ceil(UNITS.melee[k] * p / 100 - 1e-9);
      }
      r.append(el('td', null, n === 0 ? `0–${RECRUIT.every - 1}` : `${n}–${n + RECRUIT.every - 1}${p >= RECRUIT.maxPct ? '+' : ''}`),
        el('td', null, `${p}%`), el('td', null, price(cost)));
      tbody.append(r);
      if (p >= RECRUIT.maxPct) break;
    }
    tb.append(cap, thead, tbody); const scroller = el('div', 'gd-tablewrap'); scroller.append(tb); out.push(section('Rising prices', scroller));
    const bl = el('table', 'gd-table'), bh = el('tr'); bh.append(el('th', null, 'Building'), el('th', null, 'Construction'), el('th', null, 'Time'), el('th', null, 'Health'), el('th', null, 'Beds'));
    const bth = el('thead'); bth.append(bh); const bb = el('tbody');
    for (const [type, B] of Object.entries(BUILDINGS)) { if (type === 'keep') continue; const r = el('tr'); r.append(el('td', null, f.buildings[type]), el('td', null, price(B)), el('td', null, B.time + 's'), el('td', null, String(B.hp)), el('td', null, String(B.food || '–'))); bb.append(r); }
    bl.append(el('caption', null, 'Construction is paid when the site is laid out and raised by workers'), bth, bb); const bw = el('div', 'gd-tablewrap'); bw.append(bl); out.push(section('Buildings', bw));
    return out;
  }
  function classLine(type) {
    const G = g(), s = side, f = F(), head = G.census(s), c = G.unitCost(s, type), lost = G.forfeitedUnit(s, type);
    const cap = type === 'worker' ? G.workerCap(s) : ARMY_CAPS[type], n = type === 'worker' ? head.workers : head.roles[type];
    if (lost) return ['excluded', `Forfeited: ${TECH[lost].name[s]} was chosen`];
    const open = type === 'worker' || G.roleOpen(s, type), block = type === 'worker' ? (n >= cap ? 'class full' : null) : G.armyBlock(s, type, head);
    return [open ? (block ? 'locked' : 'ready') : 'locked', `${n}/${cap} now · next costs ${price(c)}${!open ? ` · no finished ${f.buildings[UNITS[type].building].toLowerCase()}` : block ? ` · ${block}` : ''}`];
  }

  // ---------- Heroes ----------
  function heroes() {
    const s = side, f = F(), tn = f.buildings.tavern, T = BUILDINGS.tavern, L = HERO_LEVELS, out = [intro('Heroes', [
      `Heroes are earned by loss: when enough soldiers of a class have fallen, the town may recruit that class's hero. This scroll only explains; heroes are recruited on their building's ring in battle, or by the town itself.`])];
    out.push(section('Summoning a hero',
      para(`Each needs a standing ${tn.toLowerCase()}, its own finished building, the price below, beds and training time. One of each kind at a time: living, in training or queued.`),
      para(`Casualties: the first hero of a kind needs the listed number of that class fallen; each replacement needs another full set of losses on top (the threshold is losses × (heroes of that kind recruited + 1)).`),
      para(`Ordering a hero while its building is busy pays now and queues the hero to start the moment the building is free; a building razed with one queued refunds it.`)));
    const cards = el('div', 'gd-cards gd-heroes');
    for (const [id, h] of Object.entries(HEROES)) {
      const u = UNITS[id], sig = SPELLS.sig[id], c = el('article', 'gd-card hero'), hd = el('h5'); c.dataset.hero = id;
      hd.append(icon('hero:' + id, s), el('span', null, h.names[s])); c.append(hd, para(h.ability + '.'));
      c.append(para('Base price', 'gd-k'), costCells(u));
      const cls = h.class === 'melee' ? plural(f.units.melee).toLowerCase() : plural(f.units[h.class]).toLowerCase();
      c.append(dl([['Casualties', `${h.losses} ${cls} fallen (another ${h.losses} for each replacement)`], ['Trained at', `${f.buildings[u.building]} · ${u.time}s`], ['Beds', String(u.food)],
        ['Health', `${u.hp} (+${pct(L.hp)}% a level)`], ['Damage', `${u.dmg} every ${u.cd}s (+${pct(L.dmg)}% a level)`], ['Range', `${u.range} cells`],
        ['Signature', `every ${sig.every}s, first ${SPELLS.sig.first}s after recruitment${sig.most ? `; up to ${sig.most} foes on the line` : ''}${sig.dmg ? `; ${sig.dmg} damage` : ''}`],
        ['Worth', `${XP[id]} xp to whoever fells it`]]));
      if (on()) { const st = el('p', 'gd-state'); st.dataset.hero = id; c.append(st); }
      cards.append(c);
    }
    out.push(section('The three heroes', cards));
    const powers = Object.values(data.GOD_POWERS || {}).filter(power => power.side === s);
    if (powers.length) out.push(section('God powers',
      para('Win a one-on-one hero duel to unlock your faction’s powers. Select a power beneath your health statue, then tap the battlefield.'),
      ...(s===1?[para('Off-duty Evil adults brawl with peers. Both earn a bounded lifetime blooded perk on a completed nonlethal bout; interrupted brawls earn nothing. These are separate from the sanctioned hero duels.')]:[]),
      ...powers.map(p => para(`${p.name} · ${p.cooldown}s cooldown. ${p.description} ${p.target}`))));
    out.push(section('Signatures and faction magic',
      para(`Both sides deal and heal the same amounts; the rider differs. ${s === 0 ? `Good's signatures ward allies within ${SPELLS.sig.wardR} of the blow: they take ${pct(SPELLS.ward.cut)}% less damage for ${SPELLS.ward.secs}s.` : `Evil's signatures curse those struck: they deal ${pct(SPELLS.curse.cut)}% less damage for ${SPELLS.curse.secs}s.`} Wards and curses refresh, never stack, and never touch neutral creeps.`),
      para(`Neutral camps fight heroes only; between waves a healthy hero hunts the camps on its own bank.`)));
    const up = UPGRADES.tavern;
    out.push(section(`The ${tn.toLowerCase()}`,
      para(`Built automatically and raised by workers: construction ${price(T)} · ${T.time}s · ${T.hp} hp. Heroes are recruited only while it stands.`),
      para(`A meal costs ${TAVERN.food} food, takes ${TAVERN.time}s and restores ${pct(TAVERN.heal * TAVERN.time)}% health; ${TAVERN.cooldown}s between meals. A hero at the table sits out the wave. Without a ${tn.toLowerCase()} or food, heroes recover slowly at their post.`),
      para(`Upgrade on its ring: ${up.name[s]}, ${up.text[s].toLowerCase()} Up to ${up.max} levels, from ${price(up.cost)}.`),
      ...(on() ? [Object.assign(el('p', 'gd-state'), { id: 'gd-tavern' })] : [])));
    const tb = el('table', 'gd-table'), hr = el('tr'); hr.append(el('th', null, 'Level'), el('th', null, 'Experience'), el('th', null, 'Health'), el('th', null, 'Damage'));
    const th = el('thead'); th.append(hr); const tbody = el('tbody');
    L.xp.forEach((x, i) => { const r = el('tr'); r.append(el('td', null, String(i + 1)), el('td', null, String(x)), el('td', null, `+${pct(L.hp * i)}%`), el('td', null, `+${pct(L.dmg * i)}%`)); tbody.append(r); });
    tb.append(el('caption', null, `Levels, up to ${L.xp.length}`), th, tbody); const tw = el('div', 'gd-tablewrap'); tw.append(tb);
    const xt = el('table', 'gd-table'), xr = el('tr'); xr.append(el('th', null, 'Felled'), el('th', null, 'Experience')); const xth = el('thead'); xth.append(xr); const xb = el('tbody');
    for (const [k, v] of Object.entries(XP)) { const r = el('tr'); r.append(el('td', null, f.units[k] || { bandit: 'Bandit', troll: 'Troll' }[k] || k), el('td', null, String(v))); xb.append(r); }
    xt.append(el('caption', null, 'Experience for a kill'), xth, xb); const xw = el('div', 'gd-tablewrap'); xw.append(xt);
    out.push(section('Progression', para(`Kills earn experience; helping with a kill (within ${L.window}s) earns ${pct(L.assist)}% of it.`), tw, xw));
    return out;
  }
  function heroLine(id) {
    const G = g(), s = side, f = F(), h = HEROES[id], S = G.sides[s], L = HERO_LEVELS.xp;
    const hero = G.units.find(u => u.s === s && u.type === id && u.hp > 0), training = G.buildings.find(b => b.s === s && b.hp > 0 && (b.train === id || b.next === id));
    const need = h.losses * ((S.heroRecruitments[id] || 0) + 1), losses = S.losses[h.class] || 0, cls = h.class === 'melee' ? plural(f.units.melee).toLowerCase() : plural(f.units[h.class]).toLowerCase();
    if (hero) return ['owned', `In the field · level ${hero.level}${hero.level >= L.length ? ' (max)' : ` · ${Math.floor(hero.xp)}/${L[hero.level]} xp`} · ${hero.kills} kills, ${hero.assists} assists`];
    if (training) return ['ready', training.train === id ? `Training · ${Math.ceil(training.timer)}s left` : 'Queued, paid'];
    if (losses < need) return ['locked', `${losses}/${need} ${cls} fallen · next costs ${price(G.unitCost(s, id))}`];
    return ['ready', `${!G.tavern(s) ? `Awaiting a ${f.buildings.tavern.toLowerCase()}` : !G.completed(s, UNITS[id].building) ? `Awaiting a ${f.buildings[UNITS[id].building].toLowerCase()}` : 'Casualties met'} · next costs ${price(G.unitCost(s, id))}`];
  }

  // ---------- live figures (read only, refreshed with the HUD) ----------
  function update() {
    if (!opened) return;
    for (const b of page.querySelectorAll('.gd-sheet .tech')) { b.classList.toggle('selected', sel === b.dataset.id); b.setAttribute('aria-pressed', sel === b.dataset.id); }
    if (!on()) { root.dataset.mode = 'rules'; setText(status, 'Rules of the war · start a match to see live figures'); return; }
    const G = g(), s = side, S = G.sides[s], f = F();
    root.dataset.mode = mine() ? 'own' : 'readonly';
    setText(status, `${mine() ? 'Your town' : me() < 0 ? 'Spectating' : 'Enemy town'} · battle paused · read only`);
    const head = G.census(s), liveLine = page.querySelector('#gd-live'), now = G.recruitPct(s), toNext = RECRUIT.every - S.recruited % RECRUIT.every;
    if (liveLine) { liveLine.dataset.recruited = S.recruited; liveLine.dataset.pct = now; setText(liveLine, `${f.name}, live: ${head.food}/${head.cap} beds · army ${head.army}/${RULES.armyCap} · ${head.workers} ${plural(f.units.worker).toLowerCase()} · ${S.recruited} recruited, prices at ${now}%${now >= RECRUIT.maxPct ? ' (the limit)' : `, next rise in ${toNext}`}`); }
    for (const li of page.querySelectorAll('#gd-res li')) { const v = Math.floor(S[li.dataset.k] ?? 0); setText(li.querySelector('b'), v); li.dataset.n = v; }
    for (const b of page.querySelectorAll('.gd-sheet .tech')) { const st = G.techState(s, b.dataset.id); if (b.dataset.st !== st) { b.dataset.st = st; b.classList.remove('owned', 'ready', 'saving', 'locked', 'excluded'); b.classList.add(st); } }
    for (const e of page.querySelectorAll('.gd-edges line')) e.classList.toggle('active', e.dataset.from === 'root' || G.has(s, e.dataset.from));
    for (const p of page.querySelectorAll('.gd-state')) {
      if (p.id === 'gd-tavern') continue; // the tavern has its own live status below
      const [st, text] = p.dataset.id ? techLine(p.dataset.id) : p.dataset.type ? classLine(p.dataset.type) : p.dataset.hero ? heroLine(p.dataset.hero) : upLine(p.dataset.up);
      p.className = 'gd-state ' + st; setText(p, text);
      if (p.dataset.type || p.dataset.hero) p.dataset.cost = JSON.stringify(G.unitCost(s, p.dataset.type || p.dataset.hero)); // the figure recruit() would debit now
    }
    const tav = page.querySelector('#gd-tavern');
    if (tav) { const b = G.buildings.find(x => x.s === s && x.type === 'tavern' && x.hp > 0), tn = f.buildings.tavern; tav.className = 'gd-state ' + (b && b.done ? 'owned' : 'locked'); setText(tav, `${tn}: ${b ? (b.done ? `open · ${Math.round(b.hp)}/${Math.round(b.max)} hp` : Math.floor(b.progress * 100) + '% built') : 'none standing'}`); }
    const act = page.querySelector('#gd-act');
    if (act && sel) { const [st, text] = techLine(sel); act.className = st; setText(act, text); }
    for (const li of page.querySelectorAll('#gd-note .cost li')) li.classList.toggle('short', mine() && G.techState(s, sel) !== 'owned' && (S[li.dataset.k] ?? 0) < +li.dataset.n);
  }
  function upLine(k) { const G = g(), st = G.upState(side, k), n = G.upBought(side, k), U = UPGRADES[k]; return [st, `Level ${n}${U.max == null ? '' : `/${U.max}`} · ${st === 'owned' ? 'every level bought' : st === 'excluded' ? 'forfeited' : st === 'locked' ? 'locked: needs ' + U.req.map(r => TECH[r].name[side]).join(' + ') : `next level ${price(G.upCost(side, k))}`}`]; }

  // When not live, the selection still works on the bare rules; `update` keeps the detail text without states.
  return {
    open, close, update, isOpen: () => opened, get side() { return side; }, get tab() { return tab; }, get zoom() { return zoom; }, get selected() { return sel; },
  };
}
