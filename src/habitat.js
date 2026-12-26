// Shared terrain/habitat classification. The same charcoal belt drives rendering and the animals' choices.
import {H,riverX,riverDist,onIsland,bankHalf} from './map.js';
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function islandScorch(x,z,seed){
  if(!onIsland(x,z)||riverDist(x,z)<.22)return 0;
  const seam=riverX(z)+Math.sin(z*.52+seed*.025)*1.55+.7*Math.sin(z*1.27);
  return (1-smooth(1.1+.42*Math.sin(z*.78+seed*.11),3.9,Math.abs(x-seam)))*smooth(.22,.57,riverDist(x,z));
}
export function goodHabitat(x,z,seed){return x<riverX(z)-.45&&islandScorch(x,z,seed)<.12;}
const mouths=new WeakMap();
function mouth(T){
  if(mouths.has(T))return mouths.get(T);
  let z=H-12;for(let k=0;k<40&&z<H+20;k++){if(z>T.shoreY(riverX(z))-.5)break;z+=.5;}
  const m={x:riverX(z),z,w:bankHalf(z)};mouths.set(T,m);return m;
}
// Upper envelope of the animated poisonField in the shader: the swirl ranges ±1.25, so Good aquatic
// species select dry or clean water that remains clean even while the visual plume drifts.
export function pollutionAt(T,x,z){
  const m=mouth(T),center=x-riverX(z),spread=Math.max(m.w,1)*(.7+smooth(m.z-14,m.z+13,z)*1.7);
  const width=1.9+6.5*(1-smooth(-2,7.7,z))+4*(1-smooth(12,24,Math.abs(z-H/2)));
  let inland=smooth(-width,width,center+.525);
  const limit=1-smooth(spread*1.7,spread*3.10,Math.abs(x-m.x));
  inland*=1+(limit-1)*smooth(m.z-9,m.z+1,z);
  const dx=x-m.x-Math.max(0,z-m.z)*.44,fan=smooth(-spread*.26,spread*.56,dx+.6875)*(1-smooth(spread*1.15,spread*3.10,dx-.6875));
  const f=smooth(m.z-12,m.z+9,z);return (inland*(1-f)+fan*f)*(1-smooth(m.z+7,m.z+36,z));
}
