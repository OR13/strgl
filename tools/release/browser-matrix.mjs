// One registry for the full gate and a proposed selection, which is shadow-only.
// Unknown paths broaden to full coverage. No selective plan is publishable.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export const registry = JSON.parse(readFileSync(new URL('./browser-experiences.json', import.meta.url)));
const domains = new Set(Object.values(registry).flatMap(e=>e.domains));
const groups = {
  'src/audio.js':['audio'], 'src/music.js':['audio'], 'src/music-library.js':['audio'],
  'src/music-groove.js':['audio'], 'src/music-techno.js':['audio'],
  'src/guide.js':['entry','research'], 'src/icons.js':['entry','research'],
  'src/hud.js':['entry','research','combat','audio'], 'src/radial.js':['research','town','combat'],
  'src/menu.js':['entry','audio'], 'index.html':['entry','research','audio'], 'style.css':['entry','research','combat','audio'],
  'src/naval.js':['naval','town','terrain'], 'src/shore.js':['naval','terrain'], 'src/coastal-view.js':['naval','terrain'],
  'src/coastal-wildlife.js':['naval','terrain','town'], 'src/wildlife.js':['terrain','town'],
  // Shared renderer, data, simulation, map, helpers, tooling and all other
  // paths intentionally fail closed; their transitive effects are broad.
};
export function fullMatrix() {
  return Object.entries(registry).flatMap(([suite,row])=>{
    const devices = row.previews ? ['desktop','android','previews'] : suite==='loading-fixture' ? ['loading'] : suite==='hero-hud-fixture' ? ['heroes'] : ['desktop','android'];
    return devices.map(device=>({suite,device}));
  });
}
export function expectedEvidence({suite,device}) {
  if(!fullMatrix().some(j=>j.suite===suite&&j.device===device)) throw Error('unknown browser job');
  const r=registry[suite];
  const labels=device==='previews'?r.previews:[...r.scenarios,...(device==='android'?(r.touchOnly||[]):[])];
  return {labels,preview:device==='previews'};
}
export function browserPlan(changed, profile='full'){
  if(!Array.isArray(changed)||changed.some(p=>typeof p!=='string'||!p))throw Error('invalid changed paths');
  if(!['full','nightly','shadow'].includes(profile))throw Error('unknown browser profile');
  let affected=new Set(['core','entry']);
  for(const p of changed){
    if(Object.hasOwn(groups,p))for(const d of groups[p])affected.add(d);
    else if(!/^docs\/context\/[a-z-]+\.md$/.test(p))affected=new Set(domains);
  }
  const full=fullMatrix(), proposed=full.filter(j=>registry[j.suite].domains.some(d=>affected.has(d)));
  return {profile, required:full, proposed:profile==='nightly'?full:proposed, affected:[...affected].sort()};
}
export function matrixHash(plan) {
  const payload={plan,contracts:plan.required.map(job=>({job,evidence:expectedEvidence(job)}))};
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}
