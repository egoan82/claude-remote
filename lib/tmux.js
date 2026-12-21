// Lectura de sesiones tmux y detección de cuáles corren Claude Code.
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';

const run = promisify(execFile);

export const PANE_ID = /^%\d+$/;
export const SESSION_NAME = /^[\w.-]{1,64}$/;

export async function tmux(args) {
  const { stdout } = await run('tmux', args, { timeout: 5000, maxBuffer: 8 * 1024 * 1024 });
  return stdout;
}

const FIELDS = [
  'session_name', 'window_index', 'pane_index', 'pane_id', 'pane_pid',
  'pane_current_path', 'window_activity', 'pane_start_command', '@cr_term',
];

// Marca (opción de panel de tmux) de las terminales sin Claude abiertas desde «Nueva».
const TERM_MARK = '@cr_term';

// Hijos de cada proceso, leídos de /proc (Linux).
function childrenMap() {
  const kids = new Map();
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
      const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
      if (!kids.has(ppid)) kids.set(ppid, []);
      kids.get(ppid).push(Number(d));
    } catch { /* el proceso terminó mientras leíamos */ }
  }
  return kids;
}

function ppid(pid) {
  try { const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8'); return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]); } catch { return 0; }
}

// Sesiones con una terminal de verdad unida. Los visores de esta app no cuentan: sus clientes tmux son hijos de
// este proceso (node-pty), y contarlos haría pasar una sesión vista en el celular por «abierta en la laptop».
async function terminalSessions() {
  const out = await tmux(['list-clients', '-F', '#{client_pid}\t#{session_name}']).catch(() => '');
  const sessions = new Set();
  for (const line of out.split('\n')) {
    const [pid, session] = line.split('\t');
    if (session && ppid(Number(pid)) !== process.pid) sessions.add(session);
  }
  return sessions;
}

function comm(pid) {
  try { return fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim(); } catch { return ''; }
}

// PID del proceso `claude` en el árbol del panel (el shell del panel o sus descendientes), o 0.
function findClaude(rootPid, kids) {
  const queue = [[rootPid, 0]];
  while (queue.length) {
    const [pid, depth] = queue.shift();
    if (comm(pid) === 'claude') return pid;
    if (depth < 4) for (const c of kids.get(pid) || []) queue.push([c, depth + 1]);
  }
  return 0;
}

// Shell sin ningún proceso corriendo: lo que queda de `ct` o de «Nueva» cuando Claude ya salió.
const SHELLS = new Set(['zsh', 'bash', 'sh', 'fish', 'dash']);
function isIdleShell(pid, kids) {
  return SHELLS.has(comm(pid)) && !(kids.get(pid) || []).length;
}

// Panel lanzado por `ct` o por «Nueva»: «$SHELL -ilc "claude …; exec $SHELL -il"».
const FROM_CT = /;\s*exec \S+ -il"?\s*$/;

// Shell que quedó tras salir Claude. Sin terminal, cualquiera; con terminal abierta, solo los de `ct`/«Nueva»
// (un tmux abierto a mano es alguien trabajando).
function isLeftoverShell(pid, attached, startCommand, kids) {
  return isIdleShell(pid, kids) && (!attached || FROM_CT.test(startCommand || ''));
}

// Ese mismo shell mientras corre un comando (p. ej. un comando guardado): se trata como terminal para que no salga de
// la lista. Con «-ilc» en su línea de comandos aún no llegó al «exec»: está arrancando o cerrando Claude.
function isBusyLeftover(pid, startCommand, kids) {
  if (!FROM_CT.test(startCommand || '') || !SHELLS.has(comm(pid)) || !(kids.get(pid) || []).length) return false;
  try { return !fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').includes('-ilc'); } catch { return false; }
}

// El cuadro de texto de Claude a la vista (raya, «❯ …», raya): no hay ningún menú abierto, aunque la conversación cite uno.
function hasInputBox(screen) {
  const lines = screen.split('\n');
  const rules = [];
  for (let i = lines.length - 1; i >= 0 && rules.length < 2; i--) if (/^\s*─{8,}/.test(lines[i])) rules.push(i);
  return rules.length === 2 && /^❯(\s|$)/.test(lines[rules[1] + 1]);
}

// Estado aproximado leyendo lo que hay en pantalla.
function guessState(screen) {
  if (!hasInputBox(screen) && /Do you want to|Would you like to|❯\s*1\.\s|\(y\/n\)|Enter to (confirm|select)|^\s*Review your answers|Paste code here/im.test(screen)) return 'waiting';
  // Spinner en la columna 0: «✻ Levitating… (3m 24s · ↓ 16.7k tokens)», y al arrancar solo «* Scurrying…»
  // o «* Scurrying… (running SessionStart hooks…)». Al terminar queda «✻ Baked for 11s» (sin «…»).
  if (/esc to interrupt/i.test(screen) || /^[·✢✳✶✻✽*+]\uFE0F?\s+\S[^\n]*…\s*(\(.*)?$/m.test(screen)) return 'working';
  // Claude terminó su turno pero hay agentes en segundo plano: «✻ Waiting for 1 background agent to finish»
  // o, al pie, filas «◯ general-purpose  Running build   1m 38s · ↓ 91.9k tokens».
  if (agentCount(screen)) return 'agents';
  return 'idle';
}

// Cuántos agentes en segundo plano hay: el número de «Waiting for N…» o, si no está, las filas «◯» del pie.
// Solo cuenta la última línea de estado: un «Waiting for…» viejo queda en pantalla aunque después salga «✻ Brewed for 8m».
function agentCount(screen) {
  const status = screen.match(/^[·✢✳✶✻✽*+]️?\s+\S.*$/gm)?.at(-1) || '';
  const n = status.match(/Waiting for (\d+) background (agent|task)/i);
  if (n) return Number(n[1]);
  return (screen.match(/^\s*◯ \S.*\d+[smh] · [↓↑] [\d.]+k? tokens\s*$/gm) || []).length;
}

// Comando con que se lanzó el panel (`ct`/«Nueva» guardan «$SHELL -ilc "claude-xxx …; exec …"»).
function launchCmd(startCommand) {
  return (startCommand || '').match(/-ilc \\?"?([\w.-]+)/)?.[1] || null;
}

// Cuenta de Claude del panel: la carpeta de config del proceso (CLAUDE_CONFIG_DIR=~/.claude-work → «work»)
// o, si Claude ya salió, el comando con que se lanzó (claude-personal → «personal»). «claude» a secas = cuenta por defecto.
function account(pid, startCommand) {
  let name = null;
  if (pid) {
    try {
      const v = fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').find((e) => e.startsWith('CLAUDE_CONFIG_DIR='));
      name = v ? path.basename(v.slice('CLAUDE_CONFIG_DIR='.length).replace(/\/+$/, '')).replace(/^\./, '') : 'claude';
    } catch { /* sin permiso o terminó */ }
  }
  name = name || launchCmd(startCommand);
  if (!name) return null;
  return name === 'claude' ? 'default' : name.replace(/^claude-/, '');
}

function lastLines(screen, n) {
  return screen.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim()).slice(-n);
}

// Vista previa de Claude: lo que hay sobre el cuadro de texto (entre las dos últimas rayas «────» está el
// cuadro y debajo la statusline), sin el pie. Si no se reconoce el cuadro, las últimas líneas.
function previewLines(screen, n) {
  const lines = screen.split('\n');
  const rules = [];
  for (let i = lines.length - 1; i >= 0 && rules.length < 2; i--) if (/^\s*─{8,}/.test(lines[i])) rules.push(i);
  if (rules.length < 2) return lastLines(screen, n);
  return lastLines(lines.slice(0, rules[1]).join('\n'), n);
}

// Datos de la statusline de Claude Code (lo que queda bajo la última raya «────» del cuadro de texto):
// «🧠 Opus 5.5 │ 📂 repo │ 🌿 main …», «█████░░░░░ 🟠 50%», «⚡ ✓ 5h:14% 7d:3% │ 💰 $43.7098 │ …», «⏵⏵ auto mode on …».
// Cada campo es opcional: si la statusline no lo muestra, no viene.
export function statusLine(screen) {
  const lines = screen.replace(/\s+$/, '').split('\n');
  let at = -1;
  for (let i = lines.length - 1; i >= 0 && i >= lines.length - 30; i--) if (/^\s*─{8,}/.test(lines[i])) { at = i; break; }
  if (at < 0) return null;
  const s = lines.slice(at + 1).join('\n');
  const out = {};
  const pick = (re) => s.match(re)?.[1]?.trim();
  out.model = pick(/🧠\s*([^│\n]+)/);
  out.branch = pick(/(?:🌿|⎇)\s*([^│\n]+)/);
  const ctx = pick(/[█░▓▒]{3,}[^\n%]*?(\d{1,3})%/);
  if (ctx) out.ctxPct = Number(ctx);
  const h5 = pick(/\b5h:\s*(\d{1,3})%/), d7 = pick(/\b7d:\s*(\d{1,3})%/);
  if (h5) out.limit5h = Number(h5);
  if (d7) out.limit7d = Number(d7);
  const cost = pick(/\$(\d+(?:\.\d+)?)/);
  if (cost) out.cost = `$${Number(cost).toFixed(2)}`;
  out.tokens = pick(/([\d.]+[kKmM]?)\s+tokens\b/);
  // «⏵⏵ auto mode on», «⏵⏵ accept edits on», «⏸ plan mode on».
  const mode = pick(/(?:⏵⏵|⏸)\s*([^(·\n]+?)\s+on\b/);
  if (mode) out.mode = mode;
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === '') delete out[k];
  return Object.keys(out).length ? out : null;
}

// Menú que Claude muestra en pantalla y espera respuesta (la única fuente: la llamada no llega a la transcripción hasta
// que se responde). kind: permission («Do you want to…»), ask (AskUserQuestion), review («Review your answers») o menu.
// options son los textos tal cual; details[i] su descripción; checked[i] (multi) si está marcada. En preview el número
// solo mueve el cursor: hay que confirmar con Enter. null si no hay un menú numerado ni una pregunta de permiso.
const RULE = /^\s*─{8,}/;
const OPTION = /^(\s*(?:❯\s*)?)([1-9])\.\s+(.+?)\s*$/;
const BOX = /\s*[┌│└].*$/;   // vista previa a la derecha de las opciones
const PERMISSION = /Do you want to|Would you like to/i;

function menuOptions(lines) {
  for (let at = lines.length - 1; at >= 0; at--) {
    const first = lines[at].match(OPTION);
    if (!first || first[2] !== '1') continue;
    const col = first[1].length;
    const out = { at, options: [], details: [], checked: [], multi: false, preview: false };
    for (const raw of lines.slice(at)) {
      if (/^\s*(Enter to |Esc to |Notes: )/.test(raw)) break;
      if (RULE.test(raw)) continue;
      if (/\s[┌└]─{3,}|\s{2}│ .*│\s*$/.test(raw)) out.preview = true;
      const l = out.preview ? raw.replace(BOX, '') : raw.trimEnd();
      if (!l.trim()) continue;
      const m = l.match(OPTION);
      if (m && m[1].length === col && Number(m[2]) === out.options.length + 1) {
        const c = m[3].match(/^\[(.)\]\s*(.*)$/);
        if (c) out.multi = true;
        out.options.push(c ? c[2] : m[3]);
        out.details.push('');
        out.checked.push(Boolean(c && c[1].trim()));
      } else if (/^\s*(❯\s*)?(Submit|Next|Chat about this)\s*$/.test(l)) continue;
      else if (l.search(/\S/) > col && out.options.length) {
        const i = out.options.length - 1;
        out.details[i] = `${out.details[i]} ${l.trim()}`.trim();
      } else break;
    }
    if (out.options.length > 1) return out;
  }
  return null;
}

// /login sin navegador: Claude muestra la URL de OAuth y espera el código que da esa página («Paste code here»).
// Si el panel es angosto la URL llega partida en varias líneas: se le pegan las que siguen sin espacios.
const LOGIN_URL = /https:\/\/[\w.-]+\/oauth\/authorize\S*/;
function loginPrompt(lines) {
  const paste = lines.findLastIndex((l) => /Paste code here/i.test(l));
  if (paste < 0) return null;
  const at = lines.slice(0, paste).findLastIndex((l) => LOGIN_URL.test(l));
  if (at < 0) return null;
  let url = lines[at].match(LOGIN_URL)[0];
  for (let i = at + 1; i < paste && /^[\w%&=.~:/?#@!$'()*+,;-]+$/.test(lines[i].trim()); i++) url += lines[i].trim();
  return { kind: 'login', question: 'Inicia sesión en Claude', url, tool: '', options: [], details: [], multi: false, preview: false, checked: [] };
}

export function permissionPrompt(screen) {
  const lines = screen.split('\n');
  const login = loginPrompt(lines);
  if (login) return login;
  const menu = menuOptions(lines);
  let q = -1;
  for (let i = (menu ? menu.at : lines.length) - 1; i >= 0 && q < 0; i--) if (PERMISSION.test(lines[i])) q = i;
  const end = menu ? menu.at : q;
  if (end < 0) return null;
  let top = end - 1;
  while (top >= 0 && top > end - 60 && !RULE.test(lines[top])) top--;
  const block = lines.slice(top + 1, end).map((l) => l.replace(/^\s*│ ?/, ''));
  const base = { options: menu?.options || [], details: menu?.details || [], multi: Boolean(menu?.multi), preview: Boolean(menu?.preview), checked: menu?.checked || [] };
  const join = (ls) => ls.map((l) => l.trim()).filter(Boolean).join(' ');

  if (/^\s*Review your answers/m.test(block.join('\n'))) {
    // «● pregunta» (puede seguir en otra línea) y «→ respuesta».
    const answers = [];
    for (const l of block.map((x) => x.trim())) {
      const a = answers.at(-1);
      if (l.startsWith('●')) answers.push({ q: l.slice(1).trim(), a: '' });
      else if (a && l.startsWith('→')) a.a = l.slice(1).trim();
      else if (a && l) a[a.a ? 'a' : 'q'] += ` ${l}`;
    }
    return { ...base, kind: 'review', question: 'Revisa tus respuestas antes de enviarlas', tool: '', answers };
  }

  // Pestañas de AskUserQuestion: «←  ☒ Alcance  ☐ Rama  ✔ Submit  →», o « ☐ Layout» si es una sola pregunta.
  const t = block.findIndex((l) => /^\s*(←\s+)?[☐☒]\s+\S/.test(l));
  if (menu && t >= 0) {
    const tabs = [...block[t].matchAll(/([☐☒])\s+(.+?)(?=\s{2,}|\s*$)/g)].map((m) => ({ name: m[2], done: m[1] === '☒' }));
    return { ...base, kind: 'ask', question: join(block.slice(t + 1)), tool: '', tabs };
  }

  if (q >= 0 && q > top) {
    // Las opciones de un permiso no llevan descripción: lo que sigue es la misma opción partida en dos líneas.
    const options = base.options.map((o, i) => `${o} ${base.details[i]}`.trim());
    // Encabezado del cuadro («Edit file», «Bash command»…): la primera línea que lo parezca.
    let tool = '';
    for (let i = top + 1; i < q; i++) {
      const x = lines[i].replace(/[│╭╮╰╯─]/g, '').trim();
      if (/^(Edit|Create|Write|Bash|Read|Fetch|Web|Update|Notebook)\b.*$/i.test(x) && x.length < 60) { tool = x; break; }
    }
    return { ...base, options, details: options.map(() => ''), kind: 'permission', question: lines[q].replace(/[│]/g, '').trim(), tool };
  }
  if (!menu) return null;
  const paras = block.join('\n').split(/\n\s*\n/).map((p) => join(p.split('\n'))).filter(Boolean);
  return { ...base, kind: 'menu', question: paras.at(-1) || '', tool: '' };
}

export async function listClaudePanes() {
  let out;
  try {
    out = await tmux(['list-panes', '-a', '-F', FIELDS.map((f) => `#{${f}}`).join('\t')]);
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error('tmux no está instalado en la laptop (sudo apt install tmux)');
    // Sin servidor tmux corriendo = sin sesiones.
    if (/no server running|error connecting|No such file/i.test(String(err.stderr || err.message))) return [];
    throw err;
  }
  const kids = childrenMap();
  const withTerminal = await terminalSessions();
  const panes = out.trim().split('\n').filter(Boolean).map((line) => {
    const v = line.split('\t');
    const p = Object.fromEntries(FIELDS.map((f, i) => [f, v[i]]));
    const attached = withTerminal.has(p.session_name);
    const claude = findClaude(Number(p.pane_pid), kids);
    const term = !claude && (p[TERM_MARK] === '1' || isBusyLeftover(Number(p.pane_pid), p.pane_start_command, kids));
    const ended = !claude && !term && isLeftoverShell(Number(p.pane_pid), attached, p.pane_start_command, kids);
    return { ...p, attached, claude, ended, term };
  }).filter((p) => p.claude || p.ended || p.term);

  return Promise.all(panes.map(async (p) => {
    let screen = '';
    try { screen = await tmux(['capture-pane', '-p', '-J', '-t', p.pane_id]); } catch { /* panel cerrado */ }
    const state = p.term ? 'term' : p.ended ? 'ended' : guessState(screen);
    return {
      pane: p.pane_id,
      pid: p.claude,
      session: p.session_name,
      target: `${p.session_name}:${p.window_index}.${p.pane_index}`,
      cwd: p.pane_current_path,
      project: path.basename(p.pane_current_path),
      attached: p.attached,
      activity: Number(p.window_activity) * 1000,
      account: p.term ? null : account(p.claude, p.pane_start_command),
      state,
      agents: p.term || p.ended ? 0 : agentCount(screen),
      preview: p.claude ? previewLines(screen, 4) : lastLines(screen, 4),
      status: p.claude ? statusLine(screen) : null,
      prompt: state === 'waiting' ? permissionPrompt(screen) : null,
      summary: summary(state, screen),
    };
  }));
}

export async function paneInfo(pane) {
  const out = await tmux(['display-message', '-p', '-t', pane, '#{session_name}\t#{pane_current_path}']);
  const [session, cwd] = out.trim().split('\t');
  return { session, cwd, project: path.basename(cwd || '') };
}

// Resumen de una línea para la fila de la lista, según el estado. Se descarta el ruido de la pantalla
// («? for shortcuts», opciones numeradas, bordes de caja, líneas vacías). Libre se completa en server.js
// con la primera oración de la última respuesta (viene de la transcripción).
const NOISE = /^(\?\s*for shortcuts|❯?\s*\d\.\s|[│╭╮╰╯─]|⎿\s*Tip:)/;
const clean = (l) => l.replace(/[│╭╮╰╯]/g, '').replace(/\s{2,}/g, ' ').trim();
function permissionSummary(q) {
  const m = (re) => q.match(re)?.[1];
  const f = m(/make this edit to (.+?)\?/i);
  if (f) return `¿Editar ${f}?`;
  const c = m(/(?:create|write to) (.+?)\?/i);
  if (c) return `¿Crear ${c}?`;
  if (/proceed\?/i.test(q)) return '¿Continuar?';
  if (/fetch/i.test(q)) return '¿Abrir la página?';
  return q;
}
export function summary(state, screen) {
  const lines = previewLines(screen, 12).map(clean).filter((l) => l && !NOISE.test(l));
  if (state === 'waiting') {
    const p = permissionPrompt(screen);
    return !p ? lines.at(-1) || '' : p.kind === 'permission' ? permissionSummary(p.question) : p.kind === 'review' ? 'Revisa y envía tus respuestas' : p.question;
  }
  if (state === 'working') {
    const sp = [...lines].reverse().map((l) => l.match(/^[·✢✳✶✻✽*+]\uFE0F?\s+(\S[^(]*?…)\s*(?:\(([^)]*)\))?$/)).find(Boolean);
    if (sp) return [sp[1], ...(sp[2] || '').split('·').map((x) => x.trim().replace(/^[↓↑]\s*/, '')).filter((x) => x && !/esc to interrupt/i.test(x))].join(' · ');
    return lines.at(-1) || '';
  }
  if (state === 'agents') {
    const a = previewLines(screen, 12).map((l) => l.trim()).find((l) => /^◯\s/.test(l));
    if (a) { const [name, ...rest] = a.replace(/^◯\s*/, '').split(/\s{2,}| · /); return `${name}: ${rest.filter((x) => !/^\d+[smh]\b|tokens$/.test(x)).join(' · ')}`.replace(/:\s*$/, ''); }
    return lines.at(-1) || '';
  }
  if (state === 'ended') return 'Toca para retomar o empezar otra';
  if (state === 'term') {
    const cmd = [...lines].reverse().map((l) => l.match(/\$\s+(\S.*)$/)?.[1]).find(Boolean);
    return cmd ? `$ ${cmd}` : lines.at(-1) || '';
  }
  return lines.at(-1) || '';
}

// Responde el menú que el panel muestra, sin abrir la sesión: «1»…«9», o «next» para pasar a la siguiente pregunta en una
// de varias respuestas. Con label se comprueba que esa opción siga ahí: la lista puede ir un paso atrás de la pantalla.
export async function sendChoice(pane, key, label) {
  const k = String(key);
  if (!/^([1-9]|next)$/.test(k)) throw Object.assign(new Error('tecla inválida'), { status: 400 });
  if (!(await claudePid(pane))) throw Object.assign(new Error('ese panel no es una sesión de Claude'), { status: 400 });
  const screen = await tmux(['capture-pane', '-p', '-J', '-t', pane]);
  const p = guessState(screen) === 'waiting' ? permissionPrompt(screen) : null;
  const ok = k === 'next' ? p?.multi : label === undefined || p?.options[Number(k) - 1] === label;
  if (!ok) throw Object.assign(new Error('la pregunta en pantalla ya cambió'), { status: 409 });
  if (k === 'next') { await tmux(['send-keys', '-t', pane, 'Tab']); return; }
  await tmux(['send-keys', '-t', pane, '-l', k]);
  if (p?.preview) { await new Promise((r) => setTimeout(r, 200)); await tmux(['send-keys', '-t', pane, 'Enter']); }
}

export async function claudePid(pane) {
  const pid = Number((await tmux(['display-message', '-p', '-t', pane, '#{pane_pid}'])).trim());
  return findClaude(pid, childrenMap());
}

export async function history(pane, lines = 3000) {
  return tmux(['capture-pane', '-p', '-J', '-S', `-${lines}`, '-t', pane]);
}

// Para volver a abrir Claude en un panel donde ya salió: el comando con que se lanzó (`ct`/«Nueva» guardan
// «$SHELL -ilc "claude-xxx …; exec …"», así se respeta el alias y su config) y el ID que Claude imprime al salir
// («claude --resume <id>»). 409 si Claude sigue abierto.
export async function relaunchInfo(pane) {
  const [pidStr, startCommand] = (await tmux(['display-message', '-p', '-t', pane, '#{pane_pid}\t#{pane_start_command}'])).trim().split('\t');
  if (findClaude(Number(pidStr), childrenMap())) throw Object.assign(new Error('Claude sigue abierto en ese panel'), { status: 409 });
  const cmd = launchCmd(startCommand) || 'claude';
  const ids = [...(await history(pane, 500)).matchAll(/--resume\s+([\w-]{8,})/g)];
  return { cmd, resume: ids.length ? ids[ids.length - 1][1] : null };
}

// Cierra el panel de Claude o el shell vacío que quedó al salir (si era el único, tmux borra la sesión). La conversación queda para `--resume`.
// Claude abierto en una terminal no se cierra, para no cortarle la sesión a quien la está usando; el shell que
// dejó `ct` sí (su terminal se cierra con él).
export async function closePane(pane) {
  const [session, pidStr, startCommand, mark] = (await tmux(['display-message', '-p', '-t', pane, `#{session_name}\t#{pane_pid}\t#{pane_start_command}\t#{${TERM_MARK}}`])).trim().split('\t');
  const attached = (await terminalSessions()).has(session);
  const pid = Number(pidStr);
  const kids = childrenMap();
  const claude = findClaude(pid, kids);
  if (claude && attached) throw Object.assign(new Error('la sesión está abierta en una terminal'), { status: 409 });
  if (!claude && mark !== '1' && !isLeftoverShell(pid, attached, startCommand, kids) && !isBusyLeftover(pid, startCommand, kids)) {
    throw Object.assign(new Error('ese panel no es una sesión de Claude ni un shell que quedó de ct'), { status: 400 });
  }
  await tmux(['kill-pane', '-t', pane]);
}

// Abre una ventana de terminal en la laptop unida a la sesión del panel.
// LAPTOP_TERMINAL es el prefijo del comando (por defecto «gnome-terminal --»); se le agrega «tmux attach …».
export async function openOnLaptop(pane) {
  const [pidStr, startCommand, mark] = (await tmux(['display-message', '-p', '-t', pane, `#{pane_pid}\t#{pane_start_command}\t#{${TERM_MARK}}`])).trim().split('\t');
  const kids = childrenMap(), pid = Number(pidStr);
  if (mark !== '1' && !findClaude(pid, kids) && !isBusyLeftover(pid, startCommand, kids)) throw Object.assign(new Error('ese panel no es una sesión de Claude'), { status: 400 });
  await tmux(['select-window', '-t', pane, ';', 'select-pane', '-t', pane]);
  const [bin, ...args] = (process.env.LAPTOP_TERMINAL || 'gnome-terminal --').split(/\s+/).filter(Boolean);
  const env = { ...process.env, DISPLAY: process.env.DISPLAY || ':0' };
  delete env.TMUX;
  await new Promise((resolve, reject) => {
    const child = spawn(bin, [...args, 'tmux', 'attach-session', '-t', pane], { env, detached: true, stdio: 'ignore' });
    child.once('error', (err) => reject(Object.assign(new Error(`no se pudo abrir la terminal (${bin}): ${err.message}`), { status: 500 })));
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

// `cmd` puede ser un alias de tu shell (p. ej. claude-work): se ejecuta en un shell interactivo.
// cmd = null abre solo una terminal (sin Claude), marcada para que aparezca en la lista.
export async function newSession(dir, name, cmd = 'claude') {
  const base = (name || path.basename(dir)).replace(/[^\w.-]/g, '-').slice(0, 40) || 'claude';
  let session = base;
  const existing = new Set((await tmux(['list-sessions', '-F', '#{session_name}']).catch(() => '')).split('\n'));
  for (let i = 2; existing.has(session); i++) session = `${base}-${i}`;
  // Shell de login interactivo para que cargue el PATH/alias del usuario; al salir de claude queda el shell.
  const shell = process.env.SHELL || '/bin/bash';
  // Con nombre, Claude también lo usa (igual que `ct -n`). `session` solo tiene [\w.-], seguro para el shell.
  const claude = name ? `${cmd} --name ${session}` : cmd;
  const start = cmd ? [shell, '-ilc', `${claude}; exec ${shell} -il`] : [shell, '-il'];
  const pane = (await tmux(['new-session', '-d', '-P', '-F', '#{pane_id}', '-s', session, '-c', dir, ...start])).trim();
  if (!cmd) await tmux(['set-option', '-p', '-t', pane, TERM_MARK, '1']);
  return session;
}

// Desplaza un panel n líneas (n > 0 hacia arriba, hacia el historial). Claude Code corre en pantalla alterna y sin
// historial en tmux, pero pide el mouse y se desplaza solo con la rueda: se le inyectan eventos de rueda. Un shell
// usa el historial de tmux (modo copia; -e sale al volver abajo). Otro programa en pantalla alterna recibe flechas.
export async function scroll(pane, n) {
  const count = Math.min(Math.abs(n | 0), 200);
  if (!count) return;
  const [mouse, sgr, alt, w, h] = (await tmux(['display', '-p', '-t', pane,
    '#{mouse_any_flag} #{mouse_sgr_flag} #{alternate_on} #{pane_width} #{pane_height}'])).trim().split(' ').map(Number);
  const up = n > 0;
  if (mouse) {
    const x = Math.max(1, w >> 1), y = Math.max(1, h >> 1), b = up ? 64 : 65;
    const ev = sgr ? `\x1b[<${b};${x};${y}M` : `\x1b[M${String.fromCharCode(32 + b, 32 + Math.min(x, 223), 32 + Math.min(y, 223))}`;
    const hex = [...Buffer.from(ev.repeat(count), 'latin1')].map((c) => c.toString(16).padStart(2, '0'));
    return tmux(['send-keys', '-t', pane, '-H', ...hex]);
  }
  if (!alt) {
    if (up) await tmux(['copy-mode', '-e', '-t', pane]);
    else if ((await tmux(['display', '-p', '-t', pane, '#{pane_in_mode}'])).trim() !== '1') return;
    return tmux(['send-keys', '-t', pane, '-X', '-N', String(count), up ? 'scroll-up' : 'scroll-down']);
  }
  return tmux(['send-keys', '-t', pane, '-N', String(count), up ? 'Up' : 'Down']);
}
