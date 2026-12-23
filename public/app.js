/* global Terminal, FitAddon */
const $ = (s) => document.querySelector(s);
const api = async (url, opts = {}) => {
  const res = await fetch(url, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (!res.ok) throw Object.assign(new Error((await res.json().catch(() => ({}))).error || res.statusText), { status: res.status });
  return res.headers.get('content-type')?.includes('json') ? res.json() : res.text();
};
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATE = { waiting: 'Espera respuesta', working: 'Trabajando', agents: 'Esperando agente', idle: 'Libre', ended: 'Claude terminó', term: 'Terminal' };
// Etiqueta corta (a la derecha de cada fila, pestaña y panel).
const SHORT = { waiting: 'Espera', working: 'Trabaja', agents: 'Agente', idle: 'Libre', ended: 'Fin', term: 'Term' };
const ago = (ms) => {
  const s = Math.max(0, (Date.now() - ms) / 1000);
  return s < 10 ? 'ahora' : s < 60 ? `${Math.floor(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86400)} d`;
};
// Iconos (trazos estilo Lucide) para las plantillas de abajo.
const ICON = {
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  term: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
  detached: '<path d="M17 17H4a2 2 0 0 1-2-2V5c0-1.5 1-2 1-2"/><path d="M22 15V5a2 2 0 0 0-2-2H9"/><path d="M8 21h8"/><path d="M12 17v4"/><path d="m2 2 20 20"/>',
  waiting: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  working: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  idle: '<path d="M20 6 9 17l-5-5"/>',
  agents: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  ended: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  gear: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
  sparkle: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  play: '<path d="M6 3 20 12 6 21Z"/>',
  pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
  split: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M12 3v18"/>',
  'lay-grid': '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  'lay-cols': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  'lay-rows': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M21 9H3"/><path d="M21 15H3"/>',
  empty: '<path d="m7 11 2-2-2-2"/><path d="M11 13h4"/><rect width="18" height="18" x="3" y="3" rx="2"/>',
};
const icon = (n, c = 'i') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };

// ---------------- confirmaciones y avisos ----------------
// Diálogo propio en lugar de confirm()/alert() del navegador. askConfirm devuelve true solo si se pulsa la acción;
// Esc, tocar fuera o «Cancelar» devuelven false. Con danger la acción va en rojo y el foco queda en «Cancelar».
function askConfirm({ title, body = '', ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise((resolve) => {
    const d = $('#confirm'), okb = $('#confirm-ok'), cb = $('#confirm-cancel');
    $('#confirm-title').textContent = title;
    $('#confirm-body').textContent = body;
    $('#confirm-body').hidden = !body;
    okb.textContent = ok;
    okb.classList.toggle('danger', danger);
    cb.textContent = cancel || '';
    cb.hidden = !cancel;
    d.returnValue = '';
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.showModal();
    (danger && cancel ? cb : okb).focus();
  });
}
const showError = (body, title = 'No se pudo completar') => askConfirm({ title, body, ok: 'Entendido', cancel: null });
$('#confirm').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // tocar fuera = cancelar

// ---------------- tema ----------------
// theme: 'auto' (sigue al sistema) | 'light' | 'dark'. darkTerm: la terminal sigue oscura con el tema claro.
// officeTheme: 'app' (igual que la app) | 'light' | 'dark' → data-office en <html>.
const DARK_OS = matchMedia('(prefers-color-scheme: dark)');
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const termTheme = () => {
  const bg = cssVar('--term'), fg = cssVar('--term-text');
  return { background: bg, foreground: fg, cursor: cssVar('--term-accent'), cursorAccent: bg, selectionBackground: `${cssVar('--term-accent')}55` };
};
function applyTheme() {
  const t = store.get('theme', 'auto');
  const dark = t === 'dark' || (t === 'auto' && DARK_OS.matches);
  const r = document.documentElement;
  r.dataset.theme = dark ? 'dark' : 'light';
  if (!dark && store.get('darkTerm', '1') === '1') r.dataset.term = 'dark'; else delete r.dataset.term;
  const o = store.get('officeTheme', 'app');
  r.dataset.office = o === 'light' || o === 'dark' ? o : r.dataset.theme;
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0c0f13' : '#f2f4f6';
  for (const b of document.querySelectorAll('#theme-seg button')) b.setAttribute('aria-pressed', String(b.dataset.theme === t));
  for (const b of document.querySelectorAll('#office-theme-seg button')) b.setAttribute('aria-pressed', String(b.dataset.otheme === o));
  const th = termTheme();
  for (const x of tiles) x.term.options.theme = th; // se llama solo después de declarar tiles
}
DARK_OS.addEventListener('change', applyTheme);
// Otras ventanas de la app (p. ej. la oficina en ventana aparte) siguen el tema que elijas en esta.
window.addEventListener('storage', (e) => { if (e.key === 'theme' || e.key === 'darkTerm' || e.key === 'officeTheme') applyTheme(); });

// Explica en claro por qué falló la lista (fetch solo dice «Failed to fetch» / «Load failed»).
function connError(err) {
  if (navigator.onLine === false) return 'Tu celular no tiene internet. Reintentando…';
  if (!err.status) return 'No hay conexión con la laptop: revisa que esté encendida y que Tailscale esté activo. Reintentando…';
  if (err.status >= 502 && err.status <= 504) return 'La laptop responde, pero el servicio claude-remote no. En la laptop: systemctl --user restart claude-remote';
  if (err.status === 403) return 'Este dispositivo no tiene permiso (revisa ALLOWED_LOGINS / ALLOWED_IPS en el servicio).';
  return `Error del servidor: ${err.message}`;
}

// ---------------- lista ----------------
let lastSessions = [];

// Orden fijo (por creación del panel) para la barra lateral, la hoja de sesiones y los atajos: así no saltan.
const stableOrder = (list) => [...list].sort((a, b) => Number(a.pane.slice(1)) - Number(b.pane.slice(1)));
// Te necesita: espera respuesta en un menú o permiso, o cerró su turno con una pregunta en texto (ask).
const needsYou = (s) => s.state === 'waiting' || Boolean(s.ask);
// Celular: primero las que esperan respuesta y luego por actividad.
const urgentOrder = (list) => [...list].sort((a, b) => (needsYou(a) ? -1 : 0) - (needsYou(b) ? -1 : 0) || b.activity - a.activity);

// Filtro de la lista: todas, atención (espera respuesta), activas (trabajando o con agentes) y libres.
const FILTERS = {
  all: () => true,
  attention: needsYou,
  active: (s) => s.state === 'working' || s.state === 'agents',
  idle: (s) => s.state === 'idle',
};
let listFilter = FILTERS[store.get('listFilter', 'all')] ? store.get('listFilter', 'all') : 'all';

const LAPTOP = '<path d="M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z"/><path d="M20.054 15.987H3.946"/>';
const svg = (paths, c = 'i') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
const ROW_LABEL = { waiting: 'Espera', working: 'Trabaja', idle: 'Libre', ended: 'Terminó', term: 'Terminal' };
// Acciones de una fila: «Abrir en la laptop» si ninguna terminal la tiene abierta, y «Cerrar» salvo con Claude
// abierto en una terminal de la laptop (el servidor no lo cierra, para no cortarle la sesión a quien la usa).
const rowActs = (s) => ({ laptop: !s.attached && s.state !== 'ended', close: !s.attached || s.state === 'term' || s.state === 'ended' });

// Fila v2: 1) estado · nombre · laptop · hora  2) estado en su color + resumen  3) target · cuenta · modelo · ctx · rama
// y, si espera respuesta, las opciones que Claude muestra para responder sin abrirla.
// Respuestas de la fila: las opciones reales, cortas en línea y largas una por renglón. Las de varias respuestas, o un menú
// que no se pudo leer, y escribir otra respuesta, se responden abriendo la sesión (sin data-choice el clic abre la fila).
// Enlace del /login (solo https: la URL sale de la pantalla del panel).
const loginLink = (p, cls) => (/^https:\/\//.test(p.url || '') ? `<a class="${cls}" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Abrir la página de login</a>` : '');
function repliesHtml(s) {
  const p = s.prompt, opts = p?.options || [];
  if (p?.kind === 'login') return `<div class="replies one">${loginLink(p, 'login-link')}</div>`;
  if (!opts.length || p.multi) return '<div class="replies one"><button type="button">Abrir para responder</button></div>';
  const texts = opts.map((o) => optLabel(p, o, true));
  const inline = p.kind === 'permission' || p.kind === 'review';
  return `<div class="replies${inline ? '' : ' one'}" style="--n:${inline ? (opts.length === 4 ? 2 : Math.min(opts.length, 3)) : 1}">${opts.map((o, i) => (p.kind === 'ask' && ASK_FIXED.some(([re]) => re.test(o)) ? '' : `<button type="button" data-choice="${i + 1}" title="${esc(`${o}${p.details?.[i] ? `\n${p.details[i]}` : ''}`)}"><b>${i + 1}</b> ${esc(texts[i])}</button>`)).join('')}</div>`;
}
function rowHtml(s, i, compact = false) {
  const st = s.status || {};
  const label = s.ask ? 'Pregunta' : s.state === 'agents' ? (s.agents > 1 ? `${s.agents} agentes` : 'Agente') : ROW_LABEL[s.state];
  const l3 = s.state === 'term' ? [s.target, short(s.cwd || '')] : [s.target, s.account, st.model, st.ctxPct != null && `ctx ${st.ctxPct}%`, st.branch];
  const a = rowActs(s);
  const replies = s.state === 'waiting' && !compact ? repliesHtml(s) : '';
  const lapBtn = (cls) => `<button type="button" class="open-laptop${cls}" title="Abrir en la laptop" aria-label="Abrir en la laptop">${svg(LAPTOP)}${cls ? '<span>Laptop</span>' : ''}</button>`;
  const closeBtn = (cls) => `<button type="button" class="close-pane${cls}" title="Cerrar la sesión" aria-label="Cerrar la sesión">${svg(ICON.x)}${cls ? '<span>Cerrar</span>' : ''}</button>`;
  return `
    <li class="card${compact ? ' compact' : ''}" data-st="${s.ask ? 'waiting' : s.state}" data-pane="${esc(s.pane)}"${DESK.matches && !compact ? ' draggable="true"' : ''}>
      ${compact ? '' : `<div class="row-acts">${a.laptop ? lapBtn(' big') : ''}${a.close ? closeBtn(' big') : ''}</div>`}
      <div class="row-main">
        <div class="l1"><i class="sq"></i><span class="name">${esc(s.title || s.project)}</span>${s.attached ? `<span title="Abierta en una terminal de la laptop">${svg(LAPTOP, 'i lap')}</span>` : ''}<span class="when">${ago(s.activity)}</span>${compact ? '' : `<span class="hov">${a.laptop ? lapBtn('') : ''}${a.close ? closeBtn('') : ''}</span><span class="slot"></span><button type="button" class="split-btn" title="Agregar a la vista dividida${i < 9 ? ` · Alt+${i + 1} la abre` : ''}" aria-label="Agregar a la vista dividida">+</button>`}</div>
        <div class="rbody">
          <div class="l2"><span class="st">${esc(label)}</span><span class="sum">${esc(s.ask || s.summary || '')}</span></div>
          <div class="l3" title="${esc(s.cwd || '')}">${l3.filter(Boolean).map(esc).join(' · ')}</div>
          ${replies}
        </div>
      </div>
    </li>`;
}

function renderList() {
  if (rowGesture || $('#sessions .card.swiped')) return; // no borrar una fila abierta o a medio deslizar
  const list = lastSessions;
  const shown = (DESK.matches ? stableOrder(list) : urgentOrder(list));
  const filtered = shown.filter(FILTERS[listFilter]);
  const order = stableOrder(list).map((s) => s.pane);
  $('#sessions').innerHTML = !list.length
    ? `<li class="empty"><span class="logo big" aria-hidden="true">&gt;_</span><strong>No hay sesiones de Claude en tmux</strong><span>Crea una con “+” o lanza <code>ct</code> en la laptop.</span></li>`
    : filtered.length ? filtered.map((s) => rowHtml(s, order.indexOf(s.pane))).join('')
      : '<li class="none">Ninguna sesión en este filtro.</li>';
  for (const b of $('#filters').children) {
    b.setAttribute('aria-selected', String(b.dataset.f === listFilter));
    b.querySelector('.n').textContent = list.filter(FILTERS[b.dataset.f]).length || (b.dataset.f === 'all' ? '0' : '');
  }
  const waiting = list.filter(FILTERS.attention).length;
  $('#list-title').textContent = `Sesiones · ${list.length}`;
  $('#list-att').textContent = split.length > 1 ? `${split.length} en vista` : waiting ? `${waiting} atención` : '';
  $('#list-att').style.color = split.length > 1 ? 'var(--muted)' : '';
}
$('#filters').addEventListener('click', (e) => {
  const f = e.target.closest('button')?.dataset.f;
  if (!f || f === listFilter) return;
  listFilter = f; store.set('listFilter', f);
  renderList(); updateTermInfo();
});

async function refresh() {
  const asked = Date.now();
  try {
    const list = await api('/api/sessions');
    const before = sessionOf(currentPane);
    lastSessions = list;
    $('#status').textContent = '';
    $('#list-foot').classList.remove('off');
    if (!tiles.length) { $('#conn').className = 'dot on'; $('#conn').textContent = 'conectado'; }
    renderList();
    const waiting = list.filter(needsYou).length;
    document.title = waiting ? `(${waiting}) Claude Remote` : 'Claude Remote';
    // Y en el ícono de la app instalada.
    if (navigator.setAppBadge) (waiting ? navigator.setAppBadge(waiting) : navigator.clearAppBadge()).catch(() => {});
    // Pestañas de sesiones que ya no existen.
    const alive = new Set(list.map((s) => s.pane));
    if (openTabs.some((p) => !alive.has(p))) { openTabs = openTabs.filter((p) => alive.has(p) || tiles.some((t) => t.pane === p && t.born >= asked)); saveTabs(); }
    // Igual con la vista recordada: tmux reusa los números de panel al reiniciarse.
    const stale = Object.keys(paneViews).filter((p) => !alive.has(p) && !tiles.some((t) => t.pane === p));
    if (stale.length) { stale.forEach((p) => delete paneViews[p]); savePaneViews(); }
    // Una terminal cuyo panel ya no existe (se cerró) sale de la vista en vez de reintentar para siempre.
    // Solo las abiertas antes de pedir la lista: una recién creada aún puede no venir en ella.
    const gone = tiles.filter((t) => t.born < asked && !list.some((s) => s.pane === t.pane)).map((t) => t.pane);
    if (gone.length) closeGone(gone);
    $('#term-empty strong').textContent = list.length ? 'Elige una sesión' : 'No hay sesiones de Claude en tmux';
    $('#term-empty .hint').innerHTML = list.length ? EMPTY_HINT : 'Crea una con “+” o lanza <code>ct</code> en la laptop.';
    if ($('#switcher').open) renderSwitcher();
    updateTermInfo();
    // Claude arrancó (o se retomó) en la sesión que se está viendo: pasa al chat si no se eligió vista.
    const cur = sessionOf(currentPane);
    if (before && cur && noClaude(before) && !noClaude(cur) && viewOf(currentPane) !== sessionView) setView(viewOf(currentPane), false);
    chatOnRefresh();
  } catch (err) {
    $('#status').textContent = connError(err);
    $('#list-foot').classList.add('off');
    if (!tiles.length) { $('#conn').className = 'dot off'; $('#conn').textContent = 'desconectado'; }
  }
}

// backToOffice: la sesión se abrió tocándola en la oficina; Atrás vuelve a la oficina en vez de a la lista.
let backToOffice = false;
function showList() {
  const toOffice = backToOffice;
  backToOffice = false;
  closeTerms();
  refresh();
  if (toOffice) window.office?.open();
}

// Abre una sesión sin que hayas tocado la página (aviso push o enlace ?pane=). Chrome en Android salta con Atrás
// las entradas de historial creadas sin un toque, así que Atrás cerraba la app. CloseWatcher sí atrapa ese Atrás.
let backWatcher = null;
function openFromOutside(pane) {
  backToOffice = false;
  const same = pane === currentPane && tiles.some((t) => t.pane === pane);
  if (DESK.matches) return same || openPane(pane, false);
  history.replaceState(null, '', '/');
  if (!('CloseWatcher' in window)) {
    if (same) history.pushState({ pane }, '', `?pane=${encodeURIComponent(pane)}`);
    else openPane(pane, true);
    return;
  }
  if (!same) openPane(pane, false);
  history.replaceState(null, '', `?pane=${encodeURIComponent(pane)}`);
  backWatcher?.destroy();
  const w = backWatcher = new CloseWatcher();
  w.onclose = () => { if (backWatcher !== w) return; backWatcher = null; history.replaceState(null, '', '/'); showList(); };
}

async function openOnLaptop(pane) {
  try { await api(`/api/panes/${encodeURIComponent(pane)}/open`, { method: 'POST' }); } catch (err) { showError(err.message, 'No se pudo abrir en la laptop'); }
  refresh();
}
async function closeSession(pane) {
  const s = sessionOf(pane);
  const aviso = s?.state === 'term' ? '\n\nEs una terminal: se corta lo que esté corriendo en ella.' : s?.state === 'ended' ? '\n\nClaude ya terminó; solo se cierra el shell que quedó.' : s?.state === 'working' ? '\n\nOjo: está trabajando y se cortará lo que esté haciendo.' : '';
  const guardada = s?.state === 'term' ? '' : 'La conversación queda guardada (ct -- --resume).';
  if (!(await askConfirm({ title: `¿Cerrar ${s?.title || s?.project || 'la sesión'}?`, body: `${s?.target ? `${s.target}\n` : ''}${guardada}${aviso}`.trim(), ok: 'Cerrar', danger: true }))) return;
  try { await api(`/api/panes/${encodeURIComponent(pane)}`, { method: 'DELETE' }); } catch (err) { showError(err.message, 'No se pudo cerrar la sesión'); }
  refresh();
}
// Responder el menú que Claude muestra (desde la lista o el chat). El servidor comprueba que esa opción siga en pantalla.
// «Escribir otra respuesta», «Hablarlo con Claude» y el «No» de un permiso dejan el cursor en el cuadro de texto para explicar.
async function answer(pane, key, fromList = false) {
  vibrate();
  const p = sessionOf(pane)?.prompt, o = p?.options?.[Number(key) - 1];
  try { await api(`/api/panes/${encodeURIComponent(pane)}/choice`, { method: 'POST', body: JSON.stringify({ key, label: o }) }); } catch (err) { flash(`No se pudo responder: ${err.message}`); refresh(); return; }
  if (o && wantsText(p, o)) {
    if (fromList) openPane(pane, true);
    setTimeout(() => $('#prompt-text').focus(), fromList ? 300 : 0);
  }
  setTimeout(refresh, 400); setTimeout(refresh, 1200);
}

$('#sessions').addEventListener('click', (e) => {
  const card = e.target.closest('.card');
  if (!card) return;
  if (suppressRowClick) { suppressRowClick = false; return; }
  const open = $('#sessions .card.swiped');
  if (open && !e.target.closest('.row-acts')) { closeSwipe(); return; } // tocar con una fila abierta solo la cierra
  const pane = card.dataset.pane;
  if (e.target.closest('.split-btn')) return toggleSplit(pane);
  const choice = e.target.closest('[data-choice]');
  if (choice) return answer(pane, choice.dataset.choice, true);
  if (e.target.closest('.open-laptop')) { closeSwipe(); return openOnLaptop(pane); }
  if (e.target.closest('.close-pane')) { closeSwipe(); return closeSession(pane); }
  openPane(pane, true);
});

// Celular: deslizar una fila a la izquierda deja ver Laptop/Cerrar; mantenerla presionada 500 ms abre la hoja de acciones.
let rowGesture = null, suppressRowClick = false;
function closeSwipe() {
  for (const c of document.querySelectorAll('#sessions .card.swiped')) { c.classList.remove('swiped'); c.querySelector('.row-main').style.transform = ''; }
}
$('#sessions').addEventListener('pointerdown', (e) => {
  if (DESK.matches || e.pointerType === 'mouse' || e.button) return;
  const card = e.target.closest('.card');
  if (!card || e.target.closest('button')) return;
  const acts = card.querySelector('.row-acts');
  const width = acts ? acts.offsetWidth : 0;
  const g = rowGesture = { card, x: e.clientX, y: e.clientY, width, base: card.classList.contains('swiped') ? -width : 0, moving: false };
  g.hold = setTimeout(() => {
    if (rowGesture !== g || g.moving) return;
    rowGesture = null; suppressRowClick = true;
    navigator.vibrate?.(15);
    openRowSheet(card.dataset.pane);
  }, 500);
});
$('#sessions').addEventListener('pointermove', (e) => {
  const g = rowGesture;
  if (!g) return;
  const dx = e.clientX - g.x, dy = e.clientY - g.y;
  if (!g.moving) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { clearTimeout(g.hold); rowGesture = null; return; } // es scroll
    if (Math.abs(dx) < 10 || !g.width) return;
    g.moving = true; clearTimeout(g.hold);
    if (!g.card.classList.contains('swiped')) closeSwipe();
    g.card.classList.add('dragx');
  }
  const x = Math.min(0, Math.max(-g.width, g.base + dx));
  g.card.querySelector('.row-main').style.transform = `translateX(${x}px)`;
  g.last = x;
});
function endRowGesture() {
  const g = rowGesture;
  rowGesture = null;
  if (!g) return;
  clearTimeout(g.hold);
  if (!g.moving) return;
  suppressRowClick = true; setTimeout(() => { suppressRowClick = false; }, 350);
  g.card.classList.remove('dragx');
  const open = g.last < -g.width / 2;
  g.card.classList.toggle('swiped', open);
  g.card.querySelector('.row-main').style.transform = open ? `translateX(${-g.width}px)` : '';
}
$('#sessions').addEventListener('pointerup', endRowGesture);
$('#sessions').addEventListener('pointercancel', endRowGesture);
// Tocar fuera de la lista cierra la fila abierta.
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#sessions .card.swiped')) closeSwipe(); });

// Hoja de acciones de una fila: abrir, laptop, retomar (si Claude terminó), copiar target y cerrar.
let sheetPane = null;
function openRowSheet(pane) {
  const s = sessionOf(pane);
  if (!s) return;
  sheetPane = pane;
  const a = rowActs(s);
  $('#row-sheet-title').textContent = s.title || s.project;
  $('#row-sheet .acts').innerHTML = [
    `<button type="button" data-act="open">${s.state === 'ended' ? 'Retomar o empezar otra' : 'Abrir'}</button>`,
    a.laptop ? '<button type="button" data-act="laptop">Abrir en la laptop</button>' : '',
    `<button type="button" data-act="copy">Copiar target <span class="muted">${esc(s.target)}</span></button>`,
    a.close ? '<button type="button" data-act="close" class="danger">Cerrar la sesión</button>' : '',
  ].join('');
  $('#row-sheet').showModal();
}
$('#row-sheet').addEventListener('click', async (e) => {
  if (e.target === e.currentTarget || e.target.closest('#btn-close-row-sheet')) { $('#row-sheet').close(); return; }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  $('#row-sheet').close();
  const s = sessionOf(sheetPane);
  if (act === 'open') openPane(sheetPane, true);
  if (act === 'laptop') openOnLaptop(sheetPane);
  if (act === 'close') closeSession(sheetPane);
  if (act === 'copy' && s) flash(await copyText(s.target, document.body) ? `Copiado: ${s.target}` : 'No se pudo copiar');
});

// ---------------- terminal ----------------
// Cada Tile es una terminal xterm conectada a un panel de tmux. En el celular hay una; en escritorio,
// hasta MAX_TILES lado a lado (split). La que tiene el foco recibe las teclas, el prompt y las acciones del encabezado.
const DESK = matchMedia('(min-width: 1024px)');
const MAX_TILES = 4;
const EMPTY_HINT = $('#term-empty .hint').innerHTML;
let tiles = [], focused = null, currentPane = null;
let split = []; // paneles elegidos para verse juntos (solo escritorio)

const IS_MAC = /Mac|iP(hone|ad|od)/.test(navigator.platform);

class Tile {
  constructor(pane) {
    this.pane = pane;
    this.born = Date.now();
    this.el = document.createElement('div');
    this.el.className = 'tile';
    this.el.dataset.pane = pane;
    this.el.innerHTML = `<div class="tile-bar" draggable="true" title="Arrastra para intercambiar"><span class="grip" aria-hidden="true">⠿</span><i class="sq"></i><span class="tile-name"></span><span class="tile-st"></span><span class="tile-alt"></span><button type="button" class="tile-close" title="Quitar de la vista dividida" aria-label="Quitar de la vista dividida">✕</button></div><div class="tile-term"></div>`;
    $('#tiles').append(this.el);
    this.term = new Terminal({
      fontSize: fontSize(), fontFamily: '"IBM Plex Mono", ui-monospace, Menlo, monospace',
      cursorBlink: true, scrollback: 2000, allowProposedApi: true, theme: termTheme(),
    });
    this.fit = new FitAddon.FitAddon();
    this.term.loadAddon(this.fit);
    this.term.open(this.el.querySelector('.tile-term'));
    this.term.onData((d) => this.send(d));
    this.term.parser.registerOscHandler(52, (d) => { copyOsc52(d); return true; });
    // xterm convierte Ctrl+V en \x16 y cancela el pegado: se lo deja al navegador, que dispara «paste».
    this.term.attachCustomKeyEventHandler((e) => IS_MAC || !(e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey && e.code === 'KeyV'));
    this.term.registerLinkProvider({ provideLinks: (y, cb) => imageLinks(this.term, y, cb) });
    this.term.textarea?.addEventListener('focus', () => focusTile(this));
    this.scrollWith();
    this.el.addEventListener('pointerdown', (e) => { if (!e.target.closest('.tile-close')) focusTile(this); });
    this.el.querySelector('.tile-close').addEventListener('click', () => toggleSplit(this.pane));
    const bar = this.el.querySelector('.tile-bar');
    bar.addEventListener('dragstart', (e) => startDrag(e, this.pane, this.el));
    bar.addEventListener('dragend', endDrag);
    // Soltar otra terminal (o una tarjeta de la lista) encima: toma este lugar.
    this.el.addEventListener('dragover', (e) => {
      if (!dragPane || dragPane === this.pane) return;
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      this.el.classList.add('drop');
    });
    this.el.addEventListener('dragleave', (e) => { if (!this.el.contains(e.relatedTarget)) this.el.classList.remove('drop'); });
    this.el.addEventListener('drop', (e) => {
      e.preventDefault(); this.el.classList.remove('drop');
      if (dragPane) placePane(dragPane, this.pane);
    });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el.querySelector('.tile-term'));
    requestAnimationFrame(() => { if (!this.closed) { this.resize(); this.connect(); } });
  }

  resize() {
    if (this.closed || !this.el.offsetParent) return; // oculta (lista en el celular o vista Chat)
    try { this.fit.fit(); } catch { return; }
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'r', c: this.term.cols, r: this.term.rows }));
  }

  // Scroll con la rueda o el dedo. tmux deja la terminal en pantalla alterna, sin historial propio: xterm convertiría
  // la rueda en flechas (que Claude toma como historial de prompts) y el dedo no movería nada. Se manda al servidor,
  // que desplaza el panel (Claude con su propia rueda, un shell con el historial de tmux).
  scrollWith() {
    const box = this.el.querySelector('.tile-term');
    let acc = 0, timer = 0, sentAt = 0, lastY = null;
    const lineH = () => (this.term.element?.querySelector('.xterm-screen')?.offsetHeight || box.clientHeight) / this.term.rows || 16;
    // Un mensaje cada SEND_MS como mucho: cada uno hace que Claude redibuje y mande la pantalla, y a 60 por segundo
    // el celular se atasca.
    const SEND_MS = 40;
    const flush = () => {
      timer = 0; sentAt = performance.now();
      const n = Math.trunc(acc / lineH());
      if (!n) return;
      acc -= n * lineH();
      if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'w', n }));
    };
    const push = (px) => {
      acc += px;
      if (timer) return;
      const wait = SEND_MS - (performance.now() - sentAt);
      if (wait <= 0) flush(); else timer = setTimeout(flush, wait);
    };
    this.term.attachCustomWheelEventHandler((e) => {
      if (e.ctrlKey || e.shiftKey || !e.deltaY) return true; // zoom del navegador / scroll horizontal
      e.preventDefault();
      push(-e.deltaY * (e.deltaMode === 1 ? lineH() : e.deltaMode === 2 ? box.clientHeight : 1));
      return false;
    });
    // Dedo: cada línea recorrida cuenta TOUCH_SPEED veces y al soltar sigue con inercia, como el scroll nativo.
    const TOUCH_SPEED = 3;
    let vel = 0, lastT = 0, fling = 0;
    const stopFling = () => { cancelAnimationFrame(fling); fling = 0; };
    box.addEventListener('touchstart', (e) => {
      stopFling(); vel = 0; acc = 0;
      lastY = e.touches.length === 1 ? e.touches[0].clientY : null; lastT = e.timeStamp;
    }, { capture: true, passive: true });
    box.addEventListener('touchmove', (e) => {
      if (lastY === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY, dy = (y - lastY) * TOUCH_SPEED, dt = Math.max(e.timeStamp - lastT, 1);
      vel = 0.8 * (dy / dt) + 0.2 * vel; // px/ms, suavizada
      push(dy); lastY = y; lastT = e.timeStamp; // dedo hacia abajo = ver lo anterior
      e.preventDefault(); e.stopPropagation();
    }, { capture: true, passive: false });
    box.addEventListener('touchend', (e) => {
      if (lastY === null) return;
      lastY = null;
      if (e.timeStamp - lastT > 100 || Math.abs(vel) < 0.3) return; // se detuvo antes de soltar
      let t = performance.now();
      const step = (now) => {
        const dt = now - t; t = now;
        push(vel * dt); vel *= Math.pow(0.996, dt);
        fling = Math.abs(vel) > 0.05 ? requestAnimationFrame(step) : 0;
      };
      fling = requestAnimationFrame(step);
    }, { capture: true, passive: true });
  }

  send(d) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'i', d })); }

  // Texto + Enter en un solo paso: el servidor los manda seguidos, sin que se mezcle lo que envíe otro dispositivo.
  sendPrompt(d, img) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'p', d, img })); }

  // Le dice al servidor si esta página está a la vista (los push se callan solo entonces) y si se ve la terminal
  // (en Chat no debe imponer su tamaño a los demás dispositivos).
  syncSeen() { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'v', see: !document.hidden, size: !document.hidden && Boolean(this.el.offsetParent) })); }

  // Con window-size latest manda el último cliente que escribió: esto recupera el tamaño de esta terminal.
  claim() { this.syncSeen(); if (this.el.offsetParent && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'f' })); }

  connect() {
    clearTimeout(this.retry);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const sock = this.ws = new WebSocket(`${proto}://${location.host}/ws?pane=${encodeURIComponent(this.pane)}&cols=${this.term.cols}&rows=${this.term.rows}${this.el.offsetParent ? '' : '&nosize=1'}`);
    sock.onopen = () => { this.el.classList.remove('off'); updateConn(); this.term.reset(); this.resize(); this.syncSeen(); };
    sock.onmessage = (e) => this.term.write(e.data);
    sock.onclose = () => {
      this.el.classList.add('off'); updateConn();
      // Reintenta mientras la terminal siga a la vista.
      if (sock === this.ws && !this.closed && !document.hidden) this.retry = setTimeout(() => this.connect(), 1500);
    };
  }

  destroy() {
    this.closed = true;
    clearTimeout(this.retry);
    this.ro.disconnect();
    if (this.ws) { const s = this.ws; this.ws = null; s.close(); }
    this.term.dispose();
    this.el.remove();
  }
}

