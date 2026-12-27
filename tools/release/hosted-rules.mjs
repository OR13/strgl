// Independent hosted evidence: recompute the named rule selection from the
// actual GitHub event and exact checked-out candidate before both producing
// and joining shard logs. Full remains the default during the shadow pilot.
import { readFile, readdir, lstat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { listRules, partitionRules, runRules } from '../rule-runner.mjs';
import { checkCompletion, sha256, verifyFiles } from './gate.mjs';
import { manifest } from './artifact.mjs';
import { exactDelta, publicBaseURL } from './browser-matrix.mjs';
import { deriveUnitImpact } from './unit-impact.mjs';
const repo=fileURLToPath(new URL('../../',import.meta.url)),commit=/^[a-f0-9]{40}$/,main='refs/heads/main';
const validIdentity=(sha,runId,attempt)=>[sha,runId,attempt].every(x=>typeof x==='string')&&commit.test(sha)&&/^\d+$/.test(runId)&&/^[1-9]\d*$/.test(attempt);
const digest=plan=>sha256(JSON.stringify(plan));
const fullFallback=(allNames,profile,why)=>{
  const plan=deriveUnitImpact({allNames,paths:['__unavailable_impact_base__'],profile});
  return {...plan,reason:why};
};

// The push's 'before' is the previous main, not necessarily the last deployed
// release (e.g. a cancelled or failed run). Selective evidence is allowed only
// after checking every previous public asset and release marker against that
// exact commit. No caller-supplied path or artifact manifest is trusted.
export async function deriveHostedPlan({sha,profile='full',eventName,event,ref=main,allNames=listRules(),readDelta=(base,candidate)=>exactDelta(repo,base,candidate),provePublic=async base=>{
  const m=manifest(base),actual=await verifyFiles(publicBaseURL,m.files);
  return actual.passed?sha256(JSON.stringify(Object.entries(m.files).sort(([a],[b])=>a<b?-1:a>b?1:0))):null;
}}={}){
  if(!commit.test(sha)||ref!==main||!['full','nightly','shadow','selective'].includes(profile))throw new Error('Invalid hosted candidate/profile');
  if(eventName==='workflow_dispatch'){
    // A rerun/manual release has no trusted push delta and must run full.
    return {sha,base:null,profile:'full',publicBaseProof:null,impact:fullFallback(allNames,'full','manual-full')};
  }
  if(eventName!=='push'||event?.after!==sha||event?.ref!==main||!commit.test(event?.before))throw new Error('Mismatched hosted push event');
  const base=event.before;
  if(/^0{40}$/.test(base)||event.forced===true||base===sha)return {sha,base,profile,publicBaseProof:null,impact:fullFallback(allNames,profile,'unverified-push-base')};
  let delta;
  try{delta=readDelta(base,sha);}catch{return {sha,base,profile,publicBaseProof:null,impact:fullFallback(allNames,profile,'unavailable-push-delta')};}
  let impact=deriveUnitImpact({allNames,...delta,profile}),publicBaseProof=null;
  if(profile==='selective'&&impact.mode==='selective'){
    let proof;
    try{proof=await provePublic(base);}catch{}
    if(!/^[a-f0-9]{64}$/.test(proof||''))impact=fullFallback(allNames,profile,'unverified-public-base');
    else publicBaseProof=proof;
  }
  return {sha,base,profile,publicBaseProof,impact};
}
export function hostedImpactLine(plan){
  return 'hosted-impact '+JSON.stringify({profile:plan.profile,reason:plan.impact.reason,selected:plan.impact.names.length,proposed:plan.impact.proposedNames.length,manifestHash:plan.impact.manifestHash});
}
export function hostedHeader(sha,runId,attempt,i,plan){
  if(!validIdentity(sha,runId,attempt)||!Number.isInteger(i)||i<0||i>3||plan?.sha!==sha)throw new Error('Invalid hosted run identity');
  return `hosted-rule-shard ${sha} ${runId} ${attempt} ${i} ${digest(plan)}`;
}

export async function verifyHostedRules(root,sha,runId,attempt,plan){
  if(!validIdentity(sha,runId,attempt)||plan?.sha!==sha)throw new Error('Invalid hosted run identity');
  const names=plan.impact.names,shards=partitionRules(names);
  if(plan.impact.manifestHash!==digest(names))throw new Error('Mismatched hosted manifest');
  const expected=shards.map((_,i)=>`strgl-rules-${i}.log`);
  const entries=await readdir(root);
  if(entries.length!==expected.length||!expected.every(f=>entries.includes(f)))throw new Error('Missing or unexpected hosted rule evidence');
  let total=0;
  for(const [i,file] of expected.entries()){
    const p=join(root,file);
    if(!(await lstat(p)).isFile())throw new Error('Invalid hosted rule evidence type');
    const log=await readFile(p,'utf8'),header=hostedHeader(sha,runId,attempt,i,plan);
    if(!log.startsWith(header+'\n')||log.split(/\r?\n/).filter(l=>l.startsWith('hosted-rule-shard ')).length!==1)throw new Error('Wrong or duplicate hosted rule identity');
    const lines=log.split(/\r?\n/),impactLines=lines.filter(l=>l.startsWith('hosted-impact '));
    if(impactLines.length!==1||impactLines[0]!==hostedImpactLine(plan))throw new Error('Wrong or duplicate hosted impact identity');
    let starts;
    try{starts=lines.filter(l=>l.startsWith('rule-start ')).map(l=>JSON.parse(l.slice(11)).name);}catch{throw new Error('Invalid hosted rule starts');}
    if(starts.length!==shards[i].length||new Set(starts).size!==starts.length||!shards[i].every(n=>starts.includes(n)))throw new Error('Missing, duplicate or wrong hosted rule starts');
    const completion=checkCompletion(log,'unit',digest(shards[i]));
    if(completion.count!==shards[i].length)throw new Error('Incomplete or wrong hosted rule shard '+i);
    total+=completion.count;
  }
  if(total!==names.length)throw new Error('Incomplete hosted rule coverage');
  return total;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const sha=process.env.GITHUB_SHA,runId=process.env.GITHUB_RUN_ID,attempt=process.env.GITHUB_RUN_ATTEMPT;
    if(process.env.GITHUB_REF!==main||!validIdentity(sha,runId,attempt)||execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim()!==sha)throw new Error('Wrong hosted checkout or run identity');
    const event=JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH,'utf8')),profile=process.env.STRGL_IMPACT_PROFILE||'full';
    const plan=await deriveHostedPlan({sha,profile,event,eventName:process.env.GITHUB_EVENT_NAME,ref:process.env.GITHUB_REF});
    const [action,arg]=process.argv.slice(2);
    if(action==='run'&&/^[0-3]$/.test(arg||'')&&process.argv.length===4){
      const shard=Number(arg);
      process.stdout.write(hostedHeader(sha,runId,attempt,shard,plan)+'\n');
      console.log(hostedImpactLine(plan));
      if(!await runRules({shard,exactNames:plan.impact.names}))process.exitCode=1;
    }else if(action&&process.argv.length===3){
      const count=await verifyHostedRules(action,sha,runId,attempt,plan);
      console.log(`Hosted exact rule coverage PASS (${count} rules; ${plan.impact.reason})`);
    }else throw new Error('Expected run SHARD or downloaded hosted evidence directory');
  }catch(e){console.error(e.message);process.exitCode=1;}
}
