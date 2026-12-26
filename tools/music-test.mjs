// Music regressions in a real browser, through the real menu with real clicks and taps: nothing sounds before a gesture,
// Music and Sound switch independently and are remembered, each faction gets its own score, a new battle restarts it and
// Resume leaves it alone, a spectator's score follows the camera slowly, a hidden tab goes quiet, and neither audio nodes
// nor timers pile up. It also renders 28-second previews with the game's own synthesis (src/music.js render), checks the
// files, and renders every instrument alone to prove each one is really heard.
// Needs Playwright on NODE_PATH. node tools/music-test.mjs [port]   STRGL_SHOTS=dir saves screenshots, STRGL_PREVIEWS=dir moves the previews,
// STRGL_ONLY=previews|desktop|android runs one part, STRGL_ANGLE=metal draws on the GPU.
import { launchFixtureBrowser, startServer, devices, selectDevices, pressControl } from './browser-support.mjs';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await startServer(process.argv[2] ?? '0');
const url = `http://127.0.0.1:${server.address().port}/?seed=7`;
const shots = process.env.STRGL_SHOTS, out = process.env.STRGL_PREVIEWS || '/tmp/strgl-music-chip-previews';
if (shots) mkdirSync(shots, { recursive: true }); mkdirSync(out, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0, browser;

// Test-only taps, installed before the game loads: each bus that reaches the speakers also feeds its own analyser, every
// interval and audio context is counted. The game's own code is untouched. The effects bus connects first (audio.js wake)
// and the music master second (music.js rig), so `peak` and `rms` are the score alone and `sfx` is the effects alone:
// a battle's own noises cannot pass for music, or hide it.
function probe() {
  const connect = AudioNode.prototype.connect, set = window.setInterval, clear = window.clearInterval, live = new Set();
  window.__ctxs = [];
  for (const k of ['AudioContext', 'webkitAudioContext']) if (window[k]) { const C = window[k]; window[k] = class extends C { constructor(...a) { super(...a); window.__ctxs.push(this); } }; }
  AudioNode.prototype.connect = function (to, ...a) {
    if (to === this.context.destination && this.context instanceof BaseAudioContext && !(this.context instanceof OfflineAudioContext)) { const t = this.context.createAnalyser(); t.fftSize = 8192; (this.context.__taps ||= []).push(t); connect.call(this, t); }
    return connect.call(this, to, ...a);
  };
  window.setInterval = (...a) => { const id = set(...a); live.add(id); return id; }; window.clearInterval = id => { live.delete(id); clear(id); };
  window.__intervals = () => live.size;
  const read = t => { if (!t) return [0, 0]; const b = new Float32Array(8192); t.getFloatTimeDomainData(b); let s = 0, p = 0; for (const v of b) { s += v * v; p = Math.max(p, Math.abs(v)); } return [Math.sqrt(s / b.length), p]; };
  window.__level = () => { const t = window.__ctxs[0]?.__taps || [], [rms, peak] = read(t[1]); return { rms, peak, sfx: read(t[0])[1], taps: t.length }; };
}

async function suite(name, opts) {
  const touch = !!opts.hasTouch, ctx = await browser.newContext(opts), errors = [], done = [];
  await ctx.addInitScript(probe);
  let page;
  const open = async () => { page = await ctx.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text())); await page.goto(url); await page.waitForFunction(() => globalThis.__strgl && __strgl.sim); };
  const press = sel => pressControl(page,sel,touch);
  const audio = () => page.evaluate(() => ({ ...__strgl.audio, intervals: __intervals(), ctxs: __ctxs.length, ...__level() }));
  const btn = id => page.evaluate(id => { const b = document.querySelector(id); return { text: b.textContent, pressed: b.getAttribute('aria-pressed'), on: b.classList.contains('on'), role: b.tagName, w: b.scrollWidth <= b.clientWidth + 1 }; }, id);
  const loud = async (ms = 1500) => { let m = 0; for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) m = Math.max(m, (await audio()).peak); return m; };
  const until = (f, arg, timeout = 15000) => page.waitForFunction(f, arg, { timeout, polling: 100 });
  const menu = async () => { await press('#menu'); await page.waitForSelector('#title.open'); };
  const shot = async n => { if (shots) await page.screenshot({ path: `${shots}/music-${name}-${n}.png` }); };
  const note = []; // figures for the report
  try {
    await open();
    // ---- nothing before a gesture; the menu shows two separate, labelled switches ----
    let a = await audio(); assert.equal(a.state, 'none', 'no audio context may exist before the player touches the page'); assert.equal(a.ctxs, 0);
    const base = a.intervals;
    assert.deepEqual(await btn('#mute'), { text: 'Sound on', pressed: 'true', on: true, role: 'BUTTON', w: true }); assert.deepEqual(await btn('#music'), { text: 'Music on', pressed: 'true', on: true, role: 'BUTTON', w: true });
    await page.evaluate(()=>{globalThis.__musicRandom=Math.random;Math.random=()=>.99;});
    await press('#settings-open');await until(()=>__strgl.audio.menu&&__strgl.audio.voices>0);
    await page.evaluate(()=>{Math.random=__musicRandom;delete globalThis.__musicRandom;});
    const menuTheme=(await audio()).theme;assert.equal(menuTheme,0,'same score ID on title and Good match still uses two independent playheads');assert.equal((await audio()).ctxs,1);
    await press('#music'); assert.deepEqual(await btn('#music'), { text: 'Music off', pressed: 'false', on: false, role: 'BUTTON', w: true }); assert.equal((await btn('#mute')).text, 'Sound on', 'Music must not switch Sound');
    await shot('menu-music-off');
    await until(()=>__strgl.audio.decks===0&&!__strgl.audio.timer);a=await audio();assert.equal(a.state,'running');assert.equal(a.decks,0);assert.equal(a.timer,false);assert.equal(a.intervals,base); // trusted menu gesture unlocks sound, Music off still silences it
    await press('#music'); assert.equal((await btn('#music')).text, 'Music on'); await shot('menu');
    await until(()=>__strgl.audio.menu&&__strgl.audio.voices>0);assert.equal((await audio()).theme,menuTheme);
    done.push('silent until a gesture; the menu shuffles its original scores; Sound and Music switches stay independent');

    // ---- Good: the player's faction picks the score ----
    await press('#sides [data-side="0"]');
    await until(() => __strgl.audio.state === 'running'&&!__strgl.audio.menu&&__strgl.audio.theme === 0 && __strgl.audio.voices > 0);
    await sleep(1500);a = await audio(); assert.equal(a.decks, 1); assert.equal(a.timer, true); assert.equal(a.intervals, base + 1, 'exactly one scheduler'); assert.equal(a.ctxs, 1); assert.equal(a.taps, 2, 'expected one effects bus and one music master at the speakers');
    await sleep(2500); const goodPeak = await loud(3000); assert.ok(goodPeak > 0.004, 'Good score is silent: ' + goodPeak); assert.ok(goodPeak < 0.14, 'Good score is too loud: ' + goodPeak);
    note.push(`Good live peak ${goodPeak.toFixed(3)}`);
    done.push('Good starts on the tap that begins the battle');

    // ---- Music off and on, independent of Sound ----
    await menu();const pausedMusic=await audio();assert.ok(pausedMusic.menu&&pausedMusic.matchTrack===0&&pausedMusic.matchBar>=2);
    await press('#music');await until(()=>__strgl.audio.decks===0&&!__strgl.audio.timer);
    a = await audio(); assert.equal(a.decks, 0, 'a muted score must be thrown away'); assert.equal(a.voices, 0); assert.equal(a.timer, false); assert.equal(a.intervals, base, 'the scheduler must stop'); assert.equal(a.state, 'running');
    assert.equal(a.peak, 0, 'music playback ended before the master output became silent');
    assert.equal(await loud(600), 0, 'music still sounds after Music off');
    // Exercise the real separate effects bus while music is muted.
    await page.evaluate(async()=>{(await import('./src/audio.js')).play('tech');});
    let effectsPeak=0;for(let i=0;i<10;i++){await sleep(60);const now=await audio();effectsPeak=Math.max(effectsPeak,now.sfx);assert.equal(now.peak,0,'sound effects opened the music master while muted');}
    assert.ok(effectsPeak>0.005,'Music off silenced the independent sound-effects bus');
    assert.equal((await btn('#mute')).text, 'Sound on'); assert.equal(await page.evaluate(() => localStorage.getItem('strgl.music')), '0');
    await press('#mute'); assert.deepEqual([(await btn('#mute')).text, (await btn('#music')).text], ['Sound off', 'Music off']);
    await press('#music'); await until(() => __strgl.audio.voices > 0);
    a = await audio();assert.ok(a.menu);assert.equal(a.theme,pausedMusic.theme);assert.equal(a.decks,1);assert.equal(a.intervals,base+1);assert.equal(a.matchBar,pausedMusic.matchBar,'menu playback does not advance match score');
    assert.deepEqual([(await btn('#mute')).text, (await btn('#music')).text], ['Sound off', 'Music on'], 'Sound must stay off while Music comes back');
    await sleep(1800); assert.ok(await loud(1500) > 0.004, 'music must play with Sound off');
    await press('#mute'); assert.equal((await btn('#mute')).text, 'Sound on');
    for (let i = 0; i < 10; i++) await press('#music'); // a burst of toggles ends where it began: on
    await sleep(1600); a = await audio(); assert.equal(a.decks, 1, 'toggling left ' + a.decks + ' decks'); assert.equal(a.intervals, base + 1, 'toggling left extra schedulers'); assert.ok(a.menu);assert.equal(a.matchBar,pausedMusic.matchBar);
    done.push('Music off is silent with no nodes or timer left; back on resumes; Sound is untouched either way; ten quick toggles leave one deck and one timer');

    // ---- Resume changes nothing; a new battle as Evil crossfades to Evil's score from the top ----
    const before = await audio(); await press('#resume'); await sleep(1500); a = await audio();
    assert.equal(a.decks,1);assert.equal(a.menu,false);assert.equal(a.theme,0);assert.ok(a.bar>=before.matchBar,'Resume must return to the match score, not restart it');
    await menu(); await press('#sides [data-side="1"]');
    await until(() => !__strgl.audio.menu&&__strgl.audio.theme === 1); a = await audio(); assert.ok(a.decks <= 2, 'crossfade is two decks at most'); assert.equal(a.bar, 0, 'a new battle starts the score from the top'); assert.equal(a.intervals, base + 1);
    await sleep(1700); a = await audio(); assert.equal(a.decks, 1, 'Good must be gone after the crossfade'); assert.equal(a.theme, 1);
    await sleep(2500); const evilPeak = await loud(3500); assert.ok(evilPeak > 0.004 && evilPeak < 0.14, 'Evil score level: ' + evilPeak); note.push(`Evil live peak ${evilPeak.toFixed(3)}`);
    await menu(); await press('#restart'); await until(() => !__strgl.audio.menu&&__strgl.audio.theme === 1 && __strgl.audio.bar === 0); await sleep(1700);
    a = await audio(); assert.equal(a.decks, 1, 'a second battle on the same side must not stack scores'); assert.equal(a.intervals, base + 1); assert.equal(a.ctxs, 1);
    done.push('Resume leaves the score alone; Evil crossfades in from bar 0; replaying restarts without stacking');

    // ---- nodes do not pile up ----
    await menu(); await press('[data-speed="4"]'); await press('#resume');
    const seen = []; for (let i = 0; i < 16; i++) { await sleep(1000); seen.push((await audio()).voices); }
    const early = Math.max(...seen.slice(0, 8)), late = Math.max(...seen.slice(8)); assert.ok(late <= early + 12 && late < 90, 'voices grow: ' + seen.join(' '));
    note.push(`Evil live sources over 16s: ${Math.min(...seen)}-${Math.max(...seen)}`);
    done.push('live source nodes stay bounded');

    // ---- a hidden tab: quiet, clock stopped, nothing left running; back again picks the score up ----
    const hide = v => page.evaluate(v => { Object.defineProperty(document, 'hidden', { get: () => v, configurable: true }); Object.defineProperty(document, 'visibilityState', { get: () => v ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    const barAt = (await audio()).bar; await hide(true); await sleep(1200);
    a = await audio(); assert.equal(a.state, 'suspended'); assert.equal(a.decks, 0); assert.equal(a.voices, 0); assert.equal(a.intervals, base, 'hidden tab keeps a timer');
    await hide(false); await until(() => __strgl.audio.state === 'running' && __strgl.audio.voices > 0);
    a = await audio(); assert.equal(a.theme, 1); assert.equal(a.decks, 1); assert.equal(a.intervals, base + 1); assert.ok(a.bar >= barAt, `score went back from bar ${barAt} to ${a.bar}`);
    await hide(true); await sleep(100); await hide(false); await sleep(1500); a = await audio(); assert.equal(a.state, 'running', 'a quick flick away must not leave audio suspended'); assert.equal(a.decks, 1); assert.equal(a.intervals, base + 1);
    done.push('hidden tab suspends audio with no deck or timer; returning resumes the same score');

    // ---- the battle ends: the score stops cleanly ----
    // Pin a real enemy melee strike at the one-hit keep, independent of whether
    // the AI has recruited its first soldier by this audio lifecycle checkpoint.
    const blow = await page.evaluate(() => {
      const s = __strgl.sim, k = s.sides[0].keep;
      // The tested audio transition needs a legal keep kill, never a strike during
      // the unrelated island truce. Release that fixture's active duel normally.
      if(s.duel.truce)s.closeChallenge(false);
      const bar = s.standing(1,'barracks') || s.place(1,'barracks',0,true);
      Object.assign(bar,{done:true,progress:1,hp:bar.max});
      const u=s.spawn(1,'melee',bar);
      Object.assign(u,{x:k.x+k.w+0.15,y:k.y+k.h/2,state:'march',target:k,cd:0});
      k.hp=1;const inRange=s.dist(u,k)<=s.range(u);
      if(inRange)s.attack(u,k);
      return {inRange,hp:k.hp,by:k.by};
    });
    assert.ok(blow.inRange && blow.hp<=0 && blow.by===1,'a real enemy strike must kill the keep: '+JSON.stringify(blow));
    await until(() => __strgl.sim.winner === 1, null, 60000); await sleep(1500);
    a = await audio(); assert.equal(a.want, -1); assert.equal(a.decks, 0, 'the score must stop when the battle ends'); assert.equal(a.voices, 0); assert.equal(a.intervals, base);
    await page.waitForSelector('#title.open', { timeout: 8000 });await until(()=>__strgl.audio.menu&&__strgl.audio.voices>0);
    assert.equal((await audio()).matchTrack,-1);done.push('battle score fades out when the keep falls; the results menu starts its shuffled score');

    // ---- the choice is remembered: reload with Music off, start, hear nothing; then switch it on ----
    await press('#music'); await page.close(); await open();
    assert.deepEqual(await btn('#music'), { text: 'Music off', pressed: 'false', on: false, role: 'BUTTON', w: true }); assert.equal((await btn('#mute')).text, 'Sound on');
    await press('#sides [data-side="0"]'); await until(() => __strgl.audio.state === 'running'); await sleep(800);
    a = await audio(); assert.equal(a.decks, 0); assert.equal(a.voices, 0); assert.equal(a.timer, false); assert.equal(a.want, 0);
    await menu(); await press('#music'); await until(() => __strgl.audio.menu&&__strgl.audio.voices > 0); assert.equal(await page.evaluate(() => localStorage.getItem('strgl.music')), '1');
    done.push('Music off survives a reload and a new battle stays silent until it is switched on');

    // ---- spectator: Good first, then whichever town the camera stays on; quick pans change nothing ----
    const followOff = async () => { if (await page.evaluate(() => __strgl.view.auto)) await press('#follow'); assert.equal(await page.evaluate(() => __strgl.view.auto), false); };
    const look = s => page.evaluate(s => { const v = strgl.view, k = strgl.sim.sides[s].keep; v.aim(k.x + k.w / 2, k.y + k.h / 2, true); }, s);
    // Watching a live battle keeps its camera and simulation; set the actual Good viewpoint before taking the spectator role.
    await followOff(); await look(0); await press('#watch');
    await until(() => !__strgl.audio.menu&&__strgl.audio.theme === 0 && __strgl.audio.bar === 0); const t0 = Date.now();
    await menu(); await followOff(); await press('#resume');
    for (let i = 0; i < 12; i++) { await look(i % 2 ? 0 : 1); await sleep(1000); assert.equal((await audio()).want, 0, 'a passing glance at the other town changed the score'); }
    await look(1); await sleep(8000); assert.equal((await audio()).want, 0, `score changed ${(Date.now() - t0) / 1000}s into the battle, inside the 25s hold`);
    await until(() => __strgl.audio.theme === 1, null, 12000); const t1 = Date.now(); assert.ok(t1 - t0 >= 24500, 'changed after only ' + (t1 - t0) + 'ms');
    a = await audio(); assert.ok(a.decks <= 2); await sleep(3400); a = await audio(); assert.equal(a.decks, 1, 'crossfade must finish with one deck'); assert.equal(a.intervals, base + 1);
    await look(0); await sleep(9000); assert.equal((await audio()).want, 1, 'changed straight back'); note.push(`spectator switched to Evil after ${((t1 - t0) / 1000).toFixed(1)}s and held`);
    done.push('spectator opens on Good, ignores quick pans, follows a camera that stays, and does not flip back');

    assert.deepEqual(errors, []);
    console.log(`ok   ${name} (${touch ? 'touch' : 'mouse'}): ${done.length} scenarios; ${note.join('; ')}`);
    for (const d of done) console.log('       - ' + d);
  } catch (e) { bad++; if (page) await shot('FAIL').catch(() => {}); console.log(`FAIL ${name}\n     ${e.message}\n     passed: ${done.join(', ')}\n     ${errors.join('\n     ')}`); }
  await ctx.close();
}

// ---------- previews: the real score through the real voices, written as WAV and then read back and measured ----------
const RATE = 48000;
function wav(ch) {
  const n = ch[0].length, b = Buffer.alloc(44 + n * 4); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[c][i])) * 32767), 44 + i * 4 + c * 2);
  return b;
}
function measure(file, wrapAt) {
  const b = readFileSync(file); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.readUInt32LE(24), RATE); assert.equal(b.readUInt16LE(22), 2);
  const n = b.readUInt32LE(40) / 4, x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (b.readInt16LE(44 + i * 4) + b.readInt16LE(46 + i * 4)) / 65534;
  const rms = (a, z) => { let s = 0; for (let i = a; i < z; i++) s += x[i] * x[i]; return Math.sqrt(s / (z - a)); }, peakOf = (a, z) => { let p = 0; for (let i = a; i < z; i++) p = Math.max(p, Math.abs(x[i])); return p; };
  const jump = (a, z) => { let p = 0; for (let i = Math.max(1, a); i < z; i++) p = Math.max(p, Math.abs(x[i] - x[i - 1])); return p; };
  const W = RATE / 2, quiet = []; for (let i = 0; i + W <= n - 1.5 * RATE; i += W) if (rms(i, i + W) < 0.0015) quiet.push(i / RATE); // half-second windows before the fade
  const r = { secs: n / RATE, peak: peakOf(0, n), rms: rms(0, n), quiet: quiet.length, head: peakOf(0, RATE * 0.01), tail: peakOf(n - RATE * 0.05, n), jump: jump(0, n),
    fade: [1.2, 0.8, 0.4, 0.1].map(s => rms(n - RATE * (s + 0.1) | 0, n - RATE * s | 0)) };
  if (wrapAt) { const c = wrapAt * RATE | 0; r.wrapJump = jump(c - RATE * 0.05, c + RATE * 0.05); r.wrapRms = [rms(c - RATE, c), rms(c, c + RATE)]; }
  return r;
}
async function previews() {
  let completed = 0;
  const ctx = await browser.newContext(), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(url); await page.waitForFunction(() => globalThis.__strgl);
  const bars = await page.evaluate(async () => { const m = await import('./src/music-library.js'); return { BAR: m.BAR, BARS: m.BARS }; });
  // Two from the top, and two that start a few bars before the score repeats so the seam itself is on the recording.
  const jobs = [['good', 0, 28, 0], ['evil', 1, 28, 0], ['good-loop', 0, 28, bars.BARS[0] - 5], ['evil-loop', 1, 28, bars.BARS[1] - 3]];
  for (const [name, th, secs, from] of jobs) {
    const raw = await page.evaluate(async ([th, secs, from, rate]) => { const { render } = await import('./src/music-library.js'), b = await render(th, secs, from, rate), u = new Uint8Array(new Float32Array([...b.getChannelData(0), ...b.getChannelData(1)]).buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); }, [th, secs, from, RATE]); // the rendered samples, bit for bit
    const all = new Float32Array(new Uint8Array(Buffer.from(raw, 'base64')).buffer), ch = [all.subarray(0, all.length / 2), all.subarray(all.length / 2)];
    const file = `${out}/strgl-${name}.wav`; writeFileSync(file, wav(ch));
    const wrapAt = from ? 0.08 + (bars.BARS[th] - from) * bars.BAR[th] : 0, m = measure(file, wrapAt), f = v => v.toFixed(4);
    try {
      assert.ok(m.secs >= 20 && m.secs <= 30, 'length ' + m.secs); assert.ok(m.peak > 0.02 && m.peak < 0.14, 'peak ' + m.peak); assert.ok(m.rms > 0.004 && m.rms < 0.03, 'rms ' + m.rms);
      assert.equal(m.quiet, 0, 'silent half-seconds: ' + m.quiet); assert.ok(m.head < 0.002, 'starts with a click: ' + m.head); assert.ok(m.tail < 0.0005, 'does not end in silence: ' + m.tail);
      assert.ok(m.fade[2] > m.fade[3] && m.fade[3] < m.fade[0] * 0.25, 'fade out is not smooth: ' + m.fade.map(f)); assert.ok(m.jump < m.peak, 'sample jump ' + m.jump + ' at peak ' + m.peak);
      if (wrapAt) { assert.ok(m.wrapJump <= m.jump, 'click at the loop seam'); assert.ok(m.wrapRms[0] > 0.002 && m.wrapRms[1] > 0.002, 'gap at the loop seam: ' + m.wrapRms.map(f)); }
      completed++;
      console.log(`ok   preview ${file}: ${m.secs.toFixed(2)}s 48kHz stereo, peak ${f(m.peak)} (${(20 * Math.log10(m.peak)).toFixed(1)} dBFS), rms ${f(m.rms)} (${(20 * Math.log10(m.rms)).toFixed(1)} dBFS), 0 silent half-seconds, first 10ms ${f(m.head)}, last 50ms ${f(m.tail)}, fade-out rms ${m.fade.map(f).join(' > ')}, largest sample step ${f(m.jump)}` + (wrapAt ? `, loop seam at ${wrapAt.toFixed(2)}s: step ${f(m.wrapJump)}, rms before/after ${m.wrapRms.map(f).join('/')}` : ''));
    } catch (e) { bad++; console.log(`FAIL preview ${name}\n     ${e.message}\n     ${JSON.stringify(m)}`); }
  }
  // The two scores are different music, not one tune in two colours. They may share the console's voices, so compare what
  // is actually played: tempo, the pitches and pitch classes, and the notes of every bar.
  const cmp = await page.evaluate(async () => { const { bar, BAR, BARS, DRUMS } = await import('./src/music-library.js'); const pc = f => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12; return [0, 1].map(th => { const voices = new Set(), pcs = new Set(), pitches = new Set(); let n = 0; for (let i = 0; i < BARS[th]; i++) for (const e of bar(th, i)) { voices.add(e[1]); if (!DRUMS.includes(e[1])) { pcs.add(pc(e[2])); pitches.add(e[2].toFixed(2)); } n++; } const sig = i => JSON.stringify(bar(th, i)); let distinct = new Set(Array.from({ length: BARS[th] }, (_, i) => sig(i))).size; return { voices: [...voices].sort(), pcs: [...pcs].sort((a, b) => a - b), pitches: [...pitches].sort(), n, distinct, bars: BARS[th], secs: BARS[th] * BAR[th], bar: BAR[th], same: sig(0) === sig(BARS[th]) }; }); });
  try {
    assert.notDeepEqual(cmp[0].pcs, cmp[1].pcs, 'the scores use the same pitch classes'); assert.notDeepEqual(cmp[0].pitches, cmp[1].pitches, 'the scores play the same pitches');
    assert.ok(Math.abs(cmp[0].bar - cmp[1].bar) > 0.05, 'the scores run at the same tempo'); assert.ok(cmp[0].same && cmp[1].same, 'scores must repeat exactly after BARS');
    for (const c of cmp) assert.ok(c.distinct >= c.bars * 0.9, `only ${c.distinct} different bars of ${c.bars}`);
    completed++;
      console.log(`ok   scores differ: Good ${cmp[0].voices.join('/')}, ${(240 / cmp[0].bar).toFixed(0)} BPM, pitch classes ${cmp[0].pcs.join(',')} in ${cmp[0].distinct}/${cmp[0].bars} different bars (${cmp[0].secs.toFixed(0)}s before an exact repeat, ${cmp[0].n} notes); Evil ${cmp[1].voices.join('/')}, ${(240 / cmp[1].bar).toFixed(0)} BPM, pitch classes ${cmp[1].pcs.join(',')} in ${cmp[1].distinct}/${cmp[1].bars} (${cmp[1].secs.toFixed(0)}s, ${cmp[1].n} notes)`);
  } catch (e) { bad++; console.log('FAIL scores differ\n     ' + e.message + '\n     ' + JSON.stringify(cmp)); }
  // Every instrument in the score is really in the sound: each voice rendered alone, over the same 28 seconds, is audible,
  // none drowns the rest, and both sides of the stereo field carry signal.
  for (const th of [0, 1]) {
    try {
      const solo = await page.evaluate(async ([th, voices, rate]) => { const { render } = await import('./src/music-library.js'), out = {};
        for (const v of [...voices, '']) { const b = await render(th, 28, 0, rate, v || undefined), L = b.getChannelData(0), R = b.getChannelData(1); let s = 0, p = 0, l = 0, r = 0, x = 0; for (let i = 0; i < L.length; i++) { const m = (L[i] + R[i]) / 2; s += m * m; p = Math.max(p, Math.abs(m)); l += L[i] * L[i]; r += R[i] * R[i]; x += (L[i] - R[i]) ** 2; } out[v || 'mix'] = [Math.sqrt(s / L.length), p, Math.sqrt(l / L.length), Math.sqrt(r / L.length), Math.sqrt(x / L.length)]; }
        return out; }, [th, cmp[th].voices, RATE]);
      const mix = solo.mix, f = v => v.toFixed(4);
      for (const v of cmp[th].voices) { assert.ok(solo[v][0] > mix[0] * 0.04 && solo[v][0] > 0.0004, `${v} cannot be heard: rms ${solo[v][0]} in a mix of ${mix[0]}`); assert.ok(solo[v][0] < mix[0] * 0.85, `${v} drowns the rest: rms ${solo[v][0]} in a mix of ${mix[0]}`); }
      assert.ok(mix[2] > 0.003 && mix[3] > 0.003, 'a silent side: ' + mix.map(f)); assert.ok(mix[4] > mix[0] * 0.15, 'the two sides are the same signal, not stereo: ' + mix.map(f)); assert.ok(Math.abs(Math.log2(mix[2] / mix[3])) < 0.5, 'lopsided: ' + mix.map(f));
      completed++;
      console.log(`ok   instruments ${th ? 'Evil' : 'Good'}: ` + cmp[th].voices.map(v => `${v} rms ${f(solo[v][0])} peak ${f(solo[v][1])}`).join(', ') + `; mix rms ${f(mix[0])}, left ${f(mix[2])}, right ${f(mix[3])}, side ${f(mix[4])}`);
    } catch (e) { bad++; console.log(`FAIL instruments ${th ? 'Evil' : 'Good'}\n     ${e.message}`); }
  }
  if (errors.length) { bad++; console.log('FAIL preview page errors: ' + errors.join('; ')); }
  await ctx.close();
  assert.equal(completed, 7, 'four renders, score comparison and both instrument checks');
  console.log(`ok   previews: ${completed} fixtures`);
}

try {
  // Software WebGL by default, like the other browser tests. On a busy machine a phone-sized canvas drawn in software can
  // take seconds a frame and starve the taps; STRGL_ANGLE=metal (or gl, d3d11) draws on the GPU instead. The audio is the same.
  browser = await launchFixtureBrowser(chromium);
  console.log("browser-build "+browser.version());
  if (!process.env.STRGL_ONLY || process.env.STRGL_ONLY === 'previews') await previews();
  if (process.env.STRGL_ONLY !== 'previews') for (const [name, opts] of selectDevices().map(name => [name, devices[name]])) await suite(name, opts);
} finally { await browser?.close(); server.close(); }
process.exit(bad ? 1 : 0);
