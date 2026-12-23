// Historial de una sesión de Claude Code leído de su transcripción (.jsonl), no de la pantalla.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_BYTES = 16 * 1024 * 1024;   // de archivos enormes solo se lee el final
const TOOL_LINE = 160;

// Carpeta de config del proceso (CLAUDE_CONFIG_DIR, p. ej. ~/.claude-work) o ~/.claude.
export function configDir(pid) {
  try {
    const env = fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');
    const v = env.find((e) => e.startsWith('CLAUDE_CONFIG_DIR='));
    if (v) return v.slice('CLAUDE_CONFIG_DIR='.length);
  } catch { /* sin permiso o terminó */ }
  return path.join(os.homedir(), '.claude');
}

// Claude escribe sessions/<pid>.json al arrancar (tras aceptar la carpeta), antes de crear la transcripción.
export const hasSession = (pid) => Boolean(pid) && fs.existsSync(path.join(configDir(pid), 'sessions', `${pid}.json`));

export function transcriptPath(pid) {
  const dir = configDir(pid);
  let meta;
  try { meta = JSON.parse(fs.readFileSync(path.join(dir, 'sessions', `${pid}.json`), 'utf8')); } catch { return null; }
  if (!/^[\w-]+$/.test(meta.sessionId || '')) return null;
  const file = `${meta.sessionId}.jsonl`;
  const guess = path.join(dir, 'projects', String(meta.cwd || '').replace(/[^A-Za-z0-9]/g, '-'), file);
  if (fs.existsSync(guess)) return guess;
  try {
    for (const d of fs.readdirSync(path.join(dir, 'projects'))) {
      const f = path.join(dir, 'projects', d, file);
      if (fs.existsSync(f)) return f;
    }
  } catch { /* sin carpeta projects */ }
  return null;
}

// Lee el archivo de atrás hacia adelante y se queda con las últimas MAX_BYTES de líneas útiles.
// Las líneas de más de LINE_MAX se saltan: son resultados de herramientas con imágenes en base64
// (cada Read de una captura), que el historial no muestra y que llenarían la ventana en pocas horas.
const LINE_MAX = 256 * 1024;
const CHUNK = 1024 * 1024;
// Excepción: tus mensajes con imágenes pegadas. Se conservan sin el base64 (se recuerdan: el archivo solo crece).
const USER_MAX = 64 * 1024 * 1024;
const slims = new Map();
function slimLine(fd, file, start, end) {
  const key = `${file}:${start}:${end}`;
  if (slims.has(key)) return slims.get(key);
  let out = null;
  const head = Buffer.alloc(Math.min(4096, end - start));
  fs.readSync(fd, head, 0, head.length, start);
  const h = head.toString('utf8');
  if (end - start <= USER_MAX && !h.startsWith('{"type":"api-request') && !h.includes('"tool_result"') && /"type":"(user|queued_command)"/.test(h)) {
    const buf = Buffer.alloc(end - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const s = buf.toString('utf8').replace(/"data":"[A-Za-z0-9+/=]{256,}"/g, '"data":""');
    if (s.length <= LINE_MAX) out = Buffer.from(s);
  }
  if (slims.size > 500) slims.clear();
  slims.set(key, out);
  return out;
}

function readTail(file) {
  const fd = fs.openSync(file, 'r');
  try {
    let pos = fs.fstatSync(fd).size;
    const kept = [];
    let bytes = 0;
    let lineEnd = pos;
    let carry = [], carryLen = 0, skipping = false;   // trozos (del final) de la línea que sigue en el bloque anterior
    while (pos > 0 && bytes < MAX_BYTES) {
      const len = Math.min(CHUNK, pos);
      pos -= len;
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, pos);
      let end = len;
      while (bytes < MAX_BYTES) {
        const nl = end > 0 ? buf.lastIndexOf(10, end - 1) : -1;
        const part = buf.subarray(nl + 1, end);
        if (nl < 0 && pos > 0) {   // la línea empieza en un bloque anterior
          if (!skipping) {
            carry.unshift(part); carryLen += part.length;
            if (carryLen > LINE_MAX) { skipping = true; carry = []; carryLen = 0; }
          }
          break;
        }
        const total = carryLen + part.length;
        if (!skipping && total > 0 && total <= LINE_MAX) {
          kept.push(Buffer.concat([part, ...carry]));
          bytes += total + 1;
        } else if (total > 0 || skipping) {
          const s = slimLine(fd, file, pos + nl + 1, lineEnd);
          if (s) { kept.push(s); bytes += s.length + 1; }
        }
        carry = []; carryLen = 0; skipping = false;
        if (nl < 0) break;
        end = nl;
        lineEnd = pos + nl;
      }
    }
    return kept.reverse().join('\n');
  } finally { fs.closeSync(fd); }
}

