import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {runRules,listRules,workerCount,dispatchOrder} from '../rule-runner.mjs';
import {checkCompletion,sha256,verifyJob} from './gate.mjs';
const names=['A exact','A exact longer','B'];
async function fake(t,body,n=names){
 const dir=await mkdtemp(path.join(tmpdir(),'strgl-rule-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const entry=path.join(dir,'fixture.mjs');await writeFile(entry,`if(process.argv[2]==='--list'){console.log(${JSON.stringify(JSON.stringify(n))});process.exit(0);}const name=process.argv[3];${body}`);return {entry,dir};
}
const capture=async options=>{let log='';const passed=await runRules({...options,write:s=>{log+=s;}});return {passed,log};};
const hash=sha256(JSON.stringify(names));
test('bounded exact dispatch does not confuse overlapping names and manifest is complete',async t=>{
 const {entry,dir}=await fake(t,"console.log('ok   '+name);");
 const long='matches end within the expanded battlefield travel budget',unclear=long+' extra',homes='small homes: normal unboosted towns build visible neighborhoods without depleting resources or changing RNG selection';
 const manifest=['A exact',homes,unclear,long,'B'];
 assert.deepEqual(dispatchOrder(manifest),[long,homes,'A exact',unclear,'B']);
 assert.deepEqual(manifest,['A exact',homes,unclear,long,'B'],'declared manifest order is not mutated');
 assert.deepEqual(listRules(entry),names);const result=await capture({entry,workers:3});assert(result.passed);
 assert.equal(checkCompletion(result.log,'unit',hash).count,names.length);
 assert.equal(checkCompletion(result.log,'unit',sha256('wrong manifest')).count,0);
 assert.equal(checkCompletion(result.log.replace('ok   B\n',''),'unit',hash).count,0);
 assert.equal(checkCompletion(result.log+'ok   B\n','unit',hash).count,0);
 assert.equal(checkCompletion(result.log.replace(/rule-result.*\n/,''),'unit',hash).count,0);
 assert.equal(checkCompletion(result.log+'rule-result {"name":"B","passed":true}\n','unit',hash).count,0);
 assert.equal(checkCompletion(result.log.replace('"complete":true','"complete":false'),'unit',hash).count,0);
 const subset=await capture({entry,workers:2,filters:['longer']});assert(subset.passed);assert.equal(checkCompletion(subset.log,'unit',hash).count,0);
 const key=sha256('frozen job'),log='release-job '+key+'\n'+result.log,aggregate={exit:0,passed:true,timedOut:false,completion:checkCompletion(log,'unit',hash),logSha256:sha256(log)};
 await writeFile(path.join(dir,'check.json'),JSON.stringify({key,result:aggregate}));await writeFile(path.join(dir,'output.log'),log);
 await verifyJob(dir,key,'unit',aggregate,hash);
 await assert.rejects(verifyJob(dir,key,'unit',aggregate,sha256('other candidate manifest')));
 await assert.rejects(capture({entry,workers:2,filters:['not present']}));
});
test('missing, duplicate or failed child outputs cannot produce a release completion',async t=>{
 for(const behavior of ["if(name!=='B')console.log('ok   '+name);", "console.log('ok   '+name);if(name==='B')console.log('ok   B');", "console.log('ok   '+name);if(name==='B')process.exit(2);", "console.log('ok   '+name);if(name==='B')console.log('FAIL bad');"]){
   const {entry}=await fake(t,behavior),result=await capture({entry,workers:2});assert(!result.passed);assert.equal(checkCompletion(result.log,'unit',hash).count,0);
 }
 const {entry}=await fake(t,'',names.concat(names[0]));assert.throws(()=>listRules(entry));assert.throws(()=>workerCount('9'));
});
test('abort reaps active children, does not dispatch the rest, and reports no completion',async t=>{
 const {dir,entry}=await fake(t,'');
 const pids=path.join(dir,'workers');await writeFile(entry,`if(process.argv[2]==='--list'){console.log(${JSON.stringify(JSON.stringify(names))});process.exit(0);}const {appendFileSync}=await import('node:fs');appendFileSync(${JSON.stringify(pids)},process.pid+'\\n');process.on('SIGTERM',()=>{});setInterval(()=>{},10000);`);
 const controller=new AbortController();const promise=capture({entry,workers:2,signal:controller.signal});
 let active=[];try{for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,20));try{active=(await readFile(pids,'utf8')).trim().split('\n').map(Number);}catch{}if(active.length===2)break;}assert.equal(active.length,2);}finally{controller.abort();}
 const result=await promise;assert(!result.passed);assert.equal(checkCompletion(result.log,'unit',hash).count,0);
 for(const pid of active)assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});
