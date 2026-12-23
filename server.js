// claude-remote: lista las sesiones de Claude Code que corren en tmux y las expone
// como terminal web (PWA). Escucha solo en localhost; `tailscale serve` lo publica
// con HTTPS dentro de tu tailnet.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import pty from 'node-pty';
import { execFile, execFileSync } from 'node:child_process';
import * as tmux from './lib/tmux.js';
import * as push from './lib/push.js';
import * as transcript from './lib/transcript.js';
import * as snippets from './lib/snippets.js';
import * as favorites from './lib/favorites.js';
import * as office from './lib/office.js';
import * as skills from './lib/skills.js';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
// Versión que muestra la app: la de package.json y, si es un clon de git, el commit corriendo.
const VERSION = (() => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  let commit = '';
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* sin git */ }
  return { version: v, commit };
})();
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 7690);
const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);
// Quién puede entrar por la tailnet: usuarios de Tailscale y/o IPs 100.x de dispositivos.
// Si ambas listas están vacías se rechaza todo acceso por la tailnet, salvo ALLOW_ANY_TAILNET=1.
const ALLOWED_LOGINS = list(process.env.ALLOWED_LOGINS);
const ALLOWED_IPS = list(process.env.ALLOWED_IPS);
const ALLOW_ANY_TAILNET = process.env.ALLOW_ANY_TAILNET === '1';
// Aviso al terminar cada respuesta: apagado por defecto (es demasiado frecuente). NOTIFY_ON_STOP=1 lo activa.
const NOTIFY_ON_STOP = process.env.NOTIFY_ON_STOP === '1';
// Comandos (o alias de tu shell) con los que se puede abrir una sesión nueva; el primero es el de por defecto.
const CLAUDE_CMDS = (process.env.CLAUDE_CMDS || 'claude').split(',').map((s) => s.trim()).filter((s) => /^[\w.-]+$/.test(s));
const PROJECT_ROOTS = (process.env.PROJECT_ROOTS || ['~/projects', '~/code', '~/src'].join(':'))
  .split(':').filter(Boolean).map((p) => p.replace(/^~/, os.homedir()));

// ---------- seguridad ----------
// Solo aceptamos Host/Origin locales o de la tailnet (*.ts.net). Esto bloquea que una
// página cualquiera abierta en el navegador de la laptop use el servidor (CSRF / DNS rebinding).
const okHost = (h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h || '') || /\.ts\.net(:\d+)?$/.test(h || '');

// Lo que llega por `tailscale serve` trae x-forwarded-for con la IP real del dispositivo (serve la
// reemplaza siempre, no se puede falsificar) y tailscale-user-login (vacío en dispositivos con tag).
// Sin esos encabezados, la petición viene de la propia laptop.
const viaTailnet = (req) => Boolean(req.headers['x-forwarded-for'] || req.headers['tailscale-user-login']);
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();

function allowed(req) {
  if (!okHost(req.headers.host)) return false;
  const origin = req.headers.origin;
  if (origin) { try { if (!okHost(new URL(origin).host)) return false; } catch { return false; } }
  if (viaTailnet(req)) {
    const login = req.headers['tailscale-user-login'] || '';
    const ip = clientIp(req);
    if (!ALLOWED_LOGINS.length && !ALLOWED_IPS.length && !ALLOW_ANY_TAILNET) return deny(req, 'sin ALLOWED_LOGINS/ALLOWED_IPS configurados');
    if (ALLOWED_LOGINS.length && !ALLOWED_LOGINS.includes(login)) return deny(req, `usuario «${login || 'sin usuario'}»`);
    if (ALLOWED_IPS.length && !ALLOWED_IPS.includes(ip)) return deny(req, `dispositivo ${ip || 'desconocido'}`);
  }
  return true;
}

function deny(req, why) {
  console.warn(`acceso rechazado (${why}): ${req.method} ${req.url.split('?')[0]}`);
  return false;
}

const isLocalCall = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  && !req.headers.origin && !viaTailnet(req);

