import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const seeds=process.argv.slice(2).length?process.argv.slice(2).map(Number):[7];
for(const seed of seeds){
 const mod=name=>process.env.STRGL_BASELINE?pathToFileURL(process.env.STRGL_BASELINE+'/src/'+name+'.js').href:'../src/'+name+'.js';
 const {Sim}=await import(mod('sim')),{RULES}=await import(mod('data'));
 const g=new Sim({seed,human:-1});const history=[],peakArmy=[0,0],peakStock=[0,0],maxHunt=[0,0],peaks=[0,0],rounds=[0,0];let next=0,last=0,wins=0,finished=0;
 while(g.winner<0&&g.time<3000){
  g.step();for(const e of g.events){if(e.type==='duelFeastRound')rounds[e.s]++;if(e.type==='duelFeastComplete')finished++;if(e.type==='duelWin')wins++;}g.events.length=0;
  if(g.time>=last+1){last=g.time;for(const S of g.sides){const s=S.s,c=g.census(s),hunt=g.units.filter(u=>u.s===s&&u.state==='hunt').length;
   assert(c.army<=RULES.armyCap);assert(hunt<=2);assert(S.grain>=-1e-6);maxHunt[s]=Math.max(maxHunt[s],hunt);peakArmy[s]=Math.max(peakArmy[s],c.army);peakStock[s]=Math.max(peakStock[s],g.animals.filter(a=>a.s===s).length);peaks[s]=Math.max(peaks[s],S.grain);}
   for(const s of [0,1]){
    const L=g.wild.ledger[s],meat=g.wild.carcasses.filter(c=>c.s===s&&!c.island&&!c.gone).reduce((n,c)=>n+c.meat,0)+g.units.filter(u=>u.s===s&&u.meat>0).reduce((n,u)=>n+u.meat,0)+g.wild.spits.filter(p=>p.s===s&&!p.island&&!p.gone).reduce((n,p)=>n+p.raw,0);
    assert(Math.abs(L.killed-L.cooked-L.lost-meat)<1e-6,'finite mainland meat conservation');
   }
  }
  if(g.time>=next){history.push({t:Math.round(g.time),grain:g.sides.map(s=>+s.grain.toFixed(1)),armies:g.sides.map(s=>g.census(s.s).army),stock:g.sides.map(s=>g.animals.filter(a=>a.s===s.s).length),cooked:g.wild.ledger.map(s=>+s.cooked.toFixed(1)),forest:[0,1].map(s=>g.wild.prey.filter(a=>a.bank===s).length)});next+=300;}
 }
 assert(g.winner>=0);assert(wins>0&&finished>0&&rounds.every(n=>n>=2));assert(g.sides.every(s=>s.tech.size>=20));
 console.log(JSON.stringify({seed,time:g.time,winner:g.winner,history,peakArmy,peakStock,grainPeaks:peaks,maxHunt,rounds,wins,finished,tech:g.sides.map(S=>S.tech.size),ledger:g.wild.ledger}));
}
