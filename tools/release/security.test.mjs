import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { requiredAssets, verifyStage } from './artifact.mjs';
import { sha256, verifyJob, checkCompletion } from './gate.mjs';

async function workspace(t) {
  const dir = await mkdtemp(path.join(tmpdir(),'release-test-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}

test('release versions preserve the exact runtime allowlist', () => {
  const legacy = requiredAssets('0.2.11'), modern = requiredAssets('0.2.12');
  assert.deepEqual(modern.filter(f => !legacy.includes(f)), [
    'src/radial.js', 'src/social.js', 'src/pets.js', 'src/civilians.js', 'src/weather.js'
  ]);
  const guide = [...modern, 'src/guide.js']; // 0.2.13 adds the Main Menu's documentation scrolls
  assert.deepEqual(requiredAssets('0.2.13'), guide);
  const expanded = [...guide, 'src/coastal-view.js', 'src/coastal-wildlife.js', 'src/habitat.js', 'src/menu.js', 'src/mountain-goats.js',
    'src/music-archive/ashen-drum.js', 'src/music-archive/breakbeat.js', 'src/music-archive/dubstep.js', 'src/music-archive/hollow-crown.js',
    'src/music-groove.js', 'src/music-library.js', 'src/music-techno.js', 'src/naval.js'];
  assert.deepEqual(requiredAssets('0.2.14'), expanded);
  const terrain = [...expanded, 'src/ground.js']; // 0.2.15 adds only the extracted terrain mesh
  assert.deepEqual(requiredAssets('0.2.15'), terrain);
  assert.deepEqual(requiredAssets('0.2.16'), terrain); // historical release remains unchanged
  assert.deepEqual(requiredAssets('0.2.16','MIT'), [...terrain,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.17','MIT'), [...terrain,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.18','MIT'), [...terrain,'LICENSE']);
  const stock=[...terrain,'src/stable-stock.js'];
  assert.deepEqual(requiredAssets('0.2.19','MIT'), [...stock,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.20','MIT'), [...stock,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.21','MIT'), [...stock,'LICENSE']);
  const meadow=[...stock,'src/meadow-relief.js','src/relief-cue.js'];
  assert.deepEqual(requiredAssets('0.2.22','MIT'), [...meadow,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.23','MIT'), [...meadow,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.24','MIT'), [...meadow,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.25','MIT'), [...meadow,'LICENSE']);
  const footage=[...meadow,'media/load-watch.webm','media/load-watch.mp4','media/load-watch-poster.jpg'];
  assert.deepEqual(requiredAssets('0.2.26','MIT'), [...footage,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.27','MIT'), [...meadow,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.28','MIT'), [...meadow,'LICENSE']);
  assert.deepEqual(requiredAssets('0.2.29','MIT'), [...meadow,'LICENSE']); // historical allowlist
  const current=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8'));
  assert.deepEqual(requiredAssets(current.version,current.license), [...meadow,'LICENSE']); // current release, no version literal
  assert.deepEqual(requiredAssets('0.3.0'), meadow);
  assert.deepEqual(requiredAssets('1.0.0'), meadow);
  assert.equal(new Set(terrain).size, terrain.length);
  assert.deepEqual(requiredAssets('0.2.9'), legacy);
  for (const version of ['latest', '0.2.13-beta', '0.02.13', '0.2.9999999999999999999']) {
    assert.throws(() => requiredAssets(version));
  }
});

test('staged marker and complete file set must match, including entry type',async t=>{
  const dir=await workspace(t);
  const files={'index.html':sha256('index'),'release.json':sha256('marker')};
  const marker=path.join(dir,'release.json');
  await writeFile(path.join(dir,'index.html'),'index');
  await assert.rejects(verifyStage(dir,files));
  await writeFile(marker,'wrong');
  await assert.rejects(verifyStage(dir,files));
  await writeFile(marker,'marker');
  await verifyStage(dir,files);
  await writeFile(path.join(dir,'.extra'),'extra');
  await assert.rejects(verifyStage(dir,files));
  await rm(path.join(dir,'.extra'));
  await rm(marker);
  await symlink('index.html',marker);
  await assert.rejects(verifyStage(dir,{...files,'release.json':files['index.html']}));
});

test('MIT distribution requires its original game notice as well as bundled notices',async t=>{
  const dir=await workspace(t);
  await mkdir(path.join(dir,'vendor'));await mkdir(path.join(dir,'fonts'));
  const notices=['LICENSE','vendor/THREE-LICENSE','fonts/jacquard-12-LICENSE','fonts/jersey-10-LICENSE'];
  const files=Object.fromEntries(notices.map(f=>[f,sha256(f)]));
  for(const f of notices.slice(1))await writeFile(path.join(dir,f),f);
  await assert.rejects(verifyStage(dir,files)); // original game notice cannot be dropped
  await writeFile(path.join(dir,'LICENSE'),'LICENSE');
  await verifyStage(dir,files);
  for(const f of notices.slice(1)){
    await rm(path.join(dir,f));
    await assert.rejects(verifyStage(dir,files)); // third-party terms are not replaced
    await writeFile(path.join(dir,f),f);
  }
});

test('local job proof rejects edited bytes, copied suite, wrong device and inflated count',async t=>{
  const dir=await workspace(t), key=sha256('suite A');
  const log='release-job '+key+'\nbrowser-build 123\nok   android: 3 fixtures\n';
  const result={exit:0,passed:true,timedOut:false,completion:checkCompletion(log,'android'),logSha256:sha256(log)};
  await writeFile(path.join(dir,'check.json'),JSON.stringify({key,result}));
  const output=path.join(dir,'output.log');
  await writeFile(output,log);
  await verifyJob(dir,key,'android',result);
  await assert.rejects(verifyJob(dir,sha256('suite B'),'android',result));
  await assert.rejects(verifyJob(dir,key,'desktop',result));
  await assert.rejects(verifyJob(dir,key,'android',{...result,completion:{...result.completion,count:8}}));
  await writeFile(output,log+'edited');
  await assert.rejects(verifyJob(dir,key,'android',result));
});

test('hygiene scans vendor and font text, restricts examples and redacts findings',async t=>{
  const dir=await workspace(t);
  const scanner=fileURLToPath(new URL('../check-release-hygiene.mjs',import.meta.url));
  const git=(...args)=>execFileSync('git',args,{cwd:dir});
  git('init','--quiet');
  const probe='sk-'+'X'.repeat(30);
  for(const [file,data,expected] of [['.env.example','sample',0],['.env.example',probe,1],
      ['scratch/.env.example','sample',1],['vendor/LICENSE',probe,1],['fonts/notes',probe,1]]){
    const dest=path.join(dir,file);
    await mkdir(path.dirname(dest),{recursive:true});
    await writeFile(dest,data);
    git('add','-f',file);
    const run=spawnSync(process.execPath,[scanner],{cwd:dir,encoding:'utf8'});
    assert.equal(run.status,expected);
    assert.ok(!(run.stdout+run.stderr).includes(probe));
    git('rm','--quiet','-f',file);
  }
});

test('outgoing commit scan detects deleted private paths and content without disclosure',async t=>{
  const dir=await workspace(t);
  const scanner=fileURLToPath(new URL('../check-release-hygiene.mjs',import.meta.url));
  const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8'}).trim();
  git('init','--quiet'); git('config','user.name','Fixture'); git('config','user.email','fixture@example.invalid');
  await writeFile(path.join(dir,'README.md'),'public');
  git('add','.'); git('commit','-qm','base');
  const base=git('rev-parse','HEAD');
  await mkdir(path.join(dir,'orchestration'));
  await writeFile(path.join(dir,'orchestration','plan.json'),'{"public":true}');
  git('add','.'); git('commit','-qm','public plan');
  const clean=git('rev-parse','HEAD');
  const run=(...args)=>spawnSync(process.execPath,[scanner,...args],{cwd:dir,encoding:'utf8'});
  assert.equal(run('--range',base,clean).status,0);
  const probe='sk-'+'Z'.repeat(30), privatePath=path.join('.ahu','journal.json');
  await mkdir(path.join(dir,'.ahu')); await writeFile(path.join(dir,privatePath),'fixture');
  await writeFile(path.join(dir,'temporary.txt'),probe);
  git('add','-f',privatePath,'temporary.txt'); git('commit','-qm','synthetic leak');
  git('rm','-q',privatePath,'temporary.txt'); git('commit','-qm','remove fixture');
  assert.equal(run().status,0,'clean tip should pass');
  const history=run('--range',base,'HEAD');
  assert.equal(history.status,1);
  assert.match(history.stderr,/Forbidden tracked path/);
  assert.match(history.stderr,/Review historical API token-like string/);
  assert.ok(!(history.stdout+history.stderr).includes(probe));
  assert.ok(!(history.stdout+history.stderr).includes(privatePath));
});