// ---------- utilidades HTTP ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
};
const STATIC = {
  '/vendor/xterm.js': 'node_modules/@xterm/xterm/lib/xterm.js',
  '/vendor/xterm.css': 'node_modules/@xterm/xterm/css/xterm.css',
  '/vendor/addon-fit.js': 'node_modules/@xterm/addon-fit/lib/addon-fit.js',
  '/vendor/highlight.js': 'node_modules/@highlightjs/cdn-assets/highlight.min.js',
  '/vendor/hl-dockerfile.js': 'node_modules/@highlightjs/cdn-assets/languages/dockerfile.min.js',
  '/vendor/hl-nginx.js': 'node_modules/@highlightjs/cdn-assets/languages/nginx.min.js',
  '/vendor/hl-powershell.js': 'node_modules/@highlightjs/cdn-assets/languages/powershell.min.js',
};

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function serveFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, { error: 'no encontrado' });
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(buf);
  });
}

function readJson(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    if (!/application\/json/.test(req.headers['content-type'] || '')) return reject(Object.assign(new Error('se espera JSON'), { status: 415 }));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error('muy grande'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { reject(Object.assign(new Error('JSON inválido'), { status: 400 })); } });
    req.on('error', reject);
  });
}

function listProjects() {
  const seen = new Set(); const out = [];
  for (const root of PROJECT_ROOTS) {
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const full = path.join(root, e.name);
      if (!e.isDirectory() || e.name.startsWith('.') || seen.has(full)) continue;
      if (!fs.existsSync(path.join(full, '.git'))) continue;
      seen.add(full); out.push({ name: e.name, dir: full });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// Explorador de carpetas del formulario «Nueva sesión»: subcarpetas visibles de una ruta (por defecto ~).
function listDirs(dir) {
  const real = fs.realpathSync(String(dir || '~').replace(/^~/, os.homedir()));
  const dirs = fs.readdirSync(real, { withFileTypes: true })
    .filter((e) => !e.name.startsWith('.') && (e.isDirectory() || (e.isSymbolicLink() && isDir(path.join(real, e.name)))))
    .map((e) => e.name).sort((a, b) => a.localeCompare(b)).slice(0, 500);
  return { path: real, parent: real === '/' ? null : path.dirname(real), dirs };
}
const isDir = (f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };

// Imágenes, PDF, Word y Excel subidos desde el celular: se guardan en /tmp y Claude los lee por su ruta.
const UPLOAD_DIR = path.join(os.tmpdir(), 'claude-remote-uploads');
const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const DOC_TYPES = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-excel': 'xls',
};
const isUpload = (f) => typeof f === 'string' && path.dirname(f) === UPLOAD_DIR && /^[\w.-]+$/.test(path.basename(f));

// Los documentos conservan su nombre (cabecera x-file-name), reducido a ASCII sin espacios: así Claude sabe qué son y la ruta no se corta.
function uploadName(raw) {
  let s = String(raw || '');
  try { s = decodeURIComponent(s); } catch { /* sin codificar */ }
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\.(pdf|docx|xlsx?)$/i, '').replace(/[^\w.-]+/g, '_').replace(/^[_.-]+|[_.-]+$/g, '').slice(0, 80) || 'documento';
}

// Claude no abre Word ni Excel: markitdown (opcional, `uv tool install 'markitdown[docx,xlsx,xls]'`) los pasa a Markdown
// al lado del original. Si falta o falla se manda solo el original.
const toMarkdown = (file) => new Promise((resolve) => {
  const md = `${file}.md`;
  execFile('markitdown', [file, '-o', md], { timeout: 60000 }, (err) => {
    let ok = false;
    try { ok = !err && fs.statSync(md).size > 0; } catch { /* no lo creó */ }
    if (ok) return resolve(md);
    console.warn(`markitdown: ${err?.code === 'ENOENT' ? 'no está instalado' : `no convirtió ${path.extname(file)}`}`);
    fs.rm(md, { force: true }, () => resolve(null));
  });
});

async function upload(req) {
  const file = await saveUpload(req);
  return { path: file, ...(/\.(docx|xlsx?)$/.test(file) ? { md: await toMarkdown(file) } : {}) };
}