// ---------------- imágenes ----------------
// Rutas absolutas (o con ~/) a png/jpg/gif/webp. No toma el punto final de una frase ni «a.png.bak».
const IMG_RE = /(?<![\w./~-])(?:~\/|\/)[^\s'"`<>()[\]{}|*?,;]*?\.(?:png|jpe?g|gif|webp)(?![\w-]|\.\w)/gi;

// Enlaces de la terminal: une las filas que xterm partió (isWrapped) y mapea cada carácter a su celda,
// así una ruta larga partida en dos filas sigue siendo un solo enlace.
function imageLinks(term, y, cb) {
  const buf = term.buffer.active;
  let first = y - 1, last = y - 1;
  while (first > 0 && buf.getLine(first)?.isWrapped) first--;
  while (buf.getLine(last + 1)?.isWrapped) last++;
  if (last - first > 30) return cb(undefined);
  let text = ''; const pos = [];
  for (let r = first; r <= last; r++) {
    const line = buf.getLine(r);
    for (let x = 0; x < line.length; x++) {
      const cell = line.getCell(x);
      if (!cell || cell.getWidth() === 0) continue; // segunda mitad de un carácter ancho
      const ch = cell.getChars() || ' ';
      text += ch;
      for (let k = 0; k < ch.length; k++) pos.push({ x: x + 1, y: r + 1 });
    }
  }
  const links = [];
  for (const m of text.matchAll(IMG_RE)) {
    const start = pos[m.index], end = pos[m.index + m[0].length - 1];
    if (start.y > y || end.y < y) continue;
    links.push({ range: { start, end }, text: m[0], decorations: { underline: true, pointerCursor: true }, activate: () => openImage(m[0], termImages(term)) });
  }
  cb(links.length ? links : undefined);
}

// Visor: al abrir una imagen se arma una galería con las de ese mensaje del chat (o las de la terminal). Se pasa de una
// a otra deslizando, con las flechas o con las miniaturas, sin cerrarlo.
const gallery = { list: [], i: 0 };
const imgUrl = (p) => `/api/image?path=${encodeURIComponent(p)}`;
const uniq = (list) => [...new Set(list)];

// Imágenes del mensaje al que pertenece el enlace, en orden. Las de partes plegadas u ocultas no cuentan.
const messageImages = (link) => uniq([...link.closest('.mi').querySelectorAll('.img-link')]
  .filter((el) => el.checkVisibility?.() ?? true).map((el) => el.dataset.img));

// Imágenes que aparecen en una terminal, en orden (une las filas que xterm partió).
function termImages(term) {
  const buf = term.buffer.active;
  let text = '';
  for (let r = 0; r < buf.length; r++) {
    const line = buf.getLine(r);
    text += (r && !line.isWrapped ? '\n' : '') + line.translateToString(!buf.getLine(r + 1)?.isWrapped);
  }
  return uniq([...text.matchAll(IMG_RE)].map((m) => m[0]));
}

function openImage(p, list = [p]) {
  gallery.list = list.includes(p) ? list : [p];
  const many = gallery.list.length > 1;
  for (const id of ['#viewer-prev', '#viewer-next', '#viewer-count', '#viewer-strip']) $(id).classList.toggle('hidden', !many);
  $('#viewer-strip').innerHTML = many ? gallery.list.map((f, i) => `<button type="button" data-i="${i}" title="${esc(f)}" aria-label="${esc(f.split('/').pop())}"><img loading="lazy" alt="" src="${esc(imgUrl(f))}"></button>`).join('') : '';
  if (!$('#viewer').open) $('#viewer').showModal();
  showImage(gallery.list.indexOf(p));
}

function showImage(i) {
  const n = gallery.list.length;
  gallery.i = (i + n) % n;
  const p = gallery.list[gallery.i];
  const img = $('#viewer-img'), err = $('#viewer-err');
  $('#viewer-name').textContent = p.split('/').pop();
  $('#viewer-name').title = p;
  $('#viewer-count').textContent = `${gallery.i + 1} / ${n}`;
  for (const b of $('#viewer-strip').children) {
    const on = Number(b.dataset.i) === gallery.i;
    b.setAttribute('aria-current', String(on));
    if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  err.classList.add('hidden'); img.classList.remove('hidden'); img.classList.add('loading');
  zoomReset();
  const src = `${imgUrl(p)}&t=${Date.now()}`;
  img.onload = () => img.classList.remove('loading');
  img.onerror = async () => {
    img.classList.add('hidden');
    let msg = 'No se pudo cargar la imagen';
    try { msg = (await (await fetch(src)).json()).error || msg; } catch { /* sin detalle */ }
    if (gallery.list[gallery.i] !== p) return; // ya se pasó a otra
    err.textContent = `${msg}: ${p}`; err.classList.remove('hidden');
  };
  img.src = src;
}
const stepImage = (d) => { if (gallery.list.length > 1) showImage(gallery.i + d); };

// Zoom: pellizco, rueda, +/- o un toque (alterna entre ajustada y ampliada). Ampliada, arrastrar la mueve.
const zoom = { s: 1, x: 0, y: 0 };
const MAX_ZOOM = 10;
function zoomPaint(dx = 0) {
  const img = $('#viewer-img'), box = $('#viewer-body');
  const mx = Math.max(0, (img.offsetWidth * zoom.s - box.clientWidth) / 2), my = Math.max(0, (img.offsetHeight * zoom.s - box.clientHeight) / 2);
  zoom.x = Math.min(mx, Math.max(-mx, zoom.x)); zoom.y = Math.min(my, Math.max(-my, zoom.y));
  img.style.transform = zoom.s === 1 && !dx ? '' : `translate(${zoom.x + dx}px, ${zoom.y}px) scale(${zoom.s})`;
  img.classList.toggle('zoom', zoom.s > 1);
}
function zoomReset() { zoom.s = 1; zoom.x = zoom.y = 0; zoomPaint(); }
// (px, py): punto que queda fijo, medido desde el centro del visor.
function zoomTo(s, px = 0, py = 0) {
  s = Math.min(MAX_ZOOM, Math.max(1, s));
  const k = s / zoom.s;
  zoom.x = px - (px - zoom.x) * k; zoom.y = py - (py - zoom.y) * k; zoom.s = s;
  zoomPaint();
}
const fromCenter = (x, y) => { const r = $('#viewer-body').getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };

const fingers = new Map(); // pointerId → última posición
let drag = null;           // gesto en curso
const pinch = () => {
  const [a, b] = [...fingers.values()];
  return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};
$('#viewer-body').addEventListener('pointerdown', (e) => {
  if (e.button || e.target.closest('button') || fingers.size > 1) return;
  e.currentTarget.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (fingers.size === 1) drag = { x0: e.clientX, y0: e.clientY, t: Date.now(), moved: false, multi: false, onImg: e.target.id === 'viewer-img' };
  else { drag.multi = true; drag.pinch = pinch(); zoomPaint(); }
});
$('#viewer-body').addEventListener('pointermove', (e) => {
  const was = fingers.get(e.pointerId);
  if (!was || !drag) return;
  const at = { x: e.clientX, y: e.clientY };
  fingers.set(e.pointerId, at);
  if (fingers.size === 2) {
    const now = pinch(), old = drag.pinch;
    zoom.x += now.x - old.x; zoom.y += now.y - old.y;
    zoomTo(zoom.s * now.d / old.d, ...fromCenter(now.x, now.y));
    drag.pinch = now;
    return;
  }
  const dx = at.x - drag.x0;
  if (Math.hypot(dx, at.y - drag.y0) > 8) drag.moved = true;
  if (!drag.moved) return;
  if (zoom.s > 1) { zoom.x += at.x - was.x; zoom.y += at.y - was.y; zoomPaint(); }
  else if (!drag.multi && gallery.list.length > 1) zoomPaint(dx);
});
function fingerUp(e) {
  if (!fingers.delete(e.pointerId) || fingers.size) return;
  const g = drag; drag = null;
  const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
  if (zoom.s === 1) zoomPaint(); // vuelve a su sitio si no se pasó de imagen
  if (e.type === 'pointercancel' || g.multi) return;
  if (!g.moved) {
    if (!g.onImg) return;
    const img = $('#viewer-img');
    if (zoom.s > 1) zoomReset();
    else zoomTo(Math.max(2, Math.min(5, img.naturalWidth / (img.offsetWidth || 1))), ...fromCenter(e.clientX, e.clientY));
  } else if (zoom.s === 1 && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > (Date.now() - g.t < 300 ? 30 : 80)) stepImage(dx < 0 ? 1 : -1);
}
$('#viewer-body').addEventListener('pointerup', fingerUp);
$('#viewer-body').addEventListener('pointercancel', fingerUp);
$('#viewer-body').addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomTo(zoom.s * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.002)), ...fromCenter(e.clientX, e.clientY));
}, { passive: false });
$('#viewer-prev').addEventListener('click', () => stepImage(-1));
$('#viewer-next').addEventListener('click', () => stepImage(1));
$('#viewer-strip').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showImage(Number(b.dataset.i)); });
$('#viewer').addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'ArrowLeft') stepImage(-1);
  else if (e.key === 'ArrowRight') stepImage(1);
  else if (e.key === '+' || e.key === '=') zoomTo(zoom.s * 1.4);
  else if (e.key === '-') zoomTo(zoom.s / 1.4);
  else if (e.key === '0') zoomReset();
  else return;
  e.preventDefault();
});
$('#viewer').addEventListener('close', () => { fingers.clear(); drag = null; $('#viewer-strip').innerHTML = ''; });
window.addEventListener('resize', () => { if ($('#viewer').open) zoomPaint(); });
$('#btn-close-viewer').addEventListener('click', () => $('#viewer').close());
$('#btn-viewer-download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = $('#viewer-img').src; a.download = gallery.list[gallery.i].split('/').pop();
  document.body.append(a); a.click(); a.remove();
});

