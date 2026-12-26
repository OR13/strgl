// Original Grok-designed techno/chiptune motifs for STRGL, arranged for the same
// console pulse, stepped triangle and noise voices used by the faction score.
// Good: D major, 132 BPM; Evil: E minor with flattened second and raised seventh, 140 BPM.
// Both are independent 64-bar tracks, not replacements for the faction defaults.
const SCORE = [
  {
    "bass": [
      ". . 0 . . . 0 . . . 4 . . . 0 .",
      ". . 4 . . . 4 . . . 1 . . . 4 .",
      ". . 5 . . . 5 . . . 2 . . . 5 .",
      ". . 3 . . . 3 . . . 0 . . . 4 ."
    ],
    "drums": [
      "K.H.K.SHK.H.K.SH",
      "K.HHK.S.KH.HK.SH",
      "KH.HKHS.K.H.KHS.",
      "K.H.K.SHKHH.K.SH"
    ],
    "roots": [
      0,
      4,
      5,
      3
    ],
    "tune": [
      "0 . 2 . 4 . 5 . 4 . 2 . 0 . 2 .",
      "4 . 5 . 7 . 5 . 4 . 2 . 4 . 1 .",
      "5 . 7 . 6 . 5 . 4 . 5 . 2 . 4 .",
      "3 . 4 . 5 . 4 . 2 . 1 . 0 - - ."
    ]
  },
  {
    "bass": [
      "0 . 0 0 . 0 - . 0 0 . 1b 0 - 0 .",
      "5 . 5 5 . 5 - . 6# . 5 5 . 5 0 .",
      "3 . 3 . 3 3 . 0 . 3 3 . 1b . 3 -",
      "6 . 6 6 . 1b 0 . 6 . 6# . 6 0 . 5"
    ],
    "drums": [
      "K.H.K.S.K.H.KHS.",
      "K.H.KHS.K.H.K.S.",
      "KH.SK.H.K.HSK.H.",
      "K.HSK.S.KHH.K.S."
    ],
    "roots": [
      0,
      5,
      3,
      6
    ],
    "tune": [
      "0 - - - . 3 - . . 0 - - . 1b - .",
      ". 6# - . 5 - . . 1b . 0 - - - . .",
      "0 - . 3 . . 0 - . 6# - . 5 . 4 -",
      ". . 1b - - . 0 . . 6# . 7 - - . ."
    ]
  }
];
const SCALE=[[0,2,4,5,7,9,11],[0,2,3,5,7,8,10]];
const S=[60/132/4,60/140/4];
export const BAR=S.map(s=>16*s), BARS=[64,64];
const hz=(th,base,d,a=0)=>{const o=Math.floor(d/7);return 440*2**((base+o*12+SCALE[th][d-o*7]+a-69)/12);};
function line(str){
  const out=[];let cur=null;
  str.split(' ').forEach((x,i)=>{if(x==='-'){if(cur)cur[1]++;}else if(x==='.')cur=null;else out.push(cur=[i,1,parseInt(x),x.endsWith('b')?-1:x.endsWith('#')?1:0]);});
  return out;
}
// Eight phrases: introduction, first hook, lower answer, build, breakdown,
// return, octave variation, and final refrain. Phrase variations retain the
// authored melody and root progression rather than randomly changing pitches.
const PLAN=[
  {shift:0,duty:[0,1],arp:[0,2,4,7],lead:.72,bass:.85},
  {shift:0,duty:[1,1],arp:[0,4,7,4],lead:1,bass:1},
  {shift:-7,duty:[2,1],arp:[0,2,4,2],lead:.86,bass:1},
  {shift:0,duty:[1,2],arp:[0,4,7,9],lead:1,bass:1},
  {shift:0,duty:[0,0],arp:[0,2,4,7],lead:.62,bass:.80},
  {shift:0,duty:[1,2],arp:[0,4,7,4],lead:1,bass:1.04},
  {shift:7,duty:[0,1],arp:[0,2,4,9],lead:.78,bass:.95},
  {shift:0,duty:[2,1],arp:[0,4,7,2],lead:1,bass:1.04},
];
export function bar(th,n){
  n=((n%64)+64)%64;
  const sc=SCORE[th],s=S[th],m=n%4,j=n%8,sec=n>>3,p=PLAN[sec],out=[],root=sc.roots[m];
  const put=(i,voice,f,v,d=0,duty)=>out.push([i*s,voice,f,v,d,duty]);
  const bassRoot=d=>d>4?d-7:d;
  // Grok's off-beat Good bass and syncopated Evil bass keep the kick distinct.
  for(const [i,len,d,a] of line(sc.bass[m])){
    if(sec===4&&j<4&&i%4!==2&&i!==0)continue;
    put(i,'tri',hz(th,th?40:38,bassRoot(d),a),.95*p.bass,len*s*.87);
    if((sec===3||sec===7)&&i===j%4*2)put(i,'tri',hz(th,th?40:38,bassRoot(d)+7,a),.23,len*s*.77);
  }
  // Four-to-the-floor pulse, authored syncopated hats and fills, noise snare on two/four.
  for(const i of [0,4,8,12])if(!(sec===4&&j<4&&i%8!==0))put(i,'kick',0,th?1.08:.94,0);
  const drums=sc.drums[(m+(sec===5||sec===7?1:0))%4];
  [...drums].forEach((c,i)=>{
    if(c==='H'&&!(sec===0&&j<4&&i%4===1))put(i,'hat',0,(i%4===2?.86:.52)*(sec===4?.58:1));
    if(c==='S'&&i!==4&&i!==12&&sec!==4)put(i,'snare',0,.44);
  });
  for(const i of [4,12])if(!(sec===4&&j<4&&i===4))put(i,'snare',0,th?.88:.73);
  if(j===7||j===3&&sec===3){put(13,'tom',th?72:105,.64);put(15,'tom',th?96:148,.56);}
  // Short gated pulse arpeggios make a classic 8-bit dance texture.
  const arpRate=(sec===3||sec===5||sec===7)&&j>=4?2:4;
  for(let i=2,q=0;i<16;i+=arpRate,q++){
    if(sec===4&&i>6||sec===0&&j<4&&i%8===6)continue;
    let degree=bassRoot(root)+p.arp[q%4]+(j>=4&&q%2?7:0);
    put(i,'chime',hz(th,th?52:50,degree),th?.47:.65,s*(arpRate===2?1.2:1.65),(sec+j)%2);
  }
  for(const [i,len,d,a] of line(sc.tune[m])){
    if(sec===0&&j<2&&i>6||sec===4&&j<4&&i%8!==0)continue;
    let shift=p.shift;
    if(sec===6&&j>=4)shift=0;
    if(sec===2&&j>=4&&i>=8)shift=0;
    const vol=p.lead*(j%4===0?.94:1);
    put(i,'lead',hz(th,th?64:62,d+shift,a),vol,len*s*.83,p.duty);
    if((sec===5||sec===7)&&j>=4&&i===8)put(i,'lead',hz(th,th?52:50,d,a),.24,len*s*.78,[0,0]);
  }
  // A quiet answering octave on alternating phrase endings distinguishes the
  // second statement of each four-bar cell and returns cleanly to bar zero.
  if(j>=4&&sec!==4)put(15,'chime',hz(th,th?64:62,bassRoot(root)+(sec%3===0?7:4)),.25,s*.6,(sec+j)%2);
  return out.sort((a,b)=>a[0]-b[0]);
}