function saveUpload(req) {
  const type = (req.headers['content-type'] || '').split(';')[0];
  const doc = DOC_TYPES[type];
  const ext = doc || IMAGE_EXT[type];
  const limit = (doc ? 32 : 20) * 1024 * 1024;
  if (!ext) return Promise.reject(Object.assign(new Error('formato no soportado (png, jpg, gif, webp, pdf, docx, xlsx, xls)'), { status: 415 }));
  fs.mkdirSync(UPLOAD_DIR, { recursive: true, mode: 0o700 });
  // Borra las de más de un día.
  for (const f of fs.readdirSync(UPLOAD_DIR)) {
    const full = path.join(UPLOAD_DIR, f);
    try { if (Date.now() - fs.statSync(full).mtimeMs > 86400e3) fs.unlinkSync(full); } catch { /* ya no está */ }
  }
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(Object.assign(new Error(`archivo muy grande (máximo ${limit / 1024 / 1024} MB)`), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!size) return reject(Object.assign(new Error('archivo vacío'), { status: 400 }));
      const file = path.join(UPLOAD_DIR, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${doc ? `-${uploadName(req.headers['x-file-name'])}` : ''}.${ext}`);
      fs.writeFile(file, Buffer.concat(chunks), { mode: 0o600 }, (err) => (err ? reject(err) : resolve(file)));
    });
    req.on('error', reject);
  });
}

// Imágenes que aparecen en la terminal (capturas que Claude deja en /tmp, etc.). Solo imágenes:
// se resuelven los enlaces simbólicos antes de mirar la extensión, así «x.png -> ~/.ssh/id_rsa» no pasa.
const IMAGE_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };

function serveImage(res, raw) {
  const p = String(raw || '').replace(/^~(?=\/)/, os.homedir());
  if (!path.isAbsolute(p)) return send(res, 400, { error: 'ruta inválida' });
  let file, st;
  try { file = fs.realpathSync(p); st = fs.statSync(file); } catch { return send(res, 404, { error: 'no encontrado' }); }
  const type = IMAGE_MIME[path.extname(file).toLowerCase()];
  if (!type || !st.isFile()) return send(res, 415, { error: 'solo imágenes (png, jpg, gif, webp)' });
  if (st.size > 50 * 1024 * 1024) return send(res, 413, { error: 'imagen muy grande' });
  res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  fs.createReadStream(file).pipe(res);
}

// Archivos que Claude te mandó con SendUserFile (PDF, etc.). Solo los que figuran en la transcripción
// de ese panel, o los que subiste tú: no sirve cualquier ruta de la laptop. Los PDF se abren en el navegador; el resto se descarga.
const FILE_MIME = { '.pdf': 'application/pdf', ...IMAGE_MIME };

function serveSentFile(res, list, raw) {
  const sent = isUpload(raw) || (list || []).some((m) => m.role === 'files' && !m.seen && m.files.includes(raw));
  if (!sent) return send(res, 404, { error: 'archivo no enviado en esta sesión' });
  const p = String(raw).replace(/^~(?=\/)/, os.homedir());
  if (!path.isAbsolute(p)) return send(res, 400, { error: 'ruta inválida' });
  let file, st;
  try { file = fs.realpathSync(p); st = fs.statSync(file); } catch { return send(res, 404, { error: 'ya no existe' }); }
  if (!st.isFile()) return send(res, 404, { error: 'no es un archivo' });
  if (st.size > 100 * 1024 * 1024) return send(res, 413, { error: 'archivo muy grande' });
  const type = FILE_MIME[path.extname(file).toLowerCase()];
  const name = path.basename(p).replace(/["\\\r\n]/g, '_');
  res.writeHead(200, {
    'content-type': type || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-disposition': `${type ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
  });
  fs.createReadStream(file).pipe(res);
}

// Documentos markdown para leerlos en el visor del chat: solo .md que aparecen en la transcripción de ese panel
// (mandados con SendUserFile o nombrados en cualquier mensaje o comando). Claude suele nombrarlos solo por el
// nombre o relativos a otra carpeta, así que se buscan en orden:
//   1. relativa a la carpeta de la sesión;
//   2. relativa a las carpetas que aparecen en la conversación (las más recientes primero);
//   3. por nombre dentro de la carpeta de la sesión y de su carpeta de memoria.
// Si hay varios con ese nombre, se devuelven para elegir (`pick` debe ser uno de ellos).
const DOC_EXT = /\.(md|markdown)$/i;
const ABS_RE = /(?<![\w.-])~?\/[\w.@\/-]+/g;
const home = (x) => x.replace(/^~(?=\/)/, os.homedir());
const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };

