// Compare the maintenance changes with the feature-freeze starting revision in one browser.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { launchFixtureBrowser, startServer } from './browser-support.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const baseline = execFileSync('git', ['show', 'b628d60:src/view.js'], { encoding: 'utf8' });
const server = await startServer('0');
let browser;
try {
  browser = await launchFixtureBrowser(chromium);
  const page = await browser.newPage();
  await page.route('**/src/baseline-view.js', route => route.fulfill({ contentType: 'text/javascript', body: baseline }));
  await page.route('**/fixture.html', route => route.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto(`http://127.0.0.1:${server.address().port}/fixture.html`);
  await page.evaluate(async () => {
    const { View } = await import('/src/view.js'), { View: Baseline } = await import('/src/baseline-view.js');
    const { Sim } = await import('/src/sim.js'), { OPEN, W } = await import('/src/map.js');
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const sameBytes = (a, b, label) => {
      const bytes = array => new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      const left = bytes(a), right = bytes(b);
      check(left.length === right.length && left.every((v, i) => v === right[i]), label);
    };
    const view = new View(document.createElement('canvas')), old = new Baseline(document.createElement('canvas'));
    for (const v of [view, old]) { v.resize(320, 240); v.load(new Sim({ seed: 5 })); }
    const compareGround = () => {
      const pixels = v => {
        const cv = v.ground.material.map.image;
        return cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      };
      sameBytes(pixels(view), pixels(old), 'ground texture');
      const geometry = view.ground.geometry, reference = old.ground.geometry;
      sameBytes(geometry.index.array, reference.index.array, 'ground indices');
      for (const key of Object.keys(reference.attributes)) {
        sameBytes(geometry.attributes[key].array, reference.attributes[key].array, key);
      }
      for (const v of [old, view]) {
        v.sim.wear[0] = 0.5;
        v.sim.paved[1] = 1;
        v.sim.wearRev++;
        v.render(0, 0);
      }
      sameBytes(view.wearPx, old.wearPx, 'wear texture');
    };
    compareGround();
    const compareFixed = () => {
      check(JSON.stringify([...view.tops]) === JSON.stringify([...old.tops]), 'tree tops');
      for (const [name, { m }] of Object.entries(old.fixed)) {
        const actual = view.fixed[name].m;
        check(actual.count === m.count, name + ' count');
        for (const key of ['instanceMatrix', 'instanceColor']) {
          const end = m.count * m[key].itemSize;
          sameBytes(actual[key].array.subarray(0, end), m[key].array.subarray(0, end), name + ' ' + key);
        }
      }
    };
    let plants = 0, draws = 0;
    const plant = view.plant.bind(view), draw = view.pix.render.bind(view.pix);
    view.plant = () => { plants++; plant(); };
    view.pix.render = (...args) => { compareFixed(); draws++; draw(...args); };
    const cells = [...view.tops.keys()].slice(0, 4);
    const fell = cell => {
      for (const v of [view, old]) {
        v.sim.map.cells[cell] = OPEN;
        v.onEvent({ type: 'timber', cell, x: cell % W + 0.5, y: Math.floor(cell / W) + 0.5 });
      }
    };
    for (const cell of cells.slice(0, 3)) fell(cell);
    check(view.bits.length === 36 && view.bits.every((p, i) => {
      const cell = cells[Math.floor(i / 12)];
      return p.x === cell % W + 0.5 && p.z === Math.floor(cell / W) + 0.5;
    }), 'ordered bursts');
    check(plants === 0, 'eager rebuild');
    view.render(0, 0); view.render(0, 0);
    check(plants === 1 && draws === 2, 'one rebuild across both draws');
    fell(cells[3]);
    for (const v of [view, old]) v.load(new Sim({ seed: 17 }));
    view.render(0, 0);
    check(plants === 2 && draws === 3, 'reload consumed pending rebuild');
    compareGround();
  });
  console.log('Render fixture passed.');
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
