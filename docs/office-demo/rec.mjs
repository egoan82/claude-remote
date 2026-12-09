// Graba la oficina con datos ficticios (story.js) en headless Chrome. Uso: node rec.mjs [ancho] [alto] [segundos] [tema]
// Requiere el servidor en 127.0.0.1:$PORT (7690 por omisión) y google-chrome. Deja frames/ y frames.json;
// luego: uv run --with pillow python enc.py 10 ../screenshots/office-flow.gif 0.72
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const HERE = path.dirname(new URL(import.meta.url).pathname); process.chdir(HERE);
const PORT = process.env.PORT || 7690;
const [W, H, SECS, theme] = [Number(process.argv[2] || 1000), Number(process.argv[3] || 640), Number(process.argv[4] || 30), process.argv[5] || 'dark'];
fs.rmSync('frames', { recursive: true, force: true }); fs.mkdirSync('frames');
const chrome = spawn('google-chrome', ['--headless=new', '--remote-debugging-port=9341', `--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'office-rec-'))}`, `--window-size=${W},${H}`, '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms)); await sleep(1500);
const tabs = await (await fetch('http://127.0.0.1:9341/json')).json();
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; const frames = [];
const cmd = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  if (d.method === 'Page.screencastFrame') { const f = `frames/${String(frames.length).padStart(4, '0')}.jpg`; fs.writeFileSync(f, Buffer.from(d.params.data, 'base64')); frames.push({ f, t: d.params.metadata.timestamp }); cmd('Page.screencastFrameAck', { sessionId: d.params.sessionId }); }
  if (d.method === 'Fetch.requestPaused') { const u = d.params.request.url;
    const body = u.includes('/api/sessions') ? '[]' : '{}';
    cmd('Fetch.fulfillRequest', { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(body).toString('base64') }); }
};
await cmd('Page.enable');
await cmd('Fetch.enable', { patterns: [{ urlPattern: '*/api/sessions*' }, { urlPattern: '*/api/office' }] });
await cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('theme','${theme}');localStorage.setItem('officeTheme','app')}catch{}\n` + fs.readFileSync('story.js', 'utf8') });
await cmd('Page.navigate', { url: `http://127.0.0.1:${PORT}/?oficina` });
// Se graba desde que la oficina está abierta y dibujada (sin el cuadro de la lista vacía del principio).
for (let i = 0; i < 100; i++) {
  const r = await cmd('Runtime.evaluate', { expression: "Boolean(document.querySelector('#office')?.open && document.querySelector('#office-svg .room'))", returnByValue: true });
  if (r.result?.result?.value) break;
  await sleep(100);
}
await sleep(700);   // que termine la animación de apertura
await cmd('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
await sleep(SECS * 1000);
await cmd('Page.stopScreencast');
fs.writeFileSync('frames.json', JSON.stringify(frames));
console.log('frames', frames.length, 'span', (frames.at(-1).t - frames[0].t).toFixed(1));
ws.close(); chrome.kill();
