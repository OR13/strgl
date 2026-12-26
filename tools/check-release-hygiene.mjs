// Checks only Git-tracked files in the selected checkout. Never print matching content or inspect ignored files.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
const tracked = execFileSync('git', ['ls-files', '-z'], {encoding:'utf8'}).split('\0').filter(Boolean);
const pathRules = [
  /(^|\/)(\.ahu|\.maya|\.claude|\.codex|\.opencode|\.agy|\.grok|\.worktrees|node_modules|scratch|artifacts|screenshots|test-results|playwright-report)(\/|$)/i,
  /(^|\/)\.env(?:\.|$)/i,
  /(^|\/)(?:credentials|secrets)\.json$/i,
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
let bad=0;
for(const file of tracked){
  if(file.endsWith('.env.example')) continue; // inert examples may use names, but still checked for secret-shaped contents below
  if(pathRules.some(r=>r.test(file))){console.error('Forbidden tracked path:',file);bad++;continue;}
}
for(const file of tracked){
  if(!/\.(?:js|mjs|cjs|ts|json|html|css|md|txt|toml|yaml|yml|svg|example|sh)$/i.test(file))continue;
  if(file.startsWith('vendor/') || file.startsWith('fonts/'))continue;
  if(file==='tools/check-release-hygiene.mjs')continue;
  if(statSync(file).size>2_000_000){console.error('Review oversized tracked text:',file);bad++;continue;}
  const data=readFileSync(file,'utf8');
  for(const [label,rule] of secretRules)if(rule.test(data)){console.error('Review '+label+' in:',file);bad++;}
}
if(bad){console.error('Release hygiene failed:',bad,'finding(s); no matching content printed.');process.exitCode=1;}
else console.log('Release hygiene PASS:',tracked.length,'tracked paths; no detected private runtime artifacts, credentials or machine-specific paths.');