// Claude Code envuelve lo pegado (varias líneas) en «<pasted_content id="…">»: es tu mensaje, se muestra sin las etiquetas.
const unpaste = (t) => t.replace(/<pasted_content id="(\w+)">\n?([\s\S]*?)\n?<\/pasted_content id="\1">/g, '$2');

function userText(content) {
  if (typeof content !== 'string') return unpaste(content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'));
  const cmd = content.match(/<command-name>([^<]*)<\/command-name>[\s\S]*?(?:<command-args>([^<]*)<\/command-args>)?/);
  if (cmd) return `${cmd[1]} ${cmd[2] || ''}`.trim();
  // «! comando» (modo bash): es tuyo y debe verse igual que lo escribiste, si no el chat lo deja pegado al final
  // como enviado sin llegar. Su salida («<bash-stdout>») no se muestra.
  const bash = content.match(/^\s*<bash-input>([\s\S]*)<\/bash-input>\s*$/);
  if (bash) return bash[1].trim() ? `! ${bash[1].trim()}` : '';
  if (/^\s*<(local-command|system-reminder|bash-|task-notification)/.test(content)) return '';
  return unpaste(content);
}

// Mensaje que escribiste mientras Claude trabajaba: Claude Code lo entrega a mitad de turno como adjunto, no como
// entrada «user». Los demás encolados (avisos de tareas, otras sesiones) no son tuyos.
function queuedText(o) {
  const a = o.type === 'attachment' && o.attachment;
  if (a?.type !== 'queued_command' || a.origin?.kind !== 'human' || !a.prompt) return '';
  return userText(a.prompt).trim();
}

function toolLine(b) {
  const i = b.input || {};
  const arg = i.command ?? i.file_path ?? i.pattern ?? i.description ?? i.url ?? i.query ?? '';
  const line = `  ⚙ ${b.name}${arg ? `: ${String(arg).replace(/\s+/g, ' ')}` : ''}`;
  return line.length > TOOL_LINE ? `${line.slice(0, TOOL_LINE - 1)}…` : line;
}

// Avisos de avance que la terminal muestra como «… · summary»: se guardan como bloques «thinking» cuya firma dice
// «narration». El razonamiento propiamente dicho (firma «thinking») no se muestra.
function narration(b) {
  if (b.type !== 'thinking' || typeof b.thinking !== 'string' || !b.thinking.trim()) return '';
  return Buffer.from(String(b.signature || '').slice(0, 120), 'base64').includes('narration') ? b.thinking.trim() : '';
}

// Primera oración de un texto de Claude, sin Markdown, para la fila de la lista.
function firstSentence(t) {
  const plain = t.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]+/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
  const m = plain.match(/^.{12,}?[.!?](?=\s|$)/);
  return (m ? m[0] : plain).slice(0, 160);
}

// Pregunta con la que Claude cerró su turno en texto libre (no AskUserQuestion): el último párrafo de su
// respuesta termina en «?». Se olvida en cuanto escribes algo. Devuelve el párrafo en una línea, o ''.
function closingQuestion(t) {
  const paras = t.replace(/```[\s\S]*?```/g, ' ').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const last = (paras.pop() || '').replace(/[*_`\s)]+$/, '');
  if (!last.endsWith('?')) return '';
  return last.replace(/[*_`#>]+/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 240);
}
export function pendingAsk(pid) {
  title(pid);
  const file = pid && transcriptPath(pid);
  return (file && titles.get(file)?.ask) || '';
}

// Última respuesta de Claude (primera oración); se lee junto con el título, con la misma caché.
export function lastReply(pid) {
  title(pid);
  const file = pid && transcriptPath(pid);
  return (file && titles.get(file)?.last) || '';
}

// Nombre puesto con /rename (última línea "custom-title"), o ''.
// El listado lo pide en cada refresco: se cachea y solo se lee lo nuevo del archivo.
const titles = new Map();   // archivo → { offset, title }
export function title(pid) {
  const file = pid && transcriptPath(pid);
  if (!file) return '';
  const c = titles.get(file) || { offset: 0, title: '' };
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      if (size < c.offset) Object.assign(c, { offset: 0, title: '' });
      if (size > c.offset) {
        const buf = Buffer.alloc(size - c.offset);
        fs.readSync(fd, buf, 0, buf.length, c.offset);
        const end = buf.lastIndexOf(10) + 1;   // hasta la última línea completa
        for (const line of buf.subarray(0, end).toString('utf8').split('\n')) {
          if (line.includes('"custom-title"')) {
            try { const o = JSON.parse(line); if (o.type === 'custom-title') c.title = o.customTitle || ''; } catch { /* línea rota */ }
          } else if (line.includes('"type":"assistant"') && line.includes('"text"')) {
            try {
              const o = JSON.parse(line);
              if (o.isSidechain || !Array.isArray(o.message?.content)) continue;
              const t = o.message.content.filter((b) => b.type === 'text' && b.text.trim()).map((b) => b.text).pop();
              if (t) { c.last = firstSentence(t); c.ask = closingQuestion(t); }
            } catch { /* línea rota */ }
          } else if (c.ask && line.includes('"type":"user"') && !line.includes('"tool_result"') && !line.includes('"isMeta":true')) {
            c.ask = '';   // ya le escribiste algo
          }
        }
        c.offset += end;
      }
    } finally { fs.closeSync(fd); }
  } catch { return c.title; }
  titles.set(file, c);
  return c.title;
}

