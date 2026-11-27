// Smoke test live play ARUNIKA (bukan bagian entry): buka index.html tanpa
// ?shot, tekan tombol, ganti misi 1->5, maju 5 detik, laporkan state/errors.
import puppeteer from '/home/hatch/workspace/makefun/cook-render/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const POLICY = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const policySha = createHash('sha256').update(readFileSync(POLICY)).digest('hex');
const GAME = process.argv[2] || '/home/hatch/workspace/makefun/b73-r3-work/game';
const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome', headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--window-size=1280,720',
    `--hatch-webgl-allowed-domains-file=${POLICY}`, `--hatch-webgl-allowed-domains-sha256=${policySha}`],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errors = [];
page.on('pageerror', e => errors.push('PAGEERROR ' + String(e).slice(0, 200)));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.goto(`file://${GAME}/index.html`, { waitUntil: 'load', timeout: 30000 });
await new Promise(r => setTimeout(r, 2000));
const boot = await page.evaluate(() => window.Arunika ? { mission: window.Arunika.missionId, spd: Math.round(window.Arunika.state.speed) } : null);
console.log('boot', JSON.stringify(boot));
// Mulai + terbang 5 detik dengan throttle & pitch
await page.keyboard.press('Enter');
await page.keyboard.down('KeyW');
await new Promise(r => setTimeout(r, 3000));
await page.keyboard.up('KeyW');
await page.keyboard.down('ArrowUp');
await new Promise(r => setTimeout(r, 1200));
await page.keyboard.up('ArrowUp');
const fly = await page.evaluate(() => ({ spd: Math.round(window.Arunika.state.speed), alt: Math.round(window.Arunika.state.y), hdg: Math.round(window.Arunika.state.heading), fuel: Math.round(window.Arunika.state.fuel) }));
console.log('fly', JSON.stringify(fly));
// Ganti misi 2..5 + kokpit + drop
for (const m of [2, 3, 4, 5]) {
  await page.evaluate(id => window.Arunika.setMission(id), m);
  await new Promise(r => setTimeout(r, 800));
  const s = await page.evaluate(() => ({ m: window.Arunika.missionId, spd: Math.round(window.Arunika.state.speed), phase: window.Arunika.mission.phase }));
  console.log('mission', JSON.stringify(s));
}
await page.keyboard.press('KeyC');
await new Promise(r => setTimeout(r, 800));
const ck = await page.evaluate(() => ({ view: document.getElementById('hud-bl').style.display }));
console.log('cockpit hud-bl display (expect none):', JSON.stringify(ck));
await page.keyboard.press('KeyC');
console.log('errors', errors.length ? errors : 'NONE');
await browser.close();
