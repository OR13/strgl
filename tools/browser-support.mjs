import { createStaticServer } from './serve.mjs';

export const devices = { desktop: { viewport: { width: 1440, height: 900 } }, android: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' } };
export function selectDevices() {
  const selectedDevices = process.env.STRGL_ONLY === undefined
    ? Object.keys(devices) : [process.env.STRGL_ONLY];
  for (const device of selectedDevices) {
    if (!Object.hasOwn(devices, device)) throw new Error('STRGL_ONLY must be desktop or android');
  }

  return selectedDevices;
}

export async function startServer(port) {
  if (!/^\d+$/.test(port) || +port < 0 || +port > 65535) throw new Error('invalid port');
  const server = createStaticServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(+port, '127.0.0.1', resolve);
  });
  return server;
}

// The research overview lives in the Main Menu's Guide (src/guide.js). A health orb is a shortcut to it: the menu opens
// (the battle pauses) with that town's Research scroll on top. `tab` picks another scroll by pressing its real tab.
export async function openOverview(page, press, side, tab = 'research') {
  await press('#orb' + side);
  await page.waitForSelector(`#guide.open[data-side="${side}"]`);
  if (tab !== 'research') { await press('#gd-tab-' + tab); await page.waitForSelector(`#guide.open[data-tab="${tab}"]`); }
}
// Back to the battle the way a player goes: Back closes the Guide onto the paused menu, Resume restarts the battle.
export async function closeOverview(page, press) {
  await press('#gd-back');
  await page.waitForFunction(() => document.querySelector('#guide').hidden && document.querySelector('#title').classList.contains('open') && __strgl.paused);
  await press('#resume');
  await page.waitForFunction(() => !__strgl.paused && !document.querySelector('#title').classList.contains('open'));
}

export async function verifyKeepRadial(page, side) {
  await page.waitForFunction(s => __strgl.radial.building?.type === 'keep' &&
    __strgl.radial.building.s === s && !__strgl.paused, side, { timeout: 3000 });
  // Let the camera and ring settle before the fixture targets a wedge.
  await page.waitForTimeout(300);
}

export function launchFixtureBrowser(chromium) {
  const angle = process.env.STRGL_ANGLE || process.env.STRGL_GPU || 'swiftshader';
  const args = ['--use-angle=' + angle, '--ignore-gpu-blocklist',
    angle === 'swiftshader' ? '--enable-unsafe-swiftshader' : '--enable-gpu'];
  return chromium.launch({ channel: process.env.STRGL_CHROME_CHANNEL || 'chrome', args });
}
