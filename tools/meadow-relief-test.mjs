import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Sim} from '../src/sim.js';
import {W,H,idx,OPEN,TREE,shoreDist,distToLane,TOWN} from '../src/map.js';
import {meadowRelief} from '../src/meadow-relief.js';
import {groundY,setMeadowField,meadowSupportY,meadowLift,meadowRayPoint} from '../src/ground.js';
import {HOMES,WALL,BUILDINGS} from '../src/data.js';
import {mineRelief,mineFaces} from '../src/view.js';
const digest=m=>createHash('sha256').update(m.cells).update(m.bridge).update(m.ruin).update(m.isle).update(m.island).update(new Uint8Array(m.lane.buffer)).update(JSON.stringify(m.layout)).digest('hex');
let total=0,min=Infinity,maxHeight=0,open=0,tree=0,actualGrade=0,contact=0;
const n=(x,z)=>Math.sin(x*1.3+Math.sin(z*.9)*2)+Math.sin(z*1.7+Math.cos(x*.7)*2);
const seedCount=Number(process.env.STRGL_RELIEF_SEEDS||60);
for(let seed=1;seed<=seedCount;seed++){
  const sim=new Sim({seed,wildlife:false}),map=sim.map,T=map.terrain,before=digest(map),f=meadowRelief(map),again=meadowRelief(map),faces=mineFaces(map),regions=sim.region();
  assert.deepEqual(f.offsets,again.offsets);assert.deepEqual(f.surface,again.surface);
  let reachable=0;
  for(let i=0;i<W*H;i++){
    const x=i%W+.5,z=(i/W|0)+.5,h=f.at(x,z);
    if(h>.1&&map.cells[i]===OPEN&&sim.open(i%W,i/W|0)&&regions[i]===sim.mainRegion)reachable++;
    // Known plots and all potentially automatic forward perimeter wall
    // footprint cells remain planar, not just their midpoint.
    if(sim.plotMask()[i]||sim.street[i]||sim.streetParent[i]>=0||sim.square[i]||map.bridge[i]||map.island[i])assert.equal(h,0);
    const s=x<W*.5?0:1,K=sim.sides[s].keep,C=sim.sides[s].court,cx=K.x+1.5,cz=K.y+1.5;
    if((x-cx)*C.dir>=-1.5&&Math.abs(x-cx)<32&&Math.abs(z-cz)<20&&(s?x>=W-TOWN.edge-WALL.forward:x<TOWN.edge+WALL.forward))assert.equal(h,0,'potential wall plane');
    if(sim.homeBan()[i]===0){
      const targets=Object.entries(map.layout.plots[s]).filter(([type])=>!['wall','farm','tower'].includes(type));
      for(const [type,plots] of targets)for(const [cx,cz] of plots){
        const b=BUILDINGS[type];if(!b)continue;
        // A candidate 2x1/1x2 cottage whose nearest tile is within
        // HOMES.near of a future hall cannot acquire an elevated sill.
        const gx=Math.max(cx-x,0,x-(cx+b.w)),gy=Math.max(cz-z,0,z-(cz+b.h));
        if(Math.max(gx,gy)<=HOMES.near+1.0)assert.equal(h,0,'possible cottage plane');
      }
    }
  }
  min=Math.min(min,reachable);total+=reachable;assert.ok(reachable>=50,'true walkable raised country '+seed);
  for(let j=0;j<f.nz-1;j++)for(let i=0;i<f.nx-1;i++){
    const k=j*f.nx+i,a=f.offsets[k];
    maxHeight=Math.max(maxHeight,a);assert.ok(a>=0&&a<=1.06);
    if(a>0){const cell=idx((i*.5)|0,(j*.5)|0);assert.ok(!f.block[cell]);assert.ok([OPEN,TREE].includes(map.cells[cell]));if(map.cells[cell]===OPEN)open++;else tree++;}
    if(f.block[idx((i*.5)|0,(j*.5)|0)])assert.equal(f.at(i*.5+.21,j*.5+.23),0,'protected cell');
  }
  setMeadowField(T,f);
  const surface=(x,z)=>groundY(T,x,z)+mineRelief(map,x,z,faces)+(shoreDist(x,z)>1.5&&!T.beach(x,z)&&distToLane(x,z)>3?n(x,z)*.035*f.detailAt(x,z):0);
  for(let j=0;j<f.nz-1;j++)for(let i=0;i<f.nx-1;i++){
    const k=j*f.nx+i;if(!(f.offsets[k]||f.offsets[k+1]||f.offsets[k+f.nx]||f.offsets[k+f.nx+1]))continue;
    const x=i*.5,z=j*.5,a=surface(x,z),b=surface(x+.5,z),c=surface(x,z+.5),d=surface(x+.5,z+.5);
    const q=Math.max(2*Math.hypot(b-a,c-a),2*Math.hypot(d-c,d-b));actualGrade=Math.max(actualGrade,q);assert.ok(q<=.20,'actual triangle grade '+seed+' '+q);
    // Both triangles, actual interpolated support once. Only the old
    // subpixel-noise fade at a vanishing lift can depart from its old plane.
    for(const [u,v] of [[.17,.21],[.82,.61]]){
      const tx=x+u*.5,tz=z+v*.5;
      if(f.at(tx,tz)<.026)continue;
      const expected=u+v<=1?a+(b-a)*u+(c-a)*v:d+(c-d)*(1-u)+(b-d)*(1-v);
      const e=Math.abs(meadowSupportY(T,tx,tz)-expected);contact=Math.max(contact,e);assert.ok(e<2e-6,'exact physical support '+seed+' '+e);
      assert.equal(meadowLift(T,tx,tz),f.at(tx,tz));
      const pitch=.92,direction={x:0,y:-Math.sin(pitch),z:-Math.cos(pitch)};
      const origin={x:tx,y:expected-direction.y*400,z:tz-direction.z*400};
      const picked=meadowRayPoint({origin,direction},f);
      assert.ok(Math.hypot(picked.x-tx,picked.z-tz)<.001,'projected raised ground inverse selection');
    }
  }
  setMeadowField(T,null);assert.equal(digest(map),before);
  console.log(seed,'reachable',reachable,'grade',actualGrade.toFixed(4),'height',maxHeight.toFixed(3));
}
console.log({total,min,maxHeight,open,tree,actualGrade,contact});
