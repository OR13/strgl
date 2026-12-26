// Fast developer feedback against the current checkout, including uncommitted edits.
// Never generates a release receipt or substitutes for exact-candidate preflight.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, readdir, lstat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { requiredAssets } from './artifact.mjs';
import { launchFixtureBrowser, startServer, devices, pressControl } from '../browser-support.mjs';

const start = performance.now(), root = fileURLToPath(new URL('../../',import.meta.url));
const { version, license }=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const allowed=requiredAssets(version,license);
const actual=[];
async function walk(rel){
  const full=path.join(root,rel),stat=await lstat(full);
  if(stat.isDirectory())for(const entry of await readdir(full))await walk(path.join(rel,entry));
  else { assert(stat.isFile(),'runtime asset must be a regular file');actual.push(rel); }
}
for(const p of ['index.html','style.css','favicon.svg','src','vendor','fonts',...(allowed.includes('LICENSE')?['LICENSE']:[])])await walk(p);
assert.deepEqual(actual.sort(),[...allowed].sort(),'review the runtime allowlist before continuing');
execFileSync(process.execPath,['tools/check-release-hygiene.mjs'],{cwd:root,stdio:'inherit'});
for(const f of allowed.filter(f=>f.startsWith('src/')&&f.endsWith('.js')))
  execFileSync(process.execPath,['--check',f],{cwd:root,stdio:'inherit'});
console.log('local runtime asset and syntax checks passed');

const selected=process.argv.slice(2);
assert(selected.every(x=>x==='desktop'||x==='android'),'optional arguments: desktop android');
const { chromium }=createRequire(import.meta.url)('playwright'),server=await startServer('0');
let browser;
try{
  browser=await launchFixtureBrowser(chromium);
  console.log('browser-build '+browser.version());
  const url='http://127.0.0.1:'+server.address().port+'/?seed=7';
  for(const name of selected.length?selected:['desktop','android']){
    const began=performance.now(),ctx=await browser.newContext(devices[name]),page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push('asset HTTP '+r.status());});
    try{
      await page.goto(url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>globalThis.__strgl?.sim&&!__strgl.loading,null,{timeout:60000});
      assert(await page.locator('#title').isVisible());
      await pressControl(page,'#watch',!!devices[name].hasTouch);
      await page.waitForFunction(()=>!__strgl.loading&&!__strgl.paused&&__strgl.sim.time>.25,null,{timeout:60000});
      await pressControl(page,'#menu',!!devices[name].hasTouch);
      await page.waitForFunction(()=>__strgl.paused&&document.querySelector('#title.open'));
      await pressControl(page,'#resume',!!devices[name].hasTouch);
      await page.waitForFunction(()=>!__strgl.paused);
      assert.deepEqual(errors,[]);
      console.log('local '+name+' startup/watch/pause/resume passed in '+((performance.now()-began)/1000).toFixed(1)+'s');
    }finally{await ctx.close();}
  }
}finally{await browser?.close();server.close();}
console.log('Developer smoke PASS ('+((performance.now()-start)/1000).toFixed(1)+'s); not release evidence.');