function findByName(roots, raw) {
  const name = path.basename(raw), suffix = `/${raw.replace(/^\.\//, '')}`;
  return Promise.all(roots.map((root) => new Promise((resolve) => {
    execFile('find', [root, '-maxdepth', '10', '-type', 'd', '(', '-name', 'node_modules', '-o', '-name', '.git', '-o', '-name', '.svn', '-o', '-name', 'vendor', ')', '-prune', '-o', '-type', 'f', '-name', name, '-print'],
      { timeout: 4000, maxBuffer: 1024 * 1024 }, (_, out) => resolve(String(out || '').split('\n').filter((f) => f.endsWith(suffix))));
  }))).then((lists) => [...new Set(lists.flat())]);
}

async function docCandidates(list, raw, cwd, memDir) {
  const p = home(raw);
  if (path.isAbsolute(p)) return isFile(p) ? [p] : [];
  const texts = list.map((m) => JSON.stringify(m)).reverse();
  const dirs = [cwd];
  for (const t of texts) for (const tok of t.match(ABS_RE) || []) {
    const d = home(tok.replace(/\/+$/, ''));
    if (dirs.length < 300 && !dirs.includes(d)) dirs.push(d);
  }
  for (const d of dirs.filter(Boolean)) {
    const f = path.resolve(d, p);
    if (isDir(d) && isFile(f)) return [f];
  }
  return findByName([cwd, memDir].filter((d) => d && isDir(d)), raw);
}

async function serveDoc(res, list, raw, cwd, memDir, pick) {
  raw = String(raw || ''); list = list || [];
  if (!DOC_EXT.test(raw)) return send(res, 415, { error: 'solo markdown (.md)' });
  const named = list.some((m) => (m.role === 'files' ? !m.seen && m.files.includes(raw) : JSON.stringify(m).includes(raw)));
  if (!named) return send(res, 404, { error: 'ese documento no aparece en esta sesión' });
  const found = await docCandidates(list, raw, cwd, memDir);
  if (!found.length) return send(res, 404, { error: 'no se encontró el archivo' });
  if (found.length > 1 && !pick) return send(res, 300, { choices: found.slice(0, 30) });
  const chosen = pick ? found.find((f) => f === pick) : found[0];
  if (!chosen) return send(res, 404, { error: 'opción inválida' });
  let file, st;
  try { file = fs.realpathSync(chosen); st = fs.statSync(file); } catch { return send(res, 404, { error: 'ya no existe' }); }
  if (!st.isFile() || !DOC_EXT.test(file)) return send(res, 404, { error: 'no es un documento' });
  if (st.size > 2 * 1024 * 1024) return send(res, 413, { error: 'documento muy grande' });
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'content-length': st.size, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-doc-path': encodeURIComponent(chosen) });
  fs.createReadStream(file).pipe(res);
}

// Textos de aviso de Claude Code (vienen en inglés) traducidos para el push.
function translate(msg) {
  if (!msg) return 'Claude necesita tu atención';
  const perm = msg.match(/needs your permission to use (.+)$/i);
  if (perm) return `Claude necesita permiso para usar ${perm[1]}`;
  if (/needs your (attention|approval)/i.test(msg)) return 'Claude necesita tu atención';
  if (/waiting for your input/i.test(msg)) return 'Claude espera tu respuesta';
  return msg;
}

// Stream de eventos: «data: change» cada vez que Claude escribe en la transcripción del panel (con un respiro
// de 120 ms para juntar varias líneas). Si la transcripción cambia de archivo (/clear, otra conversación, Claude
// se reabrió) se vuelve a vigilar la nueva. Comentarios «: ping» mantienen viva la conexión a través de tailscale serve.
async function watchTranscript(req, res, pane) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
  res.write('retry: 2000\n\n');
  let file = null, watcher = null, timer = null, closed = false;
  const emit = () => { clearTimeout(timer); timer = setTimeout(() => { if (!closed) res.write('data: change\n\n'); }, 120); };
  const resolve = async () => {
    const pid = await tmux.claudePid(pane).catch(() => 0);
    const next = pid ? transcript.transcriptPath(pid) : null;
    if (closed || next === file) return;
    watcher?.close(); watcher = null; file = next;
    if (file) { try { watcher = fs.watch(file, emit); watcher.on('error', () => {}); } catch { file = null; } }
    emit();
  };
  await resolve();
  const check = setInterval(resolve, 3000);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { closed = true; clearInterval(check); clearInterval(ping); clearTimeout(timer); watcher?.close(); });
}

// Paneles abiertos ahora mismo desde la PWA (para no mandar push de lo que ya estás viendo).
const watching = new Map();

