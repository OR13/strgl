// Original STRGL Grok four-bar chip-hop / reggae motif, orchestrated into a 64-bar loop.
// All events use the game's existing WebAudio voices, no media downloads.
const motif = {"bass": ["0 - - - . 0 . . 0 - - . 1b . . .", "5 - - - . . 5 - - . . 4 . 5 . .", "6 - . . 6 . . . 6 - - . 5 . . .", "0 - - . 1b . . 0 - - . . 0 - . ."], "drums": ["K.H.S..HK.H.S..H", "K.H..S.K.H.S.H..", "K..HS.H.K.H.S..H", "K.H.S..HK.H..S.H"], "roots": [0, 5, 6, 0], "tune": ["0 . 3 2 . . 0 - - . . . 4 . 3 .", "5 . 7 6 . . 5 - - . . . 4 . 3 .", "4 . 3 2 . . 6 - - . . . 4 . 2 .", "0 . 3 2 . . 1b - - . . . 0 . 0 ."]};
const S=60/92/4, scale=[0,2,3,5,7,8,10];
export const BAR=16*S, BARS=64;
const hz=(base,d,a=0)=>{const o=Math.floor(d/7);return 440*2**((base+o*12+scale[d-o*7]+a-69)/12);};
const line=str=>{const out=[];let cur;str.split(' ').forEach((x,i)=>{if(x==='-'){if(cur)cur[1]++;}else if(x==='.')cur=null;else out.push(cur=[i,1,parseInt(x),x.endsWith('b')?-1:x.endsWith('#')?1:0]);});return out;};
export function bar(n){
  const m=n%4, j=n%8, sec=(n>>3)%4, pass=(n>>5)%2, out=[];
  const onset=i=>i*S+(i%2===1?S*.125:0); // gentle sixteenth swing; downbeats remain anchored
  const put=(i,voice,f,v,len,duty)=>out.push([onset(i),voice,f,v,len,duty]);
  const root=motif.roots[m],low=d=>d>4?d-7:d;
  for(const [i,len,d,a] of line(motif.bass[m])){
    put(i,'tri',hz(40,low(d),a),1.02,Math.min(len*S*.94,BAR-onset(i)-.03));
    // Small speakers still hear an octave harmonic, only during the answer section.
    if(sec===2&&i===0)put(i,'tri',hz(52,low(d),a),.24,len*S*.81);
  }
  // Boom-bap drums from the Grok score, with the skank stabs falling on the off-beat.
  [...motif.drums[(m+pass)%4]].forEach((c,i)=>{
    if(c==='K')put(i,'kick',0,1.04,0);
    if(c==='S')put(i,'snare',0,1.0,0);
    if(c==='H')put(i,'hat',0,i%4===0?.65:.9,0);
  });
  if(j===7){put(13,'tom',82,.68,0);put(15,'tom',110,.64,0);}
  // Short bright triads from the E minor chords C, D and E minor, with tiny echoes.
  // Each skank is three staggered pulse plucks, separate from the bass and lead.
  const chord=[0,2,4].map(v=>v+low(root));
  for(const i of [2,6,10,14]){
    if(sec===1 && (i===6||i===14&&j<4))continue;
    for(const [q,d] of chord.entries()){
      const v=q===0?.58:.42;
      put(i,'chime',hz(64,d+(sec===3&&q===2?7:0)),v,S*(j>=4?.72:.58),pass?0:1);
    }
  }
  // A call-and-response in the upper pulse; leave room for the groove.
  for(const [i,len,d,a] of line(motif.tune[m])){
    if(sec===1&&j<4&&i>4)continue;
    if(sec===2&&j>=4&&i<4)continue;
    let dd=d+(sec===2?7:sec===3&&pass?-7:0), ac=a;
    if(j===7&&i===12){dd=6;ac=1;}
    put(i,'lead',hz(64,dd,ac),sec===3?.78:1,len*S*.86,[[0,1],[1,1],[2,1],[1,2]][(sec+pass)%4]);
    if(j>=4&&i===8)put(i,'lead',hz(52,d,a),.28,len*S*.77,[0,0]);
  }
  return out.sort((a,b)=>a[0]-b[0]);
}