// Historial: convierte las URLs y las rutas de imagen del texto ya pintado en enlaces.
// Las URLs van primero en la alternancia: así https://x.com/a.png abre la página, no el visor local.
const URL_RE = /https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}*]/gi;
// Documentos .md nombrados por su ruta (absoluta, con ~ o relativa a la carpeta de la sesión): se abren en el visor.
const DOC_RE = /(?<![\w./~@:-])(?:~\/|\/)?(?:[\w.@-]+\/)*[\w.-]+\.(?:md|markdown)(?![\w-]|\.\w)/gi;
const LINK_RE = new RegExp(`${URL_RE.source}|${IMG_RE.source}|${DOC_RE.source}`, 'gi');
function linkImages(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement.closest('a, button, .img-link, .doc-link') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.data.search(LINK_RE) >= 0) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const frag = document.createDocumentFragment(); let at = 0;
    for (const m of n.data.matchAll(LINK_RE)) {
      frag.append(n.data.slice(at, m.index));
      const a = document.createElement('a');
      if (/^https?:/i.test(m[0])) { a.href = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      else if (/\.(md|markdown)$/i.test(m[0])) { a.href = '#'; a.className = 'doc-link'; a.dataset.doc = m[0]; }
      else { a.href = '#'; a.className = 'img-link'; a.dataset.img = m[0]; }
      a.textContent = m[0];
      frag.append(a); at = m.index + m[0].length;
    }
    frag.append(n.data.slice(at));
    n.replaceWith(frag);
  }
}

const sendInput = (d) => focused?.send(d);
const updateConn = () => {
  const on = focused?.ws?.readyState === 1;
  $('#conn').className = `dot ${on ? 'on' : 'off'}`;
  $('#conn').textContent = on ? 'conectado' : 'desconectado';
  $('#strip .dot')?.classList.toggle('off', !on);
};
const sessionOf = (pane) => lastSessions.find((x) => x.pane === pane);
// «blog-engine · blog-engine» se acorta a «blog-engine»: en el celular el título tiene poco espacio.
const sessionName = (s) => { if (!s) return ''; const n = s.title || s.project; return n === s.session ? n : `${n} · ${s.session}`; };

// Celular: o la lista o la terminal. Escritorio: la lista como barra lateral y la terminal (o un aviso) al lado.
function layout() {
  const open = tiles.length > 0;
  $('#list-view').classList.toggle('hidden', !DESK.matches && open);
  $('#term-view').classList.toggle('hidden', !DESK.matches && !open);
  $('#term-view').classList.toggle('no-term', !open);
  $('#tiles').dataset.n = tiles.length;
  const splitting = DESK.matches && tiles.length > 1;
  $('#term-view').classList.toggle('split', splitting);
  document.body.classList.toggle('splitting', splitting);
  $('#split-n').textContent = `${tiles.length} sesiones`;
  // La vista dividida es solo de terminales.
  if (splitting && sessionView === 'chat') setView('term', false);
}

// Muestra exactamente estos paneles (reusa las terminales que ya estaban abiertas) y enfoca uno.
function showPanes(panes, focusPane) {
  const old = new Map(tiles.map((t) => [t.pane, t]));
  tiles = panes.map((p) => old.get(p) || new Tile(p));
  for (const [p, t] of old) if (!panes.includes(p)) t.destroy();
  for (const t of tiles) $('#tiles').append(t.el);
  layout();
  focused = null;
  focusTile(tiles.find((t) => t.pane === focusPane) || tiles[0]);
}

function focusTile(t) {
  if (!t || focused === t) return;
  focused = t;
  if (t.pane !== currentPane) swapDraft(t.pane);
  currentPane = t.pane;
  for (const x of tiles) x.el.classList.toggle('focus', x === t);
  const s = sessionOf(t.pane);
  $('#btn-end').classList.toggle('hidden', s?.state === 'term' || s?.state === 'ended');
  $('#relaunch').classList.add('hidden');
  if (s?.state === 'ended') loadRelaunch(t.pane);
  updateConn();
  updateTermInfo();
  const v = viewOf(t.pane);
  if (v !== sessionView) setView(v, false); else if (v === 'chat') loadChat(false);
  if (DESK.matches) {
    history.replaceState({ pane: t.pane }, '', `?pane=${encodeURIComponent(t.pane)}`);
    if (document.activeElement !== t.term.textarea && !document.activeElement?.closest('#prompt')) (sessionView === 'chat' ? $('#prompt-text') : t.term).focus();
  }
}

// Título, nombres y estados de las terminales abiertas, y marcas en la lista. Se llama en cada refresco.
const shortName = (s) => (s ? s.title || s.project : '');
function updateTermInfo() {
  const cur = sessionOf(currentPane);
  const st = cur?.state || 'ended';
  $('#term-title').textContent = shortName(cur) || currentPane || '';
  $('#term-sq').parentElement.dataset.st = st;
  $('#term-view').classList.toggle('st-waiting', st === 'waiting');
  const busyless = st === 'term' || st === 'ended';
  $('#prompt-text').placeholder = busyless ? 'Escribe un comando…'
    : tiles.length > 1 ? `Escribe a ${shortName(cur)}…` : sessionView === 'chat' && !DESK.matches ? 'Mensaje a Claude…' : 'Escribe a Claude…';
  $('#focus-chip').textContent = tiles.length > 1 && cur ? `→ ${shortName(cur)}` : '';
  const order = stableOrder(lastSessions).map((s) => s.pane);
  for (const t of tiles) {
    const s = sessionOf(t.pane);
    t.el.dataset.st = s?.state || 'ended';
    t.el.querySelector('.tile-name').textContent = shortName(s) || t.pane;
    t.el.querySelector('.tile-st').textContent = s ? SHORT[s.state] : '';
    const n = order.indexOf(t.pane);
    t.el.querySelector('.tile-alt').textContent = n >= 0 && n < 9 ? `Alt+${n + 1}` : '';
  }
  for (const c of document.querySelectorAll('#sessions .card, #switch-list .card')) {
    c.classList.toggle('viewing', tiles.some((t) => t.pane === c.dataset.pane));
    c.classList.toggle('current', c.dataset.pane === currentPane);
    c.classList.toggle('in-split', tiles.length > 1 && tiles.some((t) => t.pane === c.dataset.pane));
    const slot = c.querySelector('.slot');
    if (slot) {
      const i = tiles.findIndex((t) => t.pane === c.dataset.pane);
      slot.textContent = i >= 0 ? i + 1 : '';
      slot.classList.toggle('focus', c.dataset.pane === currentPane);
    }
  }
  // Celular: cuántas otras sesiones esperan respuesta, junto al título.
  const others = lastSessions.filter((s) => needsYou(s) && s.pane !== currentPane).length;
  $('#switch-count').textContent = others || '';
  $('#switch-count').classList.toggle('hidden', !others);
  renderTabs();
  renderStatus(cur);
  renderAttached();
  syncWatch();
}

// Barra de estado (escritorio) y tira de estado (celular): datos de la statusline de Claude de la sesión con foco.
function renderStatus(s) {
  const st = s?.status || {};
  const pct = (n) => `${n}%`;
  const ctx = st.ctxPct != null ? `ctx <span class="ctxbar"><i style="width:${Math.min(st.ctxPct, 100)}%"></i></span>${pct(st.ctxPct)}` : '';
  const lim = [st.limit5h != null && `5h ${pct(st.limit5h)}`, st.limit7d != null && `7d ${pct(st.limit7d)}`].filter(Boolean).join(' · ');
  const focus = tiles.length > 1 && s ? `<span>foco: <b>${esc(shortName(s))}</b></span>` : '';
  $('#sb-info').innerHTML = [focus, st.model && `<b>${esc(st.model)}</b>`, st.branch && `⎇ ${esc(st.branch)}`, ctx, lim, st.cost && esc(st.cost), st.tokens && `${esc(st.tokens)} tokens`]
    .filter(Boolean).map((x) => (x.startsWith('<span') ? x : `<span>${x}</span>`)).join('');
  $('#sb-right').innerHTML = tiles.length > 1 ? '<span>Alt+↑/↓ foco · arrastra la barra para reordenar</span>' : st.mode ? `<span>${esc(st.mode)} · ⇧Tab</span>` : '';
  // Tira del celular: en el chat cuenta mensajes y deja mostrar/ocultar herramientas.
  const chat = sessionView === 'chat';
  const hidden = $('#history-chat').classList.contains('no-tools');
  const items = [`<span class="dot${focused?.ws?.readyState === 1 ? '' : ' off'}"></span>`, st.model && `<b>${esc(st.model)}</b>`, st.branch && `⎇ ${esc(st.branch)}`, st.ctxPct != null && `ctx ${pct(st.ctxPct)}`,
    !chat && st.limit5h != null && `5h ${pct(st.limit5h)}`, !chat && st.cost && esc(st.cost),
    chat && histMsgs.length && `${chatCounts().msgs} msj`, chat && `<button type="button" data-act="tools">⚒ ${hidden ? 'ocultas' : 'visibles'}</button>`];
  $('#strip').innerHTML = s ? items.filter(Boolean).map((x) => `<span>${x}</span>`).join('') : '';
}
$('#strip').addEventListener('click', (e) => { if (e.target.closest('[data-act="tools"]')) $('#btn-hide-tools').click(); });

// Pestañas (escritorio): las sesiones abiertas, en el orden en que se abrieron. Se recuerdan entre visitas.
let openTabs = (() => { try { return JSON.parse(store.get('openTabs', '[]')).filter((p) => /^%\d+$/.test(p)); } catch { return []; } })();
const saveTabs = () => store.set('openTabs', JSON.stringify(openTabs));
function renderTabs() {
  if (!DESK.matches) return;
  $('#tabs').innerHTML = openTabs.map((p) => {
    const s = sessionOf(p);
    return `<div class="tab${p === currentPane ? ' on' : ''}" role="tab" aria-selected="${p === currentPane}" data-st="${s?.state || 'ended'}" data-pane="${esc(p)}" title="${esc(s ? `${sessionName(s)} · ${STATE[s.state]}` : p)}"><i class="sq"></i><span class="tname">${esc(shortName(s) || p)}</span><button type="button" class="tclose" aria-label="Cerrar pestaña">✕</button></div>`;
  }).join('');
}
$('#tabs').addEventListener('click', (e) => {
  const tab = e.target.closest('.tab');
  if (!tab) return;
  if (e.target.closest('.tclose')) return closeTab(tab.dataset.pane);
  if (tab.dataset.pane !== currentPane) openPane(tab.dataset.pane, true);
});
$('#tabs').addEventListener('auxclick', (e) => { const tab = e.target.closest('.tab'); if (tab && e.button === 1) closeTab(tab.dataset.pane); });
function closeTab(pane) {
  const i = openTabs.indexOf(pane);
  openTabs = openTabs.filter((p) => p !== pane); saveTabs();
  if (pane !== currentPane) return renderTabs();
  const next = openTabs[Math.min(i, openTabs.length - 1)];
  if (next) openPane(next, true);
  else { closeTerms(); history.replaceState(null, '', '/'); refresh(); }
}

// Abre un panel. Si ya está en el split, solo le pasa el foco; si no, se ve solo (y el split se deshace).
function openPane(pane, push, from) {
  // Un toque nuevo decide a dónde vuelve Atrás; cambiar de sesión desde la terminal (push=false) lo conserva.
  if (push) backToOffice = from === 'office';
  if (push && backWatcher) { backWatcher.destroy(); backWatcher = null; }
  if (!openTabs.includes(pane)) { openTabs.push(pane); saveTabs(); }
  if (DESK.matches && split.length > 1 && split.includes(pane)) showPanes(split, pane);
  else { split = []; showPanes([pane], pane); }
  if (push && !DESK.matches) history.pushState({ pane }, '', `?pane=${encodeURIComponent(pane)}`);
  renderList(); updateTermInfo();
}

// Agrega o quita un panel del split. El primero que se agrega se suma a la terminal que ya se estaba viendo.
function toggleSplit(pane) {
  if (split.includes(pane)) split = split.filter((p) => p !== pane);
  else {
    if (!split.length && currentPane && currentPane !== pane) split = [currentPane];
    if (split.length >= MAX_TILES) { flash(`Máximo ${MAX_TILES} terminales a la vez`); return; }
    split.push(pane);
  }
  const panes = split.length ? [...split] : tiles.filter((t) => t.pane !== pane).map((t) => t.pane).slice(0, 1);
  const keep = panes.includes(currentPane) ? currentPane : split.includes(pane) ? pane : panes[0];
  if (split.length < 2) split = [];
  for (const p of panes) if (!openTabs.includes(p)) { openTabs.push(p); saveTabs(); }
  if (panes.length) showPanes(panes, keep); else closeTerms();
  renderList(); updateTermInfo();
}

// «Dividir»: las pestañas abiertas (hasta MAX_TILES, empezando por la actual) lado a lado. «Salir» deja la del foco.
$('#btn-split').addEventListener('click', () => {
  const panes = [currentPane, ...openTabs.filter((p) => p !== currentPane && sessionOf(p))].filter(Boolean).slice(0, MAX_TILES);
  if (panes.length < 2) { flash('Abre otra sesión (o arrástrala aquí) para dividir'); return; }
  split = panes;
  showPanes(panes, currentPane);
  renderList(); updateTermInfo();
});
$('#btn-unsplit').addEventListener('click', () => { const p = currentPane; split = []; showPanes([p], p); renderList(); updateTermInfo(); });

// Arrastrar para ordenar (solo escritorio): la barra de una terminal o una tarjeta de la lista.
// El panel arrastrado va en dragPane (dataTransfer no se puede leer durante dragover).
let dragPane = null;
function startDrag(e, pane, el) {
  dragPane = pane;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('application/x-pane', pane);
  el.classList.add('dragging');
}
function endDrag() {
  dragPane = null;
  for (const el of document.querySelectorAll('.dragging, .drop')) el.classList.remove('dragging', 'drop');
}

// Suelta src en el lugar de dst. Si src ya está a la vista, intercambian lugares; si viene de la lista,
// entra en ese lugar (corre a las demás) y, si ya hay MAX_TILES, reemplaza a dst.
function placePane(src, dst) {
  const panes = tiles.map((t) => t.pane);
  const i = panes.indexOf(src), j = panes.indexOf(dst);
  if (src === dst || j < 0) return;
  if (i >= 0) [panes[i], panes[j]] = [panes[j], panes[i]];
  else if (panes.length < MAX_TILES) panes.splice(j, 0, src);
  else panes[j] = src;
  split = panes.length > 1 ? panes : [];
  if (!openTabs.includes(src)) { openTabs.push(src); saveTabs(); }
  showPanes(panes, src);
  renderList(); updateTermInfo();
}

// Disposición del split: cuadrícula, columnas lado a lado o filas apiladas. Se recuerda entre visitas.
const LAYOUTS = { grid: 'Cuadrícula', cols: 'Columnas', rows: 'Filas' };
function setLayout(mode) {
  if (!LAYOUTS[mode]) mode = 'grid';
  $('#tiles').dataset.layout = mode;
  for (const b of $('#btn-layout').children) b.setAttribute('aria-pressed', String(b.dataset.layout === mode));
  store.set('splitLayout', mode);
}
setLayout(store.get('splitLayout', 'grid'));
$('#btn-layout').addEventListener('click', (e) => { const m = e.target.closest('button')?.dataset.layout; if (m) setLayout(m); });

// Tarjetas de la barra lateral: arrastrarlas sobre una terminal la pone en ese lugar del split.
$('#sessions').addEventListener('dragstart', (e) => {
  const card = e.target.closest?.('.card[data-pane]');
  if (!card || !DESK.matches) { e.preventDefault(); return; }
  startDrag(e, card.dataset.pane, card);
});
$('#sessions').addEventListener('dragend', endDrag);
// Sin terminal abierta: soltar la tarjeta en el aviso la abre.
$('#term-empty').addEventListener('dragover', (e) => { if (dragPane) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } });
$('#term-empty').addEventListener('drop', (e) => { e.preventDefault(); if (dragPane) openPane(dragPane, true); });

function closeGone(gone) {
  const left = tiles.map((t) => t.pane).filter((p) => !gone.includes(p));
  split = split.filter((p) => left.includes(p));
  if (split.length < 2) split = [];
  if (left.length) return showPanes(left, left.includes(currentPane) ? currentPane : left[0]);
  closeTerms();
  history.replaceState(null, '', '/');
}

function closeTerms() {
  if (backWatcher) { const w = backWatcher; backWatcher = null; w.destroy(); }
  swapDraft(null);
  for (const t of tiles) t.destroy();
  tiles = []; focused = null; currentPane = null; split = [];
  layout();
  syncWatch();
}

let flashTimer;
function flash(msg) {
  $('#status').textContent = msg;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { if ($('#status').textContent === msg) $('#status').textContent = ''; }, 2500);
}

$('#btn-back').addEventListener('click', () => (history.state?.pane ? history.back() : (history.replaceState(null, '', '/'), showList())));

// Hoja de sesiones (celular): tocar el título de la terminal muestra las demás para saltar sin volver a la lista.
function renderSwitcher() {
  $('#switch-list').innerHTML = stableOrder(lastSessions).map((s) => rowHtml(s, 0, true)).join('') || '<li class="empty">No hay otras sesiones</li>';
  updateTermInfo();
}
$('#btn-switch').addEventListener('click', () => { if (DESK.matches) return; renderSwitcher(); $('#switcher').showModal(); });
$('#btn-close-switcher').addEventListener('click', () => $('#switcher').close());
$('#switcher').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) { $('#switcher').close(); return; } // toque fuera de la hoja
  const card = e.target.closest('.card');
  if (!card) return;
  $('#switcher').close();
  if (card.dataset.pane !== currentPane) switchTo(card.dataset.pane);
});

