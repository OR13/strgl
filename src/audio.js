// Small synthesized sound effects and the background score; nothing to download.
import { BAR, BARS, TRACKS, bar, note, rig, deck, fadeTo, IN, shuffledIds } from './music-library.js';
let ctx, out, noise, last = {};
function effectsBus() {
  const bus = ctx.createGain();
  bus.gain.value = 0.22;
  bus.connect(ctx.destination);
  return bus;
}
const pref = k => { try { return localStorage.getItem('strgl.' + k) !== '0'; } catch { return true; } };
const shufflePref=()=>{try{return localStorage.getItem('strgl.shuffle')==='1';}catch{return false;}};
export const sound = { on: pref('sound'), music: pref('music'), shuffle: shufflePref() }; // effects and music are switched separately
export function set(k, v) { sound[k] = v; try { localStorage.setItem('strgl.' + (k === 'on' ? 'sound' : k), v ? 1 : 0); } catch { /* private mode: the choice lasts for this visit */ } if (ctx) wake(); sync(0.4); }
// Called from a tap or a click only, so nothing sounds before the player has touched the page.
export function wake() {
  const fresh=!ctx;
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)(); out = effectsBus();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running' && !document.hidden) ctx.resume().then(() => sync());
  else if(fresh&&ctx.state==='running'&&!document.hidden)sync();
}

