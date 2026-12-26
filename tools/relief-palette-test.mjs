// Bounded headless colour audit using the game's real fixed Oklab palette and
// Bayer luminance dither, not a claim of exact browser lighting. Sample the
// actual road pigment range across realistic light multipliers and slopes.
import assert from 'node:assert/strict';
import {PALETTE} from '../src/post.js';
import * as THREE from '../vendor/three.module.js';
import {reliefCueFactor} from '../src/relief-cue.js';
function lab([r,g,b]){
  const l=Math.cbrt(.4122*r+.5363*g+.0515*b),m=Math.cbrt(.2119*r+.6807*g+.1074*b),s=Math.cbrt(.0883*r+.2817*g+.63*b);
  return [.2105*l+.7936*m-.0041*s,1.978*l-2.4286*m+.4506*s,.0259*l+.7828*m-.8087*s];
}
const rgb=h=>new THREE.Color('#'+h).toArray(),pal=PALETTE.map(h=>lab(rgb(h)));
function q(c,d){const l=lab(c);l[0]+=d;let best=-1,e0=Infinity;for(let i=0;i<pal.length;i++){
  const p=pal[i],e=(p[0]-l[0])**2+2.25*((p[1]-l[1])**2+(p[2]-l[2])**2);if(e<e0){e0=e;best=i;}
}return best;}
const native=i=>i>=18&&i<=25||i>=36&&i<=40,neutral=i=>i<=8||i>=PALETTE.length-5;
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
let baseline=0,v3Gray=0,v4Gray=0,v3Changed=0,v4Changed=0;
for(const h of ['a37c4e','96703f','b08a5a','a89468','93805a','857a57','796f4f','908368'])for(let light=.62;light<=1.62;light+=.05){
 const c=rgb(h).map(v=>v*light);
 for(let d=0;d<16;d++){
  const bayer=((d+.5)/16-.5)*.045,start=q(c,bayer);if(!native(start))continue;
  for(const grade of [.04,.08,.12,.17])for(const sun of [-1,1])for(let k=0;k<32;k++){
    const mask=smooth(.025,.16,.5)*smooth(.023,.105,grade),facing=sun*grade/Math.sqrt(1+grade**2);
    const oldBias=Math.max(-.29,Math.min(.29,facing*2.55))*mask;
    const old=q(c.map((v,i)=>v*(1+oldBias*[1.10,1,.84][i])),bayer);
    const next=q(c.map((v,i)=>v*reliefCueFactor(grade,1,0,.5,sun,0,1,(k+.5)/32)[i]),bayer);
    baseline++;if(old!==start)v3Changed++;if(next!==start)v4Changed++;if(neutral(old))v3Gray++;if(neutral(next))v4Gray++;
  }
 }
}
assert.ok(baseline>1e4);
assert.ok(v4Gray<v3Gray*.35,'preserve native warm road palette');
assert.ok(v4Changed>0&&v4Changed<v3Changed*.4,'sparse tonal variation rather than a continuous strip');
console.log({baseline,v3Gray,v4Gray,v3Changed,v4Changed,grayReduction:1-v4Gray/v3Gray});
