import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.js';
import {Sim,PASTURE_WEAR} from '../src/sim.js';
import {GOOD,EVIL,BUILDINGS} from '../src/data.js';
import {W,H,WATER,idx} from '../src/map.js';
import {groundY,buildingSupportY,buildingDoorSupportY} from '../src/ground.js';
import {View,roofOf} from '../src/view.js';
import {Pen,buildingArt,drawBuilding,drawPortPlatform,drawFarmBed,homeVent} from '../src/models.js';

const PITCH=.92,FX=[{core:'#fff8dc',main:'#ffd75a',alt:'#7cc4ff',deep:'#3f8cff'},{core:'#ffb06f',main:'#dd372d',alt:'#a7c45b',deep:'#641d29'}];
// Previous building draw pipeline pinned independently of the new support/cache.
function oldBuilding(b,p,t,dt,night,fx,lamps){
  const sim=this.sim;
      if(b.type==='dock'||b.type==='shipyard'){
        const h=sim.layout.harbor[b.s],path=h.piers?.[b.type]||[];
        // Never show a floating unfinished structure ahead of the workers' construction access.
        if(path.some(c=>sim.map.cells[c]===WATER&&!sim.pierBuilt[c]))return;
        drawPortPlatform(p,b,(x,z)=>groundY(sim.map.terrain,x,z));
      }
      // Geometry/material choices are seeded once per actual structure. Ground
      // anchors remain stable as weather animates; no gameplay RNG or state.
      const cache=this.buildingArtCache||(this.buildingArtCache=new WeakMap());
      let art=cache.get(b);if(!art){art=buildingArt(b,sim.map.seed,(x,z)=>groundY(sim.map.terrain,x,z));cache.set(b,art);}
      drawBuilding(p,b,t,night,art);
      if(b.done&&b.type==='farm'){
        const K=PASTURE_WEAR.res,seed=(sim.map.seed+Math.imul(b.slot+1,29))>>>0,ground=(x,z)=>groundY(sim.map.terrain,x,z);
        const wear=(x,z)=>sim.pasture.bytes[(z*K|0)*W*K+(x*K|0)]/255;
        const crops=(sim.layout.farmCrops?.[b.s]?.[b.slot]||[]).map(i=>({x:i%W+.5,z:(i/W|0)+.5}));
        drawFarmBed(p,crops,b.s,seed,ground,wear);
        // Small, tapered entrance soil and straw footprints follow actual open pasture,
        // not a prebuilt rectangular road or a new occupied cell.
        const legal=new Set(sim.layout.farmPastures?.[b.s]?.[b.slot]||[]),cx=b.x+b.w*.5;
        for(let k=0;k<5;k++){
          const z=b.y+b.h+.17+k*.27,x=cx+.17*Math.sin(k*.84+seed*.03),i=idx(x|0,z|0);
          if(!legal.has(i)||!sim.open(x|0,z|0)||crops.some(c=>Math.hypot(x-c.x,z-c.z)<.55))continue;
          const width=.69-.085*k,y=ground(x,z)+.025;
          p.at(x,y,z,k*.43).put('blob',0,0,0,width,.024,.44,b.s?'#554438':'#aa8959');
          if(!b.s&&k<3)p.box(-.10,.021,.08,.17,.015,.019,'#c3aa71',0,k*1.3);
        }
      }

      const bx = b.x + b.w / 2, bz = b.y + b.h / 2, f = b.hp / b.max;
      if (b.done && f < 0.55 && Math.random() < dt * 14 * (1 - f)) { const o = { x: bx + (Math.random() - 0.5) * b.w * 0.7, y: 1 + Math.random(), z: bz + 0.3 }; this.bit({ ...o, vy: 1.4, life: 0.6, c: '#ff8a2a', k: 'glow', size: 0.2 }); this.bit({ ...o, vy: 1.1, life: 1.6, c: '#3a3646', size: 0.3, wind: 1 }); }
      if(b.done && b.type==='forestry' && b.s===EVIL && Math.random()<dt*2.6) {
        this.bit({x:bx+.69+(Math.random()-.5)*.12,y:.83,z:bz-.49,vy:.27,vx:.035,life:1.35,c:'#b39465',size:.045,wind:1});
      }
      if (b.done && b.type === 'farm' && Math.random() < dt * 1.2) this.bit({ x: bx + 0.5, y: 1.9, z: bz - 0.5, vy: 0.7, vx: 0.25 * (1 - fx.wind), life: 1.8, c: '#a5a5b1', size: 0.16, wind: 1 });
      if (b.done && b.type === 'tavern' && Math.random() < dt * 2.2) this.bit({ x: bx + 0.45, y: 2.2, z: bz - 0.5, vy: 0.75, vx: 0.2 * (1 - fx.wind), life: 1.9, c: '#b3aeb8', size: 0.17, wind: 1 });
      if (b.done && b.type === 'home' && Math.random() < dt * 0.55) { const [x,y,z]=homeVent(b); this.bit({ x: bx+x, y, z: bz+z, vy: 0.6, vx: 0.2 * (1 - fx.wind), life: 1.5, c: b.s ? '#6e6672' : '#b3aeb8', size: 0.095, wind: 1 }); } // chimney or smoke hole
      if (b.done && b.type === 'tavern' && night > 0.3) lamps.push({ x: bx - 0.3, y: 1, z: bz + 1.2, c: '#ffb860', power: 2 + night * 7 });
      if(!b.done&&b.accessWaiting&&b.progress>=.9){p.at(bx,roofOf(b)+.32,bz,0,1,-PITCH).put('flat',0,0,0,.50,.36,.02,'#27242a').put('flat',-.12,.045,.03,.18,.13,.02,'#a6a099').put('flat',.08,-.055,.035,.22,.13,.02,'#c7b88a');}
      if (b.done && f < 0.999) this.bar(bx, b.type === 'keep' ? 4.6 : b.type === 'tower' ? 3.5 : ['home','mill','academy'].includes(b.type) ? roofOf(b)+.18 : 2.6, bz, b.w * 0.8, f, b.s);
      if (this.cues.has(b.id) && b.s === this.me) { // an upgrade here can be bought now: a small outlined exclamation mark above the roof
        const y=roofOf(b)+1.1+(this.weatherOpts.reducedMotion?0:Math.sin(t*2)*.05),good=b.s===GOOD,P=FX[b.s];
        // Keep the familiar exclamation silhouette, but put it in a faction-shaped enamel seal.
        p.at(bx,y,bz).box(0,.10,0,.45,.84,.12,'#17141f');
        if(good){p.box(0,.1,.025,.55,.55,.08,P.deep,0,0,Math.PI/4).box(0,.10,.05,.47,.47,.065,'#203c59',0,0,Math.PI/4);}
        else {p.box(0,.1,.025,.39,.76,.10,P.deep).put('cone',-.21,.42,.02,.15,.24,.14,P.main,0,0,-.29).put('cone',.21,.42,.02,.15,.24,.14,P.main,0,0,.29);}
        p.box(0,.27,.09,.13,.38,.055,good?P.main:P.core).box(0,-.075,.09,.13,.13,.055,good?P.main:P.alt);
      }
      if (b.type === 'keep') lamps.push({ x: bx, y: 2.2, z: bz + 2.4, c: b.s ? '#ff5a24' : '#ffc060', power: 5 + night * 22 });
}
function sink(g,b,sampler){
  const commands=[],bits=[],lamps=[],B={};
  for(const k of ['box','blob','cone','pyr','drum','glow','flat','crystal'])B[k]={add(m,c){commands.push({k,m:m.toArray(),c:c.toArray()});}};
  const p=new Pen(B),v=Object.assign(Object.create(View.prototype),{
    sim:g,pen:p,night:.5,cues:new Set([b.id]),me:b.s,weatherOpts:{reducedMotion:false},
    unitGroundSampler:sampler,bit:q=>bits.push(q)
  });
  return {commands,bits,lamps,p,v};
}
function record(g,b,draw=View.prototype.renderBuilding,sampler){
  const {commands,bits,lamps,p,v}=sink(g,b,sampler);
  draw.call(v,b,p,13.4,.05,.5,{wind:.4},lamps);
  return {commands,bits,lamps};
}
function shift(a,b,dy,skip=0){
  assert.equal(a.length,b.length);
  for(let i=skip;i<a.length;i++){
    assert.equal(a[i].k,b[i].k);assert.deepEqual(a[i].c,b[i].c);
    for(let j=0;j<16;j++)assert.ok(Math.abs(b[i].m[j]-a[i].m[j]-(j===13?dy:0))<1e-12,'rigid matrix translation once');
  }
}
function effects(a,b,dy){
  for(const k of ['bits','lamps']){
    assert.equal(a[k].length,b[k].length);
    for(let i=0;i<a[k].length;i++){const p=a[k][i],q=b[k][i];assert.ok(Math.abs(q.y-p.y-dy)<1e-12,k+' attached once');assert.deepEqual({...q,y:p.y},p);}
  }
}
function pickView(g,sampler,cw=1440,ch=900){
  return Object.assign(Object.create(View.prototype),{cam:new THREE.OrthographicCamera(-1,1,1,-1,1,1100),ray:new THREE.Raycaster(),box:new THREE.Box3(),v3:new THREE.Vector3(),sim:g,lw:cw,lh:ch,cssW:cw,cssH:ch,zoom:12,goal:{x:W/2,y:H/2},look:{x:W/2,y:H/2},canvas:{getBoundingClientRect:()=>({left:0,top:0,width:cw,height:ch})},unitGroundSampler:sampler});
}
const rawRnd=Math.random;Math.random=()=>.01;
try{
 for(const seed of [1,7,19,47,73,99]){
  const g=new Sim({seed,wildlife:false}),T=g.map.terrain;
  for(const s of [0,1]){
    for(const type of Object.keys(BUILDINGS))if(type!=='keep'&&!g.finished(s,type))assert.ok(g.place(s,type,0,true),'real building '+type);
    const S=g.sides[s];S.gold=S.wood=1e4;const home=g.buildHome(s);assert.ok(home,'paid existing home site');home.done=true;home.progress=1;home.hp=home.max;
  }
  // All real faction building classes in the seed, finished and rising, keep
  // their exact old body/footing/scaffold/HP/roof/FX raw streams by default.
  let streams=0;
  for(const actual of g.buildings){
    for(const done of [true,false]){
      const b={...actual,done,progress:done?1:.9,accessWaiting:!done,hp:actual.max*.42};
      assert.equal(buildingSupportY(g,b),0);assert.equal(buildingDoorSupportY(g,b),0);
      const before=record(g,b,oldBuilding),after=record(g,b);
      assert.deepEqual(after,before,'legacy exact '+seed+' '+b.type+' '+done);streams++;
    }
  }

  // Actual tavern is supported on a deliberately non-level analytic test plane;
  // its solid body and roof stay horizontal, while individual footing stones
  // touch their own locally sampled ground. No game map or door moves.
  for(const s of [0,1]){
    const b=g.finished(s,'tavern'),cx=b.x+b.w*.5,cz=b.y+b.h*.5,d=g.door(b);
    const terrain=new Uint8Array(g.map.cells),block=new Int32Array(g.block);
    assert.ok(g.open(d.x|0,d.y|0));assert.equal(g.regionAt(d.x,d.y),g.mainRegion);
    let samples=0;const slope=(terrain,x,z)=>{assert.equal(terrain,T);samples++;return 1.25+.18*(x-cx)-.14*(z-cz);};
    assert.equal(buildingSupportY(g,b,slope),1.25);
    assert.equal(buildingDoorSupportY(g,b,slope),slope(T,d.x,d.y));
    // One isolated outlier at the center cannot lift the whole rigid structure.
    assert.equal(buildingSupportY(g,b,(_T,x,z)=>(x===cx&&z===cz)?99:slope(T,x,z)),1.25+.18*(b.w*.5-.25)-.14*(b.h*.5-.25));
    for(const done of [false,true]){
      Object.assign(b,{done,progress:done?1:.9,accessWaiting:!done,hp:b.max*.42});
      const legacy=record(g,b),raised=record(g,b,View.prototype.renderBuilding,slope);
      const a=sink(g,b,slope),anchor=a.v.buildingAnchor(b),calls=samples;
      assert.equal(anchor.base,1.25);assert.equal(anchor,a.v.buildingAnchor(b));assert.equal(samples,calls,'no repeated ground queries while cached');
      assert.equal(anchor.door,slope(T,d.x,d.y));assert.equal(a.v.roofY(b),roofOf(b)+anchor.base);
      assert.ok(anchor.art.parts.length>4);
      const footCount=done?anchor.art.parts.length:Math.ceil(Math.min(1,b.progress*3)*anchor.art.parts.length);
      for(const o of anchor.art.parts){
        assert.equal(o.bed,slope(T,o.x,o.z),'absolute local bed');
        assert.ok(o.y-o.h/2<=o.bed+.025&&o.y+o.h/2>o.bed,'each slope footing grounded');
        if(o.bed<anchor.base)assert.ok(o.y+o.h/2>=anchor.base-.02,'lower footing reaches base course');
      }
      shift(legacy.commands,raised.commands,anchor.base,footCount);effects(legacy,raised,anchor.base);
      if(done)assert.ok(raised.bits.length>=3&&raised.lamps.length>=1,'actual smoke and light are still attached');
      else assert.ok(raised.commands.length>footCount+6,'actual scaffold and roof access marker');
      for(const [cw,ch] of [[1440,900],[412,915]]){
        const v=pickView(g,slope,cw,ch);v.aim(cx,cz,true);v.frame(cx,cz);
        const pt=v.screen(cx,v.roofY(b)-.12,cz);assert.equal(v.pickBuilding(...pt),b,'roof ray hits actual elevated building');
      }
    }
    assert.deepEqual(g.map.cells,terrain);assert.deepEqual(g.block,block);assert.deepEqual(g.door(b),d);assert.ok(g.open(d.x|0,d.y|0));
    // The approved mage tower redesign corrects its relative picking height
    // to the actual glowing tower tip. The legacy support pipeline must use
    // this corrected independent art contract, not its obsolete 2.6 HP bar.
    const academy=g.finished(s,'academy'),ax=g.cx(academy),az=g.cy(academy);
    assert.equal(roofOf(academy),3.34,'academy roof contract matches the model');
    const plane=(_T,x,z)=>.78+.12*(x-ax)-.08*(z-az),dy=buildingSupportY(g,academy,plane);
    assert.ok(Math.abs(dy-.78)<1e-12);
    for(const sampler of [undefined,plane]){
      const b={...academy,hp:academy.max*.42},a=sink(g,b,sampler),bars=[];
      a.v.bar=(...args)=>bars.push(args);
      View.prototype.renderBuilding.call(a.v,b,a.p,13.4,.05,.5,{wind:.4},a.lamps);
      const support=sampler?dy:0;
      assert.equal(bars.length,1);assert.ok(Math.abs(bars[0][1]-(3.52+support))<1e-12,'academy HP marker above relative roof once');
      assert.ok(Math.abs(a.v.roofY(b)-(3.34+support))<1e-12,'academy roof raised exactly once');
      const v=pickView(g,sampler);
      v.aim(ax,az,true);v.frame(ax,az);
      assert.equal(v.pickBuilding(...v.screen(ax-.48,3.27+support,az-.32)),academy,'actual academy tip remains pickable');
    }
    // An actual port platform and body ignore the injected terrestrial plane.
    const dock=g.finished(s,'dock');assert.ok(dock&&g.layout.harbor[s].piers.dock.some(c=>g.pierBuilt[c]));
    assert.equal(buildingSupportY(g,dock,()=>99),0);
    assert.deepEqual(record(g,dock),record(g,dock,View.prototype.renderBuilding,()=>99),'fixed physical dock unchanged');
    const keep=g.sides[s].keep,v=pickView(g,()=>1);
    v.aim(g.cx(keep),g.cy(keep),true);v.frame(g.cx(keep),g.cy(keep));
    assert.equal(v.pick(...v.screen(g.cx(keep),v.roofY(keep)-.07,g.cy(keep))),s,'keep roof picking shifted too');
  }
  console.log({seed,legacyStreams:streams,slopeBuildings:4,viewportPicks:8,deckControls:2});
 }
}finally{Math.random=rawRnd;}