// ---------- vista «Oficina» ----------
// Una sola foto compartida: se recalcula cada OFFICE_TICK mientras alguien mira (y al pedirla), y el estado de
// pantalla de tmux (espera, trabaja…) se mezcla por pid cada 3 s, porque leer las pantallas cuesta más.
const OFFICE_TICK = 1500;
const officeWatchers = new Set();
let officePanes = new Map(), officePanesAt = 0, officeLast = '', officeTimer = null;

async function officeSnapshot() {
  if (Date.now() - officePanesAt > 3000) {
    officePanesAt = Date.now();
    const panes = await tmux.listClaudePanes().catch(() => []);
    officePanes = new Map(panes.filter((x) => x.pid).map((x) => [x.pid, { ...x, ask: x.state === 'idle' ? transcript.pendingAsk(x.pid) : '' }]));
  }
  return office.snapshot(officePanes);
}

async function officeTick() {
  const snap = await officeSnapshot();
  const { at, ...rest } = snap;
  const sig = JSON.stringify(rest);
  if (sig === officeLast) return;
  officeLast = sig;
  const data = `data: ${JSON.stringify(snap)}\n\n`;
  for (const res of officeWatchers) res.write(data);
}

async function watchOffice(req, res) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no', connection: 'keep-alive' });
  res.write('retry: 2000\n\n');
  res.write(`data: ${JSON.stringify(await officeSnapshot())}\n\n`);
  officeWatchers.add(res);
  officeTimer ||= setInterval(() => officeTick().catch(() => {}), OFFICE_TICK);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    officeWatchers.delete(res);
    if (!officeWatchers.size) { clearInterval(officeTimer); officeTimer = null; officeLast = ''; }
  });
}

