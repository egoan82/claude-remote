// Datos de la vista «Oficina»: las sesiones de Claude Code vivas en todas las carpetas de config (~/.claude,
// ~/.claude-<cuenta>), los subagentes de cada una y los mensajes entre sesiones (SendMessage).
// Solo metadatos: quién, qué herramienta, cuándo. Nunca el texto de la conversación ni de los mensajes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const FIRST_READ = 8 * 1024 * 1024;     // de una transcripción grande, la primera vez solo se lee el final
const LINE_MAX = 512 * 1024;            // líneas enormes (imágenes en base64) no traen nada que nos sirva
const MSG_KEEP = 200;                   // mensajes recordados por transcripción
const ENDED_KEEP = 60 * 1000;           // una sesión que cerró se sigue mostrando (punteada) este tiempo
const DONE_KEEP = 30 * 1000;            // un subagente que terminó se sigue mostrando este tiempo
const STALE_WAIT = 10 * 60 * 1000;      // un mensaje sin recibo después de esto se da por entregado
const MATCH_WINDOW = 2 * 60 * 1000;     // un mensaje recibido es el mismo que uno enviado si llega dentro de esto
const REPLY_WINDOW = 60 * 60 * 1000;    // es respuesta si el otro le escribió antes, dentro de esto

// Carpetas de config: OFFICE_CONFIG_DIRS (separadas por «:») o todas las ~/.claude* que tengan sessions/.
export function configDirs() {
  const env = (process.env.OFFICE_CONFIG_DIRS || '').split(':').map((s) => s.trim().replace(/^~(?=\/|$)/, HOME)).filter(Boolean);
  if (env.length) return env;
  let names = [];
  try { names = fs.readdirSync(HOME).filter((n) => /^\.claude(-[\w.-]+)?$/.test(n)); } catch { /* sin home */ }
  return names.map((n) => path.join(HOME, n)).filter((d) => fs.existsSync(path.join(d, 'sessions'))).sort();
}

// Ala de la oficina: «default» para ~/.claude, si no el sufijo (~/.claude-work → «work»).
export const wingOf = (dir) => { const b = path.basename(dir); return b === '.claude' ? 'default' : b.replace(/^\.claude-/, '') || b; };

// ¿El proceso sigue vivo y es el mismo que escribió el registro? (procStart evita confundirlo con un pid reciclado).
function alive(pid, procStart) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const start = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
    return !procStart || String(procStart) === start;
  } catch { return false; }
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const encodeCwd = (cwd) => String(cwd || '').replace(/[^A-Za-z0-9]/g, '-');
const cleanName = (s) => String(s || '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();
const sockPid = (s) => Number(String(s || '').match(/^uds:.*\/(\d+)\.sock$/)?.[1]) || 0;

// ---------- lectura incremental de transcripciones ----------
// Por archivo: hasta dónde se leyó y lo que se sacó (herramientas en curso, última herramienta, mensajes).
const tails = new Map();

function blankState() {
  return { offset: 0, rest: '', pending: new Map(), lastTool: null, activeAt: 0, messages: [], seenIds: new Set(), turnOpen: false, readFrom: 0 };
}

function tail(file) {
  let st;
  try { st = fs.statSync(file); } catch { tails.delete(file); return null; }
  let s = tails.get(file);
  if (!s || st.size < s.offset) { s = blankState(); s.offset = Math.max(0, st.size - FIRST_READ); s.skipFirst = s.offset > 0; tails.set(file, s); }
  s.mtime = st.mtimeMs;
  if (st.size === s.offset) return s;
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(st.size - s.offset);
    fs.readSync(fd, buf, 0, buf.length, s.offset);
    s.offset = st.size;
    const lines = (s.rest + buf.toString('utf8')).split('\n');
    s.rest = lines.pop();
    if (s.skipFirst) { lines.shift(); s.skipFirst = false; }
    for (const line of lines) if (line && line.length < LINE_MAX) take(s, line);
  } finally { fs.closeSync(fd); }
  return s;
}

