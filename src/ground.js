// Single pure analytic ground profile. No mesh, DOM, time, simulation mutations, or rendering dependencies.
// The exposed height contract deliberately retains existing world support exactly. Decks/actors add their
// existing explicit offsets; changing those requires a separate validated anchoring pass.
import { ISLE, alpineWaterLevel, shoreDist } from './map.js';
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function riverbedY(distance) { return -0.9 * (1 - smooth(-0.7, 0.35, distance)); }

// The height of the ground anywhere, on the map or past it: the river and its backwaters carved down, the raised duel
// floor, the mountains, and the sea floor falling away past the shore. T: the map's terrain (map.terrain).
export function groundY(T, x, z) {
  const d = shoreDist(x, z), carve = riverbedY(d), sea = -T.seaDepth(x, z);
  const arena = 0.14 * smooth(0, 0.5, ISLE.len + 0.25 - Math.hypot(x - ISLE.x, z - ISLE.y));
  const tarnLift = alpineWaterLevel(z)*(1-smooth(2.5,12,d));
  const mountain=T.mountain(x,z);
  return Math.min(carve, sea) + mountain + (T.erosionRelief?.(x,z,mountain)||0) + arena + tarnLift;
}
