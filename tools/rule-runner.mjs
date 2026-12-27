// Exact, bounded rule tests. Each child gets a fresh JS process, so no fixture can leak mutable state to another.
import {spawn,execFileSync} from 'node:child_process';
import {availableParallelism} from 'node:os';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export const ruleEntry=fileURLToPath(new URL('./test.mjs',import.meta.url));
export function listRules(entry=ruleEntry){
  const names=JSON.parse(execFileSync(process.execPath,[entry,'--list'],{encoding:'utf8'}));
  if(!Array.isArray(names)||!names.length||names.some(n=>typeof n!=='string'||!n||/[\r\n]/.test(n))||new Set(names).size!==names.length)throw new Error('Invalid rule test manifest');
  return names;
}
export function workerCount(raw=process.env.STRGL_RULE_WORKERS){
  const n=raw===undefined?Math.min(4,availableParallelism()):Number(raw);
  if(!Number.isInteger(n)||n<1||n>4)throw new Error('STRGL_RULE_WORKERS must be 1–4');
  return n;
}
// Long independent rule jobs should start first, not become a serial tail.
// Exact names only: no test is omitted/renamed and the canonical manifest
// remains in declaration order for the independently derived release hash.
const priorityRules = [
  'matches end within the expanded battlefield travel budget',
  'AI towns commit to exactly one field arm, never field the other, and answer enemy cavalry with pikes',
  'seeded battles keep moving: no stalled piles in three full matches',
  'small homes: normal unboosted towns build visible neighborhoods without depleting resources or changing RNG selection',
  'diverse army over long matches: bounded, varied, both sides keep fighting',
  'real matches: every soldier was paid for at the current price, armies stay under the cap, towns keep their workers',
  'towns grow from the square outward: each purchased hall takes the free lot nearest the courtyard or pit along the streets, sites never overlap, every door stays reachable',
  'seeded valley: bridges, island, mountains, beach, reachable plots, camps and lodge doors',
  'heroes hunt reachable camps between waves for the usual reward',
  'forward watchtower plots: out toward the bridges beside each road, clear of stands, camps, river and mines, reachable, and only ever paid for',
  'the hunting lodge: researched, paid for, built over time, one per town, with a doorstep that stays open',
  'small homes: both prosperous towns raise full neighborhoods, one at a time, through their own workers'
];
export function dispatchOrder(names){
  const available=new Set(names),ranked=priorityRules.filter(n=>available.has(n)),priority=new Set(ranked);
  return [...ranked,...names.filter(n=>!priority.has(n))];
}
// Hosted matrix only: distribute long priority tests across four independent regular runners.
// Retain canonical declaration order inside each manifest, and verify complete disjoint coverage.
export const HOSTED_RULE_SHARDS=4;
export function partitionRules(names){
  if(!Array.isArray(names)||names.length<HOSTED_RULE_SHARDS||names.some(n=>typeof n!=='string'||!n||/[\r\n]/.test(n))||new Set(names).size!==names.length)throw new Error('Invalid hosted rule manifest');
  const dispatch=dispatchOrder(names),shards=Array.from({length:HOSTED_RULE_SHARDS},(_,i)=>{
    const assigned=new Set(dispatch.filter((_,j)=>j%HOSTED_RULE_SHARDS===i));
    return names.filter(n=>assigned.has(n));
  });
  const all=shards.flat();
  if(shards.some(s=>!s.length)||all.length!==names.length||new Set(all).size!==names.length||!names.every(n=>all.includes(n)))throw new Error('Incomplete hosted rule partition');
  return shards;
}
export async function runRules({entry=ruleEntry,workers=workerCount(),filters=[],exactNames,shard,write=s=>process.stdout.write(s),signal}={}){
  const all=listRules(entry);
  if(shard!==undefined&&(!Number.isInteger(shard)||shard<0||shard>=HOSTED_RULE_SHARDS||filters.length))throw new Error('Invalid hosted rule shard');
  if(exactNames!==undefined&&(!Array.isArray(exactNames)||!exactNames.length||filters.length||new Set(exactNames).size!==exactNames.length||JSON.stringify(all.filter(n=>exactNames.includes(n)))!==JSON.stringify(exactNames)))throw new Error('Invalid or unordered exact rule selection');
  const selection=exactNames??all.filter(n=>!filters.length||filters.some(f=>n.includes(f)));
  const names=shard===undefined?selection:partitionRules(selection)[shard];
  if(!names.length)throw new Error('No matching rule tests');
  if(!Number.isInteger(workers)||workers<1||workers>4)throw new Error('Invalid worker count');
  write('rule-manifest '+JSON.stringify(names)+'\n');
  const dispatch=dispatchOrder(names);
  const active=new Set();let cursor=0,passed=0,stopped=!!signal?.aborted,force;
  function stop(){stopped=true;for(const c of active)c.kill('SIGTERM');if(!force)force=setTimeout(()=>{for(const c of active)c.kill('SIGKILL');},1000);}
  signal?.addEventListener('abort',stop,{once:true});
  async function worker(){
    while(!stopped&&cursor<dispatch.length){
      const name=dispatch[cursor++],chunks=[],started=Date.now();
      write('rule-start '+JSON.stringify({name})+'\n');
      let status=null;
      const c=spawn(process.execPath,[entry,'--exact',name],{stdio:['ignore','pipe','pipe']});active.add(c);
      c.stdout.on('data',b=>chunks.push(b));c.stderr.on('data',b=>chunks.push(b));
      try{status=await new Promise((res,rej)=>{c.once('error',rej);c.once('close',res);});}
      catch(e){chunks.push(Buffer.from(String(e)+'\n'));}
      finally{active.delete(c);}
      const log=Buffer.concat(chunks).toString();write(log.endsWith('\n')?log:log+'\n');
      const successes=log.split(/\r?\n/).filter(l=>/^ok\s/.test(l));
      const ok=status===0&&successes.length===1&&successes[0]==='ok   '+name&&!/^FAIL\b/m.test(log)&&!stopped;
      if(ok)passed++;else write('FAIL '+name+' [rule worker incomplete or failed]\n');
      write('rule-result '+JSON.stringify({name,passed:ok,durationMs:Date.now()-started})+'\n');
    }
  }
  try{await Promise.all(Array.from({length:Math.min(workers,names.length)},worker));}
  finally{signal?.removeEventListener('abort',stop);if(force)clearTimeout(force);}
  const ok=!stopped&&passed===names.length;
  write('rule-summary '+JSON.stringify({passed,expected:names.length,complete:ok})+'\n');
  return ok;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const controller=new AbortController();const stop=()=>controller.abort();process.once('SIGTERM',stop);process.once('SIGINT',stop);
  try {
    const args=process.argv.slice(2),arg=args.find(a=>a.startsWith('--shard'));
    if(arg!==undefined){
      if(args.length!==1||!/^--shard=[0-3]$/.test(arg))throw new Error('Expected only --shard=0, 1, 2 or 3');
      if(!await runRules({shard:Number(arg.slice(8)),signal:controller.signal}))process.exitCode=1;
    }else if(args.some(a=>a.startsWith('--exact-list'))){
      if(args.length!==1||!args[0].startsWith('--exact-list='))throw new Error('Expected only --exact-list=JSON');
      if(!await runRules({exactNames:JSON.parse(args[0].slice(13)),signal:controller.signal}))process.exitCode=1;
    }else if(!await runRules({filters:args,signal:controller.signal}))process.exitCode=1;
  }
  catch(e){console.error(e.message);process.exitCode=1;}
  finally{process.off('SIGTERM',stop);process.off('SIGINT',stop);}
}