// ---------- rutas ----------
async function route(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;

  // Hooks de Claude Code: solo desde la propia máquina, sin Origin (curl).
  if (p === '/api/hook' && req.method === 'POST') {
    if (!isLocalCall(req)) return send(res, 403, { error: 'solo local' });
    const ev = await readJson(req);
    const pane = String(req.headers['x-tmux-pane'] || '');
    let info = { project: path.basename(ev.cwd || '') || 'claude', session: '' };
    if (tmux.PANE_ID.test(pane)) info = await tmux.paneInfo(pane).catch(() => info);
    const event = ev.hook_event_name;
    // «Claude is waiting for your input» (idle_prompt) es el mismo caso que Stop: terminó y espera.
    const idle = event === 'Stop' || ev.notification_type === 'idle_prompt' || /waiting for your input/i.test(ev.message || '');
    // Al terminar: a todos con NOTIFY_ON_STOP=1, o solo a los dispositivos que activaron «Avisar al terminar».
    if (idle && !NOTIFY_ON_STOP && !push.wantsStop()) return send(res, 200, { ok: true, skipped: 'espera' });
    if (watching.get(pane) > 0) return send(res, 200, { ok: true, skipped: 'viendo' });
    if (event === 'Notification' || event === 'Stop') {
      // Nombre como en la lista: el título de la conversación (o la carpeta) y la sesión de tmux si es otra.
      const row = tmux.PANE_ID.test(pane) ? (await tmux.listClaudePanes().catch(() => [])).find((x) => x.pane === pane) : null;
      const name = (row?.pid && transcript.title(row.pid)) || info.project;
      const where = info.session && info.session !== name ? `${info.session} · ` : '';
      await push.notify({
        title: `${idle ? '✅' : '⏳'} ${name}`,
        body: where + (idle ? 'Terminó y espera tu siguiente mensaje' : translate(ev.message)),
        pane: tmux.PANE_ID.test(pane) ? pane : null,
        tag: pane || info.project,
      }, idle && !NOTIFY_ON_STOP ? (s) => s.stop : undefined);
    }
    return send(res, 200, { ok: true });
  }

  if (!allowed(req)) return send(res, 403, { error: 'prohibido' });

  if (p === '/api/sessions' && req.method === 'GET') {
    const panes = await tmux.listClaudePanes();
    // tone: color de la cuenta según su lugar en CLAUDE_CMDS, para que cada comando tenga uno distinto.
    const tone = (a) => { const i = CLAUDE_CMDS.findIndex((c) => c === (a === 'default' ? 'claude' : `claude-${a}`)); return i < 0 ? 3 : i % 4; };
    return send(res, 200, panes.map(({ pid, ...s }) => ({
      ...s, title: transcript.title(pid), tone: s.account ? tone(s.account) : null,
      // Libre: la primera oración de la última respuesta de Claude.
      summary: s.state === 'idle' ? transcript.lastReply(pid) || s.summary : s.summary,
      // Terminó su turno con una pregunta en texto (sin menú): sigue «idle», pero pide tu atención.
      ask: s.state === 'idle' ? transcript.pendingAsk(pid) || null : null,
    })));
  }

  if (p === '/api/sessions' && req.method === 'POST') {
    const { dir, name, cmd = CLAUDE_CMDS[0], terminal = false } = await readJson(req);
    if (!terminal && !CLAUDE_CMDS.includes(cmd)) return send(res, 400, { error: 'comando no permitido' });
    const real = fs.realpathSync(String(dir || '').replace(/^~/, os.homedir()));
    if (!fs.statSync(real).isDirectory()) return send(res, 400, { error: 'no es una carpeta' });
    if (name && !tmux.SESSION_NAME.test(name)) return send(res, 400, { error: 'nombre inválido' });
    const session = await tmux.newSession(real, name, terminal ? null : cmd);
    return send(res, 201, { session });
  }

  const del = p.match(/^\/api\/panes\/(%25\d+|%\d+)$/);
  if (del && req.method === 'DELETE') {
    await tmux.closePane(decodeURIComponent(del[1]));
    return send(res, 200, { ok: true });
  }

  // Responder el menú en pantalla (permiso, pregunta…) desde la lista o el chat.
  const choice = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/choice$/);
  if (choice && req.method === 'POST') {
    const { key, label } = await readJson(req);
    await tmux.sendChoice(decodeURIComponent(choice[1]), key, label);
    return send(res, 200, { ok: true });
  }

  const open = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/open$/);
  if (open && req.method === 'POST') {
    await tmux.openOnLaptop(decodeURIComponent(open[1]));
    return send(res, 200, { ok: true });
  }

  const relaunch = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/relaunch$/);
  if (relaunch && req.method === 'GET') return send(res, 200, await tmux.relaunchInfo(decodeURIComponent(relaunch[1])));

  // Avisos (SSE) cuando la transcripción del panel cambia: el chat recarga al instante en vez de esperar al sondeo.
  if (p === '/api/office' && req.method === 'GET') return send(res, 200, await officeSnapshot());
  if (p === '/api/office/watch' && req.method === 'GET') return watchOffice(req, res);

  const watch = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/watch$/);
  if (watch && req.method === 'GET') return watchTranscript(req, res, decodeURIComponent(watch[1]));

  const hist = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/history$/);
  if (hist && req.method === 'GET') {
    const pane = decodeURIComponent(hist[1]);
    // Claude Code usa la pantalla alterna: tmux no guarda scrollback, así que se lee su transcripción.
    const pid = await tmux.claudePid(pane).catch(() => 0);
    if (url.searchParams.get('format') === 'json') {
      const r = transcript.messages(pid, true);
      if (r) return send(res, 200, { messages: r.list, pending: r.pending });
      // Sesión recién abierta: aún no hay mensajes. Sin sesión (arrancando, confiar en la carpeta, shell) se ve la pantalla.
      if (transcript.hasSession(pid)) return send(res, 200, { messages: [], pending: null });
      return send(res, 200, { text: await tmux.history(pane), starting: Boolean(pid) });
    }
    const text = transcript.render(pid) ?? await tmux.history(pane);
    return send(res, 200, text, 'text/plain; charset=utf-8');
  }

  const sentFile = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/file$/);
  if (sentFile && req.method === 'GET') {
    const pid = await tmux.claudePid(decodeURIComponent(sentFile[1])).catch(() => 0);
    return serveSentFile(res, transcript.messages(pid), url.searchParams.get('path'));
  }

  const doc = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/doc$/);
  if (doc && req.method === 'GET') {
    const pane = decodeURIComponent(doc[1]);
    const pid = await tmux.claudePid(pane).catch(() => 0);
    const { cwd } = await tmux.paneInfo(pane).catch(() => ({}));
    const tp = transcript.transcriptPath(pid);
    const memDir = tp && path.join(path.dirname(tp), 'memory');
    return serveDoc(res, transcript.messages(pid), url.searchParams.get('path'), cwd, memDir, url.searchParams.get('pick'));
  }

  // Skills de la sesión (el /skills de la terminal es un menú que el chat no ve).
  const sk = p.match(/^\/api\/panes\/(%25\d+|%\d+)\/skills$/);
  if (sk && req.method === 'GET') {
    const pane = decodeURIComponent(sk[1]);
    const pid = await tmux.claudePid(pane).catch(() => 0);
    const { cwd } = await tmux.paneInfo(pane).catch(() => ({}));
    return send(res, 200, skills.list(transcript.configDir(pid), cwd));
  }

  if (p === '/api/upload' && req.method === 'POST') return send(res, 201, await upload(req));
  if (p === '/api/image' && req.method === 'GET') return serveImage(res, url.searchParams.get('path'));

  // Comandos guardados para insertar en el cuadro de texto.
  if (p === '/api/snippets' && req.method === 'GET') return send(res, 200, snippets.list());
  if (p === '/api/snippets' && req.method === 'POST') return send(res, 201, snippets.save(await readJson(req)));
  const snip = p.match(/^\/api\/snippets\/([\w-]{1,40})$/);
  if (snip && req.method === 'DELETE') { snippets.remove(snip[1]); return send(res, 200, { ok: true }); }

  // Carpetas favoritas del formulario «Nueva sesión».
  if (p === '/api/favorites' && req.method === 'GET') return send(res, 200, favorites.list());
  if (p === '/api/favorites' && req.method === 'POST') return send(res, 201, favorites.add((await readJson(req)).dir));
  if (p === '/api/favorites' && req.method === 'DELETE') return send(res, 200, favorites.remove(url.searchParams.get('dir')));

  if (p === '/api/projects') return send(res, 200, listProjects());
  if (p === '/api/dirs' && req.method === 'GET') return send(res, 200, listDirs(url.searchParams.get('path')));
  if (p === '/api/commands') return send(res, 200, CLAUDE_CMDS);
  if (p === '/api/version') return send(res, 200, VERSION);
  if (p === '/api/push/key') return send(res, 200, { key: push.publicKey });
  if (p === '/api/push/subscribe' && req.method === 'POST') { push.subscribe(await readJson(req)); return send(res, 201, { ok: true }); }
  if (p === '/api/push/prefs' && req.method === 'POST') {
    const { endpoint, stop } = await readJson(req);
    return send(res, 200, push.prefs(String(endpoint || ''), typeof stop === 'boolean' ? { stop } : null));
  }
  // Ajustes del servicio, solo lectura y sin secretos (los correos se acortan).
  if (p === '/api/config' && req.method === 'GET') {
    const home = os.homedir();
    const tilde = (d) => (d === home || d.startsWith(`${home}/`) ? `~${d.slice(home.length)}` : d);
    const mask = (login) => login.replace(/^([^@]{1,4})[^@]*(@.*)?$/, (_, a, b = '') => `${a}…${b}`);
    return send(res, 200, {
      CLAUDE_CMDS: CLAUDE_CMDS.join(', '),
      PROJECT_ROOTS: PROJECT_ROOTS.map(tilde).join(':'),
      ALLOWED_LOGINS: ALLOWED_LOGINS.map(mask).join(', ') || (ALLOW_ANY_TAILNET ? 'cualquiera de la tailnet' : '—'),
      LAPTOP_TERMINAL: process.env.LAPTOP_TERMINAL || 'gnome-terminal --',
      NOTIFY_ON_STOP: NOTIFY_ON_STOP ? '1' : '0',
    });
  }
  if (p === '/api/push/test' && req.method === 'POST') {
    const n = await push.notify({ title: '🔔 claude-remote', body: 'Las notificaciones funcionan', tag: 'test' });
    return send(res, 200, { sent: n });
  }

  if (STATIC[p]) return serveFile(res, path.join(ROOT, STATIC[p]));
  const file = path.join(ROOT, 'public', p === '/' ? 'index.html' : path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(path.join(ROOT, 'public'))) return send(res, 404, { error: 'no encontrado' });
  return serveFile(res, file);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    console.error(req.method, req.url, err.message);
    if (!res.headersSent) send(res, err.status || 500, { error: err.message });
  });
});

