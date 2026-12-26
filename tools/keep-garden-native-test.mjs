import assert from 'node:assert/strict';
import {Sim,TOWN_LOTS} from '../src/sim.js';
import {View,keepGardenPockets} from '../src/view.js';
import {W,H,OPEN,distToLane,idx} from '../src/map.js';
let min=Infinity,max=0;
for(let seed=1;seed<=60;seed++){
  const sim=new Sim({seed,wildlife:false});
  for(let side=0;side<2;side++){
    const K=sim.sides[side].keep,pockets=keepGardenPockets(sim,side),m=sim.plotMask();
    assert.deepEqual(pockets,keepGardenPockets(sim,side));
    min=Math.min(min,pockets.length);max=Math.max(max,pockets.length);
    assert.ok(pockets.length>=4&&pockets.length<=8);
    for(const p of pockets){
      assert.equal(sim.map.cells[p.i],OPEN);assert.ok(!m[p.i]&&!sim.street[p.i]&&!sim.square[p.i]&&!sim.streetPlan[p.i]&&sim.streetParent[p.i]<0);
      assert.ok(Math.min(Math.abs(p.dx),Math.abs(p.dz))>=1.15);
      assert.ok(sim.open(p.i%W,p.i/W|0));
    }
    // Force all normal hall reservations/door access, but never construct a
    // fake street: plans are the actual worker-access reservations.
    for(const t of TOWN_LOTS){const b=sim.place(side,t,0,true);if(b)sim.planStreet(b);}
    assert.ok(pockets.every(p=>!sim.street[p.i]&&!sim.streetPlan[p.i]&&sim.streetParent[p.i]<0),'future street cannot cross bed '+seed+':'+side);
  }
}
console.log({seeds:60,min,max});
for(const seed of [7,23]){
  const sim=new Sim({seed,wildlife:false}),K=sim.sides[0].keep,cx=K.x+1.5,cz=K.y+1.5;
  let raster;const view={sim,scene:{add(){}},burst(){},wU:Object.fromEntries(['uWet','uRain','uLightning','uTime'].map(k=>[k,{value:0}]))};
  const context={createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(im){raster=im;}};
  const before=globalThis.document;try{globalThis.document={createElement:()=>({getContext:()=>context})};View.prototype.makeGround.call(view);}finally{globalThis.document=before;}
  let count=0,green=0;
  for(let z=cz-8.4;z<=cz+8.4;z+=.2)for(let x=cx-8.4;x<=cx+8.4;x+=.2){
    const d=Math.hypot(x-cx,z-cz),i=idx(x|0,z|0);
    // The rear/side grass outside the old garden must be native, not the
    // former gray annulus/scratch-color alias. Exclude real terrain/roads.
    if(d<4.7||d>8.2||x>cx+1||distToLane(x,z)<3.0||sim.map.terrain.mountain(x,z)>.04||
      sim.map.cells[i]!==OPEN||sim.plotMask()[i]||sim.street[i]||sim.streetParent[i]>=0)continue;
    const j=(Math.floor((z+9)*9)*raster.width+Math.floor((x+9)*9))*4,[r,g,b]=raster.data.slice(j,j+3);
    count++;if(g>r+5&&g>b+8)green++;
  }
  assert.ok(count>100&&green/count>.65,'native meadow around castle '+seed+' '+green+'/'+count);
  for(let i=0;i<W*H;i++)assert.equal(view.pavement.mask[i],sim.street[i]?255:0);
  console.log({seed,green,count,streetCells:sim.street.reduce((a,b)=>a+b,0)});
}
