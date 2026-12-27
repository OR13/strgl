import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root=new URL('../../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');
test('browser fixture imports resolve through current release map, including after a version-only bump',()=>{
  const {version}=JSON.parse(read('package.json'));
  const html=read('index.html');
  const importMap=source=>JSON.parse(source.match(/<script type="importmap">([^]*?)<\/script>/)[1]).imports;
  const fixtures=readdirSync(new URL('tools/',root)).filter(name=>name.endsWith('.mjs'));
  const refs=new Set();
  for(const name of fixtures){
    const text=read('tools/'+name);
    // A version literal bypasses the deployed import map and can load an
    // independent module instance (or wrong root path on GitHub Pages).
    assert.doesNotMatch(text,/\bimport\s*\(\s*['"][^'"]*\/src\/[^'"]+\.js\?v=\d+\.\d+\.\d+['"]\s*\)/,name);
    for(const m of text.matchAll(/\bimport\s*\(\s*['"](\.\/src\/[^'"]+\.js)['"]\s*\)/g))refs.add(m[1]);
  }
  assert(refs.size>0,'fixture import references discovered');
  // URL-mapped specifiers use one release identity at both local server root
  // and the real nested Pages base; the page URL's query is irrelevant.
  const future='99.98.97';
  const bumped=html.replaceAll('?v='+version+'"','?v='+future+'"');
  for(const [source,expected] of [[html,version],[bumped,future]]){
    const map=importMap(source), entry=source.match(/id="game-module" src="([^"]+)"/)[1];
    for(const base of ['http://127.0.0.1:8000/?seed=5&v=0.1.0','https://or13.github.io/strgl/?seed=5']){
      assert.equal(new URL(entry,base).searchParams.get('v'),expected);
      for(const specifier of refs){
        assert.equal(map[specifier],specifier+'?v='+expected,specifier);
        const actual=new URL(map[specifier],base);
        assert.equal(actual.pathname,new URL(specifier,base).pathname);
        assert.equal(actual.searchParams.get('v'),expected);
      }
    }
  }
});