// Texto legible de la conversación, o null si no se encuentra la transcripción.
export function render(pid) {
  if (!pid) return null;
  const file = transcriptPath(pid);
  if (!file) return null;
  const out = [];
  for (const line of readTail(file).split('\n')) {
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain || o.isMeta) continue;
    const queued = queuedText(o);
    if (queued) out.push(`\n━━━ Tú ━━━\n${queued}`);
    if (!o.message) continue;
    if (o.type === 'user') {
      const t = userText(o.message.content).trim();
      if (t) out.push(`\n━━━ Tú ━━━\n${t}`);
    } else if (o.type === 'assistant' && Array.isArray(o.message.content)) {
      for (const b of o.message.content) {
        const said = narration(b);
        if (said) out.push(`\n● ${said}`);
        else if (b.type === 'text' && b.text.trim()) out.push(`\n● ${b.text.trim()}`);
        else if (b.type === 'tool_use') out.push(toolLine(b));
      }
    }
  }
  return out.length ? out.join('\n').trimStart() : null;
}

const NOTE_MAX = 40000;
const COMPACT = 'This session is being continued from a previous conversation';

// Bloque largo inyectado por un plugin al iniciar sesión (claude-mem, context-mode…).
function hookNote(text, ts) {
  const t = text.replace(/\x1b\[[0-9;]*m/g, '').trim();
  if (!t) return null;
  const source = /claude-mem|recent context/.test(t) ? 'claude-mem'
    : /context_window_protection|context-mode/.test(t) ? 'context-mode' : 'hook';
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  const head = source === 'context-mode' ? 'Reglas de uso de herramientas'
    : lines.find((l) => /recent context/.test(l)) || lines.find((l) => !l.startsWith('<')) || '';
  return { role: 'note', source, title: head.replace(/^#+\s*/, '').slice(0, 120), text: t.slice(0, NOTE_MAX), ts };
}

// La conversación como lista de mensajes para mostrarla como chat:
// { role: 'user' | 'assistant', text, ts } y { role: 'tools', ts, tools: [{ name, arg }] }
// (las herramientas seguidas de un mismo turno van juntas). ts es ISO o undefined.
// { role: 'note', source, title, text, ts }: contexto de hooks o resumen de compactación,
// que la vista muestra colapsado.
const IMG_EXT = /\.(png|jpe?g|gif|webp)$/i;

// Cola de Claude Code: lo que escribiste (desde cualquier dispositivo) y aún no recibe. Las líneas «queue-operation»
// son enqueue, dequeue (sale el primero, sin decir cuál) y remove (por contenido). Si una sesión murió con algo
// en cola, a los QUEUE_MAX deja de mostrarse.
const QUEUE_MAX = 30 * 60000;
// Un mensaje de otra sesión entra como «<cross-session-message from=… hop-chain=…>» y se quita con otros atributos:
// se comparan sin la etiqueta de apertura, o se quedaría en la cola y el dequeue siguiente sacaría al que no es.
const queueKey = (raw) => {
  const t = typeof raw === 'string' ? unpaste(raw) : raw;
  return typeof t === 'string' && t.startsWith('<') ? t.slice(t.indexOf('>') + 1) : t;
};
function applyQueue(queue, o, ts) {
  if (o.operation === 'enqueue') queue.push({ text: typeof o.content === 'string' ? unpaste(o.content) : '', ts });
  else if (o.operation === 'dequeue') queue.shift();
  else if (o.operation === 'remove') {
    // El informe de un subagente entra en cola sin contenido y sale con «<agent-message …>»: si no coincide nada, sale
    // ese hueco vacío. Si se quedara, el dequeue siguiente sacaría el hueco y no tu mensaje, que quedaría pegado al final.
    let i = queue.findIndex((q) => queueKey(q.text) === queueKey(o.content));
    if (i < 0) i = queue.findIndex((q) => !q.text);
    if (i >= 0) queue.splice(i, 1);
  }
  else queue.length = 0;
}

export function parseMessages(text) {
  const out = [], queue = [];
  let lastUser = null;
  for (const line of text.split('\n')) {
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    if (o.isSidechain) continue;
    const ts = typeof o.timestamp === 'string' ? o.timestamp : undefined;
    if (o.type === 'queue-operation') { applyQueue(queue, o, ts); continue; }
    const a = o.type === 'attachment' && o.attachment;
    if (a?.type === 'hook_additional_context' && a.hookEvent === 'SessionStart' && Array.isArray(a.content)) {
      for (const c of a.content) { const n = typeof c === 'string' && hookNote(c, ts); if (n) out.push(n); }
      continue;
    }
    // Respuesta de otra sesión de Claude (SendMessage entre sesiones): mensaje propio, no tuyo.
    if (!o.isMeta && a?.type === 'queued_command' && a.origin?.kind === 'peer') {
      const t = String(a.origin.body ?? a.prompt ?? '').replace(/^<cross-session-message[^>]*>\n?|\n?<\/cross-session-message>\s*$/g, '').trim();
      if (t) out.push({ role: 'peer', dir: 'in', name: String(a.origin.name || 'otra sesión'), text: t.slice(0, 20000), ts });
      continue;
    }
    const queued = !o.isMeta && queuedText(o);
    if (queued) {
      const imgs = Array.isArray(a.inlinedImagePaths) ? a.inlinedImagePaths.filter((f) => typeof f === 'string') : [];
      out.push({ role: 'user', text: queued, ts, ...(imgs.length ? { images: imgs } : {}) });
    }
    // Las rutas de las imágenes de un mensaje llegan aparte, en una línea «isMeta» con el mismo promptId.
    if (o.isMeta && o.type === 'user' && o.promptId && o.promptId === lastUser?.id && Array.isArray(o.message?.content)) {
      for (const b of o.message.content) {
        const f = b.type === 'text' && String(b.text).match(/^\[Image: source: (.+)\]$/)?.[1];
        if (f && IMG_EXT.test(f) && !lastUser.msg.images?.includes(f)) (lastUser.msg.images ||= []).push(f);
      }
    }
    if (o.isMeta || !o.message) continue;
    if (o.type === 'user') {
      const t = userText(o.message.content).trim();
      // El resumen puede llevar un preámbulo antes de COMPACT (p. ej. el aviso de contenido de artefactos).
      const at = t.indexOf(COMPACT);
      if (o.isCompactSummary || (at >= 0 && at < 1000)) out.push({ role: 'note', source: 'compact', title: 'Resumen de la conversación anterior', text: t.slice(Math.max(at, 0), NOTE_MAX), ts });
      else if (t) {
        const msg = { role: 'user', text: t, ts };
        out.push(msg);
        lastUser = { id: o.promptId, msg };
      }
    } else if (o.type === 'assistant' && Array.isArray(o.message.content)) {
      for (const b of o.message.content) {
        const said = narration(b);
        if (said) out.push({ role: 'assistant', text: said, summary: true, ts });
        else if (b.type === 'text' && b.text.trim()) out.push({ role: 'assistant', text: b.text.trim(), ts });
        else if (b.type === 'tool_use' && b.name === 'SendUserFile' && Array.isArray(b.input?.files)) {
          // Archivos que Claude te mandó (capturas, etc.): mensaje propio para verlos aunque se oculten las herramientas.
          out.push({ role: 'files', files: b.input.files.map(String).slice(0, 20), caption: String(b.input.caption || ''), ts });
        } else if (b.type === 'tool_use' && b.name === 'SendMessage' && typeof b.input?.message === 'string' && b.input.message.trim()) {
          // Lo que Claude le escribió a otra sesión: se ve como conversación, no escondido entre las herramientas.
          const name = String(b.input.to || '').replace(/\s*\[[^\]]*\]$/, '') || 'otra sesión';
          out.push({ role: 'peer', dir: 'out', name, text: b.input.message.trim().slice(0, 20000), ts });
        } else if (b.type === 'tool_use' && b.name === 'Read' && IMG_EXT.test(String(b.input?.file_path || ''))) {
          // Capturas que Claude abrió para revisarlas: también como miniaturas, aunque no las mande con SendUserFile.
          const f = String(b.input.file_path);
          const last = out[out.length - 1];
          if (last?.role === 'files' && last.seen) { if (!last.files.includes(f) && last.files.length < 20) last.files.push(f); }
          else out.push({ role: 'files', seen: true, files: [f], caption: '', ts });
        } else if (b.type === 'tool_use') {
          const i = b.input || {};
          let arg = String(i.command ?? i.file_path ?? i.pattern ?? i.description ?? i.url ?? i.query ?? i.code ?? '').replace(/\s+/g, ' ');
          if (arg.length > TOOL_LINE) arg = `${arg.slice(0, TOOL_LINE - 1)}…`;
          // El comando completo (sin recortar) para poder copiarlo desde el historial.
          const tool = { name: String(b.name), arg };
          if (typeof i.command === 'string' && i.command.trim()) tool.cmd = i.command.slice(0, 20000);
          else if (typeof i.code === 'string' && i.code.trim()) {   // ctx_execute y similares: código con su lenguaje
            tool.cmd = i.code.slice(0, 20000);
            tool.lang = String(i.language || '').slice(0, 30);
          }
          const last = out[out.length - 1];
          if (last?.role === 'tools') last.tools.push(tool);
          else out.push({ role: 'tools', ts, tools: [tool] });
        }
      }
    }
  }
  for (const q of queue) {
    const t = q.text.trim();   // «<task-notification>», avisos «[Cross-session …]» y similares no son tuyos
    if (t && !t.startsWith('<') && !t.startsWith('[Cross-session') && Date.now() - Date.parse(q.ts) < QUEUE_MAX) out.push({ role: 'user', text: t, ts: q.ts, queued: true });
  }
  return out;
}

// Última herramienta pedida que aún no tiene resultado (la que espera permiso): nombre, archivo/comando
// y, si es una edición, las líneas quitadas (-) y agregadas (+). null si no hay ninguna pendiente.
const DIFF_MAX = 12;
export function pendingTool(text) {
  const open = new Map();
  for (const line of text.split('\n')) {
    if (!line.includes('tool_')) continue;
    let o;
    try { o = JSON.parse(line); } catch { continue; }
    // Claude Code también copia lo ya enviado en líneas «api-request-blob»: solo cuentan las de la conversación.
    if (o.isSidechain || (o.type !== 'assistant' && o.type !== 'user') || !Array.isArray(o.message?.content)) continue;
    for (const b of o.message.content) {
      if (b.type === 'tool_use' && b.id) open.set(b.id, b);
      else if (b.type === 'tool_result') open.delete(b.tool_use_id);
    }
  }
  const b = [...open.values()].pop();
  if (!b) return null;
  const i = b.input || {};
  const out = { name: String(b.name) };
  const target = i.file_path ?? i.notebook_path ?? i.url ?? i.pattern;
  if (target) out.file = String(target);
  if (typeof i.command === 'string') out.cmd = i.command.slice(0, 2000);
  const edit = typeof i.old_string === 'string' ? i : Array.isArray(i.edits) ? i.edits[0] : null;
  const lines = (s, t) => String(s ?? '').split('\n').filter((l) => l.trim()).map((l) => ({ t, s: l.slice(0, 300) }));
  if (edit) out.diff = [...lines(edit.old_string, '-').slice(0, DIFF_MAX / 2), ...lines(edit.new_string, '+').slice(0, DIFF_MAX / 2)];
  else if (typeof i.content === 'string') out.diff = lines(i.content, '+').slice(0, DIFF_MAX);
  return out;
}

// Igual que render() pero estructurado; null si no se encuentra la transcripción.
// Con pending = true devuelve { list, pending } (la herramienta que espera permiso).
export function messages(pid, withPending = false) {
  if (!pid) return null;
  const file = transcriptPath(pid);
  if (!file) return null;
  const text = readTail(file);
  const list = parseMessages(text);
  if (!list.length) return null;
  return withPending ? { list, pending: pendingTool(text) } : list;
}