// ---------- terminal por WebSocket ----------
// Cliente -> servidor: JSON {t:'i', d:'texto'} | {t:'p', d:'texto', img:[rutas]} (imágenes + texto + Enter) | {t:'r', c:cols, r:rows} |
// {t:'f'} (tomar el tamaño) | {t:'w', n} (scroll, n>0 hacia arriba) | {t:'v', see, size} (página a la vista, terminal a la vista). Servidor -> cliente: texto crudo.
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, 'http://x');
  const pane = url.searchParams.get('pane') || '';
  if (url.pathname !== '/ws' || !allowed(req) || !tmux.PANE_ID.test(pane)) { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => attach(ws, pane, url.searchParams));
});

// Envíos por panel, de a uno: el Enter va aparte (a los 120 ms) y dos dispositivos a la vez mezclarían sus textos.
const sends = new Map();
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
// Cada imagen se pega como su ruta y Claude la cambia por [Image #N]: se le da tiempo antes de seguir.
function sendPrompt(pane, write, text, images = []) {
  const next = (sends.get(pane) || Promise.resolve()).then(async () => {
    for (const f of images) { write(`\x1b[200~${f} \x1b[201~`); await pause(350); }
    write(text); await pause(120); write('\r'); await pause(60); }).catch(() => {});
  sends.set(pane, next);
  next.then(() => { if (sends.get(pane) === next) sends.delete(pane); });
}

