// Render-only contour field. No maps, resources, saves or navigation
// mutate. A broad low-frequency world contour is smoothly masked by actual
// protected geography. Shader paths travel on the same physical mesh.
import {W,H,OPEN,TREE,TOWN,CAMPS,idx,inside,shoreDist,distToLane,courtCells,rng} from './map.js';
import {BUILDINGS,HOMES,WALL} from './data.js';
import {baseGroundY as groundY} from './ground.js';
const MAX_HEIGHT=1.06;
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export function meadowRelief(map){
  const {terrain:T,layout:L}=map,block=new Uint8Array(W*H);
  const reserve=(x,z,w=1,h=1,pad=0)=>{
    for(let j=Math.floor(z-pad);j<Math.ceil(z+h+pad);j++)for(let i=Math.floor(x-pad);i<Math.ceil(x+w+pad);i++)
      if(inside(i,j))block[idx(i,j)]=1;
  };
  const cells=(cs,pad=1)=>{for(const i of cs||[])reserve(i%W,i/W|0,1,1,pad);};
  for(let z=0;z<H;z++)for(let x=0;x<W;x++){
    const i=idx(x,z),cx=x+.5,cz=z+.5;
    if((map.cells[i]!==OPEN&&map.cells[i]!==TREE)||map.bridge[i]||map.ruin[i]||map.island[i]||
      x<3||x>=W-3||z<19||z>=H-3||
      shoreDist(cx,cz)<4.3||T.beach(cx,cz)||T.shoreY(cx)-cz<5.2||
      T.mountain(cx,cz)>.025||T.flank(cx,cz)>.04||T.rockCapeStrength(cx,cz)>.03)block[i]=1;
  }
  // Do not blend into existing steep relief or its near sub-cell edges.
  // Measure physical analytic base, not only mountain height at cell centre.
  for(let z=19;z<H-3;z++)for(let x=3;x<W-3;x++){
    const i=idx(x,z);if(block[i])continue;
    const y0=groundY(T,x,z),y1=groundY(T,x+1,z),y2=groundY(T,x,z+1),y3=groundY(T,x+1,z+1);
    if(Math.max(Math.hypot(y1-y0,y2-y0),Math.hypot(y3-y2,y3-y1))>.035)reserve(x,z,1,1,1);
  }
  for(const type of ['mine','gemMine','stoneMine'])for(const [x,z] of L[type])reserve(x-5,z-5,12,9,1);
  for(const plots of L.plots)for(const [type,ps] of Object.entries(plots)){
    const b=BUILDINGS[type];if(!b)continue;
    for(const [x,z] of ps){
      // Every potential hall-adjacent cottage footprint and its doorstep
      // within the legal town boundary stays flat, including rural halls
      // that can become a genuine civic frontage. Paths themselves follow
      // the same mesh, but never require a raised building sill.
      reserve(x,z,b.w,b.h,2);
      if(!['tower','farm','wall'].includes(type)){
        const reach=HOMES.near+Math.max(HOMES.w,HOMES.h)+1;
        for(let j=Math.floor(z-reach);j<Math.ceil(z+b.h+reach);j++)for(let i=Math.floor(x-reach);i<Math.ceil(x+b.w+reach);i++)
          if(inside(i,j)&&(i<TOWN.edge+1||i>=W-TOWN.edge-1))block[idx(i,j)]=1;
      }
    }
  }
  for(const c of CAMPS){reserve(c.x-3,c.y-3,6,6);if(!c.southern)reserve(c.x-1.5,Math.min(c.y,H/2)-1,3,Math.abs(c.y-H/2)+2);}
  for(const C of L.court)cells([...courtCells(C)],2);
  for(const a of [L.streets,L.evilGraph?.floorCells,L.evilGraph?.reserved,L.mineTracks?.flat(),L.mineAprons?.flat(),
    L.campTrails?.flatMap(t=>t.cells),L.farmPastures?.flat(2),L.farmCrops?.flat(2)])cells(a,2);
  for(const h of L.harbor||[])for(const a of [h.track,h.boardwalk,...Object.values(h.piers||{}),...Object.values(h.channels||{})])cells(a,2);
  for(const stalls of L.gateStalls||[])for(const stall of stalls)cells([stall.cell,stall.front],2);
  // Other ground dressing is already analytic-ground anchored. Protect every
  // large boulder and scrub cluster nevertheless to preserve silhouette.
  for(const b of [...(L.boulders||[]),...(L.slopeGroves||[]),...(L.shoreRocks||[])])reserve(b.x-.6,(b.z??b.y)-.6,1.2,1.2,.3);
  // Future home/wall placement stays within town limits. Existing
  // protected hall margins and street tree already reserve cottage approaches;
  // conservatively keep the remaining forward wall-perimeter zone planar.
  for(let side=0;side<2;side++){
    const [kx,kz]=L.plots[side].keep[0],cx=kx+1.5,cz=kz+1.5;
    for(let z=Math.max(0,Math.floor(cz-21));z<Math.min(H,Math.ceil(cz+21));z++){
      const left=side?W-TOWN.edge-WALL.forward-1:Math.floor(cx-2.5),right=side?Math.ceil(cx+2.5):TOWN.edge+WALL.forward+1;
      for(let x=left;x<right;x++)reserve(x,z);
    }
  }
  const nx=W*2+1,nz=H*2+1,size=nx*nz,dist=new Float32Array(size).fill(30),offsets=new Float32Array(size);
  // Vertex mask starts zero wherever a protected cell touches the vertex,
  // giving a half-cell safe border and no partial height at a pad's edge.
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const x=i*.5,z=j*.5,xx=x|0,zz=z|0;
    for(let dy=-1;dy<=0;dy++)for(let dx=-1;dx<=0;dx++){
      const a=xx+dx,b=zz+dy;if(!inside(a,b)||block[idx(a,b)])dist[j*nx+i]=0;
    }
  }
  const diag=Math.SQRT1_2;
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i;let d=dist[k];if(i)d=Math.min(d,dist[k-1]+.5);
    if(j){d=Math.min(d,dist[k-nx]+.5);if(i)d=Math.min(d,dist[k-nx-1]+diag);if(i<nx-1)d=Math.min(d,dist[k-nx+1]+diag);}dist[k]=d;
  }
  for(let j=nz-1;j>=0;j--)for(let i=nx-1;i>=0;i--){
    const k=j*nx+i;let d=dist[k];if(i<nx-1)d=Math.min(d,dist[k+1]+.5);
    if(j<nz-1){d=Math.min(d,dist[k+nx]+.5);if(i)d=Math.min(d,dist[k+nx-1]+diag);if(i<nx-1)d=Math.min(d,dist[k+nx+1]+diag);}dist[k]=d;
  }
  const r=rng(map.seed+838109),p=[r()*6.28,r()*6.28,r()*6.28];
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const x=i*.5,z=j*.5,k=j*nx+i;
    // Broad interwoven ridges, not a regular lattice or per-cell noise.
    const ridge=.74+.17*Math.sin(x*.105+z*.046+p[0])+.075*Math.sin(z*.16-x*.044+p[1])+.015*Math.sin(x*.071+z*.11+p[2]);
    // A smooth, grade-limited rise is useful even in a narrow open
    // valley corridor. Unlike the former long ease-in, the countryside
    // starts rolling gently soon after its protected border.
    const d=Math.max(0,dist[k]-.65),rise=.14*(d-.55+.55*Math.exp(-d/.55));
    offsets[k]=MAX_HEIGHT*ridge*Math.tanh(rise/MAX_HEIGHT);
  }
  // Generated contours are deterministic and surface-only; the exact
  // triangulated grade is verified separately in the fixture.
  // Match Three PlaneGeometry’s actual triangular interpolation, not bilinear.
  // Ground plane vertices are ordered west→east, north→south after rotateX.
  // Triangles (a,b,d) and (b,c,d) share b--d, i.e. SW to NE.
  function at(x,z){
    if(x<0||z<0||x>=W||z>=H)return 0;
    const u=x*2,v=z*2,i=u|0,j=v|0,a=u-i,b=v-j,k=j*nx+i;
    const tl=offsets[k],tr=offsets[k+1],bl=offsets[k+nx],br=offsets[k+nx+1];
    return a+b<=1?tl+(tr-tl)*a+(bl-tl)*b:br+(bl-br)*(1-a)+(tr-br)*(1-b);
  }
  // Suppress the old independent noise in broad contour interiors and
  // gradually restore it well before reaching a protected pad.
  function detailAt(x,z){
    if(x<0||z<0||x>=W||z>=H)return 1;
    const u=x*2,v=z*2,i=u|0,j=v|0,a=u-i,b=v-j,k=j*nx+i;
    const tl=dist[k],tr=dist[k+1],bl=dist[k+nx],br=dist[k+nx+1];
    const d=a+b<=1?tl+(tr-tl)*a+(bl-tl)*b:br+(bl-br)*(1-a)+(tr-br)*(1-b);
    return 1-smooth(.0,.85,d);
  }
  // Actual triangle support includes the existing microgeometry at its
  // feathered margin. In the true raised interior, actor roots and the
  // ground mesh are identical. At vanishing contours blend the historically
  // ignored micro-jitter to zero; protected geometry and actors stay legacy.
  const surface=new Float32Array(size),n=(x,z)=>Math.sin(x*1.3+Math.sin(z*.9)*2)+Math.sin(z*1.7+Math.cos(x*.7)*2);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const k=j*nx+i,x=i*.5,z=j*.5;
    // Only cache raised vertices and their adjacent triangles.
    let needed=false;for(let dz=-1;dz<=1&&!needed;dz++)for(let dx=-1;dx<=1;dx++)
      if(i+dx>=0&&i+dx<nx&&j+dz>=0&&j+dz<nz&&offsets[(j+dz)*nx+i+dx]>0){needed=true;break;}
    if(needed)surface[k]=groundY(T,x,z)+offsets[k]+(shoreDist(x,z)>1.5&&!T.beach(x,z)&&distToLane(x,z)>3?n(x,z)*.035*detailAt(x,z):0);
  }
  function supportAt(x,z){
    const lift=at(x,z);if(lift<=0)return 0;
    const u=x*2,v=z*2,i=u|0,j=v|0,a=u-i,b=v-j,k=j*nx+i;
    const tl=surface[k],tr=surface[k+1],bl=surface[k+nx],br=surface[k+nx+1];
    const y=a+b<=1?tl+(tr-tl)*a+(bl-tl)*b:br+(bl-br)*(1-a)+(tr-br)*(1-b);
    return Math.max(0,y*smooth(0,.025,lift));
  }
  return {at,detailAt,supportAt,block,offsets,nx,nz,dist,surface};
}
