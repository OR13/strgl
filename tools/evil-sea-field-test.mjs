// The water change is a material field, not geography or navigation.
import assert from 'node:assert/strict';
import {makeMap,W,H,riverX,bankHalf} from '../src/map.js';
import {waterPoison,waterSurface,backdropGeometry,BACK} from '../src/view.js';
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
const lerp=(a,b,t)=>a+(b-a)*t;
// Exact previous continuous field, retained upstream and anywhere west of the river centre.
function legacy(x,z,clock,mouth){
 const center=x-riverX(z),swirl=Math.sin(z*.25-clock*.14+Math.sin(center*.4)*.72)+.25*Math.sin(z*.63-clock*.22);
 const spread=Math.max(mouth[2],1)*(.7+smooth(mouth[1]-14,mouth[1]+13,z)*1.7);
 const width=1.9+6.5*(1-smooth(-2,7.7,z))+4*(1-smooth(12,24,Math.abs(z-H/2)));
 const bankLimit=1-smooth(spread*1.7,spread*3.10,Math.abs(x-mouth[0]));
 const inland=smooth(-width,width,center+swirl*.42)*lerp(1,bankLimit,smooth(mouth[1]-9,mouth[1]+1,z)),dx=x-mouth[0]-Math.max(0,z-mouth[1])*.44+swirl*.55;
 const fan=smooth(-spread*.26,spread*.56,dx)*(1-smooth(spread*1.15,spread*3.10,dx));
 return lerp(inland,fan,smooth(mouth[1]-12,mouth[1]+9,z))*(1-smooth(mouth[1]+7,mouth[1]+36,z));
}
let unchanged=0,edges=0,soft=0,backdropEdges=0;
for(const seed of [1,3,7,23,73,127]){
 const T=makeMap(seed).terrain;let z=H-12;
 for(let k=0;k<40&&z<H+20;k++){if(z>T.shoreY(riverX(z))-.5)break;z+=.5;}
 const m=[riverX(z),z,bankHalf(z)],rows=[-240,-100,-10,0,12,35,60,m[1]-12,m[1],H,H+15,H+40,H+100,H+BACK.z-1];
 for(const t of [0,7,41,130]){
  for(const y of rows)for(let x=-BACK.x;x<=W+BACK.x;x+=1.5){
    const p=waterPoison(x,y,t,m),q=legacy(x,y,t,m);assert.ok(Number.isFinite(p)&&p>=q-1e-12&&p>=0&&p<=1);
    if(x<=riverX(y)||y<=m[1]-12){assert.equal(p,q,'exact Good and upstream water');unchanged++;}
    if(y>=m[1]+13&&x>m[0]+42){assert.equal(p,1,'no blue east or far-south cutoff');edges++;}
  }
  // The transition in deep sea occupies a broad, soft, moving seam, not a hard map edge.
  for(const y of [H+25,H+70,H+180,H+BACK.z-1]){
    let partial=0;
    for(let x=m[0]-30;x<m[0]+50;x+=.25){
      const a=waterPoison(x,y,t,m),b=waterPoison(x+.25,y,t,m);
      assert.ok(Math.abs(a-b)<.10,'no abrupt colour jump across estuary front');
      if(a>.05&&a<.95)partial++;
    }
    assert.ok(partial>=20,'organic broad transition');soft++;
  }
 }
 // Sample actual far-water mesh edges, not mere mathematical coordinates.
 const geo=waterSurface(T),p=geo.attributes.position,c=geo.attributes.aCoast;
 for(let i=0;i<p.count;i++){
   if(c.getX(i)<-999)continue;
   const x=p.getX(i),y=p.getZ(i);
   if(x>W-8&&y>=H+15){assert.equal(waterPoison(x,y,41,m),1);edges++;}
   if(y>H+BACK.z-8&&x>m[0]+42){assert.equal(waterPoison(x,y,41,m),1);edges++;}
 }
 geo.dispose();
 // At max portrait zoom the distant floor can peek out beyond the final water row.
 // Its actual sea vertices continue the same eastern tint; western sea stays blue.
 const back=backdropGeometry(T),bp=back.attributes.position,bc=back.attributes.color;
 for(let i=0;i<bp.count;i++){
   const x=bp.getX(i),y=bp.getZ(i);
   if(y<H+BACK.z-9||!T.sea(x,y))continue;
   if(x>=m[0]+42){assert.ok(bc.getY(i)>bc.getZ(i),'eastern far floor green');backdropEdges++;}
   else if(x<riverX(y)-20){assert.ok(bc.getZ(i)>bc.getY(i),'western far floor blue');}
 }
 back.dispose();
}
assert.ok(unchanged>50000&&edges>10000&&soft===96&&backdropEdges>1000);
console.log({seeds:6,unchangedGoodOrUpstream:unchanged,fullPoisonRealOceanEdges:edges,softSeaFronts:soft,backdropEdges});
