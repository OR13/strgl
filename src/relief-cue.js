// Enhance the directional signal from the existing
// physical ground normals, not a painted height contour. Flat or protected
// ground is identically unchanged. World-space geometry is already x/y/z.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function reliefCueGrain(x,z){const t=Math.sin(Math.floor(x*9)*17.17+Math.floor(z*9)*61.73)*43758.5453;return t-Math.floor(t);}
export function reliefCueFactor(nx,ny,nz,lift,sx,sz,day=1,grain=.88){
  const l=Math.hypot(nx,ny,nz)||1,grade=Math.hypot(nx,nz)/Math.max(.001,ny),s=Math.hypot(sx,sz)||1;
  const mask=smooth(.025,.16,lift)*smooth(.023,.105,grade);
  const facing=(nx*sx+nz*sz)/(l*s);
  const bias=clamp(facing*1.55,-.13,.13)*mask*(.66+.34*day)*(.08+.92*smooth(.60,.86,grain));
  return [1+bias,1+bias,1+bias];
}
export const RELIEF_VERT_DECL='attribute float aReliefLift; varying float vReliefLift; varying vec3 vReliefNormal;\n';
export const RELIEF_VERT_MAIN='vReliefLift=aReliefLift; vReliefNormal=normal;\n';
export const RELIEF_FRAG_DECL='varying float vReliefLift; varying vec3 vReliefNormal; uniform vec2 uReliefSun; uniform float uReliefDay;\n';
export const RELIEF_FRAG_MAIN=`
  // Sparse neutral tonal dither follows the actual interpolated mesh normal.
  // No tint from height alone; a flat-topped ridge or flat street remains native.
  {
    vec3 reliefN=normalize(vReliefNormal);
    float grade=length(reliefN.xz)/max(.001,reliefN.y);
    float mask=smoothstep(.025,.16,vReliefLift)*smoothstep(.023,.105,grade);
    float facing=dot(reliefN.xz,uReliefSun);
    // Match the existing pixel terrain texture scale, not a screen-locked
    // stripe. Avoid hue shifts that cross the postprocess stone palette.
    float grain=fract(sin(dot(floor(vWear.xz*9.),vec2(17.17,61.73)))*43758.5453);
    float bias=clamp(facing*1.55,-.13,.13)*mask*(.66+.34*uReliefDay)*(.08+.92*smoothstep(.60,.86,grain));
    diffuseColor.rgb*=1.+bias;
  }
`;
