import test from 'node:test';
import assert from 'node:assert/strict';
import {listRules,runRules,partitionRules} from '../rule-runner.mjs';
import {deriveUnitImpact,validateUnitPlanReceipt,UNIT_CATALOGS,UNIT_GROUPS} from './unit-impact.mjs';
import {sha256,checkCompletion} from './gate.mjs';
import {mechanicalVersionPaths} from './browser-matrix.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';

const allNames=listRules(),select=(paths,mechanical=[],profile='selective')=>deriveUnitImpact({allNames,paths,mechanical,profile});
test('exact rule group mapping covers reviewed catalog, preserves canonical names and essentials',()=>{
 assert(UNIT_CATALOGS.includes(sha256(JSON.stringify(allNames))));
 const examples=[
  ['src/audio.js','audio'],['src/music-archive/breakbeat.js','audio'],['src/hud.js','hud'],
  ['src/guide.js','hud'],['src/models.js','art'],['src/view.js','art'],['src/shore.js','art']
 ];
 for(const [file,domain] of examples){
  const p=select([file]);assert.equal(p.mode,'selective');assert(p.names.length<allNames.length);
  assert(UNIT_GROUPS.essential.every(n=>p.names.includes(n)));assert(UNIT_GROUPS[domain].every(n=>p.names.includes(n)));
  assert.deepEqual(p.names,allNames.filter(n=>p.names.includes(n)));assert.equal(p.manifestHash,sha256(JSON.stringify(p.names)));
  assert.deepEqual(partitionRules(p.names).flat().sort(),p.names.slice().sort());
  assert.deepEqual(select([file]),p);
 }
 const a=select(['src/audio.js','src/hud.js']),b=select(['src/hud.js','src/audio.js']);assert.deepEqual(a,b);
 assert(UNIT_GROUPS.audio.concat(UNIT_GROUPS.hud).every(n=>a.names.includes(n)));
 const modeled=select(['src/models.js']);assert(modeled.names.includes('working smithies have clear adult street bays, grounded anvil/hearth and real bounded smoke vents'));
 const shadow=select(['src/models.js'],[],'shadow');assert.deepEqual(shadow.names,allNames);assert.deepEqual(shadow.proposedNames,modeled.names);assert.equal(shadow.proposedHash,modeled.manifestHash);
 assert.deepEqual(select(['src/models.js'],[],'full').names,allNames);assert.deepEqual(select(['src/models.js'],[],'nightly').names,allNames);
});
test('shared runtime, unknown paths, test changes and renamed/unmapped catalogs fail closed',()=>{
 for(const file of ['src/sim.js','src/map.js','src/data.js','src/main.js','src/habitat.js','src/mountain-goats.js','src/wildlife.js','src/naval.js','src/new-art.js','tools/test.mjs','tools/music-test.mjs','tools/release/unit-impact.mjs','.github/workflows/pages.yml','package.json','index.html']){
  assert.deepEqual(select([file,'src/audio.js']).names,allNames,file);
 }
 assert.deepEqual(deriveUnitImpact({allNames:[...allNames.slice(0,-1),'unreviewed new rule'],paths:['src/hud.js'],profile:'selective'}).names,[...allNames.slice(0,-1),'unreviewed new rule']);
 assert.throws(()=>select(['src/models.js'],['src/models.js']));assert.throws(()=>select(['src/models.js','src/models.js']));
});
test('mechanical version-only exception is Git-byte proof, not a blanket metadata exemption',()=>{
 const oldPkg='{"version": "0.2.29","scripts": {"test":"node tools/rule-runner.mjs"}}',newPkg=oldPkg.replace('0.2.29','0.2.30'),oldHtml='<script src="src/main.js?v=0.2.29"></script>',newHtml=oldHtml.replace('0.2.29','0.2.30');
 const changed=['package.json','index.html','src/audio.js'];
 const make=(nextPkg,nextHtml)=>mechanicalVersionPaths(changed,(which,file)=>which==='base'?(file==='package.json'?oldPkg:oldHtml):(file==='package.json'?nextPkg:nextHtml),()=> '100644');
 const mechanical=make(newPkg,newHtml);assert.deepEqual(mechanical,['package.json','index.html']);assert.deepEqual(select(changed,mechanical).names,select(['src/audio.js']).names);
 assert.deepEqual(select(changed,make(newPkg,newHtml+'<p>new</p>')).names,allNames);
 assert.deepEqual(select(changed,make(newPkg.replace('node','echo'),newHtml)).names,allNames);
});
test('runner executes only exact canonical selected names, refuses incomplete or unordered requests',async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),'strgl-impact-runner-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const entry=path.join(dir,'fixture.mjs'),names=['A','A longer','B','C','D','E'];
 await writeFile(entry,'if(process.argv[2]==="--list"){console.log('+JSON.stringify(JSON.stringify(names))+');process.exit(0)}console.log("ok   "+process.argv[3]);');
 const chosen=[names[1],names[3]],logs=[];assert(await runRules({entry,exactNames:chosen,workers:2,write:s=>logs.push(s)}));
 assert.equal(checkCompletion(logs.join(''),'unit',sha256(JSON.stringify(chosen))).count,2);
 assert.equal(checkCompletion(logs.join(''),'unit',sha256(JSON.stringify(names))).count,0);
 for(const exactNames of [[],['unknown'],['C','A longer'],['A','A']])await assert.rejects(runRules({entry,exactNames}));
 await assert.rejects(runRules({entry,exactNames:chosen,filters:['A']}));
});

test('unit receipt binds exact selected names, full plan and profile',()=>{
  const plan=select(['src/audio.js']),receipt={unitPlan:plan,config:{unitPlanHash:sha256(JSON.stringify(plan)),unitHash:plan.manifestHash}};
  assert(validateUnitPlanReceipt(receipt,plan));
  for(const bad of [
    {...receipt,unitPlan:{...plan,names:plan.names.slice(1)}},
    {...receipt,unitPlan:{...plan,profile:'full'}},
    {...receipt,config:{...receipt.config,unitPlanHash:'0'.repeat(64)}},
    {...receipt,config:{...receipt.config,unitHash:'0'.repeat(64)}},
    {...receipt,unitPlan:{...plan,proposedNames:[]}},
  ])assert.throws(()=>validateUnitPlanReceipt(bad,plan));
  assert.throws(()=>validateUnitPlanReceipt(receipt,select(['src/audio.js'],[],'full')));
});
