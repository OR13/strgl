import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {BUILDINGS,BUILDING_DESCRIPTIONS} from '../src/data.js';
import {GOOD_BLUE,Pen,buildingArt,drawBuilding} from '../src/models.js';
const families={
  blue:[['#326bbd','#244c91'],['#2f61b0','#203f84'],['#4080cb','#2c528f']],
  brown:[['#846047','#503d33'],['#75533e','#49372e'],['#8d6a50','#594336']],
  slate:[['#5c636a','#343e43'],['#50595f','#30383e'],['#687077','#3d4449']],
  formerTeal:[['#476e70','#29494e'],['#3d6167','#293e46'],['#527c7c','#35555a']],
};
const mixtures=new Set([0,1,.04,.08,.09,.16,.20,.24,.25,.28,.29,.31,.32,.34,.38,.60,.63,.69]);
function colors(family){
  const out=new Set();
  for(const [a,b] of family)for(const k of mixtures)out.add(new THREE.Color(a).lerp(new THREE.Color(b),k).getHexString());
  return out;
}
const blue=colors(families.blue),brown=colors(families.brown),slate=colors(families.slate),former=colors(families.formerTeal);
// The same faction's paint and heraldry remain separate. Saturated shaded
// roof samples must stay distinctly blue through the game's VGA quantizer.
assert.equal(GOOD_BLUE,'#3976a6');
for(const [a,b] of families.blue)for(const c of [a,b]){
  const h=c.slice(1),[r,g,bl]=[0,2,4].map(i=>parseInt(h.slice(i,i+2),16));
  assert.ok(bl/g>1.55&&g>r+15,'deep blue, not a teal gray at shadow luminance');
}
const civic=['keep','temple','guild','forestry','musichall','tavern','academy','mill','navy','tower'];
const rural=['farm','stable','lodge','bakery'],industrial=['barracks','pikehall','range','forge','fishery','dock','shipyard'];
const record=(type,variant,look=0,w=BUILDINGS[type]?.w,h=BUILDINGS[type]?.h)=>{
  const b={id:19,s:0,type,w,h,x:25,y:30,done:true,hp:100,max:100,look,flash:0,slot:0};
  const p=[],batches=Object.fromEntries(['box','cone','pyr','blob','drum','glow','flat'].map(k=>[k,{add(m,c){p.push({kind:k,y:m.elements[13],c:c.getHexString()});}}]));
  const art=buildingArt(b,7,()=>0);art.variant=variant;
  drawBuilding(new Pen(batches),b,1,0,art);return p;
};
let checked=0;
for(const type of [...civic,...rural,...industrial])for(let variant=0;variant<3;variant++){
  const parts=record(type,variant),roof=parts.filter(o=>o.y>.85);
  assert.ok(roof.every(o=>!former.has(o.c)),type+' former teal does not remain in the roof');
  const palette=civic.includes(type)?blue:rural.includes(type)?brown:slate;
  assert.ok(roof.some(o=>palette.has(o.c)),type+' keeps its intended actual roof family '+variant);
  if(!civic.includes(type))assert.ok(!roof.some(o=>blue.has(o.c)),type+' neutral roof was not painted blue');
  checked++;
}
for(const [w,h] of [[2,1],[1,2]])for(let variant=0;variant<3;variant++)for(let shape=0;shape<4;shape++){
  const parts=record('home',variant,shape|(variant<<2),w,h).filter(o=>o.y>1.15);
  const palette=shape===3?blue:shape===1?slate:brown;
  assert.ok(parts.some(o=>palette.has(o.c)),'all four cottage roof families, both actual orientations');
  assert.ok(parts.every(o=>!former.has(o.c)));
  if(shape!==3)assert.ok(parts.every(o=>!blue.has(o.c)),'brown or slate cottage stays neutral');
  checked++;
}
for(const d of Object.values(BUILDING_DESCRIPTIONS))assert.ok(!d[0].includes('blue-green'));
console.log(checked,'Good building/cottage roof variants preserve their appropriate blue, brown or slate families.');
