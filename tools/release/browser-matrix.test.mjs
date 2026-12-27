import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, renameSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { browserPlan, expectedEvidence, fullMatrix, matrixHash, mechanicalVersionPaths, baseProof, validatePlanReceipt, exactDelta } from './browser-matrix.mjs';
import { checkCompletion, validateReceipt, sha256 } from './gate.mjs';

const full=fullMatrix();
test('canonical matrix keeps all original 29 jobs and every contract, even for shadow selection',()=>{
  assert.equal(full.length,29);
  assert.equal(new Set(full.map(j=>j.suite+':'+j.device)).size,29);
  for(const j of full){
    const labels=expectedEvidence(j).labels;
    assert(labels.length>0); assert.equal(new Set(labels).size,labels.length);
  }
  const plan=browserPlan(['src/audio.js'],'shadow');
  assert.deepEqual(plan.required,full);
  assert(plan.proposed.length<full.length);
  for(const device of ['desktop','android']){
    assert(plan.proposed.some(j=>j.suite==='browser-test'&&j.device===device));
    assert(plan.proposed.some(j=>j.suite==='music-test'&&j.device===device));
  }
  assert.deepEqual(browserPlan(['src/audio.js'],'nightly').proposed,full);
  for(const p of ['src/map.js','src/sim.js','tools/browser-support.mjs','assets/unknown.bin','docs/unknown.md','__proto__','src/audio.js\nstyle.css'])
    assert.deepEqual(browserPlan([p],'shadow').proposed,full);
  assert.throws(()=>browserPlan([],'skip'));
  assert.notEqual(matrixHash(plan),matrixHash(browserPlan(['src/audio.js'],'nightly')));
});
test('fixed browser contracts reject missing, duplicate, unexpected or wrong-device evidence',()=>{
  const j={suite:'browser-test',device:'android'}, e=expectedEvidence(j);
  const body=e.labels.map(s=>'       - '+s+'\n').join('');
  const log='browser-build 123\nok   android: '+e.labels.length+' scenarios\n'+body;
  assert.equal(checkCompletion(log,j.device,null,e).count,e.labels.length);
  for(const bad of [log.replace('       - '+e.labels[0]+'\n',''), log+'       - '+e.labels[0]+'\n',log.replace(e.labels[0],'alien label'),log.replace('android:','desktop:'),log.replace('browser-build 123','browser-build 123\nbrowser-build 123'),log+'FAIL wrong\n',log.replace(e.labels.length+' scenarios','1 scenario')])
    assert.equal(checkCompletion(bad,j.device,null,e).count,0);
  const preview=expectedEvidence({suite:'music-test',device:'previews'});
  const plog='browser-build 123\n'+['good','evil','good-loop','evil-loop'].map(s=>'ok   preview /tmp/strgl-'+s+'.wav: description\n').join('')+
    'ok   scores differ: description\nok   instruments Good: description\nok   instruments Evil: description\nok   previews: 7 fixtures\n';
  assert.equal(checkCompletion(plog,'previews',null,preview).count,7);
  assert.equal(checkCompletion(plog.replace('strgl-good-loop','strgl-good'),'previews',null,preview).count,0);
});
test('only the complete browser matrix qualifies; omissions, duplicates and wrong ids fail',()=>{
  const candidate='a'.repeat(40),base='b'.repeat(40),manifest={'index.html':sha256('index')},version='0.2.29';
  const result={passed:true,exit:0,timedOut:false,completion:{count:1},logSha256:sha256('log')};
  const r={schema:2,passed:true,candidate,base,manifest,version,unit:result,browser:full.map(j=>({...j,...result}))};
  const expected={candidate,base,manifest,version,required:full};
  assert(validateReceipt(r,expected));
  for(const browser of [r.browser.slice(1),[r.browser[1],...r.browser.slice(1)],[{...r.browser[0],suite:'unknown'},...r.browser.slice(1)],[{...r.browser[0],timedOut:true},...r.browser.slice(1)]])
    assert.throws(()=>validateReceipt({...r,browser},expected));
});

