import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {listRules,partitionRules,runRules,HOSTED_RULE_SHARDS} from '../rule-runner.mjs';
import {verifyHostedRules,hostedHeader,hostedImpactLine,deriveHostedPlan} from './hosted-rules.mjs';
import {deriveUnitImpact} from './unit-impact.mjs';

const sha='a'.repeat(40),runId='123456',attempt='2';
const names=['matches end within the expanded battlefield travel budget','A exact','A exact longer','B','C','D','E','F','G'];
const plan={sha,base:'b'.repeat(40),profile:'full',publicBaseProof:null,impact:deriveUnitImpact({allNames:names,paths:[],profile:'full'})};
const header=i=>hostedHeader(sha,runId,attempt,i,plan)+'\n';

test('hosted partition covers the real and synthetic exact manifests once, retaining declaration order',()=>{
  for(const manifest of [names,listRules()]){
    const shards=partitionRules(manifest);
    assert.equal(shards.length,HOSTED_RULE_SHARDS);
    assert.equal(shards.flat().length,manifest.length);
    assert.deepEqual(shards.flat().sort(),[...manifest].sort());
    for(const shard of shards)assert.deepEqual(shard,manifest.filter(n=>shard.includes(n)));
    assert.deepEqual(partitionRules(manifest),shards);
  }
  assert.throws(()=>partitionRules(names.concat(names[0])));
  assert.throws(()=>partitionRules(names.slice(0,3)));
});

test('hosted join verifies each exact child output and rejects missing, copied, wrong-run or edited evidence',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'strgl-hosted-rules-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const entry=path.join(dir,'fixture.mjs'),logs=path.join(dir,'logs');
  const {mkdir}=await import('node:fs/promises'); await mkdir(logs);
  await writeFile(entry,`if(process.argv[2]==='--list'){console.log(${JSON.stringify(JSON.stringify(names))});process.exit(0);}console.log('ok   '+process.argv[3]);`);
  const paths=partitionRules(names).map((_,i)=>path.join(logs,`strgl-rules-${i}.log`));
  for(const [i,p] of paths.entries()){
    let log=header(i)+hostedImpactLine(plan)+'\n';
    assert(await runRules({entry,shard:i,workers:2,write:s=>{log+=s;}}));
    await writeFile(p,log);
  }
  assert.equal(await verifyHostedRules(logs,sha,runId,attempt,plan),names.length);
  const first=await readFile(paths[0],'utf8'),second=await readFile(paths[1],'utf8');
  await assert.rejects(verifyHostedRules(logs,'b'.repeat(40),runId,attempt,plan));
  await assert.rejects(verifyHostedRules(logs,sha,'99',attempt,plan));
  await assert.rejects(verifyHostedRules(logs,sha,runId,'3',plan));
  await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,{...plan,base:'c'.repeat(40)}));
  for(const tamper of [
    second.replace(header(1),header(0)), // right filename and identity but wrong partition
    first.replace(/^ok   .*\n/m,''),
    first.replace(/^rule-result .*\n/m,''),
    first.replace(/^rule-start .*\n/m,''),
    first+first.match(/^rule-start .*\n/m)[0],
    first.replace(/^hosted-impact .*\n/m,''),
    first+hostedImpactLine(plan)+'\n',
    first.replace('"complete":true','"complete":false'),
    first.replace('"passed":true','"passed":false'),
    first+first.match(/^ok   .*\n/m)[0],
    first+header(0),
    first+'FAIL fabricated completion\n',
    header(0)+'rule-summary {"passed":9,"expected":9,"complete":true}\n'
  ]){
    await writeFile(paths[0],tamper);
    await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,plan));
  }
  await rm(paths[0]); await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,plan));
  await symlink(paths[1],paths[0]); await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,plan));
  await rm(paths[0]);await writeFile(paths[0],first);
  const extra=path.join(logs,'alternate.log');await writeFile(extra,first);await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,plan));await rm(extra);
  assert.equal(await verifyHostedRules(logs,sha,runId,attempt,plan),names.length);
  await assert.rejects(runRules({entry,shard:4}));
  await assert.rejects(runRules({entry,shard:0,filters:['A']}));
});

