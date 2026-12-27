// Exact-candidate release evidence. No publishing authority is conferred by these receipts.
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hex = /^[0-9a-f]{64}$/;
const commit = /^[0-9a-f]{40}$/;
export function createGate(candidate, base) {
  if (!commit.test(candidate) || !commit.test(base)) throw new Error('full candidate commit required');
  return { candidate, base, receipts: {}, verifierStarted: false };
}
export function receive(gate, receipt) {
  if (!receipt || receipt.base !== gate.base || receipt.candidate !== gate.candidate || !['gameplay', 'review'].includes(receipt.role) ||
      receipt.passed !== true || !hex.test(receipt.resultSha256)) return { accepted: false, start: false };
  const previous = gate.receipts[receipt.role];
  if (previous && previous !== receipt.resultSha256) throw new Error('conflicting receipt for same candidate and role');
  gate.receipts[receipt.role] = receipt.resultSha256;
  const start = !gate.verifierStarted && !!gate.receipts.gameplay && !!gate.receipts.review;
  if (start) gate.verifierStarted = true;
  return { accepted: true, start };
}
export async function verifyFiles(base, expected, fetcher = fetch) {
  if (!Object.keys(expected).length || !expected['index.html']) throw new Error('manifest requires index.html');
  const root = new URL(base.endsWith('/') ? base : base + '/');
  const results = await Promise.all(Object.entries(expected).map(async ([file, digest]) => {
    if (!hex.test(digest) || !/^[a-zA-Z0-9_.\/-]+$/.test(file) || file.startsWith('/') || file.split('/').includes('..')) throw new Error('invalid manifest entry');
    const url = new URL(file, root); url.searchParams.set('verify', digest.slice(0, 16));
    const response = await fetcher(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000) });
    if (!response.ok) return { file, ok: false, actual: null };
    const actual = sha256(Buffer.from(await response.arrayBuffer()));
    return { file, ok: actual === digest, actual };
  }));
  return { passed: results.every(x => x.ok), results };
}
// A serial owner persists the join. Atomic exclusive start marker blocks duplicate dispatch after replay.
export async function claimVerifier(directory, gate) {
  if (!gate.verifierStarted || !gate.receipts.gameplay || !gate.receipts.review) return false;
  await mkdir(directory, { recursive: true });
  try { await writeFile(path.join(directory, gate.candidate + '.' + gate.base + '.verifier-start.json'), JSON.stringify(gate), { flag: 'wx' }); return true; }
  catch (error) { if (error.code === 'EEXIST') return false; throw error; }
}

export function reusableCheck(prior,key,log) {
  return !!prior && prior.key===key && prior.result?.passed===true &&
    prior.result.exit===0 && prior.result.timedOut===false && prior.result.completion?.count>0 && log.length>0 && sha256(log)===prior.result.logSha256;
}

export function checkCompletion(log,job,unitHash=null,evidence=null) {
  const lines=log.split(/\r?\n/);
  if(lines.some(l=>/^FAIL\b/.test(l)))return {count:0,browserBuild:null};
  if(job==='unit') {
    const none={count:0,browserBuild:null};
    const manifests=lines.filter(l=>l.startsWith('rule-manifest ')),results=lines.filter(l=>l.startsWith('rule-result ')),summaries=lines.filter(l=>l.startsWith('rule-summary '));
    if(manifests.length!==1||summaries.length!==1)return none;
    try{
      const names=JSON.parse(manifests[0].slice(14));
      if(!Array.isArray(names)||!names.length||names.some(n=>typeof n!=='string'||!n||/[\r\n]/.test(n))||new Set(names).size!==names.length)return none;
      if(unitHash&&sha256(JSON.stringify(names))!==unitHash)return none;
      const reports=results.map(l=>JSON.parse(l.slice(12))),oks=lines.filter(l=>/^ok\s/.test(l)).map(l=>l.slice(5));
      const exact=items=>items.length===names.length&&new Set(items).size===names.length&&items.every(n=>names.includes(n));
      if(!exact(oks)||!exact(reports.map(r=>r.name))||reports.some(r=>r.passed!==true))return none;
      const summary=JSON.parse(summaries[0].slice(13));
      if(summary.complete!==true||summary.passed!==names.length||summary.expected!==names.length)return none;
      return {count:names.length,browserBuild:null};
    }catch{return none;}
  }
  const builds = lines.filter(line => /^browser-build \S+$/.test(line));
  const summaries = lines.filter(line => /^ok\s/.test(line) && /\d+ (?:scenarios?|fixtures?)\b/.test(line));
  const match = summaries.length === 1 && /^ok\s+(?:town life \()?([a-z]+)\b.*?: (\d+) (?:scenarios?|fixtures?)\b/.exec(summaries[0]);
  if (!match || match[1] !== job || builds.length !== 1) return {count:0,browserBuild:null};
  const count=Number(match[2]);
  if(evidence){
    const expected=evidence.labels;
    if(count!==expected.length)return {count:0,browserBuild:null};
    {
      const labels=evidence.preview ? lines.flatMap(line=>{
        const preview=/^ok   preview .*[/\\]strgl-(good|evil|good-loop|evil-loop)\.wav: /.exec(line);
        if(preview)return [preview[1]];
        const instrument=/^ok   (instruments (?:Good|Evil)): /.exec(line);
        if(instrument)return [instrument[1]];
        return line.startsWith('ok   scores differ: ')?['scores differ']:[];
      }):lines.filter(l=>l.startsWith('       - ')).map(l=>l.slice(9));
      if(labels.length!==expected.length||new Set(labels).size!==labels.length||!expected.every(label=>labels.includes(label)))return {count:0,browserBuild:null};
    }
  }
  return {count,browserBuild:builds[0].slice(14)};

}
export function validateReceipt(r,{candidate,base,required,manifest,version}) {
  const ok=x=>x?.passed===true&&x.exit===0&&x.timedOut===false&&Number.isInteger(x.completion?.count)&&x.completion.count>0&&hex.test(x.logSha256);
  if(r?.schema!==2||r.passed!==true||r.candidate!==candidate||r.base!==base||r.version!==version||!ok(r.unit))throw new Error('incomplete or stale release receipt');
  if(!Array.isArray(r.browser)||r.browser.length!==required.length||!required.every(j=>r.browser.filter(b=>b.suite===j.suite&&b.device===j.device&&ok(b)).length===1))throw new Error('incomplete browser evidence');
  const entries=Object.entries(manifest);if(entries.length!==Object.keys(r.manifest||{}).length||!entries.every(([k,v])=>r.manifest[k]===v))throw new Error('incomplete or stale manifest');
  return true;
}

export async function verifyJob(dir,key,device,aggregate,unitHash=null,evidence=null) {
  const prior = JSON.parse(await readFile(path.join(dir,'check.json'),'utf8'));
  const log = await readFile(path.join(dir,'output.log'));
  const data = log.toString();
  const actual = checkCompletion(data,device,unitHash,evidence);
  if (!data.startsWith('release-job '+key+'\n') || !reusableCheck(prior,key,log) ||
      actual.count !== aggregate.completion.count || !actual.count ||
      actual.browserBuild !== aggregate.completion.browserBuild ||
      actual.count !== prior.result.completion.count || actual.browserBuild !== prior.result.completion.browserBuild ||
      aggregate.logSha256 !== prior.result.logSha256) throw new Error('invalid local job evidence');
}
