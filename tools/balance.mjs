// AI vs AI matches across CPU cores: node tools/balance.mjs [games] [goodRate] [evilRate]
// BAN=m1,m2 removes techs from both sides, to see what drives a skew.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { Sim } from '../src/sim.js';

if (!isMainThread) {
  const { from, to, step, rates, ban } = workerData, out = [];
  for (let seed = from; seed <= to; seed += step) {
    const g = new Sim({ seed, rates }); let peak = 0;
    const open = g.sides.map(S => S.plan[0][0]);
    for (const S of g.sides) S.plan = S.plan.filter(t => !ban.includes(t));
    while (g.winner < 0 && g.time < 1800) { g.step(); g.events.length = 0; peak = Math.max(peak, g.units.length); }
    out.push({ w: g.winner, t: g.time, peak, open });
  }
  parentPort.postMessage(out);
} else {
  const N = +process.argv[2] || 200, rates = [+process.argv[3] || 1, +process.argv[4] || 1], ban = (process.env.BAN || '').split(',');
  const step = Math.max(1, Math.min(8, os.availableParallelism() - 2));
  const res = (await Promise.all(Array.from({ length: step }, (_, k) => new Promise((ok, no) =>
    new Worker(new URL(import.meta.url), { workerData: { from: k + 1, to: N, step, rates, ban } }).on('message', ok).on('error', no))))).flat();
  const t = res.map(r => r.t / 60).sort((a, b) => a - b), n = w => res.filter(r => r.w === w).length, open = {};
  for (const r of res) if (r.w >= 0) r.open.forEach((o, s) => { (open['GE'[s] + o] ||= [0, 0])[s === r.w ? 0 : 1]++; });
  console.log(`good ${n(0)} evil ${n(1)} draw ${n(-1)} | minutes ${[0, .5, .999].map(q => t[t.length * q | 0].toFixed(1)).join('/')} | peak ${Math.max(...res.map(r => r.peak))} | openings ${Object.entries(open).sort().map(([k, v]) => k + ' ' + v.join('-')).join(', ')}`);
}
