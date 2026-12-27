import { execFileSync } from 'node:child_process';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256 } from './gate.mjs';

const assets = `
favicon.svg
fonts/jacquard-12-LICENSE
fonts/jacquard-12.woff2
fonts/jersey-10-LICENSE
fonts/jersey-10.woff2
index.html
src/audio.js
src/data.js
src/dress.js
src/hud.js
src/icons.js
src/main.js
src/map.js
src/models.js
src/music.js
src/post.js
src/shore.js
src/sim.js
src/view.js
src/wildlife.js
src/wildview.js
style.css
vendor/THREE-LICENSE
vendor/three.core.js
vendor/three.module.js
`.trim().split('\n');

// Reviewed runtime assets are additive by release. No wildcard allowlisting of source directories.
// Additional runtime assets must be individually approved and added here.
export function requiredAssets(version, license) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(version);
  if (!match) throw new Error('expected a numeric release version');
  const [major, minor, patch] = match.slice(1).map(Number);
  if (![major, minor, patch].every(Number.isSafeInteger)) throw new Error('invalid release version');
  const modern = major > 0 || minor > 2 || (minor === 2 && patch >= 12);
  const guide = major > 0 || minor > 2 || (minor === 2 && patch >= 13); // 0.2.13: the Main Menu's documentation scrolls
  const expanded = major > 0 || minor > 2 || (minor === 2 && patch >= 14);
  const ground = major > 0 || minor > 2 || (minor === 2 && patch >= 15); // 0.2.15: extracted terrain mesh
  const stable = major > 0 || minor > 2 || (minor === 2 && patch >= 19);
  const meadow = major > 0 || minor > 2 || (minor === 2 && patch >= 22);
  const footage = major === 0 && minor === 2 && patch === 26; // 0.2.26 only; later releases return to a plain loading slate
  const next = [
    'src/coastal-view.js', 'src/coastal-wildlife.js', 'src/habitat.js', 'src/menu.js', 'src/mountain-goats.js',
    'src/music-archive/ashen-drum.js', 'src/music-archive/breakbeat.js', 'src/music-archive/dubstep.js',
    'src/music-archive/hollow-crown.js', 'src/music-groove.js', 'src/music-library.js', 'src/music-techno.js', 'src/naval.js'
  ];
  const runtime = modern ? [...assets, 'src/radial.js', 'src/social.js', 'src/pets.js', 'src/civilians.js', 'src/weather.js', ...(guide ? ['src/guide.js'] : []), ...(expanded ? next : []), ...(ground ? ['src/ground.js'] : []), ...(stable ? ['src/stable-stock.js'] : []), ...(meadow ? ['src/meadow-relief.js','src/relief-cue.js'] : []), ...(footage ? ['media/load-watch.webm','media/load-watch.mp4','media/load-watch-poster.jpg'] : [])] : [...assets];
  // License is an individually reviewed distribution asset, required for
  // candidates declaring MIT. Earlier committed releases have no game
  // license field or file; their exact historical manifests remain valid.
  if (license === 'MIT') runtime.push('LICENSE');
  return runtime;
}

export function manifest(candidate) {
  if (!/^[a-f0-9]{40}$/.test(candidate)) throw new Error('expected full commit');
  const git = args => execFileSync('git', args, {cwd: fileURLToPath(new URL('../../',import.meta.url)), maxBuffer: 16 * 1024 * 1024});
  const { version, license } = JSON.parse(git(['show',candidate+':package.json']));
  const required = requiredAssets(version, license);
  const entries = git(['ls-tree','-rz',candidate,'--','LICENSE','index.html','style.css','favicon.svg','src','fonts','vendor','media'])
    .toString().split('\0').filter(Boolean);
  const files = {};
  for (const entry of entries) {
    const match = /^100(?:644|755) blob ([a-f0-9]{40})\t([^\n]+)$/.exec(entry);
    if (!match || !required.includes(match[2])) throw new Error('unapproved release tree entry');
    files[match[2]] = sha256(git(['cat-file','blob',match[1]]));
  }
  if (Object.keys(files).length !== required.length) throw new Error('missing release asset');
  files['release.json'] = sha256(JSON.stringify({sha:candidate,version})+'\n');
  return { files, version };
}

export async function verifyStage(root, files) {
  const remaining = new Set(Object.keys(files));
  async function visit(relative) {
    const full = path.join(root, relative);
    const stat = await lstat(full);
    if (stat.isDirectory() && (!relative || Object.keys(files).some(f => f.startsWith(relative+'/')))) {
      for (const name of await readdir(full)) await visit(path.join(relative,name));
    } else if (!stat.isFile() || !remaining.delete(relative) || sha256(await readFile(full)) !== files[relative]) {
      throw new Error('unexpected staged entry or digest');
    }
  }
  await visit('');
  if (remaining.size) throw new Error('missing staged files');
}
