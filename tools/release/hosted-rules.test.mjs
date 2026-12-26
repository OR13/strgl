import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,symlink} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {listRules,partitionRules,runRules,HOSTED_RULE_SHARDS} from '../rule-runner.mjs';
import {verifyHostedRules} from './hosted-rules.mjs';

const sha='a'.repeat(40),runId='123456';
const header=i=>`hosted-rule-shard ${sha} ${runId} ${i}\n`;
const names=['matches end within the expanded battlefield travel budget','A exact','A exact longer','B','C','D','E','F','G'];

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
    let log=header(i);
    assert(await runRules({entry,shard:i,workers:2,write:s=>{log+=s;}}));
    await writeFile(p,log);
  }
  assert.equal(await verifyHostedRules(logs,sha,runId,names),names.length);
  const first=await readFile(paths[0],'utf8'),second=await readFile(paths[1],'utf8');
  await assert.rejects(verifyHostedRules(logs,'b'.repeat(40),runId,names));
  await assert.rejects(verifyHostedRules(logs,sha,'99',names));
  for(const tamper of [
    second.replace(header(1),header(0)), // right filename and identity but wrong partition
    first.replace(/^ok   .*\n/m,''),
    first.replace(/^rule-result .*\n/m,''),
    first.replace('"complete":true','"complete":false'),
    first.replace('"passed":true','"passed":false'),
    first+first.match(/^ok   .*\n/m)[0],
    first+header(0),
    first+'FAIL fabricated completion\n',
    header(0)+'rule-summary {"passed":9,"expected":9,"complete":true}\n'
  ]){
    await writeFile(paths[0],tamper);
    await assert.rejects(verifyHostedRules(logs,sha,runId,names));
  }
  await rm(paths[0]); await assert.rejects(verifyHostedRules(logs,sha,runId,names));
  await symlink(paths[1],paths[0]); await assert.rejects(verifyHostedRules(logs,sha,runId,names));
  await rm(paths[0]);await writeFile(paths[0],first);
  const extra=path.join(logs,'alternate.log');await writeFile(extra,first);await assert.rejects(verifyHostedRules(logs,sha,runId,names));await rm(extra);
  assert.equal(await verifyHostedRules(logs,sha,runId,names),names.length);
  await assert.rejects(runRules({entry,shard:4}));
  await assert.rejects(runRules({entry,shard:0,filters:['A']}));
});
