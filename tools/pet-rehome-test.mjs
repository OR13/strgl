import assert from 'node:assert/strict';
import {Sim} from '../src/sim.js';
import {PETS} from '../src/pets.js';
import {BUILDINGS} from '../src/data.js';
const dt=.05,dist=(a,x,y)=>Math.hypot(a.x-x,a.y-y),anchor=(g,b)=>[g.cx(b),b.y+b.h+.8];
for(const seed of [5,9,19]){
 const g=new Sim({seed}),P=g.pets;g.waveAt=1e9;g.social.quiet=true;g.sides.forEach(s=>s.think=1e9);
 let simRolls=0;const rand=g.rand;
 const tick=()=>{const old=P.list.map(p=>[p,p.x,p.y]);g.time+=dt;g.rand=()=>{simRolls++;return rand();};try{P.step(dt);}finally{g.rand=rand;}for(const [p,x,y] of old){assert(dist(p,x,y)<=PETS.speed[p.kind]*1.3*dt+1e-8,'persistent pet teleported');assert(g.open(p.x|0,p.y|0),'persistent pet moved into blocked ground');}g.events.length=0;};
 for(const u of g.units)if(u.type==='worker')u.state='gather';
 tick();assert.deepEqual([0,1].map(s=>P.list.filter(p=>p.s===s).length),[2,2]);
 const keepPets=P.list.slice(),taverns=g.sides.map(S=>g.place(S.s,'tavern',0,true));assert(taverns.every(Boolean));tick();
 const pets=P.list.slice(),dwellers=taverns.map((b,s)=>pets.filter(p=>p.s===s&&!keepPets.includes(p)));
 assert(dwellers.every(a=>a.length===2));assert.equal(pets.length,8);
 const owners=dwellers.map((a,s)=>{const p=a[0],u=g.units.find(u=>u.s===s&&u.type==='worker'&&P.eligible(p,u));assert(u);for(let i=0;i<3;i++)P.settle(p,u);assert.equal(p.owner,u.id);assert.equal(P.perk(u),PETS.perk);return u;});
 for(const p of pets)p.next=1e9;
 const ids=pets.map(p=>p.id),initialTime=g.time,maxLoyalty=dwellers.map(a=>a[0].loyalty);
 const check=()=>{assert.deepEqual(P.list.map(p=>p.id),ids);assert(P.list.every((p,i)=>p===pets[i]));assert.deepEqual([0,1].map(s=>P.list.filter(p=>p.s===s).length),[4,4]);for(const s of [0,1]){const p=dwellers[s][0];assert.equal(p.owner,owners[s].id);assert.equal(owners[s].pet,p.id);assert.equal(P.perk(owners[s]),PETS.perk);assert(Math.abs(p.loyalty-(maxLoyalty[s]-PETS.fade*(g.time-initialTime)))<1e-7);assert.equal(p.next,1e9);}};
 const arrive=(pairs,buildings)=>{for(let i=0;i<40/dt;i++){tick();if(pairs.every((a,s)=>a.every(p=>dist(p,...anchor(g,buildings[s]))<=PETS.home+.15)))return;}assert.fail('pets failed to walk to a real new home');};
 for(let round=0;round<3;round++){
   for(const b of taverns)b.hp=0;g.reap();tick();
   for(let s=0;s<2;s++){const k=g.sides[s].keep;assert(!g.finished(s,'tavern'));assert(dwellers[s].every(p=>p.hx===anchor(g,k)[0]&&p.hy===anchor(g,k)[1]),'destroyed tavern falls back to live keep');}
   check();
   // Actual raid warning with tavern absent: pets must run to the live keep,
   // not continue visiting or return to the destroyed tavern.
   if(round===0){for(const S of g.sides)g.hurt(S.keep,1,1-S.s);tick();assert(dwellers.flat().every(p=>['home','rehome'].includes(p.state)&&!p.with));}
   arrive(dwellers,g.sides.map(S=>S.keep));check();
   for(const S of g.sides)S.keep.alarm=-99;
   for(const s of [0,1]){
     const PLOTS=g.layout.plots[s],old=PLOTS.tavern[0],alt=Object.keys(BUILDINGS).find(t=>t!=='tavern'&&t!=='keep'&&BUILDINGS[t].w===BUILDINGS.tavern.w&&BUILDINGS[t].h===BUILDINGS.tavern.h&&PLOTS[t]?.length&&!g.standing(s,t)&&PLOTS[t][0]!==old&&Math.hypot(PLOTS[t][0][0]-old[0],PLOTS[t][0][1]-old[1])>2);
     assert(alt,'actual vacant same-sized reserved lot');
     [PLOTS.tavern[0],PLOTS[alt][0]]=[PLOTS[alt][0],old];
     const rebuilt=g.place(s,'tavern',0,true);assert(rebuilt&&rebuilt.id!==taverns[s].id);assert(Math.hypot(rebuilt.x-taverns[s].x,rebuilt.y-taverns[s].y)>2);taverns[s]=rebuilt;
   }
   tick();for(let s=0;s<2;s++)assert(dwellers[s].every(p=>p.hx===anchor(g,taverns[s])[0]&&p.hy===anchor(g,taverns[s])[1]),'rebuilt tavern becomes real new home');
   arrive(dwellers,taverns);check();
 }
 // If every actual home of one faction is lost, no ghost-home visits or
 // artificial respawns are created; finite pet identities stay on open ground.
 const orphaned=pets.filter(p=>p.s===0);taverns[0].hp=0;g.sides[0].keep.hp=0;g.reap();
 const pos=orphaned.map(p=>[p.x,p.y]);for(let i=0;i<20;i++)tick();
 assert(orphaned.every((p,i)=>p.home===0&&!p.with&&dist(p,...pos[i])<1e-9));assert.deepEqual(P.list.map(p=>p.id),ids);
 assert.equal(simRolls,0,'pet movement never consumes ordinary simulation dice');
 console.log('persistent pets',seed,ids,'three actual destroyed/rebuilt taverns per side, bonds and real walks preserved');
}
