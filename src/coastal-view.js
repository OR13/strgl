// Low-poly, nearest-filtered wildlife, on the actual terrain height and water plane.
// The snake follows its persistent travelled spine, not a decorative line detached from the animal.
const lerp=(a,b,t)=>a+(b-a)*t;
const turn=(a,goal,dt)=>{const d=goal-(a.face??=goal);a.face+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*8);return a.face;};
const onSurface=(ground,x,z,surface,wet)=>wet?Math.max(ground(x,z),surface-.025):ground(x,z);
function wake(p,x,z,dir,height,t,scale){
  const faint='#536b65',dark='#344e4b',q=.04*Math.sin(t*3);
  p.at(x,height+.018,z,dir).put('flat',-.13*scale,.005,-.31*scale,.025*scale,.01,(.35+q)*scale,faint,0,.37)
    .put('flat',.13*scale,.005,-.31*scale,.025*scale,.01,(.35-q)*scale,faint,0,-.37)
    .put('flat',0,.006,-.54*scale,.22*scale,.01,.025*scale,dark);
}
export function drawSnake(p,a,coast,alpha,dt,t,ground,surface){
  const x=lerp(a.px,a.x,alpha),z=lerp(a.py,a.y,alpha),dir=turn(a,a.dir,dt),spine=coast.spine(a,17,.082);
  spine[0]={x,y:z};
  const hide=a.state==='hide',kind=a.id%3,base=kind===0?(hide?'#8e432d':'#e1763b'):kind===1?(hide?'#729041':'#b5c94b'):(hide?'#a38036':'#e5b94f'),stripe=kind===0?'#372932':'#23382c',belly=kind===0?'#d4a56d':'#ebcf83';
  // Gentle lateral muscular wave follows the body. Keep it slight so even a bank-side body stays inside its path.
  const bend=spine.map((q,i)=>{
    const before=spine[Math.max(0,i-1)],after=spine[Math.min(spine.length-1,i+1)];
    const dir=Math.atan2(before.x-after.x,before.y-after.y),slither=a.moving?Math.sin(a.travel*12-i*.64+a.phase)*.065*Math.sin(i/(spine.length-1)*Math.PI):0;
    const nx=q.x+Math.cos(dir)*slither,nz=q.y-Math.sin(dir)*slither;
    return {x:nx,z:nz,h:onSurface(ground,nx,nz,surface,coast.wet(nx,nz)) + .025};
  });
  // Thick shoulder, narrow tail, tiny dorsal banding read even through bog fog.
  for(let i=bend.length-1;i>0;i--){
    const a0=bend[i-1],a1=bend[i],dx=a0.x-a1.x,dz=a0.z-a1.z,d=Math.hypot(dx,dz);
    if(d<.008)continue;
    const w=.045+.09*Math.pow(1-i/bend.length,.75);
    p.at((a0.x+a1.x)*.5,(a0.h+a1.h)*.5,(a0.z+a1.z)*.5,Math.atan2(dx,dz),1,-Math.atan2(a0.h-a1.h,d))
      .put('blob',0,.018,0,w,.064*w/.12,Math.max(.06,d+.045),i%4===0?stripe:base)
      .box(0,.027,0,w*.48,.025,Math.max(.018,d*.42),i%4===0?base:stripe);
  }
  const y=onSurface(ground,x,z,surface,coast.wet(x,z));
  p.at(x,y+.035,z,dir).put('blob',0,.024,.025,.155,.087,.20,base).box(0,.026,.105,.10,.046,.084,belly);
  for(const s of [-1,1])p.box(s*.058,.059,.057,.022,.025,.025,'#c39a46').box(s*.061,.06,.066,.014,.017,.015,'#171811');
  if(!hide&&!a.wet&&Math.sin(t*2+a.phase)>.85)p.box(0,.03,.19,.012,.014,.096,'#8e463e').box(-.014,.03,.238,.008,.01,.034,'#8e463e',0,.32).box(.014,.03,.238,.008,.01,.034,'#8e463e',0,-.32);
  if(a.moving&&a.wet)wake(p,x,z,dir,surface,t,.55);
}
export function drawTurtle(p,a,coast,alpha,dt,t,ground,surface){
  const x=lerp(a.px,a.x,alpha),z=lerp(a.py,a.y,alpha),dir=turn(a,a.dir,dt);
  const wet=coast.wet(x,z),bask=a.state==='bask',phase=a.travel*(wet?10:17)+a.phase;
  // Real surfacing: the head and shell crest sit above the same water plane, while the flippers dip beneath.
  const y=wet?Math.max(ground(x,z),surface-.10)+Math.sin(t*2.7+a.phase)*.022:ground(x,z);
  const hull='#3c7549',ridge='#79a660',edge='#839a5b',dark='#244b37',skin='#5e995d',shellW=.48;
  p.at(x,y,z,dir,1.15);
  p.put('blob',0,.145,0,shellW,.25,.65,dark).put('blob',0,.115,0,shellW*.96,.075,.62,edge)
    .put('blob',0,.198,-.015,shellW*.91,.20,.58,hull);
  // Irregular overlapping, inset shell scutes and a central ridge, not a plain green cube.
  for(const j of [-1,1])for(let i=0;i<3;i++){
    const zz=.17-i*.17,xx=j*(i===1?.145:.125),h=.25-Math.abs(zz)*.16;
    p.put('blob',xx,h,zz,.129,.045,.145,(i+j)%2===0?ridge:'#4f8653').box(xx,h+.025,zz,.035,.013,.078,'#92ac70',0,j*.15);
  }
  for(let i=0;i<3;i++)p.put('blob',0,.29-Math.abs(i-1)*.02,.15-i*.15,.144,.04,.16,i===1?'#80aa67':'#63965e');
  const neck=bask?.22:.19;
  p.put('blob',0,.14,.31,.105,.105,neck,skin).put('blob',0,.16,.42,.15,.125,.20,skin).box(0,.133,.51,.10,.036,.07,'#95b37a');
  for(const j of [-1,1]){
    p.box(j*.063,.192,.45,.026,.025,.035,'#e2cd92').box(j*.071,.193,.461,.018,.018,.023,'#263123');
    const k=a.moving?Math.sin(phase+(j>0?0:Math.PI))*(wet?.65:.34):0;
    p.bend(j*.17,.09,.19,wet?-.18:.15,j*(.44+k),j*(wet?.12+.18*Math.cos(phase):.25))
      .put('blob',j*.13,-.015,.01,.30,.05,.13,skin).box(j*.23,-.02,.012,.08,.035,.08,dark,0,.2*j);
    p.flat().bend(j*.16,.065,-.22,wet?.18:-.13,j*(-.45+k*.65),j*(wet?-.12:.2)).put('blob',j*.10,0,-.015,.22,.045,.12,skin);
    p.flat();
  }
  p.put('blob',0,.08,-.36,.07,.065,.17,dark).flat();
  if(wet&&a.moving)wake(p,x,z,dir,surface,t,1);
}
export function drawCoastalWildlife(p,coast,alpha,dt,t,ground,surface=-.3){
  if(!coast)return;
  for(const a of coast.list)if(a.kind==='snake')drawSnake(p,a,coast,alpha,dt,t,ground,surface);else drawTurtle(p,a,coast,alpha,dt,t,ground,surface);
}
