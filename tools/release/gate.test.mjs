import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createGate, receive, sha256, verifyFiles, claimVerifier, reusableCheck, validateReceipt, checkCompletion } from './gate.mjs';
const sha = '1'.repeat(40), old = '2'.repeat(40);
const receipt = (role, candidate = sha) => ({ role, candidate, base:old, passed: true, resultSha256: sha256(role + candidate) });
test('out-of-order join, stale review and duplicate receipt cannot start twice', async () => {
  const g = createGate(sha,old);
  assert.deepEqual(receive(g, receipt('review', old)), { accepted: false, start: false });
  assert.equal(receive(g, {...receipt('review'),base:sha}).accepted,false);
  assert.equal(receive(g, receipt('review')).start, false);
  assert.equal(receive(g, receipt('review')).start, false);
  assert.equal(receive(g, receipt('gameplay')).start, true);
  assert.equal(receive(g, receipt('gameplay')).start, false);
  assert.throws(() => receive(g, { ...receipt('gameplay'), resultSha256: '3'.repeat(64) }));
  const d = await mkdtemp(path.join(os.tmpdir(), 'strgl-gate-'));
  try { assert.deepEqual((await Promise.all([claimVerifier(d, g), claimVerifier(d, g)])).sort(), [false, true]); }
  finally { await rm(d, { recursive: true, force: true }); }
});
test('stale but playable site rejected even when URL is cache-busted', async () => {
  const expected = { 'index.html': sha256('<html>v0.2.9</html>'), 'src/main.js': sha256('new') };
  const stale = async url => new Response(url.pathname.endsWith('index.html') ? '<html>v0.2.8</html>' : 'old');
  const result = await verifyFiles('https://example.invalid/strgl/', expected, stale);
  assert.equal(result.passed, false); assert.equal(result.results.filter(x => !x.ok).length, 2);
  const same = async url => new Response(url.pathname.endsWith('index.html') ? '<html>v0.2.9</html>' : 'new');
  assert.equal((await verifyFiles('https://example.invalid/strgl/', expected, same)).passed, true);
});
test('incomplete or malformed evidence fails closed', async () => {
  const g = createGate(sha,old);
  assert.equal(receive(g, {...receipt('gameplay'), passed:false}).accepted, false);
  assert.equal(receive(g, receipt('review')).start, false);
  await assert.rejects(() => verifyFiles('https://example.invalid/', {}));
  await assert.rejects(() => verifyFiles('https://example.invalid/', {'index.html':'bad'}));
});

test('reuse only exact passing job receipt with unchanged log', () => {
  const log=Buffer.from('PASS'); const key=sha256('candidate-suite-runtime');
  const prior={key,result:{passed:true,exit:0,timedOut:false,completion:{count:1},logSha256:sha256(log)}};
  assert.equal(reusableCheck(prior,key,log),true);
  assert.equal(reusableCheck(prior,sha256('other-candidate'),log),false);
  assert.equal(reusableCheck(prior,key,Buffer.from('tampered')),false);
  assert.equal(reusableCheck({...prior,result:{...prior.result,passed:false}},key,log),false);
});

test('receipt must match independent candidate/base and complete jobs/manifest', () => {
  const m={'index.html':sha256('index'),'src/main.js':sha256('code'),'release.json':sha256('marker')};
  const job={passed:true,exit:0,timedOut:false,completion:{count:2},logSha256:sha256('log')};
  const required=[{suite:'town',device:'desktop'},{suite:'town',device:'android'}], expect={candidate:sha,base:old,required,manifest:m,version:'0.2.9'};
  const receipt={schema:2,candidate:sha,base:old,version:'0.2.9',passed:true,unit:job,browser:required.map(j=>({...j,...job})),manifest:m};
  assert.equal(validateReceipt(receipt,expect),true);
  assert.throws(()=>validateReceipt({...receipt,manifest:{'index.html':m['index.html']}},expect));
  assert.throws(()=>validateReceipt({...receipt,browser:[]},expect));
  assert.throws(()=>validateReceipt({...receipt,passed:'true'},expect));
  assert.throws(()=>validateReceipt({...receipt,candidate:old},expect));
  assert.equal(checkCompletion('','unit').count,0);
  assert.equal(checkCompletion('ok   desktop: 2 scenarios\nbrowser-build 123','android').count,0);
  assert.equal(checkCompletion('ok   town life (android 412x915): 7 scenarios\nbrowser-build 123','android').count,7);
  assert.equal(checkCompletion('browser-build 123\nok   loading: 5 scenarios','loading').count,5);
  assert.equal(checkCompletion('browser-build 123\nok   android: 1 scenario','android').count,1);
  assert.equal(checkCompletion('browser-build 123\nok   heroes: 3 scenarios','heroes').count,3);
  assert.equal(checkCompletion('browser-build 123\nok   loading: 5 scenarios\nFAIL','loading').count,0);
});