test('opt-in selective profile always tests real desktop and Android core; unknown/shared paths keep the full gate',()=>{
  const has=(plan,suite,device)=>plan.required.some(j=>j.suite===suite&&j.device===device);
  const checkCore=plan=>{
    for(const d of ['desktop','android']){
      assert(has(plan,'browser-test',d));assert(has(plan,'orb-hud-test',d));assert(has(plan,'radial-test',d));
    }
    assert(has(plan,'loading-fixture','loading'));
  };
  const docs=browserPlan(['docs/context/experience.md'],'selective');
  checkCore(docs);assert(docs.required.length<full.length);assert(docs.skipped.length>0);
  const shore=browserPlan(['src/shore.js','src/relief-cue.js'],'selective');
  checkCore(shore);assert(shore.required.length<full.length);
  for(const d of ['desktop','android']){assert(has(shore,'fishing-fixture',d));assert(has(shore,'browser-wildlife',d));}
  const audio=browserPlan(['src/audio.js','src/hud.js'],'selective');
  checkCore(audio);assert(has(audio,'music-test','previews'));assert(audio.required.length<full.length);
  for(const d of ['desktop','android']){assert(has(audio,'music-test',d));assert(has(audio,'god-powers-test',d));}
  const combined=browserPlan(['src/shore.js','src/audio.js'],'selective');
  checkCore(combined);assert(has(combined,'music-test','desktop'));assert(has(combined,'fishing-fixture','android'));
  const allIds=p=>new Set([...p.required,...p.skipped].map(j=>j.suite+':'+j.device));
  assert.equal(allIds(combined).size,full.length);assert.equal(combined.required.length+combined.skipped.length,full.length);
  for(const path of ['src/view.js','src/map.js','src/sim.js','src/data.js','src/main.js','src/models.js','src/ground.js','src/future-materials.js','tools/release/gate.mjs','tools/browser-test.mjs','package.json','index.html','.github/workflows/pages.yml','vendor/three.module.js']){
    const p=browserPlan([path],'selective');assert.deepEqual(p.required,full,path);assert.deepEqual(p.skipped,[]);
  }
  for(const profile of ['full','shadow','nightly'])assert.deepEqual(browserPlan(['src/audio.js'],profile).required,full);
});

test('version-only metadata is proved from both exact file contents and modes; any semantic change widens scope',()=>{
  const oldPackage='{"version": "0.2.29", "scripts": {"test": "original"}}\n';
  const newPackage=oldPackage.replace('0.2.29','0.2.30');
  const oldHtml='<link href="style.css?v=0.2.29"><script src="main.js?v=0.2.29"></script>';
  const newHtml=oldHtml.replaceAll('0.2.29','0.2.30');
  const files={base:{'package.json':oldPackage,'index.html':oldHtml},candidate:{'package.json':newPackage,'index.html':newHtml}};
  const delta=['src/shore.js','index.html','package.json'];
  const read=(which,file)=>files[which][file], regular=()=> '100644';
  assert.deepEqual(mechanicalVersionPaths(delta,read,regular),['package.json','index.html']);
  assert(browserPlan(delta,'selective',mechanicalVersionPaths(delta,read,regular)).required.length<full.length);
  files.candidate['index.html']=newHtml+'<script>changed()</script>';
  assert.deepEqual(mechanicalVersionPaths(delta,read,regular),['package.json']);
  assert.deepEqual(browserPlan(delta,'selective',mechanicalVersionPaths(delta,read,regular)).required,full);
  files.candidate['package.json']=newPackage.replace('original','new');
  assert.deepEqual(mechanicalVersionPaths(delta,read,regular),[]);
  files.candidate['package.json']=newPackage;
  assert.deepEqual(mechanicalVersionPaths(delta,read,()=> '100755'),[]);
  assert.throws(()=>browserPlan(delta,'selective',['src/shore.js']));
});

