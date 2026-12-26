import assert from 'node:assert/strict';
import {drawWildlife} from '../src/wildview.js';
import {alpineWaterLevel,riverX} from '../src/map.js';
const at=[],p=new Proxy({},{get:(_,k)=>k==='at'?(...a)=>{at.push(a);return p}:()=>p});
const view={night:0,water:{position:{y:.01}}};
for(const y of [0,6,12,25,45,75]){
 const x=riverX(y),fish={x,y,px:x,py:y,id:1,alt:.6,palt:.6,dir:0,jump:{k:.5,dur:.75}};
 const wild={prey:[],birds:[],fish:[fish],carcasses:[],feasts:[],spits:[],arrows:[],ripples:[{x,y,age:.2,life:1.8}]};
 at.length=0;drawWildlife(view,wild,p,1,.016,1,[]);
 const surface=-.3+alpineWaterLevel(y)+.01;
 assert(Math.abs(at[0][1]-(surface+.6))<1e-6,'jump above actual water');
 assert(Math.abs(at[1][1]-(surface+.027))<1e-6,'ripple above actual water');
}
console.log('Fish and rings track every alpine elevation and lower river surface.');
