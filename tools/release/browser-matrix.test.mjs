import test from 'node:test';
import assert from 'node:assert/strict';
import { browserPlan, expectedEvidence, fullMatrix, matrixHash } from './browser-matrix.mjs';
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