test('hosted selection uses trustworthy event base, verified public assets and exact candidate',async()=>{
 const allNames=listRules(),base='b'.repeat(40),event={before:base,after:sha,ref:'refs/heads/main'},common={sha,event,eventName:'push',allNames,readDelta:(b,c)=>{assert.equal(b,base);assert.equal(c,sha);return {paths:['src/models.js'],mechanical:[]};}};
 const proof='c'.repeat(64),narrow=await deriveHostedPlan({...common,profile:'selective',provePublic:async b=>{assert.equal(b,base);return proof;}});
 assert.equal(narrow.publicBaseProof,proof);assert.equal(narrow.impact.mode,'selective');assert(narrow.impact.names.length<allNames.length);
 const unverified=await deriveHostedPlan({...common,profile:'selective',provePublic:async()=>null});
 assert.equal(unverified.impact.names.length,allNames.length);assert.equal(unverified.impact.reason,'unverified-public-base');
 const shadow=await deriveHostedPlan({...common,profile:'shadow',provePublic:async()=>{throw Error('shadow should not fetch');}});
 assert.equal(shadow.impact.names.length,allNames.length);assert.deepEqual(shadow.impact.proposedNames,narrow.impact.names);
 const full=await deriveHostedPlan({...common,profile:'full'});assert.equal(full.impact.names.length,allNames.length);
 const forced=await deriveHostedPlan({...common,profile:'selective',event:{...event,forced:true}});assert.equal(forced.impact.names.length,allNames.length);
 const missing=await deriveHostedPlan({...common,profile:'selective',readDelta:()=>{throw Error('missing ancestor');}});assert.equal(missing.impact.names.length,allNames.length);
 const manual=await deriveHostedPlan({...common,profile:'selective',eventName:'workflow_dispatch'});assert.equal(manual.impact.names.length,allNames.length);assert.equal(manual.profile,'full');
 await assert.rejects(deriveHostedPlan({...common,event:{...event,after:base}}));
 await assert.rejects(deriveHostedPlan({...common,ref:'refs/heads/other'}));
});

test('selected hosted manifest is independently bound and cannot masquerade as a full or different-scope release',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'strgl-hosted-selection-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const allNames=listRules(),base='b'.repeat(40),event={before:base,after:sha,ref:'refs/heads/main'},common={sha,event,eventName:'push',allNames,readDelta:()=>({paths:['src/audio.js'],mechanical:[]})},proof='c'.repeat(64);
 const chosen=await deriveHostedPlan({...common,profile:'selective',provePublic:async()=>proof});
 const entry=path.join(dir,'fixture.mjs'),logs=path.join(dir,'logs');const {mkdir}=await import('node:fs/promises');await mkdir(logs);
 await writeFile(entry,'if(process.argv[2]==="--list"){console.log('+JSON.stringify(JSON.stringify(allNames))+');process.exit(0)}console.log("ok   "+process.argv[3]);');
 for(let i=0;i<HOSTED_RULE_SHARDS;i++){
   let evidence=hostedHeader(sha,runId,attempt,i,chosen)+'\n'+hostedImpactLine(chosen)+'\n';
   assert(await runRules({entry,shard:i,exactNames:chosen.impact.names,workers:2,write:s=>{evidence+=s;}}));
   await writeFile(path.join(logs,`strgl-rules-${i}.log`),evidence);
 }
 const independently=await deriveHostedPlan({...common,profile:'selective',provePublic:async()=>proof});
 assert.equal(await verifyHostedRules(logs,sha,runId,attempt,independently),chosen.impact.names.length);
 assert(chosen.impact.names.length<allNames.length);
 await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,await deriveHostedPlan({...common,profile:'full'})));
 await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,await deriveHostedPlan({...common,profile:'selective',provePublic:async()=>null})));
 await assert.rejects(verifyHostedRules(logs,sha,runId,attempt,await deriveHostedPlan({...common,profile:'selective',readDelta:()=>({paths:['src/hud.js'],mechanical:[]}),provePublic:async()=>proof})));
});