function take(s, line) {
  let o;
  try { o = JSON.parse(line); } catch { return; }
  const ts = Date.parse(o.timestamp) || 0;
  if (ts) s.activeAt = Math.max(s.activeAt, ts);
  if (ts && !s.readFrom) s.readFrom = ts;   // lo más viejo que leímos: antes de esto no sabemos qué llegó
  // Mensaje de otra sesión que llegó a esta (lo que dice no se guarda: solo de quién y cuándo). Llega como
  // «queued_command» si la sesión estaba ocupada o como turno del usuario con «origin» si estaba libre.
  // La entrega del resultado de un subagente usa el mismo canal (handback): esa no es otra sesión.
  const a = o.type === 'attachment' && o.attachment;
  const org = (a?.type === 'queued_command' && a.origin) || (o.type === 'user' && o.origin) || null;
  if (org?.kind === 'peer') {
    if (org.handback || org.senderTaskId) return;
    if (org.msg_id && s.seenIds.has(org.msg_id)) return;
    if (org.msg_id) s.seenIds.add(org.msg_id);
    remember(s, { dir: 'in', peer: cleanName(org.name) || '?', pid: Number(org.verifiedPeerPid) || sockPid(org.from), ts });
    return;
  }
  // Solo turnos reales: otros registros (p. ej. «api-request-blob») repiten mensajes viejos.
  const content = (o.type === 'assistant' || o.type === 'user') && o.message?.content;
  if (!Array.isArray(content)) return;
  for (const b of content) {
    if (b?.type === 'tool_use') {
      s.pending.set(b.id, b.name);
      s.lastTool = b.name;
      // A otra sesión (por nombre o por su socket «uds:…/<pid>.sock»). A un id de subagente es hablar con
      // un subagente propio, no con otra oficina: no se cuenta.
      if (b.name === 'SendMessage') {
        const to = cleanName(b.input?.to);
        if (to && !/^a[0-9a-f]{16}$/.test(to)) remember(s, { dir: 'out', peer: to, pid: sockPid(to), ts });
      }
    } else if (b?.type === 'tool_result') {
      s.pending.delete(b.tool_use_id);
    }
  }
  if (o.type === 'assistant') s.turnOpen = o.message?.stop_reason !== 'end_turn';
}

function remember(s, m) {
  s.messages.push(m);
  if (s.messages.length > MSG_KEEP) s.messages.splice(0, s.messages.length - MSG_KEEP);
}

// Herramienta que está corriendo ahora (la última sin resultado) o, si no hay, null.
const currentTool = (s) => (s?.pending.size ? [...s.pending.values()].pop() : null);

// ---------- subagentes ----------
function subagents(sessionDir, now) {
  const dir = path.join(sessionDir, 'subagents');
  let files;
  try { files = fs.readdirSync(dir).filter((f) => /^agent-[\w-]+\.meta\.json$/.test(f)); } catch { return []; }
  const out = [];
  for (const f of files) {
    const meta = readJson(path.join(dir, f));
    if (!meta) continue;
    const id = f.slice('agent-'.length, -'.meta.json'.length);
    const log = path.join(dir, `agent-${id}.jsonl`);
    let mtime = 0, birth = 0;
    try { const st = fs.statSync(log); mtime = st.mtimeMs; birth = st.birthtimeMs || st.ctimeMs; } catch { /* aún sin log */ }
    const running = meta.finished !== true;
    if (!running && now - mtime > DONE_KEEP) continue;
    const t = running || mtime ? tail(log) : null;
    out.push({
      id,
      type: String(meta.agentType || 'agent'),
      parent: meta.parentAgentId ? String(meta.parentAgentId) : null,
      depth: Number(meta.spawnDepth) || 1,
      model: meta.model ? String(meta.model) : null,
      background: meta.requestShape === 'background',
      running,
      tool: running ? currentTool(t) || (t?.turnOpen ? 'thinking' : null) : null,
      startedAt: birth || null,
      activeAt: Math.max(mtime, t?.activeAt || 0) || null,
    });
  }
  return out.sort((x, y) => (x.startedAt || 0) - (y.startedAt || 0));
}

