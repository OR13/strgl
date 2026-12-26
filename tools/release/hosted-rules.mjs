// Verify all exact rule logs from this GitHub Actions run before producing a Pages artifact.
// This is independent hosted evidence, never a replacement for local exact-candidate receipts.
import { readFile, readdir, lstat } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRules, partitionRules } from '../rule-runner.mjs';
import { checkCompletion, sha256 } from './gate.mjs';

export async function verifyHostedRules(root, sha, runId, names=listRules()) {
  if (!/^[a-f0-9]{40}$/.test(sha)||!/^\d+$/.test(runId)) throw new Error('Invalid hosted run identity');
  const shards=partitionRules(names);
  const expected=shards.map((_,i)=>`strgl-rules-${i}.log`);
  const entries=await readdir(root);
  if(entries.length!==expected.length||!expected.every(f=>entries.includes(f)))throw new Error('Missing or unexpected hosted rule evidence');
  let total=0;
  for(const [i,file] of expected.entries()){
    const p=join(root,file);
    if(!(await lstat(p)).isFile())throw new Error('Invalid hosted rule evidence type');
    const log=await readFile(p,'utf8'),header=`hosted-rule-shard ${sha} ${runId} ${i}`;
    if(!log.startsWith(header+'\n')||log.split(/\r?\n/).filter(l=>l.startsWith('hosted-rule-shard ')).length!==1)throw new Error('Wrong or duplicate hosted rule identity');
    const completion=checkCompletion(log,'unit',sha256(JSON.stringify(shards[i])));
    if(completion.count!==shards[i].length)throw new Error('Incomplete or wrong hosted rule shard '+i);
    total+=completion.count;
  }
  if(total!==names.length)throw new Error('Incomplete hosted rule coverage');
  return total;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length!==3)throw new Error('Pass the downloaded hosted rule evidence directory');
    const count=await verifyHostedRules(process.argv[2],process.env.GITHUB_SHA,process.env.GITHUB_RUN_ID);
    console.log(`Hosted exact rule coverage PASS (${count} rules)`);
  }catch(e){console.error(e.message);process.exitCode=1;}
}