// Terminar: escribe /exit en Claude, como hacerlo a mano. Claude muestra cómo retomar la conversación y queda la terminal.
$('#btn-end').addEventListener('click', async () => {
  const s = lastSessions.find((x) => x.pane === currentPane);
  const busy = s?.state === 'working' || s?.state === 'waiting' || s?.state === 'agents';
  const aviso = busy ? '\n\nOjo: se cancela lo que esté haciendo o preguntando.' : '';
  if (!(await askConfirm({ title: `¿Terminar ${s?.title || s?.project || 'la sesión de Claude'}?`, body: `${s?.target ? `${s.target}\n` : ''}Se envía /exit. Queda la terminal con el comando para retomar la conversación.${aviso}`, ok: 'Terminar', danger: true }))) return;
  // Esc cancela lo que esté en curso; Ctrl+U borra lo que haya en la caja de Claude.
  if (busy) sendInput('\x1b');
  setTimeout(() => { sendInput('\x15'); sendText('/exit'); $('#btn-end').classList.add('hidden'); $('#prompt-text').placeholder = 'Escribe un comando…'; setView('term', false); }, busy ? 400 : 0);
  loadRelaunch(currentPane, 6);
});

// Tras salir Claude: «Retomar» lo abre con --resume <id> (o --continue si no se ve el ID) y «Nueva» con una conversación nueva.
let relaunch = null;
async function loadRelaunch(pane, tries = 1) {
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, i ? 1000 : tries > 1 ? 1500 : 0));
    if (currentPane !== pane) return;
    try { relaunch = await api(`/api/panes/${encodeURIComponent(pane)}/relaunch`); } catch { continue; }
    $('#btn-resume').title = relaunch.resume ? `${relaunch.cmd} --resume ${relaunch.resume}` : `${relaunch.cmd} --continue`;
    $('#btn-fresh').title = relaunch.cmd;
    $('#relaunch').classList.remove('hidden');
    return;
  }
}
for (const id of ['#btn-resume', '#btn-fresh']) {
  $(id).addEventListener('click', (e) => {
    if (!relaunch) return;
    sendInput('\x15');
    sendText(e.currentTarget.title);
    $('#relaunch').classList.add('hidden');
    $('#btn-end').classList.remove('hidden');
    $('#prompt-text').placeholder = 'Escribe a Claude…';
  });
}
window.addEventListener('popstate', (e) => (e.state?.pane ? openPane(e.state.pane, false) : showList()));

// Al volver a la app con la conexión viva, reclama el tamaño de la ventana (otro dispositivo pudo cambiarlo mientras tanto).
const claimSize = () => tiles.forEach((t) => t.claim());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { tiles.forEach((t) => t.syncSeen()); return; }
  for (const t of tiles) if (!t.ws || t.ws.readyState > 1) t.connect(); else t.claim();
  refresh();
});
window.addEventListener('focus', claimSize);

// Barra lateral plegable (solo escritorio): más espacio para las terminales; se recuerda entre visitas.
function setSidebar(hidden) {
  document.body.classList.toggle('side-off', hidden);
  const b = $('#btn-sidebar'), label = hidden ? 'Mostrar sesiones' : 'Ocultar sesiones';
  b.setAttribute('aria-pressed', String(hidden)); b.setAttribute('aria-label', label); b.title = `${label} (Alt+\\)`;
  store.set('sidebarHidden', hidden ? '1' : '0');
}
setSidebar(store.get('sidebarHidden', '0') === '1');
$('#btn-sidebar').addEventListener('click', () => setSidebar(!document.body.classList.contains('side-off')));

// Al cruzar el ancho de escritorio: el split solo existe en escritorio, así que en el celular queda la terminal con foco.
DESK.addEventListener('change', () => {
  if (!DESK.matches && tiles.length > 1) { const p = currentPane; split = []; showPanes([p], p); }
  layout();
  refresh();
});

// Atajos (capturados antes que xterm): Alt+1..9 abre la sesión N de la lista; Alt+↑/↓ la anterior/siguiente,
// o en el split pasa el foco entre terminales. Se usa e.code para que funcione con cualquier distribución de teclado.
window.addEventListener('keydown', (e) => {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || document.querySelector('dialog[open]')) return;
  const order = stableOrder(lastSessions);
  let target = null;
  if (e.code === 'Backslash') { if (DESK.matches) { e.preventDefault(); e.stopPropagation(); $('#btn-sidebar').click(); } return; }
  if (/^Digit[1-9]$/.test(e.code)) target = order[Number(e.code.slice(5)) - 1]?.pane;
  else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    const step = e.code === 'ArrowDown' ? 1 : -1;
    if (tiles.length > 1) { const i = tiles.indexOf(focused); focusTile(tiles[(i + step + tiles.length) % tiles.length]); e.preventDefault(); e.stopPropagation(); return; }
    const i = order.findIndex((s) => s.pane === currentPane);
    target = order[i < 0 ? 0 : (i + step + order.length) % order.length]?.pane;
  } else return;
  e.preventDefault(); e.stopPropagation();
  if (target && target !== currentPane) switchTo(target);
}, true);

// Cambia de sesión desde la terminal (atajos y hoja de sesiones). En el celular reemplaza la entrada del historial
// para que Atrás siga volviendo a la lista; desde la lista, la agrega como un toque normal.
function switchTo(pane) {
  const fromList = !tiles.length;
  openPane(pane, !DESK.matches && fromList);
  // Con backWatcher no hay entrada de la lista debajo: sin estado, el botón ← vuelve a la lista sin history.back().
  if (!DESK.matches && !fromList) history.replaceState(backWatcher ? null : { pane }, '', `?pane=${encodeURIComponent(pane)}`);
}

// Teclas rápidas. pointerdown + preventDefault evita que se cierre el teclado del celular.
const KEYS = { 1: '1', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', esc: '\x1b', tab: '\t', stab: '\x1b[Z', up: '\x1b[A', down: '\x1b[B', left: '\x1b[D', right: '\x1b[C', enter: '\r', ctrlc: '\x03' };
const vibrate = () => { if (store.get('vibrateKeys', '1') === '1') navigator.vibrate?.(8); };
// Ctrl+C con Claude libre (o dos seguidos) cierra Claude y deja la sesión en la shell: el botón no lo manda en esos casos.
// Ctrl+U sigue sirviendo para borrar la caja. En terminales y sesiones terminadas va siempre.
const STOP_GAP_MS = 2500;
let lastStop = 0;
function stopBlocked() {
  const st = sessionOf(currentPane)?.state;
  if (Date.now() - lastStop < STOP_GAP_MS && st !== 'term' && st !== 'ended') return 'Ya se detuvo';
  if (st === 'idle') return 'Claude ya está libre';
  return '';
}
function showTip(text) {
  const tip = $('#hold-tip');
  tip.textContent = text; tip.classList.add('on');
  clearTimeout(tipTimer); tipTimer = setTimeout(() => tip.classList.remove('on'), 1600);
}
function sendStop() {
  const why = stopBlocked();
  if (why) { showTip(why); return false; }
  lastStop = Date.now();
  sendInput(KEYS.ctrlc);
  return true;
}
function pressKey(k) {
  if (!(k in KEYS)) return;
  if (k === 'ctrlc') { vibrate(); sendStop(); return; }
  vibrate();
  sendInput(KEYS[k]);
  if (/^[1-9]$/.test(k) && sessionView === 'chat') setTimeout(refresh, 600);
}
// «Parar» en el celular: hay que mantenerlo HOLD_MS (la tecla se llena); un toque corto solo avisa.
// En escritorio Ctrl+C sigue siendo un clic normal.
const HOLD_MS = 600;
let holdTimer = null, tipTimer = null;
function startHold(b) {
  b.classList.add('holding');
  holdTimer = setTimeout(() => {
    holdTimer = null;
    b.classList.remove('holding');
    if (!sendStop()) return;
    b.classList.add('fired');
    navigator.vibrate?.(30);
    setTimeout(() => b.classList.remove('fired'), 250);
  }, HOLD_MS);
}
function endHold() {
  const b = $('#keys [data-k="ctrlc"]');
  if (!b.classList.contains('holding')) return;
  b.classList.remove('holding');
  if (!holdTimer) return;
  clearTimeout(holdTimer); holdTimer = null;
  showTip('Mantén para detener');
}
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, endHold);
$('#keys').addEventListener('pointerleave', endHold);

$('#keys').addEventListener('pointerdown', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  e.preventDefault();
  if (b.dataset.k === 'ctrlc' && !DESK.matches) { vibrate(); startHold(b); return; }
  pressKey(b.dataset.k);
  if (b.dataset.k === 'font+' || b.dataset.k === 'font-') setFont(b.dataset.k === 'font+' ? 1 : -1);
  if (b.dataset.k === 'more') { const full = $('#keys').classList.toggle('full'); b.setAttribute('aria-pressed', String(full)); }
});

// Letra de la terminal: A−/A+ y el ajuste comparten el mismo valor.
const fontSize = () => Math.min(Math.max(Number(store.get('fontSize', DESK.matches ? 13 : 12)) || 12, 8), 20);
function setFont(delta) {
  const size = Math.min(Math.max(fontSize() + delta, 8), 20);
  store.set('fontSize', size);
  for (const t of tiles) { t.term.options.fontSize = size; t.resize(); }
  for (const el of document.querySelectorAll('.font-val')) el.textContent = size;
}

// Prompt: se manda como "pegado" (bracketed paste) para que los saltos de línea no envíen antes de tiempo.
$('#prompt').addEventListener('submit', (e) => {
  e.preventDefault();
  const ta = $('#prompt-text');
  const files = attached.get(currentPane) || [];
  const imgs = files.filter((f) => !docExt(f));
  // Los documentos van después del texto: si el mensaje es un comando (/algo), tiene que seguir empezando por él.
  const docs = files.filter(docExt).map(docLine);
  const text = [ta.value, ...docs].filter(Boolean).join('\n');
  if (!text.trim() && !imgs.length) { sendInput('\r'); return; }
  // /skills abre en la terminal un menú que el chat no muestra: aquí se lista con una hoja propia.
  if (text.trim() === '/skills' && !imgs.length) { ta.value = ''; ta.style.height = ''; drafts.delete(currentPane); openSkills(); return; }
  if (focused?.ws?.readyState !== 1) { flash('Sin conexión: no se envió'); return; }
  sendText(ta.value, imgs, docs);
  ta.value = ''; ta.style.height = '';
  drafts.delete(currentPane);
  attached.delete(currentPane); renderAttached();
  // La respuesta escrita a una pregunta no llega a la transcripción como mensaje tuyo: no se deja atenuada.
  const cur = sessionOf(currentPane);
  // El código del login tampoco llega, y no conviene dejarlo a la vista.
  if (cur?.state === 'waiting' && (cur.prompt?.kind === 'ask' || cur.prompt?.kind === 'login')) { setTimeout(refresh, 400); setTimeout(refresh, 1200); } else if (sessionView === 'chat') sentToChat(text, imgs);
});
$('#prompt-text').addEventListener('input', (e) => { const t = e.target; t.style.height = ''; t.style.height = `${t.scrollHeight}px`; });
const PHYSICAL_KB = matchMedia('(hover: hover) and (pointer: fine)');
$('#prompt-text').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  // Con teclado físico (PC): Enter envía y Mayús+Enter hace salto de línea. En el celular Enter es salto de línea.
  if (e.ctrlKey || e.metaKey || (PHYSICAL_KB.matches && !e.shiftKey && !e.altKey)) { e.preventDefault(); $('#prompt').requestSubmit(); }
});

// ---------------- ayuda de las teclas ----------------
// El icono de cada fila se copia del botón real, así la ayuda siempre coincide con la barra.
const HELP_KEYS = [
  ['ctrlc', 'Detener (Parar)', 'Interrumpe lo que esté haciendo Claude o el comando que corre (Ctrl+C). En el celular hay que mantenerla presionada un momento, para no tocarla sin querer. Con Claude libre no hace nada, para no cerrarlo sin querer.'],
  ['1', 'Opción 1', 'Elige la primera opción de lo que Claude pregunta en pantalla. En Chat la tarjeta muestra cada opción con su texto.'],
  ['2', 'Opción 2', 'Elige la segunda opción (p. ej. «Sí, y no volver a preguntar»).'],
  ['3', 'Opción 3', 'Elige la tercera opción (en los permisos suele ser «Sí, y cambiar a modo auto»; «No» es la última: llega con las flechas y Enter, o con Esc).'],
  ['esc', 'Esc', 'Cancela o cierra un menú. Con Claude trabajando, lo detiene; dos veces seguidas permite volver a un mensaje anterior.'],
  ['tab', 'Tab', 'Autocompleta rutas, comandos y, en Claude, archivos tras @.'],
  ['stab', 'Mayús+Tab', 'En Claude cambia de modo: normal, aceptar ediciones, plan y auto.'],
  ['up', 'Arriba', 'Sube en un menú o trae el mensaje/comando anterior.'],
  ['down', 'Abajo', 'Baja en un menú o avanza en el historial.'],
  ['left', 'Izquierda', 'Mueve el cursor a la izquierda dentro de lo que estás escribiendo en la terminal.'],
  ['right', 'Derecha', 'Mueve el cursor a la derecha dentro de lo que estás escribiendo en la terminal.'],
  ['enter', 'Enter', 'Confirma la opción marcada o envía un Enter suelto.'],
  ['font-', 'Letra más pequeña', 'Achica el texto de la terminal (se recuerda).'],
  ['font+', 'Letra más grande', 'Agranda el texto de la terminal (se recuerda).'],
];
const HELP_BUTTONS = [
  ['#btn-image', 'Adjuntar imagen o documento', 'Sube una foto, un PDF, un Word (.docx) o un Excel (.xlsx, .xls) a la laptop para que Claude lo vea. En Chat queda como miniatura sobre el cuadro de texto hasta que envías; en Terminal se pega enseguida. En computadora también puedes pegar una imagen con Ctrl+V.'],
  ['#btn-snippets', 'Comandos guardados', 'Guarda comandos frecuentes; tocarlo lo inserta y ▶ lo envía directo.'],
  ['#prompt .send', 'Enviar', 'Manda lo escrito y pulsa Enter. Con el cuadro vacío envía solo Enter. En computadora: Enter envía y Mayús+Enter hace un salto de línea.'],
  ['#btn-end', 'Terminar sesión', 'Sale de Claude con /exit. Queda la terminal con el comando para retomar la conversación (--resume). Solo aparece mientras Claude está abierto.'],
  ['#btn-resume', 'Retomar', 'Aparece cuando Claude ya salió: lo vuelve a abrir en la misma conversación (--resume con el ID que mostró al salir).'],
  ['#btn-fresh', 'Nueva', 'Aparece cuando Claude ya salió: lo abre de nuevo con una conversación nueva, con el mismo comando.'],
  ['#view-seg [data-view="chat"]', 'Chat', 'Muestra la conversación como chat, más cómoda de leer; si Claude pregunta algo, responde desde la tarjeta. «Terminal» vuelve a la terminal.'],
  ['#btn-split', 'Dividir', 'Solo en computadora: ve hasta 4 pestañas abiertas a la vez. Alt+↑/↓ cambia el foco.'],
  ['#btn-sidebar', 'Ocultar sesiones', 'Solo en computadora: pliega la lista de sesiones para dar más espacio a las terminales. Atajo: Alt+\\.'],
];
const helpRow = (el, name, desc) => {
  const keycap = el ? [...el.childNodes].filter((n) => n.nodeName !== 'SPAN' || !el.querySelector('svg')).map((n) => n.outerHTML ?? esc(n.textContent)).join('') : '';
  const cls = el?.classList.contains('stop') ? ' stop' : el?.classList.contains('primary') ? ' primary' : '';
  return `<li><span class="keycap${cls}">${keycap}</span><div><b>${esc(name)}</b><span>${esc(desc)}</span></div></li>`;
};
$('#btn-help').addEventListener('click', () => {
  $('#help-body').innerHTML = `<h2>Teclas</h2><ul>${HELP_KEYS.map(([k, n, d]) => helpRow($(`#keys [data-k="${k}"]`), n, d)).join('')}</ul>`
    + `<h2>Otros botones</h2><ul>${HELP_BUTTONS.filter(([s]) => !['#btn-sidebar', '#btn-split'].includes(s) || DESK.matches).map(([s, n, d]) => helpRow($(s), n, d)).join('')}</ul>`;
  $('#help').showModal();
});
$('#btn-close-help').addEventListener('click', () => $('#help').close());

// Visor de documentos: el servidor solo entrega .md que Claude mandó o nombró en este panel.
let docText = '';
async function openDoc(p, pick) {
  const body = $('#doc-body');
  $('#doc-name').textContent = p.split('/').pop(); $('#doc-name').title = pick || p;
  docText = ''; body.innerHTML = '<p class="doc-msg">Cargando…</p>';
  if (!$('#doc').open) $('#doc').showModal();
  try {
    const r = await fetch(`/api/panes/${encodeURIComponent(currentPane)}/doc?path=${encodeURIComponent(p)}${pick ? `&pick=${encodeURIComponent(pick)}` : ''}`);
    if (r.status === 300) {
      // Varios archivos con ese nombre: se elige cuál abrir.
      const { choices } = await r.json();
      body.innerHTML = `<p class="doc-msg">Hay ${choices.length} archivos llamados <code>${esc(p)}</code>. ¿Cuál abro?</p>`
        + `<div class="doc-picks">${choices.map((f) => `<button type="button" class="doc-pick" data-raw="${esc(p)}" data-pick="${esc(f)}">${esc(f.replace(/^\/home\/[^/]+/, '~'))}</button>`).join('')}</div>`;
      return;
    }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `error ${r.status}`);
    $('#doc-name').title = decodeURIComponent(r.headers.get('x-doc-path') || '') || p;
    docText = await r.text();
    // Encabezado YAML (---\n…\n---) de notas de memoria y specs: como bloque de código, no como texto suelto.
    const fm = docText.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
    body.innerHTML = (fm ? codeBlock(fm[1], 'yaml') : '') + md(fm ? docText.slice(fm[0].length) : docText) || '<p class="doc-msg">Documento vacío.</p>';
  } catch (err) {
    body.innerHTML = `<p class="doc-msg">No se pudo abrir: ${esc(err.message)}<br><code>${esc(p)}</code></p>`;
  }
  body.scrollTop = 0;
}
$('#btn-close-doc').addEventListener('click', () => $('#doc').close());
$('#btn-doc-copy').addEventListener('click', async () => {
  if (docText) flash((await copyText(docText, $('#doc'))) ? 'Markdown copiado' : 'No se pudo copiar');
});
$('#doc-body').addEventListener('click', async (e) => {
  const pk = e.target.closest('.doc-pick');
  if (pk) { openDoc(pk.dataset.raw, pk.dataset.pick); return; }
  const btn = e.target.closest('.copy-btn');
  if (!btn) return;
  const src = btn.parentElement.querySelector('[data-copy]')?.dataset.copy ?? btn.parentElement.querySelector('code, pre')?.textContent;
  if (src) flash((await copyText(src, $('#doc'))) ? 'Copiado' : 'No se pudo copiar');
});

// ---------------- comandos guardados ----------------
// Tocar uno lo inserta en el cuadro de texto (para revisarlo antes); ▶ lo envía directo.
let snippetItems = [];

// Filtra por todas las palabras escritas en el nombre o el texto (sin importar tildes ni mayúsculas).
function renderSnippets() {
  const terms = fold($('#snippet-search').value.trim()).split(/\s+/).filter(Boolean);
  const shown = snippetItems.filter((x) => { const hay = fold(`${x.name} ${x.text}`); return terms.every((t) => hay.includes(t)); });
  $('#snippet-search-wrap').classList.toggle('hidden', !snippetItems.length);
  $('#snippet-list').innerHTML = !snippetItems.length ? '<li class="more">Aún no hay comandos. Escribe uno abajo y guárdalo.</li>'
    : !shown.length ? '<li class="more">Ningún comando coincide con la búsqueda.</li>' : shown.map((x) => `
    <li data-id="${esc(x.id)}">
      <button type="button" class="snip-insert" title="Insertar">${x.name ? `<b>${esc(x.name)}</b>` : ''}<code>${esc(x.text)}</code></button>
      <div class="snip-acts">
        <button type="button" class="ghost icon snip-send" title="Enviar ahora" aria-label="Enviar ahora">${icon('play')}</button>
        <button type="button" class="ghost icon snip-edit" title="Editar" aria-label="Editar">${icon('pencil')}</button>
        <button type="button" class="ghost icon snip-del" title="Borrar" aria-label="Borrar">${icon('trash')}</button>
      </div>
    </li>`).join('');
}

function editSnippet(x) {
  $('#snippet-id').value = x?.id || '';
  $('#snippet-name').value = x?.name || '';
  $('#snippet-text').value = x?.text ?? '';
  $('#btn-snippet-save span').textContent = x?.id ? 'Actualizar' : 'Guardar';
  $('#btn-snippet-cancel').classList.toggle('hidden', !x?.id);
}

// Cada documento se pega aparte: pegado junto con lo escrito, Claude tomaría tu mensaje como texto copiado de otro lado.
function sendText(text, images, docs = []) {
  const paste = (t) => `\x1b[200~${t}\x1b[201~`;
  focused?.sendPrompt((text.includes('\n') ? paste(text) : text) + docs.map((d, i) => paste(`${text || i ? '\n' : ''}${d}`)).join(''), images);
}

// Skills de la sesión: tocar una escribe /nombre en el cuadro de texto.
let skillItems = [];
function renderSkills() {
  const terms = fold($('#skill-search').value.trim()).split(/\s+/).filter(Boolean);
  const shown = skillItems.filter((x) => { const hay = fold(`${x.name} ${x.description} ${x.source}`); return terms.every((t) => hay.includes(t)); });
  $('#skill-list').innerHTML = !skillItems.length ? '<li class="more">Esta sesión no tiene skills.</li>'
    : !shown.length ? '<li class="more">Ninguna coincide.</li>'
    : shown.map((x) => `<li><button type="button" data-name="${esc(x.name)}"><small>${esc(x.source)}</small>/${esc(x.name)}${x.description ? `<span>${esc(x.description)}</span>` : ''}</button></li>`).join('');
}
async function openSkills() {
  const pane = currentPane;
  if (!pane) return;
  $('#skill-search').value = '';
  $('#skill-list').innerHTML = '<li class="more">Cargando…</li>';
  $('#skills').showModal();
  try { skillItems = await api(`/api/panes/${encodeURIComponent(pane)}/skills`); } catch (err) { skillItems = []; $('#skill-list').innerHTML = `<li class="more">${esc(err.message)}</li>`; return; }
  $('#skill-list').previousElementSibling.querySelector('input').placeholder = `Buscar entre ${skillItems.length} skills…`;
  renderSkills();
}
$('#btn-close-skills').addEventListener('click', () => $('#skills').close());
$('#skill-search').addEventListener('input', renderSkills);
$('#skill-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-name]');
  if (!b) return;
  $('#skills').close();
  const ta = $('#prompt-text');
  ta.value = `/${b.dataset.name} ${ta.value.replace(/^\/\S*\s*/, '')}`;
  ta.dispatchEvent(new Event('input'));
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
});

