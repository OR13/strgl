// One registry for full, nightly, shadow and opt-in affected browser checks.
// Unknown or shared paths broaden to full coverage.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export const registry = JSON.parse(readFileSync(new URL('./browser-experiences.json', import.meta.url)));
const domains = new Set(Object.values(registry).flatMap(e=>e.domains));
const groups = {
  'src/audio.js':['audio'], 'src/music.js':['audio'], 'src/music-library.js':['audio'],
  'src/music-groove.js':['audio'], 'src/music-techno.js':['audio'],
  'src/guide.js':['entry','research'], 'src/icons.js':['entry','research'],
  'src/hud.js':['entry','research','combat','audio'], 'src/radial.js':['research','town','combat'],
  'src/menu.js':['entry','audio'], 'style.css':['entry','research','combat','audio'],
  'src/weather.js':['terrain','town','audio'], 'src/relief-cue.js':['terrain'],
  'src/meadow-relief.js':['terrain','town'],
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
export function browserPlan(changed, profile='full', mechanical=[]){
  if(!Array.isArray(changed)||changed.some(p=>typeof p!=='string'||!p))throw Error('invalid changed paths');
  if(!['full','nightly','shadow','selective'].includes(profile))throw Error('unknown browser profile');
  if(!Array.isArray(mechanical)||new Set(mechanical).size!==mechanical.length||mechanical.some(p=>!changed.includes(p)||!['package.json','index.html'].includes(p)))throw Error('invalid mechanical changes');
  changed=[...new Set(changed)].sort();mechanical=[...mechanical].sort();
  let affected=new Set(['core','entry']);
  for(const p of changed){
    if(mechanical.includes(p))continue;
    if(Object.hasOwn(groups,p))for(const d of groups[p])affected.add(d);
    else if(!/^docs\/context\/[a-z-]+\.md$/.test(p))affected=new Set(domains);
  }
  const full=fullMatrix(), proposed=full.filter(j=>registry[j.suite].domains.some(d=>affected.has(d)));
  const required=profile==='selective'?proposed:full;
  const skipped=full.filter(j=>!required.some(k=>k.suite===j.suite&&k.device===j.device));
  return {profile,changed,mechanical,required,skipped,proposed:profile==='nightly'?full:proposed,affected:[...affected].sort()};

}
export function matrixHash(plan) {
  const payload={plan,contracts:fullMatrix().map(job=>({job,evidence:expectedEvidence(job)}))};
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

// Mechanical version differences are a narrowly bounded exception to the
// package/HTML manifest rule. Any other byte change, addition, mode change,
// deleted asset or package script change remains full or affected as normal.
export function mechanicalVersionPaths(changed, readBlob, mode) {
  if(!changed.includes('package.json'))return [];
  let before,after,oldVersion,newVersion;
  try{
    before=readBlob('base','package.json');after=readBlob('candidate','package.json');
    oldVersion=JSON.parse(before).version;newVersion=JSON.parse(after).version;
    if(!/^\d+\.\d+\.\d+$/.test(oldVersion)||!/^\d+\.\d+\.\d+$/.test(newVersion)||oldVersion===newVersion)return [];
    if(mode('base','package.json')!=='100644'||mode('candidate','package.json')!=='100644')return [];
    const token='"version": "'+oldVersion+'"';
    if(before.split(token).length!==2||before.replace(token,'"version": "'+newVersion+'"')!==after)return [];
  }catch{return [];}
  const out=['package.json'];
  if(changed.includes('index.html')){
    try{
      const old=readBlob('base','index.html'),next=readBlob('candidate','index.html'),tag='?v='+oldVersion;
      if(mode('base','index.html')==='100644'&&mode('candidate','index.html')==='100644'&&old.includes(tag)&&old.replaceAll(tag+'"' ,'?v='+newVersion+'"')===next)out.push('index.html');
    }catch{}
  }
  return out;
}

export const publicBaseURL='https://or13.github.io/strgl/';
export function baseProof(candidate,base,profile,files){
  if(profile!=='selective')return null;
  if(!/^[a-f0-9]{40}$/.test(candidate)||!(/^[a-f0-9]{40}$/).test(base)||candidate===base||!files?.['release.json']||!files?.['index.html'])throw Error('selective gate needs a distinct verified public base');
  return {url:publicBaseURL,base,manifestHash:createHash('sha256').update(JSON.stringify(Object.entries(files).sort(([a],[b])=>a<b?-1:a>b?1:0))).digest('hex')};
}

export function validatePlanReceipt(r,{candidate,base,profile,plan,proof}){
  if(r?.candidate!==candidate||r.base!==base||r.config?.candidate!==candidate||r.config?.base!==base||r.config?.gateVersion!==8||r.config?.browserMatrixHash!==matrixHash(plan)||r.config?.browserProfile!==profile||plan.profile!==profile||
     JSON.stringify(r.browserPlan)!==JSON.stringify(plan)||JSON.stringify(r.changed)!==JSON.stringify(plan.changed)||
     JSON.stringify(r.selected)!==JSON.stringify(plan.required.map(j=>j.suite+':'+j.device))||
     JSON.stringify(r.publicBaseProof)!==JSON.stringify(proof))throw Error('stale or incomplete browser plan');
  return true;
}

// Shared local/hosted planner input. Paths are Git-derived, not accepted from
// receipt or profile arguments; no rename omission, and only verified blobs
// may qualify as mechanical release metadata.
export function exactDelta(repo,base,candidate,classify=mechanicalVersionPaths){
  if(!/^[a-f0-9]{40}$/.test(base)||!(/^[a-f0-9]{40}$/).test(candidate))throw Error('full git commits required');
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8'});
  git('merge-base','--is-ancestor',base,candidate);
  const paths=git('diff','--no-renames','--name-only','-z',base,candidate).split('\0').filter(Boolean).sort();
  const revision=which=>which==='base'?base:candidate;
  const mechanical=classify(paths,(which,file)=>git('show',revision(which)+':'+file),(which,file)=>git('ls-tree',revision(which),'--',file).split(' ')[0]);
  return {paths,mechanical};
}
