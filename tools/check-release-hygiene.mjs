// Checks current tracked files and optionally every tree in an outgoing commit range.
// Never print matching content or inspect ignored files.
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
const git = (...args) => execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024});
const tracked = git('ls-files','-z').split('\0').filter(Boolean);
const pathRules = [
  /(^|\/)(\.ahu|\.maya|\.claude|\.codex|\.opencode|\.agy|\.grok|\.worktrees|node_modules|scratch|artifacts|screenshots|test-results|playwright-report)(\/|$)/i,

  /(^|\/)(?:credentials|secrets)\.json$/i,
  /(^|\/)(?:\.npmrc|\.netrc|\.git-credentials)$/i,
  /\.(?:pem|key|pfx|p12|sqlite(?:-wal|-shm)?|log|jsonl)$/i,
  /\.local\.(?:json|toml)$/i
];
const secretRules = [
  ['private-key header', new RegExp('-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----')],
  ['GitHub token-like string', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['API token-like string', /\b(?:sk-(?:proj-|ant-api\d+-)?[A-Za-z0-9_-]{24,}|AIza[A-Za-z0-9_-]{35})\b/],
  ['cloud access-key-like string', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['machine-specific absolute path', /(?:\/Users\/[^/\s"'<>]+\/|\/home\/[^/\s"'<>]+\/|[A-Za-z]:\\Users\\[^\\\s"'<>]+\\)/],
  ['private scratch-workspace reference', /Claude\/scratch-workspaces|\.ahu\/projects\/[^\s"'<>]+\//]
];
let bad = 0;
function reject(label) { console.error(label); bad++; }
function checkPath(file) {
  if (pathRules.some(rule => rule.test(file)) || (/(^|\/)\.env(?:\.|$)/i.test(file) && file !== '.env.example')) {
    reject('Forbidden tracked path');
    return false;
  }
  return true;
}
function inspect(data) {
  return secretRules.filter(([,rule])=>rule.test(data)).map(([label])=>label);
}
for (const file of tracked) {
  if (!checkPath(file)) continue;
  if (!lstatSync(file).isFile()) { reject('Non-regular tracked file'); continue; }
  for (const label of inspect(readFileSync(file,'utf8'))) reject('Review '+label);
}
// Range includes *all* newly reachable commits, including merged branches and
// intermediate trees with deleted files. Inspect each distinct blob only once.
const args = process.argv.slice(2);
if (args.length) {
  if (args.length!==3 || args[0]!=='--range') throw new Error('Usage: check-release-hygiene.mjs [--range BASE CANDIDATE]');
  const resolve = ref=>git('rev-parse','--verify','--end-of-options',ref+'^{commit}').trim();
  const base=resolve(args[1]), candidate=resolve(args[2]);
  try { git('merge-base','--is-ancestor',base,candidate); }
  catch { throw new Error('Outgoing base is not an ancestor of candidate'); }
  const commits=git('rev-list',candidate,'^'+base).trim().split('\n').filter(Boolean);
  const blobs=new Map();
  for (const commit of commits) {
    for (const entry of git('ls-tree','-r','-z',commit).split('\0').filter(Boolean)) {
      const tab=entry.indexOf('\t');
      const [mode,kind,object]=entry.slice(0,tab).split(' ');
      const file=entry.slice(tab+1);
      if (!checkPath(file)) continue;
      if (kind!=='blob'||!['100644','100755'].includes(mode)) { reject('Non-regular tracked file in history'); continue; }
      if (!blobs.has(object)) blobs.set(object,inspect(git('cat-file','blob',object)));
      for (const label of blobs.get(object)) reject('Review historical '+label);
    }
  }
  console.log('Outgoing history inspected: '+commits.length+' commits, '+blobs.size+' distinct blobs');
}
if (bad) process.exitCode = 1;
else console.log('Release hygiene PASS');