$('#btn-snippets').addEventListener('click', async () => {
  // Lo que ya está escrito queda listo para guardarlo.
  editSnippet({ text: $('#prompt-text').value });
  $('#snippet-search').value = '';
  $('#snippets').showModal();
  try { snippetItems = await api('/api/snippets'); } catch (err) { snippetItems = []; $('#snippet-list').innerHTML = `<li class="more">${esc(err.message)}</li>`; return; }
  renderSnippets();
});
$('#btn-close-snippets').addEventListener('click', () => $('#snippets').close());
$('#snippet-search').addEventListener('input', renderSnippets);
$('#btn-snippet-cancel').addEventListener('click', () => editSnippet(null));
$('#snippet-list').addEventListener('click', async (e) => {
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  const x = snippetItems.find((s) => s.id === li.dataset.id);
  if (!x) return;
  if (e.target.closest('.snip-edit')) { editSnippet(x); $('#snippet-text').focus(); return; }
  if (e.target.closest('.snip-del')) {
    if (!(await askConfirm({ title: `¿Borrar «${x.name || x.text.slice(0, 40)}»?`, body: 'Se quita de los comandos guardados en la laptop.', ok: 'Borrar', danger: true }))) return;
    try { await api(`/api/snippets/${encodeURIComponent(x.id)}`, { method: 'DELETE' }); } catch (err) { showError(err.message); return; }
    snippetItems = snippetItems.filter((s) => s.id !== x.id);
    if ($('#snippet-id').value === x.id) editSnippet(null);
    renderSnippets();
    return;
  }
  $('#snippets').close();
  if (e.target.closest('.snip-send')) { sendText(x.text); return; }
  const ta = $('#prompt-text');
  ta.value = ta.value && !/\s$/.test(ta.value) ? `${ta.value} ${x.text}` : ta.value + x.text;
  ta.dispatchEvent(new Event('input'));
  ta.focus();
});
$('#snippet-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = { id: $('#snippet-id').value || undefined, name: $('#snippet-name').value, text: $('#snippet-text').value };
  if (!body.text.trim()) { $('#snippet-text').focus(); return; }
  try {
    const saved = await api('/api/snippets', { method: 'POST', body: JSON.stringify(body) });
    const i = snippetItems.findIndex((s) => s.id === saved.id);
    if (i >= 0) snippetItems[i] = saved; else snippetItems.push(saved);
    editSnippet(null);
    renderSnippets();
  } catch (err) { showError(err.message); }
});

// Imagen o documento (PDF, Word, Excel): se sube a la laptop. En Terminal su ruta se pega enseguida en Claude, que la adjunta como [Image #N]; en Chat
// queda como miniatura sobre el cuadro de texto (por sesión, se puede quitar) y se manda con el mensaje.
const attached = new Map();   // panel → rutas
// Borrador del cuadro de texto por panel: al cambiar de sesión no se arrastra lo escrito a otra.
const drafts = new Map();     // panel → texto
function swapDraft(next) {
  const ta = $('#prompt-text');
  if (currentPane) { if (ta.value) drafts.set(currentPane, ta.value); else drafts.delete(currentPane); }
  ta.value = (next && drafts.get(next)) || '';
  ta.style.height = ''; if (ta.value) ta.style.height = `${ta.scrollHeight}px`;
}
function renderAttached() {
  const list = attached.get(currentPane) || [];
  $('#attached').classList.toggle('hidden', !list.length);
  $('#attached').innerHTML = list.map((f) => `<span class="att">${docExt(f) ? `<span class="thumbs">${fileCard(f)}</span>` : thumb(f)}<button type="button" class="att-x" data-f="${esc(f)}" title="Quitar" aria-label="Quitar archivo">${svg(ICON.x)}</button></span>`).join('');
}
$('#attached').addEventListener('click', (e) => {
  const list = attached.get(currentPane) || [];
  const x = e.target.closest('.att-x');
  if (x) { attached.set(currentPane, list.filter((f) => f !== x.dataset.f)); renderAttached(); return; }
  const img = e.target.closest('.img-link');
  if (img) openImage(img.dataset.img, list.filter((f) => !docExt(f)));
});
// Las fotos grandes se achican antes (menos datos y Claude no necesita más de ~2000 px).
const MAX_SIDE = 2000;
async function shrink(file) {
  if (file.type === 'image/gif') return file;
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { return file; }
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.size < 1.5e6 && IMAGE_TYPES.includes(file.type)) return file;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
}
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

$('#btn-image').addEventListener('click', () => $('#image-file').click());
async function uploadFile(file) {
  const btn = $('#btn-image'), pane = currentPane, tile = focused;
  const toChat = sessionView === 'chat';
  btn.disabled = true; btn.classList.add('busy');
  try {
    // Algunos gestores de archivos del celular no dicen el tipo: se mira también el nombre.
    const type = DOC_TYPES[docExt(file.name || '')] || (Object.values(DOC_TYPES).includes(file.type) ? file.type : null);
    const blob = type ? file : await shrink(file);
    const { path, md } = await api('/api/upload', { method: 'POST', body: blob, headers: type ? { 'content-type': type, 'x-file-name': encodeURIComponent(file.name || '') } : { 'content-type': blob.type } });
    if (md) docMd.set(path, md);
    if (type && !md && docExt(path) !== 'pdf') flash('No se pudo pasar a Markdown: va solo el original');
    if (toChat) { attached.set(pane, [...(attached.get(pane) || []), path]); renderAttached(); $('#prompt-text').focus(); } else tile?.send(`\x1b[200~${type ? docLine(path) : path} \x1b[201~`);
  } catch (err) {
    showError(err.message, 'No se pudo subir el archivo');
  } finally { btn.disabled = false; btn.classList.remove('busy'); }
}
$('#image-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) uploadFile(file);
});
// Pegar una imagen o un documento (Ctrl+V) en la terminal o en el cuadro de texto hace lo mismo que el botón de adjuntar.
// Se captura antes que xterm; si el portapapeles solo trae texto, el pegado sigue su curso normal.
window.addEventListener('paste', (e) => {
  if ($('#term-view').classList.contains('hidden') || !tiles.length || document.querySelector('dialog[open]')) return;
  const file = [...(e.clipboardData?.items || [])].find((it) => it.kind === 'file' && (it.type.startsWith('image/') || Object.values(DOC_TYPES).includes(it.type)))?.getAsFile();
  if (!file) return;
  e.preventDefault(); e.stopPropagation();
  uploadFile(file);
}, true);

// Historial completo del panel como chat (más cómodo para leer en el celular que la terminal).
// La transcripción es contenido ajeno: todo se escapa antes de darle formato.
// De HTML solo vuelven las etiquetas de formato sin atributos (<br>, <b>, <sup>…): sin atributos no hay cómo
// meter un script. Lo demás (<MAT6>, <alumno>, <script>) queda como texto.
const HTML_INLINE = /&lt;(\/?)(br|b|i|em|strong|u|s|del|ins|sub|sup|kbd|mark|small)\s*\/?&gt;/gi;
const inline = (t) => esc(t).split(/(`[^`\n]+`)/).map((part, i) => (i % 2
  ? `<code>${part.slice(1, -1)}</code>`
  : part.replace(HTML_INLINE, (_, c, tag) => `<${c}${tag.toLowerCase()}>`).replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s()]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, '<span class="lnk" title="$2">$1</span>'))).join('');

const copyBtn = `<button type="button" class="copy-btn" title="Copiar" aria-label="Copiar">${icon('copy')}</button>`;

// navigator.clipboard solo existe en HTTPS/localhost; por HTTP (Tailscale) se usa execCommand.
async function copyText(text, host) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* sin contexto seguro */ }
  const ta = document.createElement('textarea');
  ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  host.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

// Claude copia la selección con `tmux load-buffer -w`, y tmux la manda como OSC 52 («destino;base64») al terminal que
// lo muestra. Solo se escribe el portapapeles: las consultas («?») se ignoran para no entregar su contenido.
async function copyOsc52(data) {
  const b64 = data.slice(data.indexOf(';') + 1);
  if (!b64 || b64 === '?') return;
  let text;
  try { text = new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))); } catch { return; }
  const active = document.activeElement;
  const ok = await copyText(text, document.body);
  if (document.activeElement !== active) active?.focus?.({ preventScroll: true }); // execCommand se lleva el foco
  flash(ok ? 'Copiado' : 'No se pudo copiar');
}

// ---------------- resaltado de código (highlight.js) ----------------
// hljs escapa todo lo que no son sus propios <span>; si falta la librería, no conoce el lenguaje o el bloque es enorme,
// queda como texto escapado.
const HL = window.hljs;
if (HL) {
  // Al bash de hljs le faltan el comando de cada paso (git, npm…), las opciones y los operadores.
  const base = HL.getLanguage('bash').rawDefinition;
  HL.registerLanguage('bash', (h) => {
    const d = base(h);
    const words = Object.values(d.keywords).filter(Array.isArray).flat().join('|');
    d.contains.push(
      { scope: 'operator', match: /&&|\|\|?|;;?/ },
      { scope: 'title.function', match: new RegExp(`(?<=^\\s*|[;|&(]\\s*|\\b(?:do|then|else|sudo|xargs|time)\\s+|^\\s*(?:\\w+=\\S*\\s+)+)(?!(?:${words})(?![\\w-]))[\\w./~@+-]*[A-Za-z][\\w./~@+-]*(?=[\\s;|&)]|$)`) },
      { scope: 'attr', match: /(?<=\s)--?[A-Za-z][\w-]*/ },
    );
    return d;
  });
  HL.registerAliases(['vue', 'svelte', 'htm'], { languageName: 'xml' });
  HL.registerAliases(['hcl', 'tf', 'terraform', 'env', 'dotenv', 'conf'], { languageName: 'ini' });
  HL.registerAliases(['postgres', 'postgresql', 'psql', 'mysql', 'sqlite'], { languageName: 'sql' });
  HL.registerAliases(['fish'], { languageName: 'bash' });
}
const HL_MAX = 20000, HL_AUTO_MAX = 4000, HL_CACHE_MAX = 800;
const HL_AUTO = ['bash', 'javascript', 'typescript', 'python', 'json', 'yaml', 'xml', 'css', 'sql', 'diff', 'ruby', 'go', 'dockerfile'];
const CMD_RE = /^\s*(?:\$ )?(?:sudo\s+)?(?:git|gh|npm|npx|pnpm|yarn|bun|node|python3?|pip3?|uv|docker|kubectl|make|curl|wget|ssh|scp|cd|ls|cat|grep|rg|sed|awk|find|mkdir|rm|cp|mv|chmod|echo|export|source|systemctl|journalctl|tmux|tailscale|tsp|claude|apt|brew|bundle|rails|rake|cargo|go|psql|jq)(?:\s|$)/;
const SHELLS = /^(?:bash|sh|zsh|fish|shell|console|shellsession)$/i;
const hlCache = new Map();   // el chat se vuelve a pintar completo con cada mensaje
function hlHtml(code, lang = '') {
  if (!HL || code.length > HL_MAX) return esc(code);
  const key = `${lang}\n${code}`;
  let html = hlCache.get(key);
  if (html !== undefined) return html;
  html = esc(code);
  try {
    if (lang && HL.getLanguage(lang)) html = HL.highlight(code, { language: lang, ignoreIllegals: true }).value;
    else if (!lang && code.length <= HL_AUTO_MAX) {
      const r = HL.highlightAuto(code, HL_AUTO);
      if (r.relevance >= 6) html = r.value;
    }
  } catch { /* queda sin color */ }
  if (hlCache.size >= HL_CACHE_MAX) hlCache.delete(hlCache.keys().next().value);
  hlCache.set(key, html);
  return html;
}
// Código listo para mostrar. Un comando de una sola línea se ve partido (fmtCmd); se copia siempre el original.
function codeHtml(code, lang = '') {
  let l = lang.toLowerCase();
  if (!l && CMD_RE.test(code)) l = 'bash';
  // «shell» de hljs es una sesión con prompt ($ …); sin prompt es un script normal.
  if (SHELLS.test(l)) l = /^\s*[$#%>] /m.test(code) && /^(?:shell|console|shellsession)$/.test(l) ? 'shell' : 'bash';
  return hlHtml(l === 'bash' ? fmtCmd(code) : code, l);
}
const codeBlock = (code, lang) => `<div class="codewrap"><pre class="code"><code>${codeHtml(code, lang)}</code></pre>${copyBtn.replace('<button', `<button data-copy="${esc(code)}"`)}</div>`;

// Bloque ```mensaje: texto para pegar en WhatsApp, correo, etc. Se muestra y se copia tal cual (con sus *negritas*),
// con botón de compartir donde el navegador lo ofrece (celular, HTTPS).
// Vista previa con el formato de WhatsApp (*negrita*, _cursiva_, ~tachado~); lo que se copia sigue siendo el texto crudo.
const waInline = (t) => esc(t).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/(^|[\s(])\*(\S(?:[^*\n]*\S)?)\*(?=$|[\s).,:;!?])/gm, '$1<b>$2</b>')
  .replace(/(^|[\s(])_(\S(?:[^_\n]*\S)?)_(?=$|[\s).,:;!?])/gm, '$1<i>$2</i>').replace(/(^|[\s(])~(\S(?:[^~\n]*\S)?)~(?=$|[\s).,:;!?])/gm, '$1<s>$2</s>');
