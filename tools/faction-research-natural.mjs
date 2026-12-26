import assert from 'node:assert/strict';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {Sim} from '../src/sim.js';
import {researchFor,reqOk,TECH_IDS,RESOURCES} from '../src/data.js';
if(!isMainThread){
  const seed=workerData,g=new Sim({seed,human:-1}),bought=[new Map(),new Map()],original=g.buyTech.bind(g);
  g.buyTech=(s,id)=>{const S=g.sides[s],R=researchFor(s,id),before=RESOURCES.map(k=>S[k]),p=original(s,id);
    if(p){assert.ok(R.req.every(r=>reqOk(k=>S.tech.has(k),r)));assert.ok(g.finished(s,R.at));assert.ok(!bought[s].has(id));
      RESOURCES.forEach((k,i)=>assert.ok(Math.abs(before[i]-S[k]-(R.cost[k]||0))<1e-7));bought[s].set(id,g.time);}
    return p;
  };
  let development=null;
  while(g.winner<0&&g.time<3000){
    g.step();g.events.length=0;
    if(!development&&!g.watchingDevelopment())development={time:g.time,tech:g.sides.map(S=>S.tech.size),buildings:g.sides.map(S=>[...S.built])};
  }
  const result={seed,time:g.time,winner:g.winner,tech:g.sides.map(S=>S.tech.size),development,bought:bought.map(m=>Object.fromEntries(m)),duels:g.sides.reduce((n,S)=>n+S.duelWins,0)};
  assert.ok(g.winner>=0);assert.ok(result.tech.every(n=>n===TECH_IDS.length-1));
  for(const s of [0,1]){const m=bought[s],early=s?'t8':'t4',late=s?'t4':'t8',mastery=s?'m4':'a2';assert.ok(m.get('t1')<m.get(early));assert.ok(m.get('t5')<m.get(late));assert.ok(m.get(mastery)<m.get('c1'));assert.ok(g.sides[s].built.has('forestry')&&g.sides[s].built.has('bakery'));}
  parentPort.postMessage(result);
}else{
  const seeds=process.argv.slice(2).length?process.argv.slice(2).map(Number):[2,7];const results=[];
  for(const seed of seeds)results.push(await new Promise((resolve,reject)=>new Worker(new URL(import.meta.url),{workerData:seed}).once('message',r=>{console.log(JSON.stringify(r));resolve(r);}).once('error',reject)));
  assert.equal(results.length,seeds.length);
}
