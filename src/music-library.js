// Shared score registry. Historical variants are immutable original STRGL compositions;
// the engine shares one master bus, one timer, and at most two fading decks.
import * as base from './music.js';
import * as ashen from './music-archive/ashen-drum.js';
import * as dnb from './music-archive/breakbeat.js';
import * as dub from './music-archive/dubstep.js';
import * as hollow from './music-archive/hollow-crown.js';
import * as groove from './music-groove.js';
import * as techno from './music-techno.js';
const legacy=(name,source,theme=1)=>({name,source,theme,bar:n=>source.bar(theme,n),seconds:source.BAR[theme],bars:source.BARS[theme]});
export const TRACKS=[
  legacy('Hearthlight',base,0),
  {name:'Graveyard Groove',source:base,theme:1,bar:groove.bar,seconds:groove.BAR,bars:groove.BARS},
  legacy('Ashen Procession',base),
  legacy('Hollow Crown',hollow),
  legacy('Ashen Drum',ashen),
  legacy('Ashen Drum (Breakbeat)',dnb),
  legacy('Ashen Drum (Dubstep)',dub),
  {name:'Silver Circuit',source:base,theme:0,bar:n=>techno.bar(0,n),seconds:techno.BAR[0],bars:techno.BARS[0]},
  {name:'Iron Ritual',source:base,theme:1,bar:n=>techno.bar(1,n),seconds:techno.BAR[1],bars:techno.BARS[1]},
];
export const BAR=TRACKS.map(t=>t.seconds), BARS=TRACKS.map(t=>t.bars);
export const bar=(id,n)=>TRACKS[id].bar(n);
export const rig=dub.rig; // a superset of the shared pulse/noise/triangle rig, including the historic crushed bass
export const IN=base.IN;
export const DRUMS=base.DRUMS;
export const fadeTo=base.fadeTo;
export function deck(R,id){
  const t=TRACKS[id],d=t.source.deck(R,t.theme);
  d.trackId=id;d.echo.delayTime.value=3*t.seconds/16;
  return d;
}
export const note=(d,t,e)=>TRACKS[d.trackId].source.note(d,t,e);
export async function render(id,secs,from=0,rate=48000,only) {
  const ac=new OfflineAudioContext(2,secs*rate,rate), R=rig(ac,ac.destination), d=deck(R,id);
  fadeTo(d,1,0,IN);
  for(let n=from,t=.08;t<secs;n++,t+=BAR[id])for(const e of bar(id,n))if(t+e[0]<secs&&(!only||e[1]===only))note(d,t+e[0],e);
  fadeTo(d,0,Math.max(.05,secs-base.OUT-.1),base.OUT);
  return ac.startRendering();
}
// No repeated track until the bag is exhausted. Avoid an immediate repeat at the bag boundary.
export function shuffledIds(count,last=-1,random=Math.random) {
  const bag=Array.from({length:count},(_,i)=>i);
  for(let i=bag.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]];}
  if(bag.length>1&&bag[0]===last)[bag[0],bag[1]]=[bag[1],bag[0]];
  return bag;
}
