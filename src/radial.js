// Building radial menu: a small ring of one building's own upgrades, opened by tapping that building on the battlefield.
// A tap previews. A second tap or Confirm buys an eligible offer while the battle runs.
import { TECH, FACTIONS, UNITS, GROUPS, HEROES, JOBS } from './data.js';
import { icon, displayResources, resourceLabels, costResources } from './icons.js';
import { roofOf } from './view.js';

const MARGIN = 8, SLOP = 12, SETTLE = 250, DOUBLE_TAP = 550;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const setText = (e, v) => { v = v == null ? '' : String(v); if (e.textContent !== v) e.textContent = v; e.hidden = !v; };
export const price = c => costResources.filter(k => c[k]).map(k => `${c[k]} ${resourceLabels[k].toLowerCase()}`).join(' · ');
const unitOf = type => Object.keys(UNITS).find(u => UNITS[u].building === type && !HEROES[u]) || null; // the ordinary troop a building trains

// What a staffed building's worker is doing and what it holds, in a line.
function jobLine(g, b, F) {
  if(b.type==='shipyard'&&b.done&&g.naval){const q=g.naval.queue[b.s],ships=g.naval.ships.filter(a=>a.s===b.s&&a.hp>0);return q.length?'Building '+q[0].type+' · '+Math.ceil(q[0].left)+'s · '+ships.length+' ships afloat':ships.length+' ships afloat';}
  const J = JOBS[b.type]; if (!J || !b.done) return '';
  if (!g.jobOpen(b)) return '';
  const w = g.staff(b), who = F.units.worker, c = w && w.cargo, out = [w ? `${who} at work${c ? ' · carrying ' + ({ flour: 'flour', loaf: 'a loaf', basket: 'a basket to the mill', goods: 'goods to the keep', bolt: 'a heavy bolt to a crossbowman', fish: 'fish home' }[c.kind] || c.kind) : ''}` : `Waiting for a free ${who.toLowerCase()}`];
  if (b.type === 'bakery') { out.push(`${b.stock || 0}/${J.stock} loaves`); if (b.dough) out.push(`baking ${Math.floor(100 * b.bake / J.bake)}%`); if (!g.finished(b.s, 'mill')) out.push('needs a standing mill for flour'); }
  if (b.type === 'range') { out.push(`${b.rack || 0}/${J.stock} ${b.s ? 'heavy bolts' : 'bows'} racked`); if (b.stave) out.push(`making ${Math.floor(100 * b.make / J.make)}%`); out.push(b.s ? `${g.units.filter(u => u.s === b.s && u.bolt && u.hp > 0).length} ${F.units.ranged.toLowerCase()}s loaded` : `each racked bow saves ${J.save} wood on an archer`); }
  if (b.type === 'market') { const T = g.sides[b.s].trade; out.push(T ? `order ${T.stage === 'carry' ? 'on its way to the keep' : 'on the stall'}` : g.time < g.sides[b.s].tradeAt ? `next order in ${Math.ceil(g.sides[b.s].tradeAt - g.time)}s` : 'ready for an order'); }
  if (b.type === 'orchard') out.push(`crop ${Math.floor(100 * (b.grow || 0))}% · ${g.sides[b.s].econ.fruit} food picked so far`);
  if (b.type === 'fishery') {
    const f = w && w.fishing, n = c && c.kind === 'fish' ? c.n : 0;
    if (f) out.push({ home: 'at the house', out: 'walking to the river', wait: 'line in the water', reel: 'a fish on the line', back: 'carrying the catch home', flee: 'run home from danger' }[f.phase] || '');
    out.push(`${n}/${g.fishHaul(b.s)} in the creel · ${g.sides[b.s].econ.landed} fish landed, ${g.sides[b.s].econ.fishFood} food`);
  }
  return out.join(' · ');
}
export function makeRadial({ root, view, sim, me, over, buy, onClose }) {
  // root: the #radial element. sim(), me(), over(): live game state. buy(b, id): the purchase, returns true on success.
  let b = null, sel = null, selAt = 0, press = null, key = '', anchor = null;
  const link = el('div', 'rd-link'), ring = el('div', 'rd-ring'), hub = el('div', 'rd-hub'), hubPct = el('b'), hubSub = el('span');
  const card = el('div', 'rd-card'), head = el('header'), titles = el('div'), title = el('b', 'rd-title'), sub = el('span', 'rd-sub'), close = el('button', 'rd-x', 'Close');
  const text = el('p', 'rd-text'), cost = el('ul', 'resources cost rd-cost'), req = el('p', 'rd-req'), warn = el('p', 'rd-warn'), state = el('p', 'rd-state'), confirm = el('button', 'rd-confirm');
  hub.append(hubPct, hubSub); ring.append(hub); titles.append(title, sub); head.append(titles, close);
  card.append(head, text, cost, req, warn, state, confirm); root.replaceChildren(link, ring, card);
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-labelledby', 'rd-title'); title.id = 'rd-title'; card.setAttribute('aria-live', 'polite');
  close.setAttribute('aria-label', 'Close building menu'); confirm.type = 'button';
  // Nothing on the ring reaches the battlefield below it: no pan, no pinch, no page zoom, no scroll.
  root.addEventListener('wheel', e => e.preventDefault(), { passive: false });
  root.addEventListener('contextmenu', e => e.preventDefault());
  close.onclick = () => api.close();

  const mine = () => !!b && b.s === me() && !over();
  const tag = () => !b ? '' : over() ? 'The battle is over' : me() < 0 ? 'Spectating · view only' : b.s !== me() ? 'Enemy town · view only' : '';
  const names = () => FACTIONS[b.s];

  // A press counts only if it began on this control, stayed put and was not cancelled: a drag that ends on a wedge,
  // the tap that opened the ring or a finger that wandered in from the map never selects or buys.
  let previousTap = null;
  const resetGesture = () => { press = null; previousTap = null; };
  const pointers = new Set();
  window.addEventListener('blur', () => { pointers.clear(); resetGesture(); });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, e => pointers.delete(e.pointerId), true);
  }
  window.addEventListener('pointerdown', e => {
    pointers.add(e.pointerId);
    if (press || pointers.size > 1 || !e.isPrimary || e.button !== 0 || e.target.closest?.('.rd-opt')?.dataset.id !== previousTap?.id) resetGesture();
  }, true);
  const track = btn => {
    btn.onpointerdown = e => {
      if (pointers.size === 1 && e.isPrimary && e.button === 0) {
        press = { btn, pointer: e.pointerId, x: e.clientX, y: e.clientY, start: performance.now() };
        btn.setPointerCapture(e.pointerId);
      }
    };
    btn.onpointermove = e => {
      if (press?.pointer === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) resetGesture();
    };
    btn.onpointerup = e => {
      if (press?.pointer === e.pointerId) press.released = true;
    };
    btn.onpointercancel = resetGesture;
    btn.onkeydown = e => { if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault(); }; // a held key is one activation
  };
  const fair = (btn, e) => { // was this click one intentional activation of btn?
    if (!e.detail) { resetGesture(); return true; } // keyboard (Enter / Space on the focused button)
    const p = press; press = null;
    return !!p && p.btn === btn && p.released && performance.now() - p.start < 700 && Math.hypot(e.clientX - p.x, e.clientY - p.y) <= SLOP;
  };
  track(confirm);
  confirm.onclick = e => {
    previousTap = null;
    if (!fair(confirm, e) || !b || !sel || !mine() || confirm.disabled || performance.now() - selAt < (e.detail ? SETTLE : 0)) return;
    const id = sel; confirm.disabled = true; // one press, one purchase: the button stays dead until the state is redrawn
    buy(b, id); key = ''; api.update();
  };

  function wedges() {
    for (const w of ring.querySelectorAll('.rd-opt')) w.remove();
    const s = b.s, ids = sim().offers(b.type), n = ids.length, RADIUS = parseFloat(getComputedStyle(root).getPropertyValue('--rd-r')) || 66; // the ring size CSS chose for this screen
    ring.classList.toggle('empty', !n); ring.style.setProperty('--n', n);
    ids.forEach((id, i) => {
      const t = TECH[id], w = el('button', 'rd-opt'), a = -Math.PI / 2 + i * 2 * Math.PI / n, label = t ? t.name[s] : sim().offer(s, b, id).name;
      w.type = 'button'; w.dataset.id = id; w.style.left = `calc(50% + ${Math.cos(a) * RADIUS}px)`; w.style.top = `calc(50% + ${Math.sin(a) * RADIUS}px)`;
      if (t && t.group) w.classList.add('excl');
      w.append(icon(id, s), el('i', 'bang', '!')); w.setAttribute('aria-label', label); w.title = label;
      track(w);
      w.onclick = e => {
        const last = previousTap;
        previousTap = null;
        if (!fair(w, e)) return;
        const now = performance.now();
        api.select(id);
        if (!e.detail) return;
        if (last?.id === id && now - last.at <= DOUBLE_TAP) {
          if (now - last.at < 65) return;
          if (mine() && b.done && w.dataset.st === 'ready') buy(b, id);
        } else {
          previousTap = { id, at: now };
        }
      };
      ring.append(w);
    });
  }
  function costList(c, S, check) {
    const rows = [];
    for (const k of displayResources) if (c[k]) {
      const li = el('li'), i = el('i', k), sr = el('span', 'sr', resourceLabels[k]), n = el('b', null, c[k]);
      i.setAttribute('aria-hidden', 'true'); li.title = resourceLabels[k]; li.dataset.k = k; li.classList.toggle('short', check && (S[k] ?? 0) < c[k]); li.append(i, sr, n); rows.push(li);
    }
    cost.replaceChildren(...rows); cost.hidden = !rows.length;
  }
  function status() { // the building itself: health or construction, and what it trains
    const g = sim(), F = names(), pct = Math.round(100 * (b.done ? b.hp / b.max : b.progress));
    setText(hubPct, `${pct}%`); setText(hubSub, b.done ? 'health' : 'built');
    const unit = b.type === 'keep' ? 'worker' : unitOf(b.type), lines = [];
    if (!b.done) lines.push(`Under construction: ${Math.floor(b.progress * 100)}%`);
    else if (b.train) lines.push(`Training ${F.units[b.train]} · ${Math.ceil(b.timer)}s${b.next ? ` · then ${F.units[b.next]} (paid)` : ''}`);
    if (unit && b.done) {
      const lost = g.forfeitedUnit(b.s, unit);
      lines.push(lost ? `${F.units[unit]}s forfeited: ${TECH[lost].name[b.s]} was chosen` : `Trains ${F.units[unit]}s · ${price(g.unitCost(b.s, unit))}`);
    }
    const job = jobLine(g, b, F); if (job) lines.push(job);
    if (b.type === 'keep') { const S = g.sides[b.s]; lines.push(`${S.food}/${S.cap} units · ${costResources.map(k => `${Math.floor(S[k] ?? 0)} ${resourceLabels[k].toLowerCase()}`).join(' · ')}`); }
    return lines.join('. ');
  }
  function render() {
    const g = sim(), s = b.s, S = g.sides[s], F = names(), note = tag();
    for (const w of ring.querySelectorAll('.rd-opt')) {
      const id = w.dataset.id, t = TECH[id], o = t ? null : g.offer(s, b, id), st = t ? g.techState(s, id) : o.st, look = { pending: 'owned', busy: 'locked', cooldown: 'saving' }[st] || st;
      w.dataset.st = st; w.className = `rd-opt ${look}${t && t.group ? ' excl' : ''}${sel === id ? ' selected' : ''}${mine() && b.done && st === 'ready' ? ' can' : ''}`;
      w.setAttribute('aria-pressed', sel === id); w.title = t ? t.name[s] : o.name; w.setAttribute('aria-label', `${w.title}: ${st === 'excluded' ? 'forfeited' : st}`);
    }
    setText(title, F.buildings[b.type]); setText(sub, note || (b.s === me() ? 'Your town' : ''));
    if (!sel) {
      const n = g.offers(b.type).length;
      setText(text, status()); setText(req, n ? (mine() ? 'Tap an option to preview its cost. Tap it again promptly or choose Confirm to buy.' : 'Tap an option to inspect it.') : 'No upgrades are bought here.');
      cost.hidden = true; setText(warn, ''); setText(state, ''); confirm.hidden = true; return;
    }
    if (!TECH[sel]) { // a barter order or a hero: the simulation describes it and re-checks it on Confirm
      const o = g.offer(s, b, sel), act = o.cancel ? 'Cancel order · refund' : `Confirm · ${price(o.cost)}`;
      setText(text, `${o.name}: ${o.text}`); costList(o.cost, S, mine() && o.st !== 'pending'); setText(req, o.req || ''); setText(warn, '');
      setText(state, note || o.why || (o.st === 'ready' ? 'Ready' : '')); state.className = 'rd-state ' + (note ? 'readonly' : { pending: 'owned', busy: 'locked', cooldown: 'locked' }[o.st] || o.st);
      confirm.disabled = !(mine() && b.done && (o.st === 'ready' || o.cancel)); setText(confirm, act); confirm.hidden = !mine() || (o.st === 'pending' && !o.cancel) || o.st === 'owned';
      confirm.setAttribute('aria-label', o.cancel ? `Cancel ${o.name} and refund it` : `Confirm ${o.name} for ${price(o.cost)}`);
      return;
    }
    const t = TECH[sel], st = g.techState(s, sel), lost = g.forfeit(s, sel);
    setText(text, `${t.name[s]}: ${t.text[s]}`);
    costList(t.cost, S, mine() && st !== 'owned');
    const reqs = t.req.map(r => Array.isArray(r) ? '(' + r.map(k => TECH[k].name[s]).join(' or ') + ')' : TECH[r].name[s]);
    setText(req, reqs.length ? 'Requires ' + reqs.join(' + ') : 'No prerequisites');
    const rivals = t.group ? Object.keys(GROUPS[t.group].options).filter(o => o !== sel) : [];
    setText(warn, st === 'excluded' ? `Forfeited: ${TECH[lost].name[s]} was chosen. This choice is final for the battle.` : t.group && st !== 'owned' ? `Exclusive choice: taking it forfeits ${rivals.map(o => TECH[o].name[s]).join(' and ')} for the rest of the battle.` : '');
    const missing = t.req.filter(r => !(Array.isArray(r) ? r.some(k => S.tech.has(k)) : S.tech.has(r))).map(r => Array.isArray(r) ? r.map(k => TECH[k].name[s]).join(' or ') : TECH[r].name[s]);
    if (t.after && !S.built.has(t.after)) missing.push(`a finished ${F.buildings[t.after].toLowerCase()}`);
    const why = st === 'owned' ? 'Researched' : st === 'excluded' ? 'Locked for this battle' : st === 'locked' ? 'Locked: needs ' + missing.join(' + ') : !b.done ? 'Available once the building is finished' : st === 'saving' ? 'Not enough resources yet' : '';
    setText(state, note || why);
    state.className = 'rd-state ' + (note ? 'readonly' : st);
    const can = mine() && b.done && st === 'ready';
    confirm.disabled = !can; setText(confirm, `Confirm · ${price(t.cost)}`); confirm.hidden = !mine() || st === 'owned' || st === 'excluded';
    confirm.setAttribute('aria-label', `Confirm research of ${t.name[s]} for ${price(t.cost)}`);
  }
  // Keep the ring on the building and the whole menu on screen: the ring centres on the roof; the card goes below,
  // above, right or left, whichever fits; then the group shifts inside the viewport so every control stays reachable.
  function place() {
    const p = view.screen(b.x + b.w / 2, roofOf(b) + 0.3, b.y + b.h / 2), vv = window.visualViewport;
    const vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight, rs = ring.offsetWidth, cw = card.offsetWidth, ch = card.offsetHeight;
    const rx = p[0] - rs / 2, ry = p[1] - rs / 2, gap = 4;
    const modes = [['below', rx + rs / 2 - cw / 2, ry + rs + gap], ['above', rx + rs / 2 - cw / 2, ry - ch - gap], ['right', rx + rs + gap, ry + rs / 2 - ch / 2], ['left', rx - cw - gap, ry + rs / 2 - ch / 2]];
    let best = null;
    for (const [m, cx, cy] of modes) {
      const L = Math.min(rx, cx), T = Math.min(ry, cy), R = Math.max(rx + rs, cx + cw), B = Math.max(ry + rs, cy + ch);
      const fits = R - L <= vw - 2 * MARGIN && B - T <= vh - 2 * MARGIN, off = Math.max(0, MARGIN - L) + Math.max(0, R - vw + MARGIN) + Math.max(0, MARGIN - T) + Math.max(0, B - vh + MARGIN);
      const score = (fits ? 0 : 1e6) + off; if (!best || score < best.score) best = { m, cx, cy, L, T, R, B, score };
    }
    let sx = 0, sy = 0; // right and bottom first, so when space is short the left and top edges win
    if (best.R > vw - MARGIN) sx = vw - MARGIN - best.R; if (best.L + sx < MARGIN) sx = MARGIN - best.L;
    if (best.B > vh - MARGIN) sy = vh - MARGIN - best.B; if (best.T + sy < MARGIN) sy = MARGIN - best.T;
    const lx = rx + sx, ly = ry + sy, kx = best.cx + sx, ky = best.cy + sy;
    ring.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly)}px)`;
    card.style.transform = `translate(${Math.round(kx)}px, ${Math.round(ky)}px)`;
    // Decoration only: an inlaid band from the hub's rim to the slab edge that faces it, so side colour and detail read as one piece.
    const hx = lx + rs / 2, hy = ly + rs / 2, cl = kx, ct = ky, cr = kx + cw, cb = ky + ch;
    let ax = hx, ay = hy;
    if (best.m === 'below') { ax = Math.min(Math.max(hx, cl + 14), cr - 14); ay = ct; }
    else if (best.m === 'above') { ax = Math.min(Math.max(hx, cl + 14), cr - 14); ay = cb; }
    else if (best.m === 'right') { ax = cl; ay = Math.min(Math.max(hy, ct + 14), cb - 14); }
    else { ax = cr; ay = Math.min(Math.max(hy, ct + 14), cb - 14); }
    const dx = ax - hx, dy = ay - hy, d = Math.hypot(dx, dy), run = d - 40;
    if (run > 2) { link.style.width = `${Math.round(run)}px`; link.style.transform = `translate(${Math.round(hx + dx / d * 40)}px, ${Math.round(hy + dy / d * 40)}px) rotate(${Math.atan2(dy, dx)}rad)`; }
    else link.style.width = '0px';
    root.dataset.mode = best.m; anchor = p;
  }

  const api = {
    get building() { return b; }, get selected() { return sel; }, get anchor() { return anchor; },
    isOpen: () => !!b,
    open(target, id = null) {
      if (!target) return;
      b = target; sel = null; key = ''; resetGesture();
      root.hidden = false; root.className = 'open ' + FACTIONS[b.s].id; root.dataset.side = b.s; root.dataset.type = b.type; root.dataset.mode = '';
      wedges(); if (id && sim().offers(b.type).includes(id)) api.select(id); else api.update();
      const first = id && !confirm.hidden && !confirm.disabled ? confirm : ring.querySelector(id ? `.rd-opt[data-id="${id}"]` : '.rd-opt') || close; first.focus({ preventScroll: true });
    },
    select(id) { if (!b) return; sel = id; selAt = performance.now(); key = ''; api.update(); },
    close() { if (!b) return; b = null; sel = null; press = null; root.hidden = true; root.className = ''; if (root.contains(document.activeElement)) document.activeElement.blur(); onClose && onClose(); },
    // Live refresh: called every HUD tick. Redraws only when what is shown has changed, so focus and presses survive.
    update() {
      if (!b) return;
      const g = sim();
      if (b.hp <= 0 || !g.buildings.includes(b)) return api.close();
      const S = g.sides[b.s], ids = g.offers(b.type);
      const k = [sel, me(), over(), b.done, Math.floor(b.progress * 100), Math.round(100 * b.hp / b.max), b.train, b.next, b.train && Math.ceil(b.timer), S.food, S.cap,
        ...costResources.map(r => Math.floor((S[r] ?? 0) * 10)), ...ids.map(id => TECH[id] ? g.techState(b.s, id) : (({ st, why, cancel }) => st + why + cancel)(g.offer(b.s, b, id))), jobLine(g, b, FACTIONS[b.s])].join();
      if (k !== key) { key = k; render(); }
      place();
    },
    follow() { if (b) place(); }, // every frame: the camera may have moved
  };
  root.hidden = true;
  return api;
}