function attach(ws, pane, params) {
  const cols = Math.min(Math.max(Number(params.get('cols')) || 80, 20), 400);
  const rows = Math.min(Math.max(Number(params.get('rows')) || 24, 5), 200);
  const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor', LANG: process.env.LANG || 'C.UTF-8' };
  delete env.TMUX;
  // Enfoca la ventana/panel de Claude y se une a su sesión.
  const term = pty.spawn('tmux', ['select-window', '-t', pane, ';', 'select-pane', '-t', pane, ';', 'attach-session', ...(params.get('nosize') ? ['-f', 'ignore-size'] : []), '-t', pane],
    { name: 'xterm-256color', cols, rows, cwd: os.homedir(), env });

  let seen = false, closed = false, sized = !params.get('nosize'), scrolling = Promise.resolve(), scrollPending = null;
  const see = (on) => { if (on !== seen) { seen = on; watching.set(pane, Math.max((watching.get(pane) || 0) + (on ? 1 : -1), 0)); } };
  see(true);
  const write = (d) => { if (!closed) term.write(d); };
  term.onData((d) => { if (ws.readyState === ws.OPEN) ws.send(d); });
  term.onExit(() => ws.close(1000, 'fin'));
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'i' && typeof m.d === 'string') term.write(m.d);
    else if (m.t === 'p' && typeof m.d === 'string') {
      // Solo rutas de /api/upload.
      const images = Array.isArray(m.img) ? m.img.filter(isUpload).slice(0, 10) : [];
      sendPrompt(pane, write, m.d, images);
    }
    else if (m.t === 'v') {
      see(Boolean(m.see));
      if (Boolean(m.size) !== sized && term.ptsName) {
        sized = Boolean(m.size);
        tmux.tmux(['refresh-client', '-t', term.ptsName, '-f', sized ? '!ignore-size' : 'ignore-size']).catch(() => {});
      }
    } else if (m.t === 'w' && Number.isFinite(m.n)) {
      // Scroll (rueda o dedo): de a uno para no desordenar los eventos.
      // Lo que llegue mientras se aplica uno se suma y va junto, para no hacer cola.
      if (scrollPending === null) {
        scrollPending = m.n;
        scrolling = scrolling.then(() => { const n = scrollPending; scrollPending = null; return tmux.scroll(pane, n); }).catch(() => {});
      } else scrollPending += m.n;
    } else if (m.t === 'r') term.resize(Math.min(Math.max(m.c | 0, 20), 400), Math.min(Math.max(m.r | 0, 5), 200));
    // Con window-size latest manda el último cliente que escribió: si fue la laptop, este cliente queda recortado.
    // switch-client lo vuelve el último y la ventana toma su tamaño sin reconectar.
    else if (m.t === 'f' && term.ptsName) tmux.tmux(['switch-client', '-c', term.ptsName, '-t', pane]).catch(() => {});
  });
  ws.on('close', () => {
    see(false); closed = true;
    try { term.kill(); } catch { /* ya terminó */ }
  });
}

server.listen(PORT, HOST, () => console.log(`claude-remote escuchando en http://${HOST}:${PORT}`));
