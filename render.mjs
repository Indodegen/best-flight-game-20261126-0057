// Render ARUNIKA staged shots in real Chromium (WebGL/SwiftShader).
// Serves game/ over HTTP, opens ?shot=N&seed=1 at 1280x720, waits for the
// rAF loop to settle, screenshots JPEG. NOT part of the entry.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import puppeteer from '/home/hatch/workspace/makefun/cook-render/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
import { createHash } from 'node:crypto';
const POLICY = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const policyBuf = readFileSync(POLICY);
const policySha = createHash('sha256').update(policyBuf).digest('hex');

const GAME = resolve(process.argv[2] || '/home/hatch/workspace/makefun/b73-r3-work/game');
const OUT = resolve(process.argv[3] || '/home/hatch/workspace/makefun/b73-r3-work/screenshots');
const ONLY = process.argv[4] || '';
const WAIT = Number(process.argv[5] || 2500);
const QUALITY = Number(process.argv[6] || 80);
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = join(GAME, p);
  if (!existsSync(f) || !f.startsWith(GAME)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await puppeteer.launch({
  executablePath: '/opt/meta-chromium/chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-gpu-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--window-size=1280,720',
    `--hatch-webgl-allowed-domains-file=${POLICY}`, `--hatch-webgl-allowed-domains-sha256=${policySha}`],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', e => console.log('PAGEERROR', String(e).slice(0, 300)));
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)); });

const shots = [['1', '1-cincin-chase.jpg'], ['2', '2-kokpit-runway.jpg'], ['3', '3-badai-drop.jpg'], ['4', '4-carrier-debrief.jpg']];
mkdirSync(OUT, { recursive: true });
for (const [name, file] of shots) {
  if (ONLY && ONLY !== name) continue;
  await page.goto(`file://${GAME}/index.html?shot=${name}&seed=1`, { waitUntil: 'load', timeout: 30000 });
  await new Promise(r => setTimeout(r, WAIT));
  const state = await page.evaluate(() => window.Arunika ? {
    spd: Math.round(window.Arunika.state.speed), alt: Math.round(window.Arunika.state.y * 3.28),
    hdg: Math.round(window.Arunika.state.heading), score: window.Arunika.mission.score,
    phase: window.Arunika.mission.phase } : null);
  const buf = await page.screenshot({ type: 'jpeg', quality: QUALITY });
  writeFileSync(join(OUT, file), buf);
  console.log(name, JSON.stringify(state), 'bytes=' + buf.length);
}
await browser.close();
server.close();