// ---------- sesiones ----------
const ended = new Map();   // sessionId → sesión ya cerrada (con endedAt), para mostrarla un rato

// Procesos de fondo que no son sesiones tuyas: los que lanzan plugins con el Agent SDK
// (p. ej. el «observer» y el «work-view» de claude-mem). Ojo: heredan la variable tmux de la sesión que
// los lanza, así que estar «en tmux» no prueba nada.
const MEM_DIR = path.join(os.homedir(), '.claude-mem') + path.sep;
function background(r) {
  if (r.kind && r.kind !== 'interactive') return true;
  if (r.entrypoint && r.entrypoint !== 'cli') return true;
  return String(r.cwd || '').startsWith(MEM_DIR);
}

function liveSessions(dirs, now) {
  const out = [];
  for (const dir of dirs) {
    const wing = wingOf(dir);
    let files = [];
    try { files = fs.readdirSync(path.join(dir, 'sessions')).filter((f) => /^\d+\.json$/.test(f)); } catch { continue; }
    for (const f of files) {
      const r = readJson(path.join(dir, 'sessions', f));
      if (!r || !/^[\w-]+$/.test(r.sessionId || '') || !alive(r.pid, r.procStart) || background(r)) continue;
      const projDir = path.join(dir, 'projects', encodeCwd(r.cwd));
      const t = tail(path.join(projDir, `${r.sessionId}.jsonl`));
      out.push({
        id: r.sessionId,
        pid: r.pid,
        wing,
        name: String(r.name || path.basename(r.cwd || '') || r.sessionId.slice(0, 8)),
        project: path.basename(r.cwd || ''),
        cwd: r.cwd || null,
        kind: r.kind || null,
        status: r.status || null,          // lo que Claude reporta (busy, idle…); server.js lo afina con tmux
        statusAt: r.statusUpdatedAt || null,
        tmux: r.tmux || null,
        startedAt: r.startedAt || null,
        activeAt: t?.activeAt || null,
        tool: currentTool(t),
        subagents: subagents(path.join(projDir, r.sessionId), now),
        _t: t,
      });
    }
  }
  return out;
}

// Une lo enviado (desde quien manda) con lo recibido (en quien recibe) para que cada mensaje salga una vez,
// y marca como respuesta el que va en sentido contrario a uno anterior del mismo par.
// La otra punta se busca por pid (socket o pid verificado) y si no por nombre. Si no está viva, queda solo su nombre.
function messages(sessions) {
  const byPid = new Map(sessions.map((s) => [s.pid, s]));
  const byName = new Map(sessions.map((s) => [s.name, s]));
  const find = (m) => (m.pid && byPid.get(m.pid)) || byName.get(m.peer) || null;
  const label = (m) => (m.pid && m.peer.startsWith('uds:') ? `pid ${m.pid}` : m.peer);
  const sent = [], got = [];
  for (const s of sessions) {
    for (const m of s._t?.messages || []) {
      const o = find(m);
      if (m.dir === 'out') sent.push({ ts: m.ts, from: s.id, fromName: s.name, to: o?.id || null, toName: o?.name || label(m) });
      else got.push({ ts: m.ts, from: o?.id || null, fromName: o?.name || label(m), to: s.id, toName: s.name });
    }
  }
  const key = (id, name) => id || `name:${name}`;
  const out = sent.map((m) => ({ ...m, delivered: false }));
  for (const g of got) {
    const hit = out.find((m) => !m.delivered && key(m.from, m.fromName) === key(g.from, g.fromName) && m.to === g.to
      && g.ts >= m.ts - 5000 && g.ts - m.ts < MATCH_WINDOW);
    if (hit) { hit.delivered = true; hit.deliveredAt = g.ts; } else out.push({ ...g, delivered: true, deliveredAt: g.ts });
  }
  // Sin recibo no siempre es «no llegó»: de una transcripción grande solo leemos el final, así que si el
  // mensaje es anterior a lo leído del destino, o ya pasó mucho, se da por entregado (si no, el mensajero
  // se queda para siempre en la puerta). Si el destino ya no está vivo, nunca habrá recibo que leer: se da
  // por entregado pasada la ventana de cruce (si no, queda gris y «en camino» hasta reiniciar el servidor).
  const byId = new Map(sessions.map((s) => [s.id, s]));
  for (const m of out) {
    if (m.delivered) continue;
    const from = m.to ? byId.get(m.to)?._t?.readFrom || 0 : 0;
    if ((from && m.ts < from) || Date.now() - m.ts > (m.to ? STALE_WAIT : MATCH_WINDOW)) { m.delivered = true; m.deliveredAt = m.ts; }
  }
  out.sort((a, b) => a.ts - b.ts);
  // Respuesta: el mensaje anterior entre esas dos sesiones iba en sentido contrario (y hace poco).
  const lastOfPair = new Map();
  for (const m of out) {
    const from = key(m.from, m.fromName), to = key(m.to, m.toName);
    const pair = [from, to].sort().join('↔');
    const p = lastOfPair.get(pair);
    m.reply = Boolean(p && p.from === to && m.ts - p.ts < REPLY_WINDOW);
    lastOfPair.set(pair, { from, ts: m.ts });
  }
  return out.slice(-MSG_KEEP);
}

