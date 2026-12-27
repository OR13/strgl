// No automatic push/deploy. Candidate and its release marker must be exact.
import { execFileSync, spawn } from 'node:child_process';
import { openSync, writeSync, closeSync } from 'node:fs';
import { readFile, writeFile, mkdir, rename, rm, mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, verifyFiles, reusableCheck, validateReceipt, checkCompletion, verifyJob } from './gate.mjs';
import { manifest, verifyStage } from './artifact.mjs';
import { listRules, workerCount } from '../rule-runner.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim();
const head=()=>git('rev-parse','HEAD');
const full=/^[a-f0-9]{40}$/;
const exact=x=>{if(!full.test(x))throw new Error('full 40-character commit required');return x;};
const clean=()=>{if(git('status','--porcelain'))throw new Error('candidate must be clean and committed');};
const suites=['browser-test','browser-townlife','drill-fixture','fixture-test','orb-hud-test','music-test','radial-test','economy-fixture','social-fixture','browser-wildlife','fishing-fixture','god-powers-test','loading-fixture','mage-summon-browser','hero-hud-fixture'];
const changed=(base,candidate)=>git('diff','--name-only',base,candidate).split('\n').filter(Boolean);
function matrix() {
  return suites.flatMap(suite => (suite === 'music-test' ? ['desktop','android','previews'] : suite === 'loading-fixture' ? ['loading'] : suite === 'hero-hud-fixture' ? ['heroes'] : ['desktop','android'])
    .map(device => ({suite,device})));
}
function browserBuild(){
  if(process.platform!=='darwin'||(process.env.STRGL_CHROME_CHANNEL||'chrome')!=='chrome')return null;
  try{return execFileSync('/usr/bin/plutil',['-extract','CFBundleShortVersionString','raw','/Applications/Google Chrome.app/Contents/Info.plist'],{encoding:'utf8'}).trim()||null;}catch{return null;}
}
const active=new Set();
let stopped=false;
function stopAll(){stopped=true;for(const c of active)try{process.kill(-c.pid,'SIGTERM')}catch{}}
const onSignal=()=>{stopAll();process.exitCode=1;};
process.once('SIGINT',onSignal);process.once('SIGTERM',onSignal);
async function atomic(file,value){const tmp=file+'.tmp-'+process.pid;await writeFile(tmp,JSON.stringify(value,null,2)+'\n');await rename(tmp,file);}
async function run(cwd,cmd,args,dir,job,key,env={},timeout=600000,unitHash=null){
  await mkdir(dir,{recursive:true,mode:0o700});
  const started=Date.now(),logFile=path.join(dir,'output.log'),chunks=[Buffer.from('release-job '+key+'\n')];
  // Diagnostic only: active progress is never eligible for cache or receipt
  // reuse. Preserve the final atomic result/log checksum validation unchanged.
  let progress=job==='unit'?openSync(path.join(dir,'active-output.log'),'w',0o600):null;
  function record(b){chunks.push(b);if(progress!==null)try{writeSync(progress,b);}catch{closeSync(progress);progress=null;}}
  if(progress!==null)writeSync(progress,chunks[0]);
  const c=spawn(cmd,args,{cwd,env:{...process.env,...env},stdio:['ignore','pipe','pipe'],detached:true});active.add(c);
  await atomic(path.join(dir,'active.json'),{owner:process.pid,pid:c.pid});
  c.stdout.on('data',record);c.stderr.on('data',record);
  let timedOut=false,force=null;
  const killer=setTimeout(()=>{timedOut=true;try{process.kill(-c.pid,'SIGTERM')}catch{};force=setTimeout(()=>{try{process.kill(-c.pid,'SIGKILL')}catch{}},5000);},timeout);
  let exit;
  try{exit=await new Promise((res,rej)=>{c.once('error',rej);c.once('close',code=>res(code));});}
  finally{active.delete(c);clearTimeout(killer);clearTimeout(force);if(progress!==null)closeSync(progress);await rm(path.join(dir,'active.json'),{force:true});}
  const log=Buffer.concat(chunks);await writeFile(logFile,log);if(job==='unit')await rm(path.join(dir,'active-output.log'),{force:true});
  const completion=checkCompletion(log.toString(),job,unitHash);
  return {command:[cmd,...args],durationMs:Date.now()-started,exit,timedOut,completion,logSha256:sha256(log),passed:exit===0&&!timedOut&&!stopped&&completion.count>0};
}
async function cachedRun(cwd,key,args,dir,job,build,env={},unitHash=null){
  const dest=path.join(dir,'check.json');
  const eligible=job==='unit'||!!build;
  try{const prior=JSON.parse(await readFile(dest,'utf8')),log=await readFile(path.join(dir,'output.log'));
  if(eligible&&log.toString().startsWith('release-job '+key+'\n')&&reusableCheck(prior,key,log)&&checkCompletion(log.toString(),job,unitHash).count===prior.result.completion.count&&(job==='unit'||checkCompletion(log.toString(),job).browserBuild===build&&prior.result.completion.browserBuild===build))return {...prior.result,reused:true};}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  const result=await run(cwd,process.execPath,args,dir,job,key,env,600000,unitHash);
  await atomic(dest,{key,result});return {...result,reused:false};
}
async function preflight(base,out){
  clean();base=exact(base);const candidate=exact(head());
  execFileSync('git',['merge-base','--is-ancestor',base,candidate],{cwd:repo});
  execFileSync(process.execPath,['tools/check-release-hygiene.mjs','--range',base,candidate],{cwd:repo,stdio:'inherit'});
  const delta=changed(base,candidate),selected=suites,dir=path.resolve(out,candidate);if(dir===repo||dir.startsWith(repo+path.sep))throw new Error('receipt must be outside checkout');
  await mkdir(dir,{recursive:true,mode:0o700});const lock=path.join(dir,'preflight.lock');await mkdir(lock);
  const dest=path.join(dir,'receipt.json');let snapshot;
  try{
    await atomic(dest,{schema:2,base,candidate,passed:false,pending:true});
    const m=manifest(candidate);
    snapshot=await mkdtemp(path.join(os.tmpdir(),'strgl-frozen-'));
    const archive=execFileSync('git',['archive',candidate],{cwd:repo,maxBuffer:60*1024*1024});
    execFileSync('tar',['-xf','-','-C',snapshot],{input:archive});
    let playwrightVersion='unknown';try{playwrightVersion=createRequire(import.meta.url)('playwright/package.json').version}catch{}
    const unitHash=sha256(JSON.stringify(listRules(path.join(snapshot,'tools/test.mjs')))),unitWorkers=workerCount();
    const build=browserBuild(),config={candidate,base,node:process.version,platform:process.platform,arch:process.arch,playwrightVersion,build,paths:sha256(JSON.stringify([process.env.NODE_PATH,process.env.PLAYWRIGHT_BROWSERS_PATH,process.env.STRGL_CHROME_CHANNEL,process.env.STRGL_ANGLE,process.env.STRGL_GPU])),gateVersion:6,unitHash,unitWorkers};
    const jobs=matrix(),browser=[];let cursor=0,problem=null,unit;
    // CPU-only deterministic unit suite overlaps the two isolated browser workers.
    // A failed suite still blocks publication; retaining the independent evidence avoids idle rechecks.
    const unitRun=cachedRun(snapshot,sha256(JSON.stringify({...config,job:'unit'})),['tools/rule-runner.mjs'],path.join(dir,'unit'),'unit',build,{STRGL_RULE_WORKERS:String(unitWorkers)},unitHash)
      .then(result=>{unit=result;}).catch(e=>{problem=e;stopAll();});
    async function worker(){while(!problem&&!stopped&&cursor<jobs.length){const j=jobs[cursor++],jobDir=path.join(dir,j.suite,j.device);try{const key=sha256(JSON.stringify({...config,...j}));const result=await cachedRun(snapshot,key,[`tools/${j.suite}.mjs`,'0'],jobDir,j.device,build,{STRGL_ONLY:j.device,STRGL_PART:'',STRGL_PREVIEWS:path.join(jobDir,'previews'),STRGL_SHOTS:path.join(jobDir,'shots')});browser.push({...j,...result});}catch(e){problem=e;stopAll();}}}
    // Keep GPU load bounded to at most two browsers; wait for every exact candidate receipt.
    await Promise.all([unitRun,worker(),worker()]); if(problem)throw problem;
    clean();if(head()!==candidate)throw new Error('candidate changed while running (frozen snapshot results retained)');
    const passed=!stopped&&unit.passed&&browser.length===jobs.length&&browser.every(j=>j.passed);
    const receipt={schema:2,base,candidate,changed:delta,selected,config,unit,browser,manifest:m.files,version:m.version,node:process.version,passed};
    await atomic(dest,receipt);console.log(JSON.stringify({candidate,passed,receipt:dest}));if(!passed)process.exitCode=1;
  }finally{if(snapshot)await rm(snapshot,{recursive:true,force:true});await rm(lock,{recursive:true,force:true});}
}
async function live(receiptPath,url,candidate,base){
  candidate=exact(candidate);base=exact(base);
  const r=JSON.parse(await readFile(receiptPath,'utf8')),m=manifest(candidate);
  const required=matrix();
  validateReceipt(r,{candidate,base,required,manifest:m.files,version:m.version});
  if (r.config?.candidate !== candidate || r.config?.base !== base || r.config?.gateVersion !== 6) throw new Error('stale job configuration');
  execFileSync('git',['merge-base','--is-ancestor',base,candidate],{cwd:repo});
  // Derive the expected complete rule list independently from the exact candidate, not the stored receipt.
  const snapshot=await mkdtemp(path.join(os.tmpdir(),'strgl-live-rules-'));
  let unitHash;
  try{
    const archive=execFileSync('git',['archive',candidate],{cwd:repo,maxBuffer:60*1024*1024});
    execFileSync('tar',['-xf','-','-C',snapshot],{input:archive});
    unitHash=sha256(JSON.stringify(listRules(path.join(snapshot,'tools/test.mjs'))));
  }finally{await rm(snapshot,{recursive:true,force:true});}
  if(r.config.unitHash!==unitHash)throw new Error('stale rule manifest');
  const root = path.dirname(receiptPath);
  for (const job of [{job:'unit'}, ...required]) {
    const dir = job.suite ? path.join(root,job.suite,job.device) : path.join(root,'unit');
    const result = job.suite ? r.browser.find(b=>b.suite===job.suite && b.device===job.device) : r.unit;
    await verifyJob(dir,sha256(JSON.stringify({...r.config,...job})),job.device || 'unit',result,job.suite?null:unitHash);
  }
  const result=await verifyFiles(url,m.files);
  console.log(JSON.stringify({candidate,version:m.version,...result},null,2));if(!result.passed)process.exitCode=1;
}
const [action,a,b,c,d]=process.argv.slice(2);
try{if(action==='stage'&&a&&b)await verifyStage(b,manifest(exact(a)).files);else if(action==='preflight'&&a&&b)await preflight(a,b);else if(action==='live'&&a&&b&&c&&d)await live(a,b,c,d);else throw new Error('usage: preflight BASE_SHA OUT_DIR | live RECEIPT URL EXPECTED_SHA EXPECTED_BASE_SHA');}catch(e){console.error(e.message);process.exitCode=1;}
