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
export async function runRules({entry=ruleEntry,workers=workerCount(),filters=[],write=s=>process.stdout.write(s),signal}={}){
  const names=listRules(entry).filter(n=>!filters.length||filters.some(f=>n.includes(f)));
  if(!names.length)throw new Error('No matching rule tests');
  if(!Number.isInteger(workers)||workers<1||workers>4)throw new Error('Invalid worker count');
  write('rule-manifest '+JSON.stringify(names)+'\n');
  const active=new Set();let cursor=0,passed=0,stopped=!!signal?.aborted,force;
  function stop(){stopped=true;for(const c of active)c.kill('SIGTERM');if(!force)force=setTimeout(()=>{for(const c of active)c.kill('SIGKILL');},1000);}
  signal?.addEventListener('abort',stop,{once:true});
  async function worker(){
    while(!stopped&&cursor<names.length){
      const name=names[cursor++],chunks=[];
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
      write('rule-result '+JSON.stringify({name,passed:ok})+'\n');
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
  try{if(!await runRules({filters:process.argv.slice(2),signal:controller.signal}))process.exitCode=1;}
  catch(e){console.error(e.message);process.exitCode=1;}
  finally{process.off('SIGTERM',stop);process.off('SIGINT',stop);}
}