// Los bloques ``` del mensaje (Slack los pinta como código) van en un recuadro, sin formato adentro.
const waHtml = (t) => t.split(/^[ \t]*```[^\n`]*\n([\s\S]*?)\n?[ \t]*```[ \t]*$\n?/m).map((part, i) => (i % 2 ? `<pre>${esc(part)}</pre>` : waInline(part))).join('');
const MSG_LANG = /^(mensaje|message|whatsapp|slack)$/i;
const msgBlock = (text) => `<div class="msgcard"><div class="msgcard-h"><span>Mensaje</span>${copyBtn.replace('<button', `<button data-copy="${esc(text)}"`)}${
  navigator.share ? `<button type="button" class="copy-btn share-btn" title="Compartir" aria-label="Compartir">${icon('share')}</button>` : ''}</div><div class="msgcard-b">${waHtml(text)}</div></div>`;

// Separa los bloques ``` o ~~~ (también con sangría, dentro de una lista): [{ text }] y [{ code, lang }].
// Cierra la misma marca, igual o más larga; sin cierre, el bloque llega hasta el final.
function splitFences(text) {
  const parts = [];
  let lines = [], open = null;
  const end = () => {
    if (open) parts.push({ code: lines.join('\n'), lang: open.lang });
    else if (lines.length) parts.push({ text: lines.join('\n') });
    lines = [];
  };
  for (const line of text.split('\n')) {
    const m = line.match(/^([ \t]*)(`{3,}|~{3,})[ \t]*(.*)$/);
    if (open) {
      if (m && !m[3].trim() && m[2][0] === open.mark[0] && m[2].length >= open.mark.length) { end(); open = null; } else lines.push(line.startsWith(open.pad) ? line.slice(open.pad.length) : line.trimStart());
    } else if (m && !(m[2][0] === '`' && m[3].includes('`'))) {
      end();
      open = { pad: m[1], mark: m[2], lang: m[3].match(/^\{?\.?([\w+#-]+)/)?.[1] || '' };
    } else lines.push(line);
  }
  end();
  return parts;
}

// Tabla markdown -> <table>. Sin fila separadora (|---|) se deja como texto, tal cual llegó.
function tableHtml(rows) {
  const cells = (r) => r.replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
  const sep = rows[1] && /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(rows[1]) ? cells(rows[1]) : null;
  if (!sep) return `<pre class="tbl">${esc(rows.join('\n'))}</pre>`;
  const align = sep.map((c) => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
  const td = (tag, c, i) => `<${tag}${align[i] ? ` style="text-align:${align[i]}"` : ''}>${inline(c)}</${tag}>`;
  const head = cells(rows[0]).map((c, i) => td('th', c, i)).join('');
  const body = rows.slice(2).map((r) => `<tr>${cells(r).map((c, i) => td('td', c, i)).join('')}</tr>`).join('');
  return `<div class="tblwrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

// Cita (> …): si es un borrador o comentario para Slack o WhatsApp (viñetas •, títulos en *negrita* o anunciado así en la línea
// anterior) va como tarjeta de mensaje, con su formato y copiar. Si no, es una cita normal.
const MSG_INTRO = /borrador|mensaje|comentario|slack|whatsapp|texto para|(?:^|[\s*(`])#[a-z][\w-]+/i;   // o un #canal
const MSG_BODY = /^\s*•|^\s*\*[^*\n]+\*[^*\n]{0,4}$/m;
const DOC_BODY = /^\s*(?:#{1,6}\s|\|)|\*\*[^*\n]+\*\*/m;
const HR = /^\s*(?:<hr\s*\/?>|(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/i;
const quoteHtml = (body, intro) => (MSG_BODY.test(body) || MSG_INTRO.test(intro)
  ? msgBlock(body.trim()) : `<blockquote>${md(body)}</blockquote>`);

// Borrador enmarcado entre dos --- tras una línea que termina en ":" ("Le respondería esto en ese hilo:"). Las frases que lo
// anuncian varían mucho, así que basta esa forma; solo se descarta si parece un documento (títulos #, tablas o **negrita**)
// y nada indica que sea un mensaje. Se busca antes de separar los bloques ```, porque el borrador puede traerlos adentro;
// un --- dentro de un bloque ``` no cuenta.
function splitFrames(text) {
  const lines = text.split('\n'), parts = [];
  let from = 0, prev = '', fence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(`{3,}|~{3,})/.test(line)) fence = !fence;
    if (fence || !HR.test(line) || !/:\s*$/.test(prev)) { if (line.trim() && !fence) prev = line; continue; }
    let j = i + 1, inner = false;
    for (; j < lines.length; j++) {
      if (/^\s*(`{3,}|~{3,})/.test(lines[j])) inner = !inner;
      else if (!inner && HR.test(lines[j])) break;
    }
    if (j >= lines.length) break;   // sin --- de cierre: no es un borrador enmarcado
    const body = lines.slice(i + 1, j).join('\n').trim();
    if (!body || (DOC_BODY.test(body) && !MSG_INTRO.test(prev) && !MSG_BODY.test(body))) { prev = line; continue; }
    parts.push({ text: lines.slice(from, i).join('\n') }, { msg: body });
    from = j + 1; i = j; prev = '';
  }
  parts.push({ text: lines.slice(from).join('\n') });
  return parts;
}

function md(text) {
  const out = [];
  splitFrames(text).forEach(({ text: framed, msg }) => (msg !== undefined ? out.push(msgBlock(msg)) : mdBlocks(framed, out)));
  return out.join('');
}

function mdBlocks(text, out) {
  splitFences(text).forEach(({ text: chunk, code, lang }) => {
    if (code !== undefined) { out.push(MSG_LANG.test(lang) ? msgBlock(code.trim()) : codeBlock(code, lang)); return; }
    chunk = chunk.replace(/<!--[\s\S]*?-->/g, '');   // comentarios HTML: no se muestran
    let para = [], list = null, table = [], quote = [], prev = '';   // prev: última línea con texto antes de la cita
    const flush = () => {
      if (para.length) out.push(`<p>${para.map(inline).join('<br>')}</p>`);
      if (list) out.push(`<${list.tag}${list.start > 1 ? ` start="${list.start}"` : ''}>${list.items.map((x) => `<li>${inline(x)}</li>`).join('')}</${list.tag}>`);
      if (table.length) out.push(tableHtml(table));
      if (quote.length) { out.push(quoteHtml(quote.join('\n'), prev)); prev = ''; }
      para = []; list = null; table = []; quote = [];
    };
    for (const line of chunk.split('\n')) {
      let m;
      if ((m = line.match(/^\s*>\s?(.*)$/))) { if (!quote.length) flush(); quote.push(m[1]); continue; }
      if (quote.length) flush();
      if (line.trim()) prev = line;
      if (/^\s*\|/.test(line)) { if (!table.length) flush(); table.push(line.trim()); continue; }
      if (table.length) flush();
      if (!line.trim()) { flush(); continue; }
      // Bloques HTML que se usan en markdown: <details>/<summary> plegables y líneas horizontales.
      if ((m = line.trim().match(/^<(\/?)details(?:\s+open)?\s*>$/i))) { flush(); out.push(m[1] ? '</details>' : `<details${/open/i.test(line) ? ' open' : ''}>`); continue; }
      if ((m = line.trim().match(/^<summary>(.*?)<\/summary>$/i))) { flush(); out.push(`<summary>${inline(m[1])}</summary>`); continue; }
      if (HR.test(line) && !list) { flush(); out.push('<hr>'); continue; }
      if ((m = line.match(/^(#{1,6})\s+(.*)/))) { flush(); out.push(`<h4 data-l="${m[1].length}">${inline(m[2])}</h4>`); continue; }
      if ((m = line.match(/^\s*(?:([-*+•])|(\d+)[.)])\s+(.*)/))) {
        const tag = m[1] ? 'ul' : 'ol';
        if (para.length || list?.tag !== tag) flush();
        list = list || { tag, items: [], start: Number(m[2]) || 1 };   // un bloque de código corta la lista: se sigue la numeración
        list.items.push(m[3]);
        continue;
      }
      if (list && /^\s{2,}\S/.test(line)) { list.items[list.items.length - 1] += ` ${line.trim()}`; continue; }
      if (list) flush();
      para.push(line);
    }
    flush();
  });
}

const toolIcon = (name) => (/^(Bash|BashOutput|KillShell|KillBash)$/.test(name) ? 'term'
  : /^(Read|Edit|MultiEdit|Write|NotebookEdit|NotebookRead)$/.test(name) ? 'file'
    : /^(Grep|Glob|LS|ToolSearch)$/.test(name) ? 'search'
      : /^Web/.test(name) ? 'globe'
        : /^(Task|Agent)$/.test(name) ? 'bot' : 'gear');
// Recorre un comando y deja que `step` reescriba solo lo que está fuera de comillas y de (...).
// step(s, i, out) devuelve [out, i] si consumió algo, o null.
function scanShell(s, step) {
  let out = '', q = null, depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      out += c;
      if (c === '\\' && q !== "'") out += s[++i] ?? '';
      else if (c === q) q = null;
      continue;
    }
    if (c === '\\') { out += c + (s[++i] ?? ''); continue; }
    if (c === "'" || c === '"' || c === '`') q = c;
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    const r = !depth && !q ? step(s, i, out) : null;
    if (r) { [out, i] = r; while (s[i + 1] === ' ') i++; continue; }
    out += c;
  }
  return out;
}

// Solo para leer: una línea por paso (&&, ||, |, ;) y, si el paso es largo, una línea por opción.
// Lo copiado es siempre el original.
const LONG_CMD = 80;
function fmtCmd(s) {
  if (s.includes('\n')) return s;
  const steps = scanShell(s, (str, i, out) => {
    const two = str.slice(i, i + 2);
    if (two === '&&' || two === '||') return [`${out.trimEnd()}\n  ${two} `, i + 1];
    if (str[i] === '|' && str[i + 1] !== '&') return [`${out.trimEnd()}\n  | `, i];
    if (str[i] === ';' && str[i + 1] !== ';') return [`${out.trimEnd()};\n`, i];
    return null;
  });
  return steps.split('\n').map((line) => (line.length <= LONG_CMD ? line : scanShell(line, (str, i, out) => (
    str[i] === ' ' && /^-{1,2}[A-Za-z]/.test(str.slice(i + 1)) ? [`${out.trimEnd()} \\\n      `, i] : null)))).join('\n');
}
const toolRow = (t) => (t.cmd
  ? `<div class="trow"><span class="tp">${t.lang && !SHELLS.test(t.lang) ? esc(t.lang) : '$'}</span><pre class="cmd"><code>${codeHtml(t.cmd, t.lang || 'bash')}</code></pre>${copyBtn.replace('<button', `<button data-copy="${esc(t.cmd)}"`)}</div>`
  : `<div class="trow"><b>${esc(t.name)}</b><span>${esc(t.arg)}</span></div>`);
// Lo que escribiste va tal cual (sin Markdown), salvo los bloques de código.
const bubbleHtml = (t) => splitFences(t).map((p) => (p.code !== undefined ? codeBlock(p.code, p.lang) : esc(p.text))).join('');
const hhmm = (d) => d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
const dayName = (d) => {
  const diff = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return diff === 0 ? 'Hoy' : diff === 1 ? 'Ayer' : d.toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long' });
};

const thumb = (f) => `<button type="button" class="thumb img-link" data-img="${esc(f)}" title="${esc(f)}"><img loading="lazy" alt="${esc(f.split('/').pop())}" src="/api/image?path=${encodeURIComponent(f)}"></button>`;

// Lo subido desde aquí lleva delante «fecha-azar-»: no se muestra.
const fileName = (f) => f.split('/').pop().replace(/^\d{13}-[a-z0-9]{1,6}-(?=.*\.(?:pdf|docx|xlsx?)$)/, '');
const fileUrl = (f) => `/api/panes/${encodeURIComponent(currentPane)}/file?path=${encodeURIComponent(f)}`;
const fileCard = (f) => {
  const name = fileName(f), ext = (name.match(/\.(\w{1,5})$/)?.[1] || '').toLowerCase();
  const doc = /^(md|markdown)$/.test(ext) ? ` class="file doc-link" data-doc="${esc(f)}"` : ' class="file"';
  return `<a${doc} href="${esc(fileUrl(f))}" target="_blank" rel="noopener" title="${esc(f)}" data-ext="${esc(ext)}">`
    + `<span class="file-ic">${icon('file')}${ext ? `<b>${esc(ext.toUpperCase())}</b>` : ''}</span><span class="file-nm">${esc(name)}</span></a>`;
};
// Documentos adjuntos: Claude no los cambia por una etiqueta como a las imágenes, así que van en el texto, uno por línea.
// Word y Excel llevan además la ruta de su copia en Markdown, que es la que Claude puede leer.
const DOC_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
};
const DOC_NAME = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel', xls: 'Excel' };
const DOC_LINE = /(?:^|\s)(?:PDF|Word|Excel) adjunto: (\/\S*\/claude-remote-uploads\/[\w.-]+\.(?:pdf|docx|xlsx?))(?: \(en Markdown: \S+\.md\))?(?=\s|$)/g;
const docExt = (f) => f.match(/\.(pdf|docx|xlsx?)$/i)?.[1].toLowerCase();
const docMd = new Map();   // ruta del documento → su copia en Markdown
const docLine = (f) => `${DOC_NAME[docExt(f)]} adjunto: ${f}${docMd.get(f) ? ` (en Markdown: ${docMd.get(f)})` : ''}`;
function userBubble(text, images = []) {
  const docs = Array.from(text.matchAll(DOC_LINE), (x) => x[1]);
  const items = images.map(thumb).join('') + docs.map(fileCard).join('');
  return `<div class="bubble">${bubbleHtml(docs.length ? text.replace(DOC_LINE, '').trim() : text)}${items ? `<div class="thumbs">${items}</div>` : ''}</div>`;
}

function renderMsg(m, prevDay) {
  const d = m.ts ? new Date(m.ts) : null;
  const day = d && !isNaN(d) ? d.toDateString() : prevDay;
  const sep = day && day !== prevDay ? `<div class="day"><span>${esc(dayName(d))}</span></div>` : '';
  const time = d && !isNaN(d) ? `<time>${hhmm(d)}</time>` : '';
  const who = (nm) => `<span class="who">${nm === 'tú' ? `${time}<span class="nm">tú</span>` : `<span class="nm">${nm}</span>${time}`}</span>`;
  if (m.role === 'user') return [`${sep}<div class="msg user${m.queued ? ' queued' : ''}">${who('tú')}${userBubble(m.text, m.images)}</div>`, day];
  if (m.role === 'peer') {
    const nm = m.dir === 'out' ? `claude → ${esc(m.name)}` : `${esc(m.name)} → claude`;
    return [`${sep}<div class="msg peer ${m.dir === 'out' ? 'out' : 'in'}">${who(nm)}<div class="body prose">${md(m.text)}</div></div>`, day];
  }
  if (m.role === 'note') {
    const label = m.source === 'compact' ? 'Compactación' : m.source;
    const kb = Math.max(1, Math.round(m.text.length / 1024));
    return [`${sep}<details class="msg note"><summary><b>${esc(label)}</b><span>${esc(m.title)} · ${kb} KB</span><span class="chev">▾</span></summary><pre>${esc(m.text)}</pre></details>`, day];
  }
  if (m.role === 'files') {
    const isImg = (f) => /\.(png|jpe?g|gif|webp)$/i.test(f);
    const items = m.files.map((f) => (isImg(f) ? thumb(f) : fileCard(f))).join('');
    const cap = m.caption || (m.seen ? 'Capturas que revisó' : '');
    return [`${sep}<div class="msg claude">${who('claude')}<div class="body">${cap ? `<div class="prose"><p>${esc(cap)}</p></div>` : ''}<div class="thumbs">${items}</div></div></div>`, day];
  }
  if (m.role === 'assistant') {
    // Capturas que Claude nombra por su ruta sin mandarlas con SendUserFile: también como miniaturas.
    const imgs = Array.from(m.text.matchAll(IMG_RE), (x) => x[0]);
    // «Están en `/ruta/caps/` (por ejemplo `a.png`)»: nombres sueltos se buscan en la carpeta que nombró.
    const dir = [...m.text.matchAll(/(?<![\w.~-])(?:~\/|\/)[^\s'"`<>()[\]{}|*?,;]+\//g)].pop()?.[0];
    if (dir) for (const x of m.text.matchAll(/(?<![\w./~-])[\w.-]+\.(?:png|jpe?g|gif|webp)(?![\w-]|\.\w)/gi)) imgs.push(dir + x[0]);
    const strip0 = [...new Set(imgs)].slice(0, 20);
    const strip = strip0.length ? `<div class="thumbs">${strip0.map(thumb).join('')}</div>` : '';
    return [`${sep}<div class="msg claude">${who('claude')}<div class="body"><div class="prose">${md(m.text)}</div>${m.summary ? '<span class="sum-tag">summary</span>' : ''}${strip}</div></div>`, day];
  }
  const t = m.tools;
  if (t.length === 1) {
    return [`${sep}<details class="msg tools one"><summary><b>${esc(t[0].name)}</b><span>${esc(t[0].arg)}</span><span class="chev">▾</span></summary>${toolRow(t[0])}</details>`, day];
  }
  const names = t.map((x) => x.name).slice(0, 6).join(' · ') + (t.length > 6 ? ' …' : '');
  return [`${sep}<details class="msg tools"><summary><b>${t.length} herramientas</b><span>${esc(names)}</span><span class="chev">▾</span></summary>${t.map(toolRow).join('')}</details>`, day];
}

const PAGE = 300;
let histMsgs = [], histShown = 0;

function renderHistory(prepend) {
  const chat = $('#history-chat');
  const from = Math.max(0, histMsgs.length - histShown - PAGE);
  const to = histMsgs.length - histShown;
  let html = '', day = from > 0 ? (histMsgs[from - 1].ts && new Date(histMsgs[from - 1].ts).toDateString()) : null;
  for (let i = from; i < to; i++) { const [h, d] = renderMsg(histMsgs[i], day); html += `<div class="mi" data-i="${i}">${h}</div>`; day = d; }
  histShown = histMsgs.length - from;
  const more = from > 0 ? `<button type="button" class="more-btn" id="btn-history-more">Cargar anteriores (${from})</button>` : '';
  if (prepend) {
    const h0 = chat.scrollHeight;
    chat.querySelector('#btn-history-more')?.remove();
    chat.insertAdjacentHTML('afterbegin', more + html);
    chat.scrollTop += chat.scrollHeight - h0;
  } else {
    chat.innerHTML = more + html || `<div class="empty chat-empty"><span class="logo big" aria-hidden="true">&gt;_</span><strong>Sesión nueva</strong><span>Escribe abajo para empezar la conversación.</span></div>`;
    renderPerm();
    chat.scrollTop = chat.scrollHeight;
  }
  linkImages(chat);
}

// Tarjeta al final del chat con lo que Claude pregunta en la terminal (leído de la pantalla): permiso, pregunta con sus
// opciones, repaso de respuestas o cualquier otro menú. El comando o diff pendiente solo acompaña a un permiso.
let chatPending = null;
const optShort = (o) => (/^yes$/i.test(o) ? 'Sí' : /^yes, and switch to auto/i.test(o) ? 'Auto' : /^yes\b/i.test(o) ? 'Siempre' : /^no\b/i.test(o) ? 'No' : o);
const optLong = (o) => {
  let m;
  if (/^yes$/i.test(o)) return 'Sí';
  if (/^yes, (and )?(allow all|for this session|during this session)/i.test(o)) return 'Sí, toda la sesión';
  if (/^yes, and switch to auto mode/i.test(o)) return 'Sí, y pasar a modo auto';
  if ((m = o.match(/^yes, and always allow access to (.+?)( from this project)?$/i))) return `Sí, y permitir siempre ${m[1]}`;
  if ((m = o.match(/^yes, and don.t ask again(?: for:? (.+))?$/i))) return `Sí, no volver a preguntar${m[1] ? ` (${m[1]})` : ''}`;
  if (/^no\b/i.test(o)) return 'No, explicar';
  return o.replace(/\s*\((shift\+tab|esc)\)\s*$/i, '');
};
// Textos fijos de Claude Code; las opciones que escribió el agente van tal cual.
const ASK_FIXED = [[/^type something\.?$/i, 'Escribir otra respuesta'], [/^chat about this\.?$/i, 'Hablarlo con Claude']];
const REVIEW_FIXED = [[/^submit answers$/i, 'Enviar respuestas', 'Enviar'], [/^cancel$/i, 'Cancelar']];
const optLabel = (p, o, short = false) => (p?.kind === 'permission' ? (short ? optShort : optLong)(o)
  : (p?.kind === 'review' ? REVIEW_FIXED : p?.kind === 'ask' ? ASK_FIXED : []).filter(([re]) => re.test(o)).map(([, l, s]) => (short && s) || l)[0] || o);
const wantsText = (p, o) => (p?.kind === 'ask' ? ASK_FIXED.some(([re]) => re.test(o)) : p?.kind === 'permission' && /^no\b/i.test(o));
let permPane = null, permSig = '';

function renderPerm() {
  const chat = $('#history-chat');
  const s = sessionOf(currentPane), p = s?.state === 'waiting' ? s.prompt : null;
  const opts = p?.options || [];
  for (const b of document.querySelectorAll('#keys .answer [data-k]')) {
    const o = opts[Number(b.dataset.k) - 1];
    b.classList.toggle('hidden', opts.length ? !o : Number(b.dataset.k) > 3);
    b.title = o ? optLabel(p, o) : b.dataset.k;
  }
  const atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 120;
  chat.querySelector('#perm')?.remove();
  if (s?.state !== 'waiting' || chat.classList.contains('hidden')) { permSig = ''; return renderTyping(); }
  const base = (f) => String(f).split('/').pop();
  const isPerm = p?.kind === 'permission', t = isPerm ? chatPending : null;
  let who = 'pregunta', ttl, body = '';
  if (isPerm) {
    who = 'permiso';
    ttl = t ? `${t.name}(${esc(t.file ? base(t.file) : (t.cmd || '').slice(0, 60))})` : esc(p.tool || 'Permiso');
    body = t?.diff?.length ? `<div class="diff">${t.diff.map((l) => `<div class="${l.t === '-' ? 'del' : 'add'}">${l.t} ${esc(l.s)}</div>`).join('')}</div>`
      : t?.cmd ? `<div class="diff"><div class="cmd">$ ${hlHtml(t.cmd, 'bash')}</div></div>` : '';
    body += `<div class="perm-q">${esc(/proceed\?$/i.test(p.question) ? '¿Continuar?' : p.question)}</div>`;
  } else if (p?.kind === 'login') {
    who = 'login';
    ttl = 'Iniciar sesión en Claude';
    body = `${loginLink(p, 'perm-link')}<div class="perm-q">Entra con tu cuenta, copia el código que te da la página y envíalo aquí abajo como mensaje.</div>`;
  } else if (p?.kind === 'review') {
    ttl = esc(p.question);
    body = `<dl class="perm-review">${p.answers.map((a) => `<dt>${esc(a.q)}</dt><dd>→ ${esc(a.a || 'sin responder')}</dd>`).join('')}</dl>`;
  } else if (p?.options?.length) {
    const tabs = p.tabs?.length > 1 ? `<div class="perm-tabs">${p.tabs.map((x) => `<span class="${x.done ? 'done' : ''}">${x.done ? '☒' : '☐'} ${esc(x.name)}</span>`).join('')}</div>` : '';
    ttl = esc(p.question || 'Claude espera tu respuesta');
    body = tabs + (p.multi ? '<div class="perm-q">Puedes marcar varias y luego continuar.</div>' : '');
  } else {
    // Menú que no se pudo leer: se muestra la pantalla tal cual, sin inventar opciones.
    ttl = 'Claude espera tu respuesta';
    body = `<pre class="perm-screen">${esc((s.preview || []).join('\n'))}</pre><div class="perm-q">Elige con ↑ ↓ y Enter, o en «Terminal».</div>`;
  }
  const list = p?.kind === 'ask' || p?.kind === 'menu';
  const btn = (o, i) => {
    const mark = p.multi && !ASK_FIXED.some(([re]) => re.test(o)) ? `<span class="chk" aria-hidden="true">${p.checked[i] ? '☑' : '☐'}</span> ` : '';
    const d = p.details?.[i] ? `<small>${esc(p.details[i])}</small>` : '';
    return `<button type="button" data-k="${i + 1}" title="${esc(o)}"${mark ? ` aria-pressed="${Boolean(p.checked[i])}"` : ''}><span>${i + 1} · ${mark}${esc(optLabel(p, o))}</span>${d}</button>`;
  };
  const btns = opts.map(btn).join('') + (p?.multi ? '<button type="button" data-k="next" class="next"><span>Continuar →</span></button>' : '');
  chat.insertAdjacentHTML('beforeend', `<div class="mi" id="perm"><div class="msg perm"><span class="who">${who}</span><div class="card-perm">
    <div class="perm-ttl"><span class="only-m">${who.toUpperCase()} · </span>${ttl}</div>${body}
    ${btns ? `<div class="perm-acts${list ? ' list' : ''}${p.multi ? ' multi' : ''}">${btns}</div>` : ''}</div></div></div>`);
  renderTyping();
  // Pregunta nueva: se baja hasta ella si ya se estaba al final.
  const sig = `${p?.question}|${opts.join('|')}`;
  if (atBottom && (permPane !== currentPane || sig !== permSig)) chat.scrollTop = chat.scrollHeight;
  permPane = currentPane; permSig = sig;
}

// Indicador de espera al final del chat: desde que envías hasta que Claude contesta, y mientras trabaja o espera
// a sus agentes. Muestra la línea del spinner de Claude («Testing… · 34s · ↓ 1.2k tokens») si está en pantalla.
let lastSentAt = 0;
const SPIN_RE = /^\s*[·✢✳✶✻✽*+]\uFE0F?\s+(\S[^\n]*?…)\s*(?:\(([^)]*)\))?\s*$/;
function renderTyping() {
  const chat = $('#history-chat');
  chat.querySelector('#typing')?.remove();
  if (chat.classList.contains('hidden')) return;
  const s = sessionOf(currentPane), st = s?.state;
  const justSent = sentPending.length || Date.now() - lastSentAt < 4000;
  if (!(st === 'working' || st === 'agents' || (justSent && !['waiting', 'ended', 'term'].includes(st)))) return;
  // Lo mismo que la tarjeta de la lista: estado corto con su color y lo que Claude muestra en pantalla.
  const lines = (s?.preview || []).map((l) => l.trim()).filter(Boolean);
  const spin = lines.map((l) => l.match(SPIN_RE)).filter(Boolean).pop();
  const what = spin ? [spin[1], ...(spin[2] || '').split('·').map((x) => x.trim()).filter((x) => x && !/esc to interrupt/i.test(x))].join(' · ')
    : st === 'agents' ? `esperando ${s.agents > 1 ? `${s.agents} agentes` : 'agente'}…` : st === 'working' ? 'trabajando…' : 'enviado, esperando a Claude…';
  const tool = lines.filter((l) => /^[●⏺]\s*\w+\(/.test(l)).pop()?.replace(/^[●⏺]\s*/, '');
  const agents = lines.filter((l) => /^◯\s/.test(l)).slice(0, 3).map((l) => l.replace(/^◯\s*/, '').replace(/\s{2,}/g, ' · '));
  const extra = [tool, ...agents].filter(Boolean).map((l) => `<div class="tline">${esc(l)}</div>`).join('');
  const atBottom = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 120;
  chat.insertAdjacentHTML('beforeend', `<div class="mi" id="typing"><div class="msg claude typing" data-st="${esc(st && st !== 'idle' ? st : 'working')}"><span class="who"><span class="nm">claude</span></span><div class="body">
    <div class="thead"><i class="sq"></i><b>${esc(SHORT[st] && st !== 'idle' ? SHORT[st] : SHORT.working)}</b><span class="dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="tlabel">${esc(what)}</span></div>${extra}</div></div></div>`);
  if (atBottom) chat.scrollTop = chat.scrollHeight;
}

const chatCounts = () => ({
  msgs: histMsgs.filter((m) => m.role === 'user' || m.role === 'assistant').length,
  tools: histMsgs.reduce((n, m) => n + (m.tools?.length || 0), 0),
});

const setHideTools = (on) => {
  $('#history-chat').classList.toggle('no-tools', on);
  $('#btn-hide-tools').setAttribute('aria-pressed', String(on));
  $('#btn-hide-tools').title = on ? 'Mostrar herramientas' : 'Ocultar herramientas';
  $('#btn-hide-tools').textContent = on ? '⚒ mostrar herramientas' : '⚒ ocultar herramientas';
  if (typeof updateTermInfo === 'function' && lastSessions.length) renderStatus(sessionOf(currentPane));
};
setHideTools(store.get('hideTools', '0') === '1');
$('#btn-hide-tools').addEventListener('click', () => {
  const on = $('#btn-hide-tools').getAttribute('aria-pressed') !== 'true';
  store.set('hideTools', on ? '1' : '0'); setHideTools(on);
});
$('#history-chat').addEventListener('click', async (e) => {
  if (e.target.closest('#btn-history-more')) { renderHistory(true); return; }
  const key = e.target.closest('#perm [data-k]');
  if (key) {
    for (const b of document.querySelectorAll('#perm [data-k]')) b.disabled = true;   // hasta que el refresco traiga la pregunta siguiente
    answer(currentPane, key.dataset.k);
    return;
  }
  const img = e.target.closest('.img-link');
  if (img) { e.preventDefault(); e.stopPropagation(); openImage(img.dataset.img, messageImages(img)); return; }
  const doc = e.target.closest('.doc-link');
  if (doc) { e.preventDefault(); e.stopPropagation(); openDoc(doc.dataset.doc); return; }
  const share = e.target.closest('.share-btn');
  if (share) {
    e.preventDefault(); e.stopPropagation();
    navigator.share({ text: share.parentElement.querySelector('[data-copy]').dataset.copy }).catch(() => {});   // cancelar el menú no es error
    return;
  }
  const btn = e.target.closest('.copy-btn');
  if (!btn) return;
  e.preventDefault(); e.stopPropagation();
  const text = btn.dataset.copy ?? btn.parentElement.querySelector('code')?.textContent ?? '';
  const ok = await copyText(text, $('#chat-view'));
  btn.innerHTML = icon(ok ? 'check' : 'x'); btn.classList.toggle('done', ok);
  setTimeout(() => { btn.innerHTML = icon('copy'); btn.classList.remove('done'); }, 1500);
});
// Miniatura de una imagen que ya no existe (scratchpad borrado, ruta con variables): se quita en vez de verse rota.
$('#history-chat').addEventListener('error', (e) => { if (e.target.matches?.('.thumb img')) e.target.closest('.thumb').remove(); }, true);
$('#history-chat').addEventListener('scroll', (e) => {
  const c = e.target;
  $('#btn-history-end').classList.toggle('hidden', c.scrollHeight - c.scrollTop - c.clientHeight < 300);
}, { passive: true });
$('#btn-history-end').addEventListener('click', () => { const c = $('#history-chat'); c.scrollTo({ top: c.scrollHeight, behavior: 'smooth' }); });

// ---------------- vista Terminal | Chat ----------------
// El chat es una vista hermana de la terminal (el WebSocket sigue abierto). Cada sesión recuerda la suya
// en este dispositivo (solo si se eligió); sin elegir, se abre el chat, o la terminal si no hay Claude corriendo.
let paneViews = {};
try { paneViews = JSON.parse(store.get('paneViews', '{}')) || {}; } catch { /* valor roto */ }
const savePaneViews = () => store.set('paneViews', JSON.stringify(paneViews));
const noClaude = (s) => s?.state === 'term' || s?.state === 'ended';
const viewOf = (pane) => paneViews[pane] || (noClaude(sessionOf(pane)) ? 'term' : 'chat');
let sessionView = 'term';   // la vista de la sesión con el foco
let chatPane = null, chatBusy = false, chatAt = 0, chatSig = '', chatStarting = false;

function setView(v, save = true) {
  if (v === 'chat' && DESK.matches && tiles.length > 1) { v = 'term'; save = false; }
  const changed = v !== sessionView || $('#term-view').dataset.view !== v;
  sessionView = v;
  if (save && currentPane) { paneViews[currentPane] = v; savePaneViews(); }
  $('#term-view').dataset.view = v;
  for (const b of $('#view-seg').children) b.setAttribute('aria-pressed', String(b.dataset.view === v));
  $('#btn-history').classList.toggle('on', v === 'chat' && tiles.length > 0);
  $('#keys').classList.remove('full');
  if (changed) claimSize();
  if (v === 'chat') { if (changed || chatPane !== currentPane) loadChat(false); } else {
    setSearch(false);
    if (DESK.matches && changed && save) requestAnimationFrame(() => focused?.term.focus());
  }
  if (lastSessions.length) updateTermInfo(); else syncWatch();
}
$('#view-seg').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.view; if (v) setView(v); });
$('#btn-history').addEventListener('click', () => {
  if (!tiles.length) { flash('Abre una sesión para ver su chat'); return; }
  setView(sessionView === 'chat' ? 'term' : 'chat');
});
$('#btn-chat-search').addEventListener('click', () => $('#btn-history-search').click());

async function loadChat(keep) {
  const pane = currentPane;
  if (!pane || sessionView !== 'chat') return;
  const pre = $('#history-text'), chat = $('#history-chat');
  if (!keep || chatPane !== pane) {
    pre.textContent = 'Cargando…'; pre.classList.remove('hidden'); chat.classList.add('hidden');
    $('#btn-history-end').classList.add('hidden'); $('#history-count').textContent = '';
  }
  if (chatPane !== pane) sentPending = []; // los atenuados son de la sesión anterior
  chatPane = pane; chatBusy = true; chatAt = Date.now();
  const s = sessionOf(pane);
  chatSig = s ? `${s.state}|${s.activity}` : '';
  try {
    const res = await api(`/api/panes/${encodeURIComponent(pane)}/history?format=json`);
    if (pane !== currentPane || sessionView !== 'chat') return;
    if (Array.isArray(res?.messages)) {
      const away = keep && !chat.classList.contains('hidden') && chat.scrollHeight - chat.scrollTop - chat.clientHeight > 120;
      const top = chat.scrollTop;
      chatStarting = false;
      histMsgs = res.messages; histShown = 0; chatPending = res.pending || null;
      pre.classList.add('hidden'); chat.classList.remove('hidden');
      renderHistory(false);
      showSent();
      if (away) chat.scrollTop = top;
      const { msgs, tools } = chatCounts();
      const last = [...histMsgs].reverse().find((m) => m.ts)?.ts;
      $('#history-count').innerHTML = `${last ? `<b>${esc(dayName(new Date(last)))}</b> · ` : ''}${msgs} mensaje${msgs === 1 ? '' : 's'} · ${tools} herramienta${tools === 1 ? '' : 's'}`;
      if ($('#history-q').value.trim()) runSearch();
    } else {
      histMsgs = []; chatPending = null;
      chatStarting = Boolean(res?.starting); // Claude aún no crea su sesión: se vuelve a pedir en cada refresco
      pre.textContent = typeof res === 'string' ? res : res?.text ?? '';
      pre.classList.remove('hidden'); chat.classList.add('hidden');
      pre.scrollTop = pre.scrollHeight;
    }
    renderStatus(sessionOf(currentPane));
  } catch (err) { if (!keep) pre.textContent = err.message; } finally {
    chatBusy = false;
    if (chatAgain) { chatAgain = false; loadChat(true); }
  }
}

// Mensajes enviados desde el chat que aún no aparecen en la transcripción: se ven al instante (atenuados)
// y se recarga el chat enseguida, sin esperar al refresco de la lista.
let sentPending = [], chatAgain = false, sentTimers = [];
const norm = (t) => t.replace(/\[Image #\d+\]/g, ' ').replace(/\s+/g, ' ').trim();   // Claude antepone [Image #N] por cada imagen
function showSent() {
  const chat = $('#history-chat');
  chat.querySelectorAll('.mi.sent').forEach((x) => x.remove());
  if (chat.classList.contains('hidden')) return;
  const users = histMsgs.slice(-30).filter((m) => m.role === 'user');
  const seen = new Set(users.map((m) => norm(m.text)));
  // Solo imágenes: sin texto que comparar, se busca un mensaje posterior al envío.
  const arrived = (x) => (norm(x.text) ? seen.has(norm(x.text)) : users.some((m) => !norm(m.text) && Date.parse(m.ts) >= x.at - 5000));
  // Mientras Claude trabaja el mensaje espera en su cola y no llega a la transcripción hasta que lo recibe.
  const busy = ['working', 'agents', 'waiting'].includes(sessionOf(currentPane)?.state);
  const ttl = (x) => (busy && !x.text.startsWith('/') ? 30 * 60000 : 60000);
  sentPending = sentPending.filter((x) => !arrived(x) && Date.now() - x.at < ttl(x));
  const follow = Date.now() - lastSentAt < 6000 || chat.scrollHeight - chat.scrollTop - chat.clientHeight < 160;
  const html = sentPending.map((x) => `<div class="mi sent"><div class="msg user"><span class="who"><time>${hhmm(new Date(x.at))}</time><span class="nm">tú</span></span>${userBubble(x.text, x.images)}</div></div>`).join('');
  if (html) {
    const perm = chat.querySelector('#perm');
    if (perm) perm.insertAdjacentHTML('beforebegin', html); else chat.insertAdjacentHTML('beforeend', html);
  }
  renderTyping();
  if (html && follow) chat.scrollTop = chat.scrollHeight;
}
function sentToChat(text, images = []) {
  sentPending.push({ text, images, at: Date.now() });
  lastSentAt = Date.now();
  showSent();
  sentTimers.forEach(clearTimeout);
  // La transcripción se escribe apenas Claude recibe el Enter (~120 ms después del texto).
  sentTimers = [400, 1200, 2500, 5000].map((ms) => setTimeout(() => {
    if (!sentPending.length) return;
    if (chatBusy) chatAgain = true; else loadChat(true);
  }, ms));
}

// Avisos del servidor (SSE) mientras el chat está a la vista: llega uno cada vez que Claude escribe en la
// transcripción y el chat recarga enseguida. El sondeo de abajo queda de respaldo si la conexión se corta.
let chatWatch = null, chatKick = null, lastListKick = 0;
function syncWatch() {
  const want = sessionView === 'chat' && currentPane && !document.hidden && !$('#term-view').classList.contains('hidden') ? currentPane : null;
  if (chatWatch?.pane === want) return;
  chatWatch?.es.close(); chatWatch = null;
  if (!want || typeof EventSource !== 'function') return;
  const es = new EventSource(`/api/panes/${encodeURIComponent(want)}/watch`);
  es.onmessage = () => {
    clearTimeout(chatKick);
    chatKick = setTimeout(() => {
      if (chatBusy) chatAgain = true; else loadChat(true);
      // El estado (y la tarjeta de permiso) vienen de la lista: se pide también, como mucho una vez por segundo.
      if (Date.now() - lastListKick > 1000) { lastListKick = Date.now(); refresh(); }
    }, 60);
  };
  chatWatch = { pane: want, es };
}
document.addEventListener('visibilitychange', syncWatch);

// En cada refresco: si cambió el estado o hubo actividad, recarga el chat (sin mover a quien lee más arriba).
function chatOnRefresh() {
  if (sessionView !== 'chat' || !currentPane || chatBusy || document.hidden || $('#term-view').classList.contains('hidden')) return;
  const s = sessionOf(currentPane);
  const sig = s ? `${s.state}|${s.activity}` : '';
  if (sig === chatSig && !chatStarting) { if (!$('#history-chat').classList.contains('hidden')) renderPerm(); return; }
  const stateChanged = sig.split('|')[0] !== chatSig.split('|')[0];
  if (!stateChanged && Date.now() - chatAt < 2000) return;
  const c = $('#history-chat');
  const reading = !c.classList.contains('hidden') && c.scrollHeight - c.scrollTop - c.clientHeight > 120;
  if (reading && !stateChanged) return;
  loadChat(true);
}

// ---------------- búsqueda en el historial ----------------
// Sin mayúsculas ni tildes: "accion" encuentra "Acción". map[j] = índice en el texto original.
function foldMap(s) {
  let str = '';
  const map = [];
  for (let i = 0; i < s.length; i++) {
    const f = s[i].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let k = 0; k < f.length; k++) map.push(i);
    str += f;
  }
  return { str, map };
}
const msgText = (m) => (m.tools ? m.tools.map((t) => `${t.name} ${t.arg ?? ''} ${t.cmd ?? ''}`).join('\n')
  : m.role === 'note' ? `${m.title ?? ''} ${m.text}` : m.role === 'files' ? `${m.caption} ${m.files.join(' ')}` : m.text ?? '');
let hits = [], hitAt = -1, searchTimer;
const canHL = typeof Highlight === 'function' && CSS.highlights;

function clearHL() {
  if (canHL) { CSS.highlights.delete('hist-hit'); CSS.highlights.delete('hist-cur'); }
  $('#history-chat .hit-cur')?.classList.remove('hit-cur');
}
function runSearch() {
  const q = foldMap($('#history-q').value.trim()).str;
  const hideTools = $('#history-chat').classList.contains('no-tools');
  hits = !q ? [] : histMsgs.flatMap((m, i) => (
    (hideTools && m.tools) || !foldMap(msgText(m)).str.includes(q) ? [] : [i]));
  hitAt = hits.length - 1; // empieza por la más reciente
  showHit();
}
function showHit() {
  clearHL();
  const q = foldMap($('#history-q').value.trim()).str;
  $('#history-hits').textContent = !q ? '' : hits.length ? `${hitAt + 1}/${hits.length}` : 'Sin resultados';
  $('#btn-hit-prev').disabled = $('#btn-hit-next').disabled = hits.length < 2;
  if (!hits.length) return;
  const i = hits[hitAt];
  while (i < histMsgs.length - histShown) renderHistory(true);
  const wrap = $(`#history-chat .mi[data-i="${i}"]`);
  const el = wrap?.querySelector('.msg');
  if (!el) return;
  if (el.tagName === 'DETAILS') el.open = true;
  el.classList.add('hit-cur');
  if (canHL) {
    // Resalta cada aparición en los mensajes visibles; la actual con otro color.
    const all = new Highlight(), cur = new Highlight();
    for (const w of $('#history-chat').querySelectorAll('.mi')) {
      if (!hits.includes(+w.dataset.i)) continue;
      const tw = document.createTreeWalker(w, NodeFilter.SHOW_TEXT);
      // El resaltado parte el código en varios nodos: los de un mismo <pre> se buscan como un solo texto.
      const groups = [];
      for (let n, last = null; (n = tw.nextNode());) {
        const pre = n.parentElement.closest('pre');
        if (pre && pre === last) groups.at(-1).push(n); else groups.push([n]);
        last = pre;
      }
      for (const nodes of groups) {
        const { str, map } = foldMap(nodes.map((n) => n.data).join(''));
        const locate = (off) => { let k = 0; while (off >= nodes[k].length) off -= nodes[k++].length; return [nodes[k], off]; };
        for (let at = str.indexOf(q); at !== -1; at = str.indexOf(q, at + q.length)) {
          const r = new Range();
          const [a, ao] = locate(map[at]), [b, bo] = locate(map[at + q.length - 1]);
          r.setStart(a, ao); r.setEnd(b, bo + 1);
          (w === wrap ? cur : all).add(r);
        }
      }
    }
    CSS.highlights.set('hist-hit', all); CSS.highlights.set('hist-cur', cur);
  }
  el.scrollIntoView({ block: 'center' });
}
const stepHit = (d) => { if (hits.length) { hitAt = (hitAt + d + hits.length) % hits.length; showHit(); } };
function setSearch(on) {
  $('#history-search').classList.toggle('hidden', !on);
  $('#btn-history-search').setAttribute('aria-pressed', String(on));
  if (on) { $('#history-q').focus(); $('#history-q').select(); return; }
  $('#history-q').value = ''; hits = []; hitAt = -1; clearHL(); $('#history-hits').textContent = '';
}
$('#btn-history-search').addEventListener('click', () => setSearch($('#history-search').classList.contains('hidden')));
$('#history-q').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 200); });
$('#history-q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); clearTimeout(searchTimer); if (!hits.length) runSearch(); else stepHit(e.shiftKey ? 1 : -1); }
  if (e.key === 'Escape') { e.preventDefault(); setSearch(false); }
});
$('#btn-hit-prev').addEventListener('click', () => stepHit(-1));
$('#btn-hit-next').addEventListener('click', () => stepHit(1));
$('#btn-hide-tools').addEventListener('click', () => { if ($('#history-q').value.trim()) runSearch(); });

// ---------------- nueva sesión ----------------
let projects = [];
const TERMINAL = '__terminal';
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const recentDirs = () => { try { return JSON.parse(store.get('recentDirs', '[]')); } catch { return []; } };
const folderOf = (dir) => dir.split('/').slice(-2, -1)[0] || '';

function pickProject(dir) {
  $('#new-dir').value = dir;
  const p = projects.find((x) => x.dir === dir);
  $('#new-dir-label').textContent = dir ? `Elegido: ${p ? `${p.name} · ${folderOf(dir)}` : short(dir)}`
    : $('#new-cmd').value === TERMINAL ? 'Sin proyecto: la terminal abre en ~' : 'Ningún proyecto elegido';
  $('#new-dir-label').classList.toggle('muted', !dir);
  renderFavButton();
  renderProjects();
  renderNewPreview();
}

// Pasos de «Nueva sesión»: el número se marca en acento cuando el paso ya está resuelto (o es el actual).
// La vista previa del comando es solo informativa (el servidor arma el real).
function renderNewPreview() {
  const dir = $('#new-dir').value, cmd = $('#new-cmd').value;
  const base = (($('#new-name').value || (dir ? dir.replace(/\/+$/, '').split('/').pop() : '')).replace(/[^\w.-]/g, '-').slice(0, 40)) || 'claude';
  const taken = new Set(lastSessions.map((s) => s.session));
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base}-${i}`;
  $('#new-name').placeholder = name;
  $('#step-1').classList.add('on');
  $('#step-2').classList.toggle('on', Boolean(dir || cmd === TERMINAL));
  $('#step-3').classList.toggle('on', Boolean($('#new-name').value));
  const run = cmd === TERMINAL ? '' : ` ${esc(cmd)}${$('#new-name').value ? ` --name ${esc(name)}` : ''}`;
  $('#new-preview').innerHTML = `<b>$</b> tmux new-session -d -s ${esc(name)} -c ${esc(short(dir) || '~')}${run}`;
  for (const b of $('#cmd-seg').children) b.setAttribute('aria-pressed', String(b.dataset.v === cmd));
}
$('#new-name').addEventListener('input', renderNewPreview);
$('#cmd-seg').addEventListener('click', (e) => {
  const v = e.target.closest('button')?.dataset.v;
  if (!v) return;
  $('#new-cmd').value = v;
  $('#new-cmd').dispatchEvent(new Event('change'));
});

// Favoritos: rutas absolutas guardadas en el servidor (compartidas entre dispositivos).
let favs = [];
const HOME_RE = /^~(?=\/|$)/;
let home = ''; // carpeta personal real, para mostrar ~ y reconocer rutas escritas con ~
const short = (d) => (home && (d === home || d.startsWith(`${home}/`)) ? `~${d.slice(home.length)}` : d);
const favOf = (dir) => favs.find((f) => f === dir || (home && f === dir.replace(HOME_RE, home)));
function renderFavButton() {
  const dir = $('#new-dir').value;
  const on = Boolean(dir && favOf(dir));
  $('#btn-fav').classList.toggle('hidden', !dir);
  $('#btn-fav').setAttribute('aria-pressed', String(on));
  $('#btn-fav span').textContent = on ? 'Quitar de favoritos' : 'Favorito';
}
async function toggleFav(dir) {
  const f = favOf(dir);
  try {
    favs = f ? await api(`/api/favorites?dir=${encodeURIComponent(f)}`, { method: 'DELETE' })
      : await api('/api/favorites', { method: 'POST', body: JSON.stringify({ dir }) });
  } catch (err) { $('#new-dir-label').textContent = err.message; return; }
  renderFavButton();
  renderProjects();
}
$('#btn-fav').addEventListener('click', () => { if ($('#new-dir').value) toggleFav($('#new-dir').value); });

function renderFavs(q) {
  const terms = q.split(/\s+/).filter(Boolean);
  const list = favs.filter((d) => terms.every((t) => fold(d).includes(t)));
  const sel = $('#new-dir').value;
  $('#project-list').innerHTML = list.map((d) => `
    <li role="option" tabindex="0" class="fav" data-dir="${esc(d)}" aria-selected="${d === sel}">
      <span class="pname">${icon('star')}<span>${esc(d.split('/').pop() || d)}</span></span>
      <span class="pfolder">${esc(short(d.split('/').slice(0, -1).join('/') || '/'))}</span>
      <button type="button" class="unfav" data-unfav="${esc(d)}" aria-label="Quitar de favoritos">${icon('x')}</button>
    </li>`).join('')
    + (!list.length ? `<li class="more">${q ? 'Sin coincidencias' : 'Aún no tienes favoritos: elige una carpeta en Repos o Carpetas y toca «Favorito».'}</li>` : '');
}
$('#new-cmd').addEventListener('change', () => pickProject($('#new-dir').value));

// Filtra por todas las palabras escritas (sin importar tildes ni mayúsculas) en el nombre o la carpeta.
// Sin texto muestra primero los usados hace poco.
const rank = (p, q) => { const n = fold(p.name); return n === q ? 2 : n.startsWith(q.split(/\s+/)[0]) ? 1 : 0; };

// Explorador: null = lista de proyectos; si no, { path, parent, dirs } de la carpeta abierta.
let browse = null;
let mode = 'repos'; // 'favs' | 'repos' | 'dirs'
async function openDir(dir) {
  try { browse = await api(`/api/dirs?path=${encodeURIComponent(dir)}`); } catch (err) { $('#new-dir-label').textContent = err.message; return; }
  $('#new-search').value = '';
  setMode('dirs');
  pickProject(browse.path); // la carpeta abierta queda elegida
}
const chooseDir = (dir) => (browse ? openDir(dir) : pickProject(dir));
function setMode(m) {
  mode = m;
  for (const b of $('#pick-mode').children) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  $('#new-search').placeholder = { dirs: 'Filtrar carpetas…', favs: 'Filtrar favoritos o escribir una ruta…' }[mode] || 'Buscar repo o escribir una ruta…';
}
$('#pick-mode').addEventListener('click', (e) => {
  const m = e.target.closest('button')?.dataset.mode;
  if (!m || m === mode) return;
  if (m === 'dirs') return openDir($('#new-dir').value || '~');
  browse = null; $('#new-search').value = ''; setMode(m); renderProjects();
});

function renderBrowse(q) {
  const join = (n) => (browse.path === '/' ? '/' : `${browse.path}/`) + n;
  const list = browse.dirs.filter((n) => fold(n).includes(q));
  $('#project-list').innerHTML = (browse.parent ? `<li role="option" tabindex="0" class="up" data-dir="${esc(browse.parent)}">
      <span class="pname">${icon('folder')}<span>..</span></span><span class="pfolder">subir</span></li>` : '')
    + list.map((n) => `<li role="option" tabindex="0" data-dir="${esc(join(n))}">
      <span class="pname">${icon('folder')}<span>${esc(n)}</span></span></li>`).join('')
    + (!list.length ? `<li class="more">${q ? 'Sin coincidencias' : 'Sin subcarpetas'}</li>` : '');
}

function renderProjects() {
  const q = fold($('#new-search').value.trim());
  if (browse) return renderBrowse(q);
  if (mode === 'favs') return renderFavs(q);
  const recent = recentDirs();
  let list;
  if (!q) {
    list = [...recent.map((d) => projects.find((p) => p.dir === d)).filter(Boolean),
      ...projects.filter((p) => !recent.includes(p.dir))];
  } else {
    const terms = q.split(/\s+/);
    list = projects.filter((p) => { const hay = fold(`${p.name} ${folderOf(p.dir)}`); return terms.every((t) => hay.includes(t)); })
      // Primero el nombre exacto, luego los que empiezan con lo escrito, luego el resto.
      .sort((a, b) => rank(b, q) - rank(a, q) || a.name.localeCompare(b.name));
  }
  const shown = list.slice(0, 60);
  const sel = $('#new-dir').value;
  $('#project-list').innerHTML = shown.map((p) => `
    <li role="option" tabindex="0" data-dir="${esc(p.dir)}" aria-selected="${p.dir === sel}">
      <span class="pname">${icon('folder')}<span>${esc(p.name)}</span></span><span class="pfolder">${esc(folderOf(p.dir))}${recent.includes(p.dir) && !q ? ' · reciente' : ''}</span>
    </li>`).join('')
    + (list.length > shown.length ? `<li class="more">${list.length - shown.length} más; sigue escribiendo para filtrar</li>` : '')
    + (!list.length ? `<li class="more">${/^[~/]/.test(q) ? 'Ruta escrita a mano: se usará tal cual' : 'Sin coincidencias'}</li>` : '');
}

$('#new-search').addEventListener('input', () => {
  const v = $('#new-search').value.trim();
  // Una ruta escrita a mano (/… o ~/…) también vale.
  if (/^[~/]/.test(v)) pickProject(v); else renderProjects();
});
$('#project-list').addEventListener('click', (e) => {
  const un = e.target.closest('[data-unfav]');
  if (un) { e.stopPropagation(); return toggleFav(un.dataset.unfav); }
  const li = e.target.closest('li[data-dir]');
  if (li) chooseDir(li.dataset.dir);
});
$('#project-list').addEventListener('keydown', (e) => {
  const li = e.target.closest('li[data-dir]');
  if (e.target.closest('[data-unfav]')) return;
  if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); chooseDir(li.dataset.dir); }
});
$('#new-search').addEventListener('keydown', (e) => {
  // Enter en el buscador elige el primer resultado en vez de enviar el formulario.
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const first = $('#project-list li[data-dir]:not(.up)');
  if (first) chooseDir(first.dataset.dir);
});

$('#btn-new').addEventListener('click', async () => {
  browse = null;
  setMode(favs.length ? 'favs' : 'repos');
  $('#new-search').value = '';
  $('#new-name').value = '';
  $('#cmd-seg').innerHTML = '';
  pickProject('');
  $('#new').showModal();
  try {
    const [list, cmds, fl, h] = await Promise.all([api('/api/projects'), api('/api/commands'), api('/api/favorites'), home ? null : api('/api/dirs?path=~')]);
    projects = list;
    favs = fl;
    if (h) home = h.path;
    setMode(favs.length ? 'favs' : 'repos');
    renderProjects();
    // «Solo terminal» abre un shell sin Claude.
    $('#new-cmd').innerHTML = cmds.map((c) => `<option>${esc(c)}</option>`).join('') + `<option value="${TERMINAL}">Solo terminal (sin Claude)</option>`;
    $('#cmd-seg').innerHTML = cmds.map((c) => `<button type="button" data-v="${esc(c)}">${esc(c)}</button>`).join('')
      + `<button type="button" data-v="${TERMINAL}" title="Solo terminal (sin Claude)">shell</button>`;
    $('#new-cmd').value = store.get('cmd', cmds[0]);
    if (!$('#new-cmd').value) $('#new-cmd').value = cmds[0];
    pickProject('');
  } catch {}
});
for (const id of ['#btn-rail-new']) $(id).addEventListener('click', () => $('#btn-new').click());
$('#btn-rail-snippets').addEventListener('click', () => $('#btn-snippets').click());
$('#btn-cancel-new').addEventListener('click', () => $('#new').close());
$('#new-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cmd = $('#new-cmd').value;
  const picked = $('#new-dir').value;
  // «Solo terminal» sin proyecto abre en la carpeta personal.
  const dir = picked || (cmd === TERMINAL ? '~' : '');
  if (!dir) { $('#new-search').focus(); $('#new-dir-label').textContent = 'Elige un proyecto de la lista'; return; }
  try {
    store.set('cmd', cmd);
    const opts = cmd === TERMINAL ? { terminal: true } : { cmd };
    await api('/api/sessions', { method: 'POST', body: JSON.stringify({ dir, name: $('#new-name').value || undefined, ...opts }) });
    if (picked) store.set('recentDirs', JSON.stringify([dir, ...recentDirs().filter((d) => d !== dir)].slice(0, 5)));
    $('#new').close();
    setTimeout(refresh, 800); // da tiempo a que arranque claude
  } catch (err) { showError(err.message); }
});

// ---------------- notificaciones ----------------
const b64ToBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

// Suscripción de este dispositivo (null si no hay soporte o no se activó).
const pushSub = async () => {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  try { return await (await navigator.serviceWorker.ready).pushManager.getSubscription(); } catch { return null; }
};
// Refleja el estado real: interruptores de Ajustes y «avisos on/off» al pie de la lista.
async function syncPush() {
  const sub = await pushSub();
  // Sin respuesta del servidor (o un servidor viejo sin /api/push/prefs) manda la suscripción del navegador.
  let prefs = { subscribed: Boolean(sub), stop: false };
  if (sub) try { prefs = await api('/api/push/prefs', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint }) }); } catch { /* sin servidor */ }
  // El navegador está suscrito pero el servidor no la tiene (se borró data/): se vuelve a registrar.
  if (sub && !prefs.subscribed) {
    try { await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub) }); prefs = { subscribed: true, stop: false }; } catch { /* sigue apagado */ }
  }
  $('#btn-push').checked = prefs.subscribed;
  $('#set-stop').checked = prefs.stop;
  $('#set-stop').disabled = !prefs.subscribed;
  $('#push-state').textContent = `avisos ${prefs.subscribed ? 'on' : 'off'}`;
  $('#push-note').textContent = 'PushManager' in window ? '' : 'Este navegador no soporta push (¿estás en HTTPS?)';
}
$('#btn-push').addEventListener('change', async (e) => {
  const want = e.target.checked;
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('Este navegador no soporta push (¿estás en HTTPS?)');
    const reg = await navigator.serviceWorker.ready;
    if (want) {
      if (await Notification.requestPermission() !== 'granted') throw new Error('Permiso de notificaciones denegado');
      const { key } = await api('/api/push/key');
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) });
      await api('/api/push/subscribe', { method: 'POST', body: JSON.stringify(sub) });
      await api('/api/push/test', { method: 'POST', body: '{}' });
    } else {
      // Al darse de baja el servidor la descarta en el siguiente envío (410).
      await (await reg.pushManager.getSubscription())?.unsubscribe();
    }
  } catch (err) { showError(err.message); }
  syncPush();
});
$('#set-stop').addEventListener('change', async (e) => {
  const sub = await pushSub();
  if (!sub) return syncPush();
  try { await api('/api/push/prefs', { method: 'POST', body: JSON.stringify({ endpoint: sub.endpoint, stop: e.target.checked }) }); } catch (err) { showError(err.message); }
  syncPush();
});

// ---------------- ajustes ----------------
function openSettings() {
  $('#set-darkterm').checked = store.get('darkTerm', '1') === '1';
  $('#set-keys').checked = store.get('showKeys', '1') === '1';
  $('#set-vibrate').checked = store.get('vibrateKeys', '1') === '1';
  setFont(0);
  syncPush();
  api('/api/config').then((cfg) => {
    $('#set-config').innerHTML = Object.entries(cfg).map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
  }).catch((err) => { $('#set-config').innerHTML = `<div class="kv"><span>error</span><b>${esc(err.message)}</b></div>`; });
  $('#settings').showModal();
}
for (const id of ['#btn-settings', '#btn-settings-m']) $(id).addEventListener('click', openSettings);
$('#btn-close-settings').addEventListener('click', () => $('#settings').close());
$('#theme-seg').addEventListener('click', (e) => { const t = e.target.closest('button')?.dataset.theme; if (t) { store.set('theme', t); applyTheme(); } });
$('#office-theme-seg').addEventListener('click', (e) => { const t = e.target.closest('button')?.dataset.otheme; if (t) { store.set('officeTheme', t); applyTheme(); } });
$('#settings').addEventListener('click', (e) => { const b = e.target.closest('[data-font]'); if (b) setFont(Number(b.dataset.font)); });
$('#set-darkterm').addEventListener('change', (e) => { store.set('darkTerm', e.target.checked ? '1' : '0'); applyTheme(); });
const applyKeys = () => $('#term-view').classList.toggle('no-keys', store.get('showKeys', '1') !== '1');
$('#set-keys').addEventListener('change', (e) => { store.set('showKeys', e.target.checked ? '1' : '0'); applyKeys(); for (const t of tiles) t.resize(); });
$('#set-vibrate').addEventListener('change', (e) => store.set('vibrateKeys', e.target.checked ? '1' : '0'));

// ---------------- arranque ----------------
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
  // Toque en un aviso push con la app ya abierta: el service worker pide abrir esa sesión.
  navigator.serviceWorker.addEventListener('message', (e) => {
    const { type, pane, id } = e.data || {};
    if (type !== 'open-pane' || !/^%\d+$/.test(pane || '')) return;
    e.source?.postMessage({ type: 'opened-pane', id });
    refresh().then(() => openFromOutside(pane));
  });
}

applyTheme();
applyKeys();
setFont(0);
setView(sessionView, false);
syncPush();
$('#host-name').textContent = $('#sb-host').textContent = location.hostname;
api('/api/version').then(({ version, commit }) => {
  $('#app-version').innerHTML = `<span>claude-remote v${esc(version)}</span><span>${esc(commit || '')}</span>`;
  $('#sb-ver').textContent = `v${version}`;
}).catch(() => {});

// La lista se refresca siempre: en escritorio es la barra lateral y en el celular alimenta la hoja de sesiones.
// No se refresca mientras se arrastra: rehacer la lista borraría la tarjeta que se está arrastrando.
setInterval(() => { if (!document.hidden && !dragPane) refresh(); }, 3000);
layout();

const initial = new URLSearchParams(location.search).get('pane');
if (initial && /^%\d+$/.test(initial)) {
  refresh().then(() => openFromOutside(initial));
} else showList();

// Vista «Oficina» (public/office.js): plano en vivo de todas las sesiones.
for (const id of ['#btn-office', '#btn-office-m']) $(id).addEventListener('click', () => window.office?.open());
