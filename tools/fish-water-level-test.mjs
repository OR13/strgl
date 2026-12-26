import assert from 'node:assert/strict';
import {drawWildlife, drawFish} from '../src/wildview.js';
import {Pen} from '../src/models.js';
import {alpineWaterLevel,riverX} from '../src/map.js';
const at=[],p=new Proxy({},{get:(_,k)=>k==='at'?(...a)=>{at.push(a);return p}:()=>p});
const view={night:0,water:{position:{y:.01}}};
const parts=[];
const batches=Object.fromEntries(['box','flat','blob','drum','cone','pyr','glow','crystal'].map(k=>[k,{add(m,c){parts.push([k,m.toArray(),c.toArray()]);}}]));
const pen=new Pen(batches);
for(const y of [0,6,12,25,45,75]){
  const x=riverX(y),surface=-.3+alpineWaterLevel(y)+.01;
  for(const [species,channel] of [['salmon',-1],['catfish',1]]){
    const fish={x,y,px:x,py:y,id:1,alt:-.025,palt:-.20,dir:0,species,channel,surface:1,psurface:0,
      jump:{k:.5,dur:.75}}; // stale jump metadata never launches the body
    const wild={prey:[],birds:[],fish:[fish],carcasses:[],feasts:[],spits:[],arrows:[],ripples:[{x,y,age:.2,life:1.8}]};
    for(const alpha of [0,.25,.5,1]){
      at.length=0;drawWildlife(view,wild,p,alpha,.016,1,[]);
      assert(Math.abs(at[0][1]-(surface+.006))<1e-6,'submerged species silhouette aligned to real water');
      assert(Math.abs(at.at(-1)[1]-(surface+.027))<1e-6,'ripple aligned to real water');
      if(alpha>0){
        assert(at[1][1]<=surface,'body origin remains below water, never leaps');
        assert(Math.abs(at[2][1]-(surface+.012))<1e-6,'surface wake only');
      }else assert.equal(at.length,2,'submerged stage needs only optical silhouette and separate ripple');
    }
    // At surface, dorsal fin can emerge but even stale positive alt cannot produce a leap.
    for(const stage of [.02,.5,1]){
      parts.length=0;drawFish(pen,fish,x,1,y,2,surface,0,stage);
      const body=parts.filter(([k])=>k!=='flat');
      assert(body.length>=10&&parts.length<38,'affordable articulated fish model');
      assert(parts.every(([,m,c])=>m.every(Number.isFinite)&&c.every(Number.isFinite)));
      const top=Math.max(...body.map(([,m])=>m[13]+.5*(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]))));
      assert(top<surface+.19,'body stays a low-profile surface fish, not a leap');
    }
    at.length=0;drawFish(p,{...fish,hook:true},x,-.4,y,2,surface,0,0);
    assert(at[1][1]>=surface&&at[1][1]<surface+.05,'hooked fish thrashes right at water, never launches');
  }
}
parts.length=0;drawFish(pen,{id:1,dir:0,species:'salmon'},0,-.025,0,1,0,0,1);
const salmon=JSON.stringify(parts);
parts.length=0;drawFish(pen,{id:1,dir:0,species:'catfish'},0,-.025,0,1,0,0,1);
assert.notEqual(salmon,JSON.stringify(parts),'the two fish have distinct colours and shapes');
console.log('Salmon/catfish silhouettes, surface bodies, hooked thrash, wakes and rings follow all alpine and river levels without jumping.');
