import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {forest,forestWillowAt,groundY} from '../src/view.js';
import {drawForestWillow,drawTree,treePerch} from '../src/models.js';
import {W,H,TREE,idx,riverX} from '../src/map.js';
const leaf=new Set(['#303c28','#414e30','#64704a','#3e4937','#505a43','#696d51']);
const snag=new Set(['#3a3035','#77706b','#77716c','#81796f','#625b57','#514b48']);
const fungi=new Set(['#a52c2f','#8e6b48','#806744','#707044','#96633d','#95713e','#c8b285','#99733e','#8c754a','#b7a079','#876335','#7b673e']);
const seeds=[1,7,12,19,23,47,73,99],stats={trees:0,dead:0,willow:0,mushroom:0,red:0,unknown:0};
for(const seed of seeds){
 const g=new Sim({seed,wildlife:false}),cells=Buffer.from(g.map.cells),pos=new Float32Array(W*H*4),groups=new Map();let group=null;
 const take=c=>{if(group)group.add(c);};
 const p={at(x,y,z){const i=idx(x|0,z|0);group=x>=0&&z>=0&&x<W&&z<H&&x>riverX(z)&&g.map.cells[i]===TREE&&!g.map.island[i]?new Set():null;if(group)groups.set(i,group);return p;},box(...a){take(a[6]);return p;},put(...a){take(a[7]);return p;}};
 const tops=forest(p,g.map,g.stumps,pos,g.block);assert.deepEqual(Buffer.from(g.map.cells),cells);
 for(const [i,c] of groups){
   if(!tops.has(i))continue;stats.trees++;
   if([...c].some(v=>leaf.has(v)))stats.willow++;
   else if([...c].some(v=>snag.has(v)))stats.dead++;
   else if([...c].some(v=>fungi.has(v))){stats.mushroom++;if(c.has('#a52c2f'))stats.red++;}
   else stats.unknown++;
 }
}
console.log(stats,'dead%',100*stats.dead/stats.trees,'willow%',100*stats.willow/stats.trees,'mushrooms%',100*stats.mushroom/stats.trees);
// This exact seed set previously had 2950 dead snags, 987 willows, 8345
// mushrooms (905 living scarlet caps). More gray snags, same living scarlets
// and same willow count, majority mushrooms; no harvestable tree removed.
assert.equal(stats.trees,12282);
assert.ok(stats.dead>=4000&&stats.dead<=4550);
assert.equal(stats.red,905);
assert.equal(stats.willow,987);
assert.equal(stats.unknown,0);
assert.ok(stats.mushroom>stats.trees*.50);
for(const k of [.16,.39,.71,.94]){
 const events=[],p={at(...a){events.push(['at',...a]);return p;},put(...a){events.push(['put',...a]);return p;},box(...a){events.push(['box',...a]);return p;}};
 const ry=k*6.28;drawForestWillow(p,0,0,ry,k,0);
 const foliage=events.filter(e=>e[0]==='put'&&leaf.has(e[8]));
 assert.ok(foliage.length>=9&&foliage.every(e=>['cone','pyr'].includes(e[1])&&e[9]===Math.PI),'all hanging canopy leaves droop, no rounded blobs');
 assert.ok(foliage.filter(e=>e[6]>.70).length>=5,'longer than a token leaf fringe');
 assert.ok(foliage.every(e=>Math.min(e[5],e[7])<=.18),'thin flat leaf curtains, no stone-like broad tops');
 const tip=events.find(e=>e[0]==='box'&&e[4]===.12&&e[5]===.15&&e[6]===.10);
 assert.ok(tip,'exposed top branch is a real perch');
 const s=.85+k*.4,[x,y,z]=treePerch(k,1,ry,true);
 assert.ok(Math.abs(x-s*tip[1]*Math.cos(ry))<1e-7&&Math.abs(y-s*(tip[2]+tip[5]*.5))<1e-7&&Math.abs(z+s*tip[1]*Math.sin(ry))<1e-7);
}
console.log('Willow drapes: long downward tapered foliage, visible bare fork perch, no canopy blobs.');

// Read the actual emitted ordinary mushroom cap and its decorations. The
// three silhouettes use existing parts; nominal crown landing points still
// match the shared cap model, and rare scarlet population remains exact above.
const caps=['#b7a079','#876335','#7b673e'],seen=[0,0,0];
for(let n=1;n<400;n++){
 const k=n/401,ry=k*6.28,draw=[];
 const p={at(){return p;},box(...a){draw.push(['box',...a]);return p;},put(...a){draw.push(a);return p;}};
 drawTree(p,0,0,ry,k,1,0,false,true);
 const cap=draw.find(a=>caps.includes(a[7]));if(!cap)continue;
 const form=caps.indexOf(cap[7]);seen[form]++;
 const [kind,x,y,z,w,h,d]=cap,scale=.85+k*.4,[px,py,pz]=treePerch(k,1,ry,false,true);
 assert.ok(Math.abs(px-scale*x*Math.cos(ry))<1e-7&&Math.abs(py-scale*(y+h*.5))<1e-7&&Math.abs(pz+scale*x*Math.sin(ry))<1e-7,'shared nominal crown landing point');
 if(form===0){
   const knob=draw.find(a=>a[7]==='#62472a');
   assert.ok(kind==='cone'&&h<.4&&w>1.1&&knob&&Math.abs(knob[2]+knob[5]*.5-y-h*.5)<1e-7,'pale thin parasol with flush dark apex knob');
 }else if(form===1){
   const pits=draw.filter(a=>a[7]==='#3d2a18');
   assert.ok(kind==='blob'&&h>1&&w<.91&&pits.length===6&&pits.every(a=>a[2]>y),'tall narrow morel and six upper dark facets');
 }else assert.ok(kind==='cone'&&w>1.4&&h<.29&&d<w*.75,'flat broad elliptical bracket cap');
}
assert.ok(seen.every(n=>n>35),'natural distribution retains all three species');
console.log('Ordinary fungal cap silhouettes and real emitted perch contract',seen);