test('selective plan evidence binds independent base, candidate, profile, true path list, jobs and public base manifest',()=>{
  const candidate='c'.repeat(40),base='b'.repeat(40),profile='selective',manifest={'index.html':sha256('index'),'release.json':sha256('release')};
  const plan=browserPlan(['src/shore.js'],'selective'),proof=baseProof(candidate,base,profile,manifest);
  const r={schema:2,candidate,base,config:{candidate,base,gateVersion:8,browserProfile:profile,browserMatrixHash:matrixHash(plan)},changed:plan.changed,selected:plan.required.map(j=>j.suite+':'+j.device),publicBaseProof:proof,browserPlan:plan};
  const expected={candidate,base,profile,plan,proof};
  assert(validatePlanReceipt(r,expected));
  for(const bad of [{...r,base:candidate},{...r,candidate:base},{...r,config:{...r.config,browserProfile:'full'}},{...r,config:{...r.config,browserMatrixHash:sha256('tampered')}},{...r,changed:[]},{...r,selected:r.selected.slice(1)},{...r,browserPlan:{...plan,required:plan.required.slice(1)}},{...r,browserPlan:{...plan,skipped:[]}},{...r,publicBaseProof:{...proof,base:candidate}},{...r,publicBaseProof:null}]){
    assert.throws(()=>validatePlanReceipt(bad,expected));
  }
  assert.throws(()=>validatePlanReceipt(r,{...expected,profile:'full'}));
  assert.throws(()=>baseProof(base,base,profile,manifest));
  assert.throws(()=>baseProof(candidate,base,profile,{'index.html':manifest['index.html']}));
  const result={passed:true,exit:0,timedOut:false,completion:{count:1},logSha256:sha256('log')}, complete={...r,passed:true,version:'0.2.30',manifest,unit:result,browser:plan.required.map(j=>({...j,...result}))};
  const gateExpectation={candidate,base,version:'0.2.30',manifest,required:plan.required};
  assert(validateReceipt(complete,gateExpectation));
  assert.throws(()=>validateReceipt({...complete,browser:complete.browser.slice(1)},gateExpectation));
  assert.throws(()=>validateReceipt({...complete,browser:[...complete.browser,{...plan.skipped[0],...result}]},gateExpectation));
});

test('true Git delta includes both rename endpoints and uses exact blobs, not a supplied path list',()=>{
  const repo=mkdtempSync(path.join(tmpdir(),'strgl-impact-')),git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  try{
    git('init');git('config','user.name','test');git('config','user.email','test@example.invalid');git('config','core.filemode','true');
    const put=(p,s)=>writeFileSync(path.join(repo,p),s);
    put('package.json','{"version": "0.2.29"}\n');put('index.html','<script src="a.js?v=0.2.29"></script>');put('a.js','old');
    git('add','.');git('commit','-m','base');const base=git('rev-parse','HEAD');
    put('package.json','{"version": "0.2.30"}\n');put('index.html','<script src="a.js?v=0.2.30"></script>');renameSync(path.join(repo,'a.js'),path.join(repo,'b.js'));
    git('add','-A');git('commit','-m','next');const candidate=git('rev-parse','HEAD');
    assert.deepEqual(exactDelta(repo,base,candidate),{paths:['a.js','b.js','index.html','package.json'],mechanical:['package.json','index.html']});
    assert.throws(()=>exactDelta(repo,candidate,base));
    assert.throws(()=>exactDelta(repo,base.slice(0,7),candidate));
    chmodSync(path.join(repo,'package.json'),0o755);git('add','.');git('commit','-m','mode changed');
    assert.deepEqual(exactDelta(repo,base,git('rev-parse','HEAD')).mechanical,[]);
  }finally{rmSync(repo,{recursive:true,force:true});}
});