// ---------- music ----------
// One deck plays the score that is wanted; a deck that is no longer wanted fades out and is thrown away. A single timer
// feeds every deck and stops when none is left, so a new battle, a resume or a toggle can never start a second scheduler.
let R, want = -1, matchTrack = -1, menuTrack = -1, menuMode = true, cur = null, decks = [], timer = 0, held = 0, agreed = 0;
let musicMuted = false, musicLevel = 0;
const positions={menu:new Array(TRACKS.length).fill(0),match:new Array(TRACKS.length).fill(0)};
const bags={menu:[],match:[]};
const mode=()=>menuMode?'menu':'match';
const wanted=()=>menuMode?menuTrack:matchTrack;
function nextTrack(where,last=where==='menu'?menuTrack:matchTrack) {
  if(!bags[where].length)bags[where]=shuffledIds(TRACKS.length,last);
  const chosen=bags[where].shift();positions[where][chosen]=0;return chosen;
}
// Title/pause music always shuffles. The match's chosen track and place are independent,
// even when the menu happens to play exactly the same composition.
export function setMenuAudio(open){
  open=!!open;if(menuMode===open)return;
  menuMode=open;if(!open)agreed=performance.now();sync(.8);
}
export function setShuffle(v){
  v=!!v;if(sound.shuffle===v)return;
  sound.shuffle=v;
  try{localStorage.setItem('strgl.shuffle',v?'1':'0');}catch{}
  bags.match=[];
  if(want>=0){matchTrack=v?nextTrack('match',matchTrack):want;positions.match[matchTrack]=0;}
  if(ctx)wake();sync(.9);
}
function remember(d){positions[d.mode][d.trackId]=d.n;}
function fadeCurrent(now,fade){if(!cur)return;remember(cur);cur.dead=now+fade;fadeTo(cur,0,now,fade);cur=null;}
function sync(fade=3) {
  if(!ctx)return;
  const where=mode(),audible=sound.music&&!document.hidden,now=ctx.currentTime;
  // Music off is a master mute, not a track transition. A previous deck may still
  // be crossfading when the switch is tapped. Silence all of them together, then
  // leave a short drain for the audio output before reporting playback stopped.
  if(!sound.music){
    if(R&&!musicMuted){
      musicMuted=true;
      const g=R.out.gain;g.cancelScheduledValues(now);g.setValueAtTime(musicLevel,now);g.linearRampToValueAtTime(0,now+.012);
      if(cur)remember(cur);cur=null;
      for(const d of decks){fadeTo(d,0,now,.012);d.dead=now+.30;}
    }
    return;
  }
  // A quick off/on must not revive old decks or allow their echo to leak into
  // the restored score. The saved bar and both independent shuffle bags survive.
  if(musicMuted){
    for(const d of decks)d.kill();decks=[];cur=null;musicMuted=false;
    const g=R.out.gain;g.cancelScheduledValues(now);g.setValueAtTime(musicLevel,now);
  }
  if(audible&&menuMode&&menuTrack<0)menuTrack=nextTrack('menu');
  const th=audible?wanted():-1;
  if(cur&&(cur.trackId!==th||cur.mode!==where))fadeCurrent(now,fade);
  if(!cur&&th>=0){
    // Rapid menu/settings changes can overlap a fade; retain only the newest fading deck.
    while(decks.length>1)decks.shift().kill();
    if(!R){R=rig(ctx,ctx.destination);musicLevel=R.out.gain.value;}cur=deck(R,th);cur.mode=where;cur.n=positions[where][th];cur.t=now+.08;cur.ev=null;
    fadeTo(cur,1,now,decks.length?fade:IN);decks.push(cur);
  }
  if(decks.length&&!timer)timer=setInterval(pump,90);
}
function pump() {
  const now=ctx.currentTime;
  decks=decks.filter(d=>d.dead==null||now<d.dead+.05||d.kill());
  if(cur&&ctx.state==='running')for(const d=cur;;){
    d.ev ||= bar(d.trackId,d.n);d.i ||= 0;
    if(d.i>=d.ev.length){
      const end=d.t+BAR[d.trackId];
      if((d.mode==='menu'||sound.shuffle)&&d.n+1>=BARS[d.trackId]){
        if(end>now)break;
        const next=nextTrack(d.mode,d.trackId);if(d.mode==='menu')menuTrack=next;else matchTrack=next;
        sync(.8);break;
      }
      if(end>now+.4)break;
      d.t=end;d.n++;d.ev=null;d.i=0;continue;
    }
    let t=d.t+d.ev[d.i][0];if(t>now+.4)break;
    if(t<now-.25){d.t+=now+.05-t;t=now+.05;}
    note(d,Math.max(t,now+.005),d.ev[d.i++]);
  }
  if(!decks.length){clearInterval(timer);timer=0;}
}
// Detach the previous battlefield's sources without restarting a menu track already playing.
export function resetMatchAudio() {
  if(out)out.disconnect();if(ctx)out=effectsBus();last={};
  const keep=cur?.mode==='menu'?cur:null;
  for(const d of decks)if(d!==keep)d.kill();
  decks=keep?[keep]:[];cur=keep;
  positions.match.fill(0);bags.match=[];matchTrack=-1;want=-1;
  if(!keep){clearInterval(timer);timer=0;}sync();
}
// Which faction's score should play in the match; the menu never consumes its shuffle bag.
export function tune(th,again) {
  want=th;held=agreed=performance.now();
  if(th<0)matchTrack=-1;
  else if(sound.shuffle){if(matchTrack<0)matchTrack=nextTrack('match');}
  else{
    matchTrack=th;
    if(again){if(cur?.mode==='match'&&ctx)fadeCurrent(ctx.currentTime,1.2);positions.match[th]=0;}
  }
  sync(th<0?.8:1.2);
}
// Spectator camera changes apply only while actively watching the match, not its paused menu.
export function watch(x) {
  if(menuMode)return;
  const now=performance.now(),th=x<.42?0:x>.58?1:want;
  if(want<0||th===want)agreed=now;else if(now-agreed>6000&&now-held>25000){want=th;held=agreed=now;if(!sound.shuffle){matchTrack=th;sync(3);}}
}
// A hidden tab goes quiet and the audio clock stops; coming back picks the score up at the bar it left.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (!document.hidden) return void ctx.resume().then(() => sync(IN));
  sync(0.25); setTimeout(() => { if (!document.hidden) return; for (const d of decks) d.kill(); decks = []; clearInterval(timer); timer = 0; ctx.suspend(); }, 400);
});
export const stat = () => ({ state: ctx ? ctx.state : 'none', theme: cur ? cur.trackId : -1, track: cur?TRACKS[cur.trackId].name:null, shuffle:sound.shuffle, menu:menuMode, trackWanted:wanted(), matchTrack, matchBar:cur?.mode==='match'?cur.n:matchTrack>=0?positions.match[matchTrack]:-1, want, bar: cur ? cur.n : -1, decks: decks.length, voices: decks.reduce((n, d) => n + d.live.size, 0), timer: !!timer, fade: cur ? cur.lv[1] : 0 }); // for the browser test
function tone(f, len, { type = 'square', to = f, v = 0.3, at = 0 } = {}) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
function hiss(len, f, v = 0.4, type = 'lowpass') {
  const t = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain(), q = ctx.createBiquadFilter(); s.buffer = noise; q.type = type; q.frequency.value = f;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(q).connect(g).connect(out); s.start(t, Math.random() * 0.4, len);
}
const FX = {
  hit: [70, k => { tone(700 * k, 0.05, { v: 0.1, to: 380 }); hiss(0.04, 3500, 0.12, 'highpass'); }],
  shoot: [90, k => hiss(0.07, 1800 * k, 0.1, 'bandpass')],
  boom: [90, k => { hiss(0.4, 500 * k, 0.6); tone(110, 0.3, { type: 'sine', to: 35, v: 0.5 }); }],
  heal: [220, k => { tone(780 * k, 0.16, { type: 'triangle', to: 1170, v: 0.11 }); }],
  razed: [200, () => { hiss(1, 380, 0.9); tone(70, 0.7, { type: 'sine', to: 28, v: 0.7 }); }],
  built: [200, () => { tone(330, 0.08, { v: 0.12 }); tone(495, 0.12, { v: 0.12, at: 0.08 }); }],
  wave: [500, () => { tone(147, 0.5, { type: 'sawtooth', v: 0.2 }); tone(220, 0.7, { type: 'sawtooth', v: 0.18, at: 0.22 }); }],
  tech: [100, () => [392, 523, 659, 784].forEach((f, i) => tone(f, 0.14, { v: 0.14, at: i * 0.07 }))],
  point: [300, () => { tone(880, 0.08, { type: 'triangle', v: 0.2 }); tone(1320, 0.18, { type: 'triangle', v: 0.2, at: 0.08 }); }],
  pluck: [300, k => { tone(587 * k, 0.28, { type: 'triangle', to: 560, v: 0.12 }); tone(880 * k, 0.18, { type: 'triangle', to: 860, v: 0.05, at: 0.02 }); }], // an original muted pluck
  thump: [300, k => { tone(92 * k, 0.26, { type: 'sine', to: 48, v: 0.42 }); hiss(0.09, 1300, 0.14, 'bandpass'); }], // a low membrane thump and rattle
  radiant: [250, k => { tone(660 * k, 0.22, { type: 'triangle', to: 1320 * k, v: 0.12 }); tone(990 * k, 0.3, { type: 'sine', to: 1480 * k, v: 0.08, at: 0.05 }); }], // a hero's radiant signature: a rising chime
  hex: [250, k => { tone(150 * k, 0.32, { type: 'sawtooth', to: 70, v: 0.16 }); tone(157 * k, 0.32, { type: 'sawtooth', to: 66, v: 0.1 }); hiss(0.2, 700, 0.18, 'bandpass'); }], // a shadow signature: a low, detuned growl
  // God powers, keyed by GOD_POWERS id so a 'power' event can play(e.id): each its own original cue.
  elvenArchers: [400, () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, { type: 'triangle', v: 0.1, at: i * 0.06 }))], // a bright harp-like rise
  blizzardShards: [400, () => { hiss(1.2, 5200, 0.22, 'highpass'); [1760, 2093, 1568].forEach((f, i) => tone(f, 0.18, { type: 'sine', v: 0.06, at: 0.1 + i * 0.13 })); }], // wind and glassy tinkles
  healingLight: [400, () => { tone(523, 0.9, { type: 'sine', to: 784, v: 0.12 }); tone(659, 0.9, { type: 'sine', to: 988, v: 0.08, at: 0.08 }); }], // a warm swelling chord
  goblinArchers: [400, () => { tone(196, 0.12, { type: 'square', to: 147, v: 0.12 }); tone(233, 0.12, { type: 'square', to: 175, v: 0.1, at: 0.12 }); hiss(0.25, 900, 0.2, 'bandpass'); }], // a scuffle and a cackle
  meteorStrike: [400, () => { tone(880, 1.1, { type: 'sawtooth', to: 90, v: 0.08 }); hiss(1.1, 1400, 0.18, 'bandpass'); }], // the falling whistle (the landing booms)
  raiseDead: [400, () => { tone(98, 1.2, { type: 'sawtooth', to: 62, v: 0.14 }); tone(104, 1.2, { type: 'sawtooth', to: 58, v: 0.1 }); hiss(0.8, 400, 0.2); }], // a low grinding moan
  no: [100, () => tone(130, 0.12, { v: 0.15 })],
  win: [0, () => [392, 392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, { v: 0.16, at: i * 0.15 }))],
  lose: [0, () => [392, 349, 311, 233].forEach((f, i) => tone(f, 0.45, { type: 'sawtooth', v: 0.13, at: i * 0.28 }))],
};
export function play(name) {
  const f = FX[name]; if (!f || !ctx || !sound.on || ctx.state !== 'running') return;
  const now = performance.now(); if (now - (last[name] || -1e9) < f[0]) return; last[name] = now; f[1](0.9 + Math.random() * 0.2);
}