// Foto completa de la oficina. `panes` (opcional): lo que lib/tmux ya sabe de cada pid (estado de pantalla, panel).
export function snapshot(panes = new Map()) {
  const now = Date.now();
  const dirs = configDirs();
  const live = liveSessions(dirs, now);
  const ids = new Set(live.map((s) => s.id));
  for (const s of live) {
    const p = panes.get(s.pid);
    if (p) { s.pane = p.pane; s.state = p.state; }
    // Cerró su turno con una pregunta en texto: en la oficina cuenta como que te espera (una pregunta).
    if (p?.ask && p.state === 'idle' && !s.subagents.some((a) => a.running)) { s.state = 'waiting'; s.ask = p.ask; }
    s.state ||= s.status === 'busy' ? 'working' : s.status === 'idle' ? 'idle' : s.status || 'unknown';
    if (s.state === 'idle' && s.subagents.some((a) => a.running)) s.state = 'agents';
    // Qué espera de ti: una pregunta (AskUserQuestion), un permiso o tu turno. Lo dice la pantalla de tmux
    // (la transcripción no tiene la pregunta hasta que respondes); sin panel, lo que haya pendiente.
    if (s.state === 'waiting') {
      const tools = [...(s._t?.pending.values() || [])];
      const pk = p?.prompt?.kind;
      if (!waitSince.has(s.id)) waitSince.set(s.id, s.status === 'waiting' && s.statusAt ? Math.min(now, s.statusAt) : now);
      const kind = s.ask ? 'question' : pk === 'permission' ? 'permission' : pk ? 'question'
        : tools.includes('AskUserQuestion') ? 'question' : tools.length ? 'permission' : 'input';
      s.wait = { kind, since: waitSince.get(s.id) };
    } else waitSince.delete(s.id);
    ended.delete(s.id);
  }
  const msgs = messages(live);
  // Sesiones que acaban de cerrar: se quedan ENDED_KEEP con estado «ended», sin subagentes.
  for (const [id, s] of ended) if (now - s.endedAt > ENDED_KEEP) ended.delete(id);
  for (const s of lastLive) if (!ids.has(s.id) && !ended.has(s.id)) ended.set(s.id, { ...s, state: 'ended', tool: null, subagents: [], wait: undefined, endedAt: now });
  lastLive = live;
  for (const id of waitSince.keys()) if (!ids.has(id)) waitSince.delete(id);
  const sessions = [...live, ...ended.values()].map(({ _t, statusAt, ...s }) => s);
  return { at: now, wings: dirs.map((d) => ({ id: wingOf(d), dir: d })), sessions, messages: msgs };
}
let lastLive = [];
const waitSince = new Map();   // sessionId → desde cuándo te espera
