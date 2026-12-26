import { RESOURCES, LABELS } from './data.js';

// Include stone in the local UI preview until the economy data lands.
export const costResources = [...new Set([...RESOURCES, 'stone'])];
export const displayResources = ['grain', ...costResources.filter(key => key !== 'grain')];
export const resourceLabels = { stone: 'Stone', ...LABELS };

// 12x12 pixel icons. Six-wide rows are mirrored.
const A = {
  sword: ['.........www', '........wsw.', '.......wsw..', '......wsw...', '.....wsw....', 'y...wsw.....', 'yy.wsw......', '.yysw.......', '..yy........', '.nnyy.......', 'nn..yy......', 'n...........'],
  axe: ['..ss....ss..', '.swssnnsswg.', 'swwssnnsswsg', 'swwssnnssssg', 'swssgnngsssg', '.ssg.nn.gsg.', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....yy.....'],
  armor: ['ss...s', 'swssss', 'swwsyy', 'swwbby', 'gswbby', '.gsbby', '..gbby', '..gsyy', '..gssy', '..gsss', '..yyyy', '..ggss'],
  horse: ['...w..w.....', '...ww.ww....', '...wwwwww...', '..nwwwkwww..', '..nwwwwwwww.', '.nnwwwwwwwww', '.nnwwww.wwkw', '.nnwwww..ww.', '.nwwwwww....', '.bbbbbbbb...', '.yyyyyyyy...', '.bbbbbbbb...'],
  boar: ['............', '..kk....kk..', '..knnnnnnk..', '.knnnnnnnnk.', '.nnrknnkrnn.', '.nnnnnnnnnn.', 'w.nnmmmmnn.w', 'ww.mkmmkm.ww', '.wwmmmmmmww.', '..w.mmmm.w..', '....kkkk....', '............'],
  arrow: ['.......wwwww', '........wwww', '.......nwwww', '......nn.www', '.....nn...ww', '....nn......', '...nn.......', 'b.nn........', 'bbn.........', '.bbb........', '..bbb.......', '............'],
  pike: ['..........ww', '.........www', '........www.', '.......nww..', '..bbb.nn....', '..bbbnn.....', '...bnn......', '...nn.......', '..nn........', '.nn.........', 'nn..........', 'n...........'],
  drill: ['w.........w.', 'ww.......ww.', '.ww.....ww..', '..ww...ww...', '...ww.ww....', '....www.....', '....www.....', '...ww.ww....', 'y.ww...ww.y.', '.yy.....yy..', '.nyy...yyn..', 'n.........n.'],
  rage: ['.....r......', '....rr..r...', '.r..rrr.r...', '.rr.rorrr.r.', '..rrooorrrr.', '.rrooyoorr..', '.roooyyoorr.', 'rrooyyyyoor.', 'rrooywwyoor.', '.rrooywyorr.', '..rrooyorr..', '...rrrrrr...'],
  horde: ['....ll', '....ll', 'll..bb', 'll.bbb', 'bb.bbb', 'bbbbbb', 'bbbdbb', 'bb.dbb', 'dd..bb', 'dd..dd', 'dd..dd', '....dd'],
  tools: ['...sssss....', '.ssswwwsss..', 'ssw..n..wss.', 'sw...nn...ss', 's....nn....s', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....yy.....'],
  tower: ['s.ss.s', 'ssssss', '.gssss', '.gyyss', '..gsss', '..gssk', '..gssk', '..gsss', '..gsss', '..gskk', '.ggskk', 'ggggkk'],
  wall: ['sssgssssgsss', 'swsgswwsgsws', 'gggggggggggg', 'sgssssgssssg', 'sgswwsgswwsg', 'gggggggggggg', 'sssgssssgsss', 'swsgswwsgsws', 'gggggggggggg', 'sgssssgssssg', 'sgswwsgswwsg', 'gggggggggggg'],
  heal: ['......', '...yyy', '...yww', '...yww', '.yyyww', '.ywwww', '.ywwww', '.yyyww', '...yww', '...yww', '...yyy', '......'],
  flame: ['.....r......', '....rr......', '....rrr.....', '...rrorr....', '..rroorr.r..', '.rrooooorr..', '.rooyyoorr..', 'rrooyyyoorr.', 'rooyywyyoor.', 'rooywwwyoor.', '.rooywyyor..', '..rroooor...'],
  ray: ['.....y', '.y...y', '..y...', '....yy', '...yww', 'yy.yww', 'yy.yww', '...yww', '....yy', '..y...', '.y...y', '.....y'],
  wild: ['..r......r..', '..rr..r.rr..', '.ror.rr.ror.', '.rorroorroor', 'rroorooroyor', 'royooyooyyor', 'royyoyyoyyor', 'rywyoywyywyr', 'oywwyywwywyo', '.oyywwywyyo.', 'nnnkkkkkknnn', '.kkkkkkkkkk.'],
  dawn: ['......', '.....y', '..y..y', '...y..', '.....o', 'y..ooy', '.y.oyy', '..oyyw', '..oyww', 'nnnnnn', '.dddbb', '...ddd'],
  skull: ['...www', '..wwww', '.wwwww', '.wwwww', '.wkkww', '.wrkww', '.wwwwk', '..wwww', '..wkwk', '...wkw', '.r....', 'rorroo'],
  wings: ['.....y', 'w...y.', 'ww...l', 'www..l', 'wwwwyy', '.wwwyy', '.gwwww', '..gwww', '...www', '....ww', '....ww', '.....w'],
  fiend: ['k.....', 'kk....', '.kk.rr', '.kkrrr', '..rrrr', '..ryrr', '..ryyr', '..rrrr', '...rkk', '...rwk', '....rr', '.....r'],
  grace: ['....yy', '...y..', '....yy', '......', '.....w', '.y..ww', '...www', '..wwww', '...www', '.y..ww', '.....w', '......'],
  stag: ['n..n..', 'n.nn..', 'nnn...', '.nn...', '..nnn.', '...nww', '...wkw', '...www', '....ww', '....ww', '....wk', '.....w'],
  meteor: ['..........ry', '.......r.ryo', '......r.ryor', '....r.ryoor.', '....rryoor..', '..nnnroor.r.', '.nkkgnor.r..', 'nkggggn.....', 'nkgkggn.....', 'nkggkgn.....', '.nkkkn......', '..nnn.......'],
};
const MUSIC_ICONS = {
  lute: ['.........nn.', '........nk..', '.......nn...', '......nn....', '.....nn.....', '..yyyn......', '.yooyy......', 'yoookoy.....', 'yoookoy.....', 'yooooy......', '.yyyy.......', '............'],
  drum: ['n.....', '.n....', '..n...', '...n..', '.wwwww', 'wwwwww', 'rrrrrr', 'ryryry', 'rrrrrr', 'ryryry', 'rrrrrr', '.kkkkk'],
};
Object.assign(A, MUSIC_ICONS);
const TOWN_ICONS = {
  apple: ['......', '.....n', '....n.', '...rrg', '..rrrr', '.rrwrr', '.rwrrr', '.rrrrr', '.rrrrr', '..rrrr', '...rr.', '......'],
  shroom: ['......', '...mmm', '.mmmmm', 'mmwmmm', 'mmmmwm', 'kkkkkk', '...ww.', '...ww.', '...ww.', '..www.', '.gggg.', '......'],
  scales: ['.....y', '.....y', 'yyyyyy', 'y....y', 'y....y', 'yy...y', 'oo...y', '.....y', '.....y', '....yy', '...nnn', '..nnnn'],
  log: ['............', '............', '..nnnnnnnn..', '.nyyyyyyyyn.', 'nyynnnnnnyyn', 'nynyyyyyynyn', 'nynyyyyyynyn', 'nyynnnnnnyyn', '.nyyyyyyyyn.', '..nnnnnnnn..', '............', '............'],
  coin: ['......', '...yyy', '..yooo', '.yoyyy', '.yoyoo', '.yoyoy', '.yoyoy', '.yoyoo', '.yoyyy', '..yooo', '...yyy', '......'],
  gem: ['......', '...www', '..wbbb', '.wbbbw', 'wbbbbb', 'bbbbbb', '.bbbbb', '..bbbb', '...bbb', '....bb', '.....b', '......'],
  bench: ['............', '..........n.', '.........n..', '..ss....n...', '.swws..n....', '.swws.n.....', '..ss.n......', '....n.......', 'nnnnnnnnnnnn', 'yyyyyyyyyyyy', '.n........n.', '.n........n.'],
  bolt: ['..........rr', '.........rok', '........kkk.', '.......kk...', '......kk....', '.....kk.....', '....kk......', '...kk.......', '..kk........', '.gg.........', 'gg..........', 'g...........'],
  bread: ['......', '......', '......', '....oo', '..ooyy', '.oyyny', '.oynyy', 'oyyyyy', 'onnnnn', '.nnnnn', '......', '......'],
};
Object.assign(A, TOWN_ICONS);
const FISH_ICONS = { // the fisherman's house (Good) and eel shack (Evil), and their nets
  fish: ['............', '............', '......gg....', '....ssssss..', 'g..sswwwwss.', 'gg.swwwwkws.', 'gggswwwwwwss', 'gg.sswwwwss.', 'g...ssssss..', '......gg....', '............', '............'],
  eel: ['............', '..........kk', '........kkrk', '.......kgkk.', '......kgk...', '.....kgk....', '....kgk.....', '..kkgk......', '.kggk.......', 'kgk.........', 'kk..........', '............'],
  net: ['nnnnnnnnnnnn', '.n..n..n..n.', 'n.nn.nn.nn.n', '.n..n..n..n.', 'n.nn.nn.nn.n', '.n..n..n..n.', 'n.nn.nn.nn.n', '.n..n..n..n.', 'n.nn.nn.nn.n', '.n..n..n..n.', '..r......r..', '..r......r..'],
};
Object.assign(A, FISH_ICONS);
const UPGRADE_ICONS = { // local upgrades (UPGRADES in data.js)
  sapling: ['............','.......vv...','......vvve..','.....vvvv...','....eevv....','..vv.n......','.vvvn.......','..evvn......','.....nn.....','.....nn.....','..nnnnnnnn..','............'],
  edge: ['......', '.....b', '....bb', '...bb.', '..bb..', '.bb...', '.....y', '....yy', '...yy.', '..yy..', '.yy...', '......'], // rank chevrons: an endless attack upgrade
  sheaf: ['..y.y.', '.yoyoy', '..yoyo', '...yoy', '....yo', '....nn', '....yo', '...yoy', '..yo.y', '.yo..y', 'y...o.', '......'],
  mug: ['............', '..wwwwww....', '.wwwwwwww...', '.nyyyyyyn...', '.nyyyyyynnn.', '.nyoyyyyn.n.', '.nyoyyyyn.n.', '.nyoyyyyn.n.', '.nyyyyyynnn.', '.nyyyyyyn...', '.nnnnnnnn...', '............'],
  hammer: ['............', '..ggssssss..', '.gsswwwssss.', '.gssssssss..', '..gg.nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....nn.....', '.....yy.....', '............'],
};
Object.assign(A, UPGRADE_ICONS);
Object.assign(A,{
  pier:['............','............','nnnnnnnnnnnn','nynynynynynn','nnnnnnnnnnnn','..n.....n...','bbn..bb.n.bb','..n.....n...','bbbbbbbbbbbb','..bb..bb..bb','............','............'],
  sail:['.....n......','....wn......','...wwn......','..wwwn......','.wwwwn......','wwwwwn......','.....n......','nnnnnnnnnnnn','.nyyyyyyynn.','..nnnnnnnn..','bb..bb..bb..','..bb..bb..bb'],
  oars:['.....nn.....','....wwn.....','...wwwn.....','..wwwwn.....','.....n......','yynnnnnnnyy.','.nnyyyyynn..','..nnnnnnn...','n..n..n..n..','.n..n..n..n.','bb.bb.bb.bb.','............'],
  anchor:['.....ss.....','....swss....','.....ss.....','.....ss.....','..ssssssss..','.....ss.....','s....ss....s','ss...ss...ss','.ss..ss..ss.','..ssssssss..','....ssss....','............']
});
const MAP = {
  n1:'pier',n2:'sail',n3:'anchor',n4:'oars','ship:fishing':'sail','ship:shipping':'anchor','ship:galley':'oars','up:dock':'net','up:shipyard':'hammer','up:navy':'anchor',
  elvenArchers: 'arrow', goblinArchers: 'arrow', blizzardShards: 'gem', healingLight: 'heal', meteorStrike: 'meteor', raiseDead: 'skull',
  'up:melee': 'edge', 'up:pike': 'edge', 'up:ranged': 'edge', 'up:heavy': 'edge', 'up:caster': 'edge', 'up:wizard': 'edge',
  'up:keep': 'tower', 'up:tower': 'arrow', 'up:farm': 'sheaf', 'up:mill': 'tools', 'up:forge': 'hammer', 'up:armory': 'armor', 'up:guild': 'ray', 'up:tavern': 'mug',
  'up:lodge': 'stag', 'up:forestry':['sapling','shroom'], t8:['sapling','shroom'], 'up:musichall': ['lute', 'drum'], 'up:bakery': 'bread', 'up:orchard': ['apple', 'shroom'], 'up:market': 'scales', 'up:fishery': 'net', t7: ['fish', 'eel'], m4: ['lute', 'drum'], a1: ['sword', 'axe'], a2: 'armor', a3: ['horse', 'boar'], h1: 'arrow', h2: 'pike', h3: 'horde', t1: 'tools', t2: 'tower', t3: 'wall', m1: 'heal', m2: 'flame', m3: 'ray', c1: 'drill', c2: ['grace', 'meteor'], l1: 'stag', t4: 'bread', t5: ['apple', 'shroom'], t6: 'scales', h4: ['bench', 'bolt'], 'trade:wood': 'log', 'trade:gold': 'coin', 'trade:food': 'bread', 'trade:gems': 'gem', 'trade:timber': 'sheaf', 'hero:champion': ['wings', 'fiend'], 'hero:ranger': 'arrow', 'hero:archmage': 'meteor' };
const PAL = { k: '#17141f', w: '#f6f4ea', s: '#b4b8c6', g: '#6b6a7a', y: '#fcc84a', o: '#f58a3c', r: '#bd3427', n: '#7a4e2c', m: '#c98074', v:'#82b85b', e:'#496b37' };
export function icon(id, side) {
  const n = MAP[id] || (String(id).startsWith('up:') ? 'edge' : null), rows = A[Array.isArray(n) ? n[side] : n] || A.edge, c = document.createElement('canvas'); c.width = c.height = 12;
  const g = c.getContext('2d'), pal = { ...PAL, b: side ? '#d3301f' : '#2f6fe0', d: side ? '#7c1717' : '#1b3f92', l: side ? '#7f9c4a' : '#e8b588' };
  rows.forEach((r, y) => { if (r.length === 6) r += [...r].reverse().join(''); [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }); });
  return c;
}
