// Vista «Oficina»: un plano isométrico en vivo de todas las sesiones de Claude de la laptop. Cada sesión es una
// oficina, cada subagente un escritorio, y tú tienes la tuya («Tú»): a ella van los mensajeros de las sesiones
// que te preguntan algo, te piden permiso o esperan tu turno. Lee /api/office/watch (SSE) mientras está abierta.
// Solo metadatos: nunca el texto de la conversación. Demo animada: docs/office-demo/.
(function () {
  // Todo se busca dentro de #office-inner: al desacoplar, ese bloque se muda a otra ventana (Picture-in-Picture).
  const dlg = document.querySelector('#office');
  const inner = dlg.querySelector('#office-inner');
  const $o = (s) => (s === '#office' ? dlg : inner.querySelector(s));
  const STANDALONE = new URLSearchParams(location.search).has('oficina');   // ventana aparte (otro monitor)
  // La ventana flotante (PiP) es solo oficina: todo su documento toma el tema de la oficina.
  function syncPipTheme(w) {
    const r = document.documentElement, t = r.dataset.office || r.dataset.theme || 'dark';
    w.document.documentElement.dataset.theme = t;
    w.document.documentElement.dataset.office = t;
  }
  const ME = 'Tú';                     // el nombre en tu oficina
  let offT = null, online = true, lastAt = 0, backAt = -1e9, flashAt = -1e9;
  // Tú tecleando: quieto salvo al pasar el cursor o unos segundos después de algo que te toca (abrir la oficina,
  // te llega alguien, respondes, vuelve la conexión). meAt: desde cuándo; lastPend: para notar uno nuevo.
  const TYPE_MS = 6000;
  let meAt = -1e9, meT = null, lastPend = 0;
  const poke = () => { meAt = performance.now(); };   // conexión con la laptop; reconexión y «✓ respondida»
  let pip = null;                       // ventana flotante (Document Picture-in-Picture), si está desacoplada así
  const isOpen = () => dlg.open || Boolean(pip);
  const win = () => pip || window;
  const escO = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ST_WORD = { work: 'trabaja', wait: 'te espera', agent: 'agente', free: 'libre', ended: 'cerró' };
  const VERB = { think: 'piensa', search: 'busca', read: 'lee', run: 'ejecuta', web: 'web', edit: 'edita', perm: 'pide permiso', ask: 'pregunta', bell: 'te espera', hold: 'espera', idle: 'descansa', done: 'terminó', mail: 'escribe' };
  const KIND = { question: { act: 'ask', word: 'pregunta' }, permission: { act: 'perm', word: 'permiso' }, input: { act: 'bell', word: 'te espera' } };
  const kIcon = (kind) => ({ question: 'ask', permission: 'lock', input: 'bell' }[kind] || 'bell');
  const TYPE_C = { principal: 'var(--accent)', Explore: 'var(--t-explore)', Plan: 'var(--t-plan)', general: 'var(--t-general)', 'web-fetch': 'var(--t-web)' };
  const SHORT = { 'general-purpose': 'general' };
  const STATE = { working: 'work', waiting: 'wait', agents: 'agent', idle: 'free', ended: 'ended' };
  const ST_ICON = { work: 'work', wait: 'bell', agent: 'wait', free: 'zz', ended: 'off' };
  const ACT_ICON = { search: 'search', read: 'book', edit: 'edit', run: 'term', web: 'web', think: 'think', perm: 'lock', ask: 'ask', bell: 'bell', done: 'done', hold: 'wait', idle: 'zz', mail: 'mail' };

  // Herramienta → verbo. Lo que no se reconoce cuenta como «ejecuta».
  function act(tool) {
    if (!tool) return null;
    if (tool === 'thinking') return 'think';
    if (/^(Read|NotebookRead|ReadMcpResource|read_file)/.test(tool) || /__(read|get|query|fetch_and_index|search_files)/i.test(tool) && !/browser|chrome/i.test(tool)) return 'read';
    if (/^(Grep|Glob|ToolSearch|LS)$/.test(tool) || /search|explore|find/i.test(tool) && !/^Web/.test(tool)) return 'search';
    if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)) return 'edit';
    if (/^Web|chrome|browser|fetch/i.test(tool)) return 'web';
    if (/^(Agent|Task|Workflow)$/.test(tool)) return 'hold';
    if (tool === 'AskUserQuestion') return 'ask';
    if (tool === 'SendMessage') return 'mail';
    return 'run';
  }

  // ---- iconos: un sprite de <symbol> (24×24) que usan el plano, el mostrador y la lista ----
  const SYM = {
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    book: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    term: '<path d="M4 7l5 5-5 5"/><path d="M12 18h8"/>',
    web: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c3.5 3.5 3.5 13.5 0 17"/><path d="M12 3.5c-3.5 3.5-3.5 13.5 0 17"/>',
    think: '<circle cx="6" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="2" fill="currentColor" stroke="none"/>',
    ask: '<path d="M8.5 9a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3v.5"/><path d="M12 19h.01"/>',
    done: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    wait: '<path d="M7 3h10"/><path d="M7 21h10"/><path d="M8 3v3l4 6-4 6v3"/><path d="M16 3v3l-4 6 4 6v3"/>',
    mail: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    reply: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
    zz: '<path d="M4 9h6l-6 7h6"/><path d="M14 5h5l-5 6h5"/>',
    work: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
    wifioff: '<path d="M2 8.5a15 15 0 0 1 20 0"/><path d="M5.5 12a10 10 0 0 1 13 0"/><path d="M9 15.5a5 5 0 0 1 6 0"/><circle cx="12" cy="19" r="1"/><path d="M3 3l18 18"/>',
    off: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.5-6 8-6s7 2 8 6"/>',
    chevr: '<path d="M9 6l6 6-6 6"/>',
    open: '<path d="M7 17L17 7"/><path d="M9 7h8v8"/>',
  };
  function sprite() {
    if (inner.querySelector('#office-sprite')) return;
    const defs = Object.entries(SYM).map(([k, v]) => `<symbol id="oi-${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${v}</symbol>`).join('');
    inner.insertAdjacentHTML('afterbegin', `<svg id="office-sprite" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${defs}</defs></svg>`);
  }
  const use = (id, x, y, s, color = 'currentColor') => `<use href="#oi-${id}" x="${(x - s / 2).toFixed(1)}" y="${(y - s / 2).toFixed(1)}" width="${s}" height="${s}" style="color:${color}"/>`;
  const ico = (id, cls = '') => `<svg class="oi ${cls}" viewBox="0 0 24 24" aria-hidden="true"><use href="#oi-${id}"/></svg>`;

  // ---- datos de la API → modelo de dibujo ----
  function model(snap) {
    const sessions = snap.sessions.map((s) => {
      const st = STATE[s.state] || 'free';
      const wait = st === 'wait' ? (s.wait || { kind: 'input', since: snap.at }) : null;
      const mainAct = wait ? KIND[wait.kind]?.act || 'bell' : st === 'agent' ? 'hold' : st === 'free' ? 'idle' : st === 'ended' ? null : act(s.tool) || 'think';
      const subs = s.subagents.map((a) => ({
        id: a.id, parent: a.parent, k: SHORT[a.type] || a.type,
        st: a.running ? 'work' : 'done', act: a.running ? act(a.tool) || 'think' : 'done',
      }));
      const known = new Set(subs.map((a) => a.id));
      for (const a of subs) if (a.parent && !known.has(a.parent)) a.parent = null;
      // Cada hijo justo después de su padre.
      const ordered = [];
      const put = (list, parent) => { for (const a of list.filter((x) => (x.parent || null) === parent)) { ordered.push(a); put(list, a.id); } };
      put(subs, null);
      if (st === 'free') { if (!freeSince.has(s.id)) freeSince.set(s.id, performance.now()); } else freeSince.delete(s.id);
      const agents = st === 'ended' ? [] : [{ id: 'main', k: 'principal', main: true, st, act: mainAct, since: freeSince.get(s.id) }, ...ordered];
      return { id: s.id, name: s.name, wing: s.wing, cwd: s.cwd, startedAt: s.startedAt, st, wait, pane: s.pane || null, agents, desks: desks(agents), endedAt: s.endedAt, running: ordered.filter((a) => a.st === 'work').length };
    });
    const wings = snap.wings.map((w) => w.id).filter((w) => sessions.some((s) => s.wing === w));
    return { sessions, wings };
  }

  // Escritorios: cada agente en su mesa. Solo si no caben (más de CAP), los subagentes del mismo tipo que hacen
  // lo mismo comparten mesa («Explore ×3 · busca»). El principal, los anidados y los que tienen hijos van solos.
  function desks(agents) {
    if (agents.length <= CAP) return agents.map((a) => ({ ...a, n: 1 }));
    const parents = new Set(agents.map((a) => a.parent).filter(Boolean));
    const out = [], groups = new Map();
    for (const a of agents) {
      if (a.main || a.parent || parents.has(a.id)) { out.push({ ...a, n: 1 }); continue; }
      const key = `${a.k}|${a.act}|${a.st}`;
      const g = groups.get(key);
      if (g) { g.n++; continue; }
      const d = { ...a, n: 1 };
      groups.set(key, d); out.push(d);
    }
    return out;
  }

  // ---- geometría isométrica ----
  // Una baldosa mide U×V en pantalla; u crece hacia abajo-derecha, v hacia abajo-izquierda.
  const freeSince = new Map();   // sesión → cuándo la vimos quedar libre (para las «z»)
  const U0 = 19.05, V0 = 11, WALL0 = 35, CAP = 12;
  function geo(s, k) {
    const U = U0 * k, V = V0 * k, STEP = k < 1 ? 3.2 : 4.1;   // con etiquetas hace falta más aire
    if (s.st === 'ended') return { U, V, w: 5, d: 2, H: 0, flat: true, cells: [] };
    const n = Math.min(CAP, s.desks.length);
    const cols = n <= 1 ? 1 : n <= 4 ? 2 : n <= 9 ? 3 : 4, rows = Math.ceil(n / cols);
    const cells = Array.from({ length: n }, (_, i) => ({ u: 1.9 + (i % cols) * STEP, v: 1.5 + Math.floor(i / cols) * STEP }));
    // Libre: muros más bajos (1,0 en vez de 1,6) para que ocupe algo menos que una activa.
    return { U, V, w: Math.max(4.4, cols * STEP + 0.6), d: Math.max(4, rows * STEP + 0.9), H: WALL0 * k * (s.st === 'free' ? 0.62 : 1), cells };
  }
  const pt = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;

  // ---- piezas ----
  // Mesa con su persona detrás (o vacía si ya terminó), burbuja con el verbo y, en escritorio, la etiqueta.
  function desk(a, x, y, k, labels) {
    const col = TYPE_C[a.k] || 'var(--t-general)';
    const done = a.st === 'done', warn = ['perm', 'ask', 'bell'].includes(a.act);
    const sc = a.parent ? 0.86 : 1;
    let g = `<g class="dk${done ? ' done' : ''}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(k * sc).toFixed(3)})">`;
    const rest = a.act === 'idle';
    if (rest) g += `<ellipse cx="7" cy="-3.6" rx="7.3" ry="5.3" class="pb" style="fill:${col}"/>`;
    else if (!done) {
      for (let i = Math.min(3, a.n) - 1; i >= 0; i--) {
        const ox = 9.5 - i * 8.5, oy = -16.5 + i * 4.8;
        g += `<ellipse cx="${ox}" cy="${oy + 11.4}" rx="7.3" ry="5.3" class="pb" style="fill:${col}"/><circle cx="${ox}" cy="${oy}" r="5.5" class="ph${['run', 'edit', 'think'].includes(a.act) ? ' typing' : ''}" style="fill:${col}"/>`;
      }
    }
    g += `<polygon class="dside" points="-16.2,-2.7 4.7,9.3 4.7,20.3 -16.2,8.3"/><polygon class="dside2" points="16.2,2.8 4.7,9.3 4.7,20.3 16.2,13.8"/>`;
    g += `<polygon class="dtop" points="-4.8,-9.3 16.2,2.8 4.7,9.3 -16.2,-2.7"/>`;
    g += `<line class="dscr" x1="-3.9" y1="-4.8" x2="8.3" y2="2.2" style="stroke:var(--${done || rest ? 'ended' : a.main && a.st !== 'work' ? a.st : 'work'})"/>`;
    // Descansa: brazos cruzados sobre la mesa y la cabeza recostada en ellos.
    if (rest) g += `<ellipse cx="8.6" cy="-1.2" rx="7.6" ry="2.6" transform="rotate(30 8.6 -1.2)" class="pb" style="fill:${col}"/><circle cx="9.4" cy="-5.6" r="5.2" class="ph" style="fill:${col}"/>`;
    g += `</g>`;
    if (rest) return g + zzz(x + 17 * k, y - 14 * k, Math.max(k, 0.8), a.since) + (labels ? deskLabel(a, x, y, k, false, false) : '');
    // Burbuja (fuera de la escala de la mesa para que el icono no se haga diminuto en el celular).
    const bk = Math.max(k, 0.8), bx = x + 21.6 * k, by = y - 28.6 * k;
    if (warn) {
      g += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${(15 * bk).toFixed(1)}" class="bub-pulse"/>`;
      g += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${(11 * bk).toFixed(1)}" class="bub warn"/>${use(ACT_ICON[a.act], bx, by, 14 * bk, 'var(--wait-ink)')}`;
    } else {
      g += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${(8.8 * bk).toFixed(1)}" class="bub${done ? ' ok' : ''}"/>${use(ACT_ICON[a.act] || 'think', bx, by, 11.2 * bk, done ? 'var(--accent)' : 'var(--text)')}`;
    }
    if (a.n > 1) g += `<g class="cnt" transform="translate(${(bx + 10 * bk).toFixed(1)} ${(by - 8 * bk).toFixed(1)})"><rect x="-10" y="-7" width="20" height="13" rx="6.5"/><text y="3" text-anchor="middle">×${a.n}</text></g>`;
    if (labels) g += deskLabel(a, x, y, k, warn, done);
    return g;
  }
  // Las «z» que suben de quien descansa: tres ciclos al quedar libre y luego quietas (vuelven a subir al pasar el
  // cursor). El plano se redibuja entero, así que el retraso negativo continúa el ciclo donde iba.
  function zzz(x, y, k, since) {
    const el = (performance.now() - (since ?? performance.now())) / 1000;
    const still = REDUCED.matches || el > 9;
    let g = `<g class="zz${still ? ' still' : ''}" style="--zd:${(-Math.min(el, 9)).toFixed(2)}s">`;
    [0, 1, 2].forEach((i) => { g += `<text x="${(x + i * 5.5 * k).toFixed(1)}" y="${(y - i * 6 * k).toFixed(1)}" style="font-size:${((9 + i * 2.5) * k).toFixed(1)}px;--i:${i}">z</text>`; });
    return g + '</g>';
  }
  function deskLabel(a, x, y, k, warn, done) {
    let g = '';
    {
      const t1 = (a.parent ? '↳ ' : '') + a.k + (a.n > 1 ? ` ×${a.n}` : ''), t2 = VERB[a.act] || '';
      const w = Math.max(t1.length * 6.5, t2.length * 6.1) + 14, lx = x - 5.8 * k, ly = y + 18 * k;
      g += `<g class="lab${done ? ' dim' : ''}"><rect x="${(lx - w / 2).toFixed(1)}" y="${ly.toFixed(1)}" width="${w.toFixed(1)}" height="28" rx="5"/>`
        + `<text class="l1" x="${lx.toFixed(1)}" y="${(ly + 12).toFixed(1)}" text-anchor="middle"><title>${escO(a.k)}</title>${escO(t1)}</text>`
        + `<text class="l2${warn ? ' warn' : done ? ' ok' : ''}" x="${lx.toFixed(1)}" y="${(ly + 23.5).toFixed(1)}" text-anchor="middle">${escO(t2)}</text></g>`;
    }
    return g;
  }

  function ago(t, short) {
    const s = Math.max(0, Math.round((Date.now() - t) / 1000));
    const v = s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`;
    return short ? v : `cerró hace ${v}`;
  }

  // Placa: icono de estado, nombre y (en escritorio) el estado en texto.
  function plate(s, phone) {
    const stw = s.st === 'wait' ? KIND[s.wait?.kind]?.word || 'te espera' : s.st === 'ended' ? ago(s.endedAt) : ST_WORD[s.st];
    const maxCh = phone ? 16 : 30;
    const nm = s.name.length > maxCh ? s.name.slice(0, maxCh - 1) + '…' : s.name;
    const chip = !phone || s.st === 'wait';
    const nmW = nm.length * 7.4, chW = chip ? stw.length * 6.4 + 14 : 0;
    return { stw, nm, chip, nmW, chW, w: 34 + nmW + (chip ? chW + 8 : 0) };
  }
  function placard(s, cx, y, R) {
    const icon = s.st === 'wait' ? kIcon(s.wait?.kind) : ST_ICON[s.st];
    const { stw, nm, chip, nmW, chW, w } = plate(s, R.phone);
    const x = Math.max(R.minX ?? 4, Math.min(cx - w / 2, (R.maxX ?? 1e9) - w));
    let g = `<g class="plc"><rect x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="26" rx="6"/>`;
    g += use(icon, x + 14, y + 13, 13, `var(--${s.st === 'ended' ? 'ended' : s.st})`);
    g += `<text class="pn" x="${(x + 26).toFixed(1)}" y="${y + 17}"><title>${escO(s.name)}</title>${escO(nm)}</text>`;
    if (chip) g += `<rect class="chip" x="${(x + 34 + nmW).toFixed(1)}" y="${y + 5}" width="${chW.toFixed(1)}" height="16" rx="4"/><text class="chip-t" x="${(x + 34 + nmW + chW / 2).toFixed(1)}" y="${y + 16.5}" text-anchor="middle">${escO(stw)}</text>`;
    return g + '</g>';
  }

  // Una oficina: piso, dos muros al fondo con el filo del color del estado, y sus escritorios.
  function room(s, R) {
    const { ox, oy, U, V, w, d, H } = R;
    const P = (u, v, z = 0) => [ox + (u - v) * U, oy + (u + v) * V - z];
    const poly = (pts, cls, style = '') => `<polygon class="${cls}" points="${pts.map((p) => pt(...p)).join(' ')}"${style ? ` style="${style}"` : ''}/>`;
    const line = (pts, cls) => `<polyline class="${cls}" points="${pts.map((p) => pt(...p)).join(' ')}"/>`;
    const nSub = s.agents.filter((a) => !a.main).length;
    const label = `${s.name}, ${s.st === 'wait' ? KIND[s.wait?.kind]?.word || 'te espera' : ST_WORD[s.st]}${nSub ? `, ${nSub} subagentes` : ''}`;
    let g = `<g class="room st-${s.st}" data-id="${escO(s.id)}" tabindex="0" role="button" aria-label="${escO(label)}">`;
    const A = P(0, 0), B = P(w, 0), C = P(w, d), D = P(0, d);
    g += poly([A, B, C, D].map(([x, y]) => [x, y + 6 * R.k]), 'shadow');
    g += poly([A, B, C, D], 'fl');
    if (!R.flat) {
      for (let u = 1; u < w; u++) g += line([P(u, 0), P(u, d)], 'gl');
      for (let v = 1; v < d; v++) g += line([P(0, v), P(w, v)], 'gl');
      g += poly([A, B, P(w, 0, H), P(0, 0, H)], 'wl');
      g += poly([A, D, P(0, d, H), P(0, 0, H)], 'ws');
      for (let u = 0.7; u + 1.1 < w; u += 2.2) g += poly([P(u, 0, H * 0.13), P(u + 1.1, 0, H * 0.13), P(u + 1.1, 0, H * 0.58), P(u, 0, H * 0.58)], 'win');
      g += line([D, P(0, d, H), P(0, 0, H), P(w, 0, H), B].slice(1, 4), 'edge');
    }
    g += line([D, C, B], 'front');
    if (R.flat) g += s.st === 'ended' ? use('off', ...P(w / 2, d / 2), 16 * R.k + 4, 'var(--ended)') : use('zz', ...P(w / 2, d / 2), 18 * R.k + 2, 'var(--free)');
    // Escritorios de atrás hacia adelante.
    const shown = R.flat ? [] : s.desks.length > CAP ? s.desks.slice(0, CAP - 1) : s.desks;
    const order = shown.map((a, i) => ({ a, c: R.cells[i] })).sort((p, q) => (p.c.u + p.c.v) - (q.c.u + q.c.v));
    for (const { a, c } of order) g += desk(a, ...P(c.u, c.v), R.k, R.labels);
    if (!R.flat && s.desks.length > CAP) {
      const c = R.cells[CAP - 1], [x, y] = P(c.u, c.v), more = s.desks.slice(CAP - 1).reduce((t, a) => t + a.n, 0);
      g += `<g class="bench"><rect x="${(x - 26).toFixed(1)}" y="${(y - 12).toFixed(1)}" width="52" height="24" rx="6"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">+${more} más</text></g>`;
    }
    g += placard(s, A[0], R.py, R);
    return g + '</g>';
  }

  // Lugares de la fila en tu oficina: en el piso entre el mostrador y la pared del frente (a media distancia,
  // para que no se salgan de la línea de la oficina). Ahí se paran los mensajeros que te esperan; el 0 es el más
  // lejano a la puerta, así los que llegan después no pasan por encima de los primeros.
  const QUEUE = 3;
  function youSpot(R, i) {
    const v0 = R.d * 0.45, u = 2.2 + i * 1.6, v = (v0 + 0.6 + R.d) / 2;
    return [R.ox + (u - v) * R.U, R.oy + (u + v) * R.V];
  }

  // Tu oficina: muros teal, un mostrador y tú detrás.
  // Tu oficina: siempre encendida y contigo dentro; con pendientes, la fila en tu puerta; sin conexión con la
  // laptop, a oscuras y en gris (no sabemos si ya respondiste).
  function youRoom(R, n) {
    const { ox, oy, U, V, w, d, H } = R;
    const off = !online, phone = R.k < 1, pulse = performance.now() - backAt < 4000;
    const P = (u, v, z = 0) => [ox + (u - v) * U, oy + (u + v) * V - z];
    const poly = (pts, cls) => `<polygon class="${cls}" points="${pts.map((p) => pt(...p)).join(' ')}"/>`;
    const A = P(0, 0), B = P(w, 0), C = P(w, d), D = P(0, d);
    const el = performance.now() - meAt, typing = !off && el < TYPE_MS;
    if (typing && !meT) meT = setTimeout(() => { meT = null; if (isOpen()) draw(); }, TYPE_MS - el + 50);
    // --td: retraso negativo para que, al redibujar, la animación siga donde iba en vez de empezar de nuevo.
    let g = `<g class="room you${n ? ' busy' : ''}${off ? ' off' : ' lit'}${typing ? ' typing' : ''}" data-id="tu" style="--td:${(-(Math.max(0, el) % 3600) / 1000).toFixed(2)}s">`;
    g += poly([A, B, C, D].map(([x, y]) => [x, y + 6]), 'shadow') + poly([A, B, C, D], 'fl');
    for (let u = 1; u < w; u++) g += `<polyline class="gl" points="${pt(...P(u, 0))} ${pt(...P(u, d))}"/>`;
    for (let v = 1; v < d; v++) g += `<polyline class="gl" points="${pt(...P(0, v))} ${pt(...P(w, v))}"/>`;
    g += poly([A, B, P(w, 0, H), P(0, 0, H)], 'wl') + poly([A, D, P(0, d, H), P(0, 0, H)], 'ws');
    g += `<polyline class="edge" points="${pt(...P(0, d, H))} ${pt(...P(0, 0, H))} ${pt(...P(w, 0, H))}"/><polyline class="front" points="${pt(...D)} ${pt(...C)} ${pt(...B)}"/>`;
    // Mostrador a lo largo de u, a media sala; tú detrás.
    const k = R.k || 1, v0 = d * 0.45, u0 = 1.2, u1 = w - 1.2, ch = 12 * k;
    // Tú detrás del mostrador, corrido en u para que en pantalla quedes entre los dos monitores (no tapado).
    const [hx, hy] = P((u0 + u1) / 2 - 1.05, v0 - 0.9);
    if (!off) { const [cx, cy] = P(w / 2, d / 2); g += `<ellipse class="halo" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(w * U * 0.55).toFixed(1)}" ry="${(d * V * 0.9).toFixed(1)}"/>`; }
    g += `<ellipse class="me-b" cx="${hx.toFixed(1)}" cy="${(hy + 2 * k).toFixed(1)}" rx="${8 * k}" ry="${5.6 * k}"/><circle class="me" cx="${hx.toFixed(1)}" cy="${(hy - 10 * k).toFixed(1)}" r="${6.2 * k}"/>`;
    g += poly([P(u0, v0 + 0.6), P(u1, v0 + 0.6), P(u1, v0 + 0.6, ch), P(u0, v0 + 0.6, ch)], 'cnt-f');
    g += poly([P(u0, v0, ch), P(u1, v0, ch), P(u1, v0 + 0.6, ch), P(u0, v0 + 0.6, ch)], 'cnt-t');
    // Tus manos sobre el mostrador: teclean siempre (salvo sin conexión).
    if (!off) {
      const um = (u0 + u1) / 2;
      [-0.15, 0.15].forEach((du, i) => { const [x, y] = P(um + du, v0 + 0.15, ch + 1.5 * k); g += `<ellipse class="me-h" style="--i:${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(2.6 * k).toFixed(1)}" ry="${(1.8 * k).toFixed(1)}"/>`; });
    }
    // Dos monitores sobre el mostrador (negros sin conexión), con líneas de código que van apareciendo.
    // Juntos y centrados frente a ti, con un hueco donde se ven tus manos.
    const mid = (u0 + u1) / 2;
    for (const [j, um] of [mid - 1.3, mid + 0.3].entries()) {
      g += poly([P(um, v0 + 0.2, ch + 2 * k), P(um + 1, v0 + 0.2, ch + 2 * k), P(um + 1, v0 + 0.2, ch + 11 * k), P(um, v0 + 0.2, ch + 11 * k)], 'mon');
      if (off) continue;
      [[0.12, 0.55, 8.6], [0.24, 0.62, 6.6], [0.24, 0.4, 4.6]].forEach(([a, len, z], i) => {
        const [x1, y1] = P(um + a, v0 + 0.2, ch + z * k), [x2, y2] = P(um + a + len, v0 + 0.2, ch + z * k);
        g += `<line class="code" style="--i:${i + j * 3}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
      });
    }
    if (off) g += use('wifioff', hx, hy - 26 * k, 16 * Math.max(k, 0.8), 'var(--muted)');
    // Lugares de la fila (youSpot).
    for (let i = 0; i < QUEUE; i++) { const [x, y] = youSpot(R, i); g += `<ellipse class="spot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${9 * k}" ry="${5 * k}"/>`; }
    // Placa: nombre, punto de conexión y cómo vas («✓ al día», «3 pendientes», «sin conexión»; corto en el celular).
    const chipT = off ? (phone ? '' : 'sin conexión') : n ? (phone ? String(n) : `${n} pendiente${n === 1 ? '' : 's'}`) : phone ? '✓' : '✓ al día';
    const nw = ME.length * 8.2, cw = off && phone ? 18 : chipT.length * 6.4 + 16, tw = 34 + nw + 14 + cw, x0 = A[0] - tw / 2, y0 = R.py;
    g += `<g class="plc you${n && !off ? ' pend' : ''}${off ? ' off' : ''}"><rect x="${x0.toFixed(1)}" y="${y0}" width="${tw.toFixed(1)}" height="26" rx="6"/>${use('user', x0 + 14, y0 + 13, 13, off ? 'var(--muted)' : 'var(--accent)')}`
      + `<text class="pn" x="${(x0 + 26).toFixed(1)}" y="${y0 + 17}">${escO(ME)}</text>`
      + `<circle class="cdot${pulse ? ' pulse' : ''}" cx="${(x0 + 34 + nw).toFixed(1)}" cy="${y0 + 13}" r="4"/>`
      + (off && phone ? use('wifioff', x0 + 34 + nw + 18, y0 + 13, 13, 'var(--muted)')
        : `<rect class="chip" x="${(x0 + 44 + nw).toFixed(1)}" y="${y0 + 5}" width="${(cw - 4).toFixed(1)}" height="16" rx="4"/><text class="chip-t" x="${(x0 + 42 + nw + cw / 2).toFixed(1)}" y="${y0 + 16.5}" text-anchor="middle">${escO(chipT)}</text>`)
      + '</g>';
    // «✓ respondida»: un destello en tu puerta mientras el mensajero regresa.
    if (performance.now() - flashAt < 1400) { const [fx, fy] = P(w, d); g += `<text class="flash" x="${(fx + 8).toFixed(1)}" y="${(fy + 4).toFixed(1)}">✓ respondida</text>`; }
    return g + '</g>';
  }

  // ---- layout ----
  // Tu oficina arriba al centro; debajo, cada ala en filas que se acomodan al ancho. Bajo cada fila corre una
  // calle; un pasillo a la izquierda une las calles. Los mensajeros van puerta → calle → pasillo → calle → puerta.
  function layout(M, width, packed = false) {
    const phone = width < 700, k = phone ? 0.62 : 1, labels = !phone;
    const W = Math.max(phone ? 320 : 560, width), side = phone ? 36 : 34, gapX = phone ? 18 : 34, gapY = phone ? 26 : 40, spine = phone ? 12 : 14;
    const R = {}, wings = [], streets = [];
    const boxOf = (g) => ({ bw: (g.w + g.d) * g.U, top: g.H + 34, bot: (g.w + g.d) * g.V + (labels ? 30 : 12) });
    let y = phone ? 12 : 18;
    // Tu oficina, siempre abierta y contigo dentro mientras haya sesiones: arriba al centro.
    {
      const g = { U: U0 * k, V: V0 * k, w: 7, d: 3.8, H: WALL0 * k }, b = boxOf(g);
      const ox = W / 2 - (g.w - g.d) * g.U / 2;
      R.tu = { ...g, k, ox, oy: y + b.top, py: y };
      y += b.top + (g.w + g.d) * g.V + (phone ? 12 : 18);
      R.tu.street = y; streets.push(y); y += phone ? 14 : 18;
    }
    // packed (PC ajustado a la ventana): las alas comparten fila si caben, para que el plano no crezca hacia abajo.
    const band = phone ? 22 : 26;
    let x = side, rowTop = y, rowBot = y, row = [];
    const flush = () => {
      if (!row.length) return;
      const st = rowBot + (phone ? 10 : 14);
      for (const id of row) R[id].street = st;
      streets.push(st);
      y = st + (phone ? 14 : 18); row = [];
    };
    // Hueco para el rótulo del ala: al empezar cada ala o, si las alas comparten fila, en todas las filas.
    const newRow = (label = packed) => { flush(); if (label) y += band; x = side; rowTop = y; rowBot = y; };
    if (packed) newRow();
    for (const wing of M.wings) {
      const list = M.sessions.filter((s) => s.wing === wing);
      if (!packed) newRow(true);
      let first = true;
      for (const s of list) {
        const g = geo(s, k), b = boxOf(g), pw = plate(s, phone).w;
        // La placa va centrada sobre la esquina de atrás; la caja abarca la oficina y su placa.
        const ox0 = g.d * g.U, padL = Math.max(0, pw / 2 - ox0), bw = Math.max(b.bw + padL, ox0 + padL + pw / 2);
        if (first && row.length) x += gapX;   // separación extra entre alas de una misma fila
        if (x + bw > W - 8 && row.length) newRow();
        if (first) { wings.push({ x, y: rowTop - band + 12, label: wing, n: list.length }); first = false; }
        const ox = x + padL + ox0;
        R[s.id] = { ...g, k, labels, phone, ox, oy: rowTop + b.top, py: rowTop, minX: x, maxX: x + bw };
        rowBot = Math.max(rowBot, rowTop + b.top + b.bot);
        row.push(s.id);
        x += bw + gapX;
      }
      if (!packed) { flush(); y += phone ? 4 : 8; }
    }
    flush();
    const H = Math.max(y + 10, M.sessions.length ? 0 : y + 60);
    const door = (r) => [r.ox + (r.w - r.d) * r.U, r.oy + (r.w + r.d) * r.V];
    // Ruta entre dos oficinas (o hacia tu oficina «tu»). Sin la otra punta en el plano: sale por arriba.
    const route = (a, b) => {
      const A = R[a], B = R[b];
      if (!A && !B) return null;
      const top = [spine, 0];
      const leg = (X) => { const [x, y0] = door(X); return [[x, y0], [x, X.street]]; };
      if (!B) { const l = leg(A); return [...l, [spine, A.street], top]; }
      if (!A) { const l = leg(B).reverse(); return [top, [spine, B.street], ...l]; }
      const la = leg(A), lb = leg(B).reverse();
      if (A.street === B.street) return [...la, ...lb];
      return [...la, [spine, A.street], [spine, B.street], ...lb];
    };
    return { W, H, R, wings, streets, spine, phone, k, route };
  }

  // Ajuste a la ventana: prueba anchos de plano desde el del hueco hacia arriba (más ancho = menos filas = menos
  // alto) y se queda con el que, escalado para caber entero, se ve más grande. Nunca se agranda por encima de 1.
  const MIN_FIT = 0.55;
  function fitLayout(M, cw, ch) {
    let best = null;
    for (let i = 0; i <= 20; i++) {
      const L = layout(M, Math.round(cw * (1 + i * 0.1)), true);
      const s = Math.min(1, cw / L.W, ch / L.H);
      if (!best || s > best.s + 0.001) best = { L, s };
      if (s >= 1) break;
    }
    return best.s >= MIN_FIT ? best : null;
  }
  let fitSize = '';

  // ---- dibujo ----
  let last = null, filter = 'all', lastL = null, show = 'all', asList = false, focusList = null;
  const PHONE = matchMedia('(max-width: 700px)');

  function draw() {
    const wrap = $o('#office-map');
    if (!last || !wrap) return;
    sprite();
    const all = model(last);
    const M = model(last);
    if (filter !== 'all') { M.sessions = M.sessions.filter((s) => s.wing === filter); M.wings = M.wings.filter((w) => w === filter); }
    // Atención: te esperan. Activas: trabajan, esperan a sus subagentes o te esperan.
    if (show === 'attention') M.sessions = M.sessions.filter((s) => s.st === 'wait');
    else if (show === 'active') M.sessions = M.sessions.filter((s) => s.st === 'work' || s.st === 'agent' || s.st === 'wait');
    M.wings = M.wings.filter((w) => M.sessions.some((s) => s.wing === w));
    counters(all); wings(all); tabs(all); announce(all); deskStrip(all);
    syncWaits(all);
    const compact = compactMode();
    inner.classList.toggle('compact', compact);
    inner.classList.toggle('offline', !online);
    $o('#office-compact').classList.toggle('hidden', !compact);
    if (compact) { drawCompact(all); lastL = null; return; }
    const svg = $o('#office-svg'), listEl = $o('#office-list');
    const none = !all.sessions.length && !compact;   // sin sesiones: el plano vacío contigo al centro
    $o('#office-empty').classList.toggle('hidden', M.sessions.length > 0 || none);
    $o('#office-empty strong').textContent = all.sessions.length ? 'Nada con este filtro' : 'No hay sesiones abiertas';
    svg.classList.toggle('hidden', (!M.sessions.length && !none) || asList);
    listEl.classList.toggle('hidden', (!M.sessions.length && !none) || !asList);
    drawFlow();
    if (asList) { drawList(M); lastL = null; return; }
    if (!M.sessions.length && !none) { lastL = null; return; }
    // En la mini-ventana el plano se dibuja a 412 px y se escala para que quepa completo.
    const mini = dlg.classList.contains('mini') && !pip;
    // En PC el plano se ajusta a la ventana, sin barras de scroll. Solo si quedaría demasiado chico vuelve el scroll.
    wrap.classList.toggle('fit', !mini && !PHONE.matches);
    const fit = wrap.classList.contains('fit') ? fitLayout(M, wrap.clientWidth || 400, wrap.clientHeight || 300) : null;
    if (!fit) wrap.classList.remove('fit');
    const L = fit ? fit.L : layout(M, mini ? 412 : wrap.clientWidth || 400);
    const scale = fit ? fit.s : 1;
    fitSize = `${wrap.clientWidth}x${wrap.clientHeight}`;
    const pend = all.sessions.filter((s) => s.st === 'wait').length;
    if (pend > lastPend) poke();
    lastPend = pend;
    let g = `<defs><pattern id="office-iso" width="${(2 * U0 * L.k).toFixed(2)}" height="${(2 * V0 * L.k).toFixed(2)}" patternUnits="userSpaceOnUse"><path d="M0 ${V0 * L.k} L${U0 * L.k} 0 L${2 * U0 * L.k} ${V0 * L.k} L${U0 * L.k} ${2 * V0 * L.k}Z" class="tile"/></pattern></defs>`;
    g += `<rect width="${L.W}" height="${L.H}" class="floor"/><rect width="${L.W}" height="${L.H}" fill="url(#office-iso)"/>`;
    // Pasillos: el de la izquierda y las calles. Debajo de todo.
    const ys = L.streets;
    g += `<path class="hall" d="M${L.spine} 0V${Math.max(...ys)}${ys.map((y) => `M${L.spine} ${y}H${L.W - 8}`).join('')}"/>`;
    if (L.phone && pend) g += `<path class="to-you" d="M${L.spine - 5} 9 L${L.spine} 3 L${L.spine + 5} 9"/>`;
    for (const w of L.wings) g += `<text class="wing" x="${w.x}" y="${w.y}">${escO(w.label.toUpperCase())} · ${w.n}</text>`;
    g += '<g id="office-routes"></g>';
    const items = M.sessions.map((s) => ({ s, R: L.R[s.id] })).sort((p, q) => p.R.oy - q.R.oy);
    if (L.R.tu) g += youRoom(L.R.tu, pend);
    if (none) g += `<text class="none" x="${(L.W / 2).toFixed(1)}" y="${(L.R.tu.street + 34).toFixed(1)}" text-anchor="middle">Sin sesiones abiertas</text>`;
    for (const { s, R } of items) g += room(s, R);
    g += '<g id="office-runners"></g>';
    svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
    svg.setAttribute('width', (L.W * scale).toFixed(1)); svg.setAttribute('height', (L.H * scale).toFixed(1));
    svg.classList.toggle('phone', L.phone);
    const focused = document.activeElement?.closest?.('.room')?.dataset.id;
    svg.innerHTML = g;
    lastL = L;
    drawRunners();
    if (focused) svg.querySelector(`.room[data-id="${CSS.escape(focused)}"]`)?.focus();
  }

  // Mostrador: lo que te espera, del más antiguo al más reciente. Tocar uno abre esa sesión.
  function deskStrip(M) {
    const el = $o('#office-desk');
    const pend = M.sessions.filter((s) => s.st === 'wait').sort((a, b) => (a.wait?.since || 0) - (b.wait?.since || 0));
    el.classList.toggle('hidden', !pend.length || asList);
    if (!pend.length || asList) { el.innerHTML = ''; return; }
    const by = (k) => pend.filter((s) => (s.wait?.kind || 'input') === k).length;
    const sum = ['question', 'permission', 'input'].filter(by).map((k) => `<span>${ico(kIcon(k))}${by(k)}</span>`).join('');
    const html = `<header>${ico('user', 'me')}<b>${PHONE.matches ? 'Tu mostrador' : 'Tu oficina'}</b><span class="n">${pend.length}</span><span class="sum">${sum}</span></header><div class="rows">`
      + pend.map((s) => `<button type="button" class="pd" data-open="${escO(s.id)}">${ico(kIcon(s.wait?.kind), 'k')}<span class="pd-n">${escO(s.name)}</span>`
        + `<small>${KIND[s.wait?.kind]?.word || 'te espera'} · ${ago(s.wait?.since || Date.now(), true)}</small></button>`).join('') + '</div>';
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  // ---- mensajeros ----
  // Cada mensaje nuevo (llegado con la oficina abierta) camina de puerta a puerta a velocidad constante. Si el
  // destino aún no lo recibe (estaba ocupado), espera en su puerta. Varios del mismo par van juntos («×N»).
  // Las sesiones que te esperan mandan un mensajero a tu oficina que se queda en la fila hasta que respondes;
  // entonces regresa (teal, ↩).
  const SPEED = 90, ARRIVE = 1200, STILL = 3000;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
  const runners = new Map();   // clave → { from, to, toName, fromName, reply, n, t0, dur, delivered, doneAt, wait? }
  let seen = null;             // claves de mensajes ya conocidos
  const msgKey = (m) => `${m.from || m.fromName}|${m.to || m.toName}|${m.ts}`;

  function launch(m, key) {
    const pair = [...runners.values()].find((r) => !r.wait && r.from === m.from && r.to === m.to && r.fromName === m.fromName && !r.doneAt);
    if (pair) { pair.n++; pair.delivered = pair.delivered && m.delivered; pair.keys.push(key); return; }
    runners.set(key, { keys: [key], from: m.from, to: m.to, fromName: m.fromName, toName: m.toName, reply: m.reply, n: 1, t0: performance.now(), dur: null, delivered: m.delivered, doneAt: 0 });
  }

  // Un mensajero por sesión que te espera; al dejar de esperar, uno de vuelta.
  let waitSeen = null;
  // Quién te esperaba, guardado en la pestaña: al tocar un pendiente se abre la sesión y la oficina se cierra,
  // así que al volver hay que saber a quién respondiste mientras no mirabas.
  const WAITS_KEY = 'office.waits';
  function savedWaits() { try { return JSON.parse(sessionStorage.getItem(WAITS_KEY)) || {}; } catch { return {}; } }
  function syncWaits(M) {
    const now = new Map(M.sessions.filter((s) => s.st === 'wait').map((s) => [s.id, s]));
    if (!waitSeen) {
      const t = performance.now();
      for (const [id, w] of Object.entries(savedWaits())) {
        if (now.has(id) || Date.now() - w.at > 30 * 60e3) continue;
        // Respondida mientras la oficina estaba cerrada: su mensajero sale de tu puerta como si siguiera ahí.
        runners.set(`wait:${id}`, { keys: [], wait: true, kind: w.kind, from: id, to: 'tu', fromName: w.name, toName: 'Tú', n: 1, t0: t - 1e9, dur: null, delivered: true, doneAt: 0 });
      }
    }
    try { sessionStorage.setItem(WAITS_KEY, JSON.stringify(Object.fromEntries([...now].map(([id, x]) => [id, { name: x.name, kind: x.wait?.kind, at: Date.now() }])))); } catch { /* sin almacenamiento */ }
    for (const [id, s] of now) {
      const key = `wait:${id}`;
      if (runners.has(key)) { runners.get(key).kind = s.wait?.kind; continue; }
      runners.set(key, { keys: [], wait: true, kind: s.wait?.kind, from: id, to: 'tu', fromName: s.name, toName: 'Tú', n: 1, t0: performance.now() - (waitSeen ? 0 : 1e9), dur: null, delivered: true, doneAt: 0 });
    }
    for (const key of [...runners.keys()]) {
      const r = runners.get(key);
      if (!r.wait || now.has(r.from)) continue;
      runners.delete(key);
      const alive = M.sessions.some((s) => s.id === r.from && s.st !== 'ended');
      if (alive) {
        runners.set(`back:${r.from}:${Date.now()}`, { keys: [], back: true, from: 'tu', to: r.from, fromName: 'Tú', toName: r.fromName, reply: true, n: 1, t0: performance.now(), dur: null, delivered: true, doneAt: 0 });
        events.push({ ts: Date.now(), kind: 'answered', id: r.from, name: r.fromName });
        flashAt = performance.now(); poke();
      }
    }
    waitSeen = true;
  }

  function runnerShape(r) {
    const env = r.wait ? `<g class="env wait" transform="translate(10 -12)"><rect x="-8" y="-6" width="16" height="12" rx="2"/>${use(kIcon(r.kind), 0, 0, 9, 'var(--wait-ink)')}</g>`
      : r.reply ? `<g class="env rep" transform="translate(10 -12)"><rect x="-8" y="-6" width="16" height="12" rx="2"/>${use('reply', 0, 0, 9, 'var(--accent-ink)')}</g>`
        : '<g class="env" transform="translate(10 -12)"><rect x="-8" y="-6" width="16" height="12" rx="2"/><path d="M-8-5.2 0 .8 8-5.2"/></g>';
    const cnt = r.n > 1 ? `<g class="cnt" transform="translate(-12 -14)"><rect x="-10" y="-7" width="20" height="13" rx="6.5"/><text y="3" text-anchor="middle">×${r.n}</text></g>` : '';
    return `<g class="runner"><g class="rs"><ellipse class="mb" cy="4" rx="6.5" ry="4.6"/><circle class="mh" cy="-5" r="4.6"/>${env}${cnt}</g></g>`;
  }

  function drawRunners() {
    const layer = $o('#office-runners'), routes = $o('#office-routes');
    if (!layer || !lastL) return;
    let g = '', rg = '';
    const queue = new Map();
    for (const [key, r] of runners) {
      let pts = lastL.route(r.from, r.to);
      if (!pts) continue;
      // Te espera: entra por tu puerta hasta su lugar en la fila; si la fila está llena, espera afuera.
      const qi = r.wait ? (queue.get(r.to) || 0) : 0;
      if (r.wait) queue.set(r.to, qi + 1);
      const inside = r.wait && r.to === 'tu' && qi < QUEUE && lastL.R.tu;
      if (inside) pts = [...pts, youSpot(lastL.R.tu, qi)];
      const d = 'M' + pts.map((p) => pt(...p)).join('L');
      const cls = r.wait ? 'wait' : r.reply ? 'reply' : '';
      rg += `<path class="corr ${cls}" d="${d}"/>`;
      const tag = r.to === 'tu' || r.from === 'tu' ? '' : !lastL.R[r.to] ? `<text class="exit">→ ${escO(r.toName)}</text>` : !lastL.R[r.from] ? `<text class="exit">${escO(r.fromName)} →</text>` : '';
      g += `<g class="msg ${cls}" data-key="${escO(key)}" data-q="${inside ? -1 : r.to === 'tu' ? Math.max(0, qi - QUEUE) : qi}"><path class="route" d="${d}"/>${runnerShape(r)}${tag}</g>`;
    }
    routes.innerHTML = rg;
    layer.innerHTML = g;
    for (const el of layer.querySelectorAll('.msg')) {
      const r = runners.get(el.dataset.key), path = el.querySelector('.route');
      el._len = path.getTotalLength(); el._path = path;
      if (r.dur == null) r.dur = REDUCED.matches ? 0 : Math.min(6000, Math.max(2000, (el._len / SPEED) * 1000));
    }
    place();
    if (runners.size) loop();
  }

  // Posición de cada mensajero según el tiempo; quita los que ya llegaron.
  function place() {
    const layer = $o('#office-runners');
    if (!layer) return false;
    const now = performance.now();
    let moving = false;
    for (const el of layer.querySelectorAll('.msg')) {
      const r = runners.get(el.dataset.key);
      if (!r) { el.remove(); continue; }
      const f = r.dur ? Math.min(1, (now - r.t0) / r.dur) : 1;
      // Sin entregar: espera un paso antes de la puerta. En tu fila: en su lugar adentro (q = -1) o, si está
      // llena, afuera uno detrás de otro.
      const q = Number(el.dataset.q);
      const gap = r.wait ? (q < 0 ? 0 : 26 + q * 22) : r.delivered ? 0 : 16;
      const end = Math.max(0, el._len - gap);
      const p = el._path.getPointAtLength(end * f);
      el.querySelector('.runner').setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      const tag = el.querySelector('.exit');
      if (tag) tag.setAttribute('transform', `translate(${(p.x + 14).toFixed(1)} ${(p.y - 16).toFixed(1)})`);
      const there = f >= 1;
      if (r.wait) { el.classList.toggle('waiting', there); if (!there) moving = true; continue; }
      if (there && r.delivered && !r.doneAt) { r.doneAt = now; wake(r.to); say(r.back ? `${r.toName} vuelve a trabajar` : `Mensaje de ${r.fromName} para ${r.toName}`); }
      el.classList.toggle('waiting', there && !r.delivered);
      el.classList.toggle('arrived', Boolean(r.doneAt));
      if (r.doneAt && now - r.doneAt > (r.dur ? ARRIVE : STILL)) { runners.delete(el.dataset.key); el.remove(); continue; }
      moving = true;
    }
    return moving;
  }

  let raf = 0, lastFrame = 0;
  function loop() {
    if (raf) return;
    const step = (t) => {
      raf = 0;
      if (!isOpen() || win().document.hidden) return;
      if (t - lastFrame >= 33) { lastFrame = t; if (compactMode() ? !placeLanes() : !place()) { if (!compactMode()) drawRoutesOnly(); return; } }   // ~30 fps, y a 0 cuando nada se mueve
      raf = win().requestAnimationFrame(step);
    };
    raf = win().requestAnimationFrame(step);
  }
  // Cuando un mensajero se va, su pasillo iluminado también.
  function drawRoutesOnly() {
    const routes = $o('#office-routes');
    if (!routes || !lastL) return;
    let rg = '';
    for (const r of runners.values()) {
      const pts = lastL.route(r.from, r.to);
      if (pts) rg += `<path class="corr ${r.wait ? 'wait' : r.reply ? 'reply' : ''}" d="M${pts.map((p) => pt(...p)).join('L')}"/>`;
    }
    routes.innerHTML = rg;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && runners.size) loop(); });

  // ---- flujo: mensajes del servidor + lo que cambió desde que se abrió la oficina ----
  const events = [];           // { ts, kind, ... } detectados aquí (subagentes, sesiones)
  let prev = null;             // id → { st, name, subs: Map(id → { type, running }) }

  function observe(snap) {
    const now = Date.now();
    const keys = new Set(snap.messages.map(msgKey));
    if (seen) {
      for (const m of snap.messages) {
        const k = msgKey(m);
        if (!seen.has(k)) launch(m, k);
      }
      for (const r of runners.values()) if (!r.delivered) r.delivered = r.keys.every((k) => snap.messages.find((m) => msgKey(m) === k)?.delivered !== false);
    } else {
      // Al abrir: lo viejo no se anima, salvo lo que todavía no se entrega (espera en la puerta del destino).
      for (const m of snap.messages) if (!m.delivered) { launch(m, msgKey(m)); const r = runners.get(msgKey(m)); if (r) r.t0 -= 1e9; }
    }
    seen = keys;
    const cur = new Map(snap.sessions.map((s) => [s.id, { st: s.state, name: s.name, kind: s.wait?.kind, subs: new Map(s.subagents.map((a) => [a.id, { type: SHORT[a.type] || a.type, running: a.running }])) }]));
    if (prev) {
      for (const [id, c] of cur) {
        const p = prev.get(id);
        if (!p) { events.push({ ts: now, kind: 'open', id, name: c.name }); continue; }
        if (c.st === 'ended' && p.st !== 'ended') events.push({ ts: now, kind: 'close', id, name: c.name });
        if (c.st === 'waiting' && p.st !== 'waiting') events.push({ ts: now, kind: 'wait', id, name: c.name, wk: c.kind });
        for (const [aid, a] of c.subs) {
          const pa = p.subs.get(aid);
          if (!pa && a.running) events.push({ ts: now, kind: 'spawn', id, name: c.name, type: a.type });
          else if (pa?.running && !a.running) events.push({ ts: now, kind: 'done', id, name: c.name, type: a.type });
        }
      }
      if (events.length > 100) events.splice(0, events.length - 100);
    }
    prev = cur;
  }

  const hhmm = (t) => new Date(t).toTimeString().slice(0, 5);
  const stOf = (id) => last?.sessions.find((s) => s.id === id)?.state || 'ended';
  const who = (id, name) => `<span class="fw"><i class="sq" data-st="${escO(stOf(id))}"></i>${escO(name)}</span>`;
  const you = `<span class="fw you">${ico('user')}Tú</span>`;

  function drawFlow() {
    const list = $o('#flow-list');
    if (!list || !last) return;
    const rows = [
      ...last.messages.slice(-40).map((m) => ({ ts: m.ts, html: `${who(m.from, m.fromName)}<span class="fa">${m.reply ? '↩' : '→'}</span>${who(m.to, m.toName)}`,
        sub: !m.delivered ? 'en camino' : m.reply ? 'respuesta' : 'mensaje', cls: !m.delivered ? 'live' : m.reply ? 'rep' : '', key: msgKey(m) })),
      ...events.map((e) => ({ ts: e.ts,
        html: e.kind === 'wait' ? `${who(e.id, e.name)}<span class="fa">→</span>${you}` : e.kind === 'answered' ? `${you}<span class="fa">↩</span>${who(e.id, e.name)}` : who(e.id, e.name),
        sub: { open: 'abrió', close: 'cerró la sesión', wait: `${KIND[e.wk]?.word || 'te espera'} · espera en tu oficina`, answered: 'respondiste · regresa a su oficina', spawn: `+1 subagente ${e.type}`, done: `subagente ${e.type} terminó` }[e.kind],
        cls: e.kind === 'wait' ? 'warn' : e.kind === 'answered' ? 'rep' : '' })),
    ].sort((a, b) => b.ts - a.ts).slice(0, 60);
    const today = new Date().toDateString();
    const html = rows.map((r) => `<li class="${r.cls}"${r.key ? ` data-key="${escO(r.key)}" tabindex="0" role="button" aria-label="Repetir el recorrido"` : ''}>`
      + `<time>${new Date(r.ts).toDateString() === today ? hhmm(r.ts) : new Date(r.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</time>`
      + `<span class="fr">${r.html}</span><small>${escO(r.sub)}</small></li>`).join('')
      || '<li class="empty-row"><small>Aquí aparecen los mensajes entre sesiones, lo que te piden y los subagentes que nacen o terminan.</small></li>';
    if (list.innerHTML !== html) list.innerHTML = html;
    const live = [...runners.values()].filter((r) => !r.doneAt && !r.wait).length;
    const pend = [...runners.values()].filter((r) => r.wait).length;
    $o('#flow-n').textContent = [pend && `${pend} contigo`, live && `${live} en camino`].filter(Boolean).join(' · ');
  }

  // Tocar un mensaje del flujo repite su recorrido.
  function replay(key) {
    const m = last?.messages.find((x) => msgKey(x) === key);
    if (!m) return;
    const k = `${key}#${Date.now()}`;
    runners.set(k, { keys: [key], from: m.from, to: m.to, fromName: m.fromName, toName: m.toName, reply: m.reply, n: 1, t0: performance.now(), dur: null, delivered: true, doneAt: 0 });
    drawRunners();
    const target = lastL?.R[m.from] || lastL?.R[m.to];
    if (target) $o('#office-map').scrollTo({ top: Math.max(0, target.py - 20), behavior: REDUCED.matches ? 'auto' : 'smooth' });
  }

  // El mensajero que llega «despierta» la oficina: se ilumina un momento.
  function wake(id) {
    const el = id && $o(`#office-svg .room[data-id="${CSS.escape(id)}"]`);
    if (!el || REDUCED.matches) return;
    el.classList.remove('woke'); void el.getBoundingClientRect(); el.classList.add('woke');
    setTimeout(() => el.classList.remove('woke'), 1600);
  }

  // Lector de pantalla: solo lo que importa (alguien te espera, llega un mensaje), nunca cada herramienta.
  let waiting = null;
  function say(text) { const el = $o('#office-live'); el.textContent = ''; setTimeout(() => { el.textContent = text; }, 50); }
  function announce(M) {
    const now = new Set(M.sessions.filter((s) => s.st === 'wait').map((s) => s.id));
    if (waiting) for (const s of M.sessions) if (now.has(s.id) && !waiting.has(s.id)) say(`${s.name}: ${KIND[s.wait?.kind]?.word || 'te espera'}`);
    waiting = now;
  }

  // Quién en un renglón: tú o la sesión con el cuadrito de su estado.
  const whoS = (id, name) => (id === 'tu' ? `<span class="fw you">${ico('user')}Tú</span>` : who(id, name));
  const home = (p) => String(p || '').replace(/^\/home\/[^/]+/, '~');
  // Lo que dice cada mensajero en los pasillos.
  function laneWord(r) {
    if (r.back) return '↩ regresa';
    if (r.doneAt) return r.reply ? '↩ llegó' : 'llegó';
    const there = r.t0 + (r.dur ?? 3000) <= performance.now();
    if (!r.delivered && there) return `${r.n > 1 ? `×${r.n} esperan` : 'espera'} en la puerta`;
    return r.reply ? '↩ en camino' : 'en camino';
  }
  const lanesOf = () => [...runners.entries()].filter(([, r]) => !r.wait);
  const pendOf = (M) => M.sessions.filter((s) => s.st === 'wait').sort((a, b) => (a.wait?.since || 0) - (b.wait?.since || 0));

  // Vista Lista: la misma información en texto (alternativa accesible al plano). Arriba, lo que te espera y
  // los mensajeros en camino; debajo, una columna por ala con una tarjeta por sesión.
  function drawList(M) {
    const pend = pendOf(M), lanes = lanesOf();
    let h = '<div class="ol-top">';
    h += `<section class="ol-you" aria-label="Tu oficina"><header>${ico('user')}<b>${escO(ME)}</b><i class="cdot${online ? '' : ' off'}"></i>${pend.length ? `<span class="chip">${pend.length} pendiente${pend.length === 1 ? '' : 's'}</span>` : ''}<small>más antiguo primero</small></header>`
      + (!online ? `<p class="ol-none off">${ico('wifioff')} Sin conexión con la laptop${lastAt ? ` · último dato ${hhmm(lastAt)}` : ''}</p>` : '') + (pend.map((s) => `<div class="ol-p">${ico(kIcon(s.wait?.kind), 'k')}<div class="ol-pt"><b>${escO(s.name)}</b><small><em>${KIND[s.wait?.kind]?.word || 'te espera'}</em> · hace ${ago(s.wait?.since || Date.now(), true)}</small></div>`
        + `<button type="button" class="ol-open" data-open="${escO(s.id)}">Abrir ${ico('open')}</button></div>`).join('') || (online ? '<p class="ol-none ok">✓ Al día: nada te espera.</p>' : '')) + '</section>';
    h += `<section class="ol-hall" aria-label="Mensajeros en los pasillos"><header><b>Mensajeros en los pasillos</b><small>${lanes.length || ''}</small></header>`
      + (lanes.map(([, r]) => `<div class="ol-m${r.reply ? ' rep' : ''}">${ico(r.reply ? 'reply' : 'mail')}<span class="fr">${whoS(r.from, r.fromName)}<span class="fa">→</span>${whoS(r.to, r.toName)}${r.n > 1 ? `<i class="x">×${r.n}</i>` : ''}</span><small>${laneWord(r)}</small></div>`).join('')
        || '<p class="ol-none">Nadie en los pasillos.</p>') + '</section></div><div class="ol-wings">';
    for (const wing of M.wings) {
      const list = M.sessions.filter((x) => x.wing === wing);
      h += `<section><h3>${escO(wing.toUpperCase())} · ${list.length}</h3><ul>`;
      for (const s of list) {
        const stw = s.st === 'wait' ? 'te espera' : s.st === 'ended' ? ago(s.endedAt) : ST_WORD[s.st];
        const short = s.st === 'ended' || (s.st === 'free' && s.agents.length <= 1);
        h += `<li class="ol-s st-${s.st}${short ? ' short' : ''}" data-id="${escO(s.id)}" id="ol-${escO(s.id)}">`
          + `<button type="button" class="ol-head" data-open="${escO(s.id)}">${ico(s.st === 'wait' ? kIcon(s.wait?.kind) : ST_ICON[s.st], 'st')}<b>${escO(s.name)}</b><span class="chip">${escO(stw)}</span></button>`;
        if (!short) {
          h += `<p class="ol-meta">${escO(home(s.cwd))}${s.startedAt ? ` · desde ${hhmm(s.startedAt)}` : ''}</p>`;
          if (s.wait) h += `<p class="ol-why">${ico(kIcon(s.wait.kind))}te espera: ${s.wait.kind === 'input' ? 'tu turno' : KIND[s.wait.kind]?.word || 'tu turno'} · hace ${ago(s.wait.since || Date.now(), true)}</p>`;
          h += '<ul class="ol-ag">' + s.agents.map((a) => `<li class="${a.st === 'done' ? 'dim' : ''}${a.parent ? ' sub' : ''}"><i class="ad" style="background:${TYPE_C[a.k] || 'var(--t-general)'}"></i>`
            + `<span>${a.parent ? '↳ ' : ''}${escO(a.k)}</span><small class="${['perm', 'ask', 'bell'].includes(a.act) ? 'warn' : a.st === 'done' ? 'ok' : ''}">${ico(ACT_ICON[a.act] || 'think')}${VERB[a.act] || ''}</small></li>`).join('') + '</ul>';
        }
        h += '</li>';
      }
      h += '</ul></section>';
    }
    h += '</div>';
    const el = $o('#office-list');
    if (el.innerHTML !== h) el.innerHTML = h;
    if (focusList) { el.querySelector(`#ol-${CSS.escape(focusList)}`)?.scrollIntoView({ block: 'start' }); focusList = null; }
  }

  // Vista compacta (mini-ventana del celular y ventana flotante): sin plano, que a ese tamaño no se lee.
  // Tu mostrador arriba y un carril por mensajero en camino.
  // Si agrandas la flotante, vuelve el plano.
  const compactMode = () => (pip ? pip.innerWidth < 640 : dlg.classList.contains('mini'));
  function drawCompact(M) {
    const pend = pendOf(M), lanes = lanesOf();
    const by = (k) => pend.filter((s) => (s.wait?.kind || 'input') === k).length;
    let h = `<section class="oc-desk"><header>${ico('user', 'me')}<b>Tu mostrador</b><i class="cdot${online ? '' : ' off'}"></i><span class="n${pend.length ? '' : ' ok'}">${pend.length || '✓'}</span>`
      + (pip ? `<span class="sum">${['question', 'permission', 'input'].filter(by).map((k) => `<span>${ico(kIcon(k))}${by(k)}</span>`).join('')}</span>` : '') + '</header>';
    h += pend.map((s) => `<button type="button" class="oc-row" data-open="${escO(s.id)}">${ico(kIcon(s.wait?.kind), 'k')}<b>${escO(s.name)}</b>`
      + `<em>${KIND[s.wait?.kind]?.word === 'te espera' ? 'espera' : KIND[s.wait?.kind]?.word || 'espera'}</em><small>${ago(s.wait?.since || Date.now(), true)}</small></button>`).join('')
      || (online ? '<p class="oc-none ok">✓ Al día: nada te espera.</p>' : '');
    if (!online) h += `<p class="oc-none off">${ico('wifioff')} Sin conexión con la laptop${lastAt ? ` · último dato ${hhmm(lastAt)}` : ''}</p>`;
    h += `</section><section class="oc-lanes"><h4>En los pasillos${lanes.length ? ` · ${lanes.length}` : ''}</h4>`;
    h += lanes.map(([key, r]) => `<div class="lane${r.reply ? ' rep' : ''}" data-key="${escO(key)}"><div class="lh"><span class="fr">${whoS(r.from, r.fromName)}<span class="fa">→</span>${whoS(r.to, r.toName)}</span><small>${laneWord(r)}</small></div>`
      + `<div class="track"><i class="end a"></i><span class="lm">${r.n > 1 ? `<i class="x">×${r.n}</i>` : ''}${ico(r.reply ? 'reply' : 'mail')}</span><i class="end b"></i></div></div>`).join('')
      || '<p class="oc-none">Nadie en los pasillos.</p>';
    h += '</section>';
    if (pip) {
      const n = (st) => M.sessions.filter((s) => s.st === st).length, subs = M.sessions.reduce((t, s) => t + s.running, 0);
      h += `<footer class="oc-foot">${[[n('work'), 'trabaja', 'work'], [n('agent'), 'agente', 'wait'], [n('free'), 'libre', 'zz'], [subs, 'subagentes', null]].filter(([k]) => k)
        .map(([k, t, i]) => `<span>${i ? ico(i) : '<i class="dot"></i>'}${k} ${t}</span>`).join('')}</footer>`;
    }
    const el = $o('#office-compact');
    if (el.innerHTML !== h) el.innerHTML = h;
    placeLanes();
    if (lanes.length) loop();
  }

  // Avanza el mensajero de cada carril; quita los que ya llegaron.
  function placeLanes() {
    const el = $o('#office-compact');
    if (!el) return false;
    const now = performance.now();
    let moving = false, gone = false;
    for (const ln of el.querySelectorAll('.lane')) {
      const r = runners.get(ln.dataset.key);
      if (!r) { gone = true; continue; }
      if (r.dur == null) r.dur = REDUCED.matches ? 0 : 3000;
      const f = r.dur ? Math.min(1, (now - r.t0) / r.dur) : 1;
      ln.querySelector('.lm').style.left = `${(f * (r.delivered ? 100 : 90)).toFixed(1)}%`;
      if (f >= 1 && r.delivered && !r.doneAt) { r.doneAt = now; say(r.back ? `${r.toName} vuelve a trabajar` : `Mensaje de ${r.fromName} para ${r.toName}`); }
      const w = laneWord(r), sm = ln.querySelector('.lh small');
      if (sm.textContent !== w) sm.textContent = w;
      ln.classList.toggle('waiting', f >= 1 && !r.delivered);
      ln.classList.toggle('arrived', Boolean(r.doneAt));
      if (r.doneAt && now - r.doneAt > (r.dur ? ARRIVE : STILL)) { runners.delete(ln.dataset.key); gone = true; continue; }
      if (!(f >= 1 && !r.delivered)) moving = true;
    }
    if (gone) setTimeout(draw, 0);
    return moving;
  }

  function tabs(M) {
    const n = { all: M.sessions.length, attention: M.sessions.filter((s) => s.st === 'wait').length, active: M.sessions.filter((s) => ['work', 'agent', 'wait'].includes(s.st)).length };
    for (const b of inner.querySelectorAll('#office-tabs [data-show]')) {
      b.setAttribute('aria-pressed', String(b.dataset.show === show));
      b.querySelector('.n').textContent = n[b.dataset.show] ? ` ${n[b.dataset.show]}` : '';
    }
    for (const b of inner.querySelectorAll('#office-mode [data-mode]')) b.setAttribute('aria-pressed', String((b.dataset.mode === 'list') === asList));
  }

  function counters(M) {
    const n = (st) => M.sessions.filter((s) => s.st === st).length;
    const subs = M.sessions.reduce((t, s) => t + s.running, 0);
    const parts = [
      [n('wait'), n('wait') === 1 ? 'te espera' : 'te esperan', 'wait'], [n('work'), n('work') === 1 ? 'trabaja' : 'trabajan', 'work'],
      [n('agent'), 'esperando agente', 'agent'], [subs, subs === 1 ? 'subagente' : 'subagentes', 'sub'],
    ].filter(([k]) => k > 0);
    $o('#office-counts').innerHTML = parts.map(([k, t, c]) => `<span class="oc oc-${c}"><b>${k}</b> ${t}</span>`).join('') || '<span class="oc">sin actividad</span>';
  }

  function wings(M) {
    const seg = $o('#office-wings');
    const ids = ['all', ...M.wings];
    if (filter !== 'all' && !M.wings.includes(filter)) filter = 'all';
    const html = ids.map((w) => `<button type="button" data-wing="${escO(w)}" aria-pressed="${w === filter}">${w === 'all' ? 'todas' : escO(w)}</button>`).join('');
    if (seg.innerHTML !== html) seg.innerHTML = html;
    seg.classList.toggle('hidden', M.wings.length < 2);
  }

  // ---- conexión ----
  let es = null, retry = null;
  function connect() {
    disconnect();
    es = new EventSource('/api/office/watch');
    es.onmessage = (e) => {
      let snap;
      try { snap = JSON.parse(e.data); } catch { return; }
      clearTimeout(offT); offT = null;
      if (!online) { backAt = performance.now(); poke(); }
      online = true; lastAt = Date.now();
      $o('#office-conn').classList.add('hidden');
      observe(snap);
      last = snap;
      draw();
    };
    // Un corte corto (el servidor se reinicia) no cuenta: «sin conexión» solo si sigue así 4 s.
    es.onerror = () => { if (online && !offT) offT = setTimeout(goOff, 4000); };
    const goOff = () => {
      offT = null;
      if (es && es.readyState === EventSource.OPEN) return;
      const was = online;
      online = false;
      const c = $o('#office-conn');
      c.innerHTML = `Sin conexión con la laptop${lastAt ? ` · último dato ${hhmm(lastAt)}` : ''} · reintentando… <button type="button" class="ghost" data-retry>Reintentar ahora</button>`;
      c.classList.remove('hidden');
      if (was) draw();
    };
  }
  function disconnect() { es?.close(); es = null; clearTimeout(retry); clearTimeout(offT); offT = null; }

  // «cerró hace N s» avanza aunque no llegue nada nuevo.
  let clock = null;

  function start() {
    if (es) return;
    connect();
    clock = setInterval(() => { if (last?.sessions.some((s) => s.state === 'ended' || s.state === 'waiting')) draw(); }, 5000);
  }
  function stop() { disconnect(); clearInterval(clock); runners.clear(); events.length = 0; seen = null; prev = null; waitSeen = null; }

  // Pantalla completa (modal). Si estaba desacoplada, la regresa.
  function open() {
    poke();
    if (pip) { pip.close(); return; }
    if (dlg.open && !dlg.classList.contains('mini')) return;
    moving = true;
    if (dlg.open) dlg.close();
    dlg.classList.remove('mini'); dlg.style.left = dlg.style.top = '';
    dlg.showModal();
    moving = false;
    start();
    draw();
  }
  function close() { if (pip) pip.close(); else dlg.close(); }

  // Cerrar (Atrás, botón Volver): se corta la conexión. Al pasar de modal a mini no (moving).
  let moving = false;
  // El evento «close» llega después (en otra tarea): al pasar a mini el diálogo ya volvió a estar abierto.
  dlg.addEventListener('close', () => { if (!moving && !pip && !dlg.open) stop(); });

  // Desacoplar: en computadora con Chrome, ventana flotante siempre encima (Document Picture-in-Picture);
  // si no, mini-ventana flotante y movible sobre la app (el chat sigue usable detrás).
  async function detach() {
    if (pip) return;
    if ('documentPictureInPicture' in window && !PHONE.matches) {
      try {
        const w = await documentPictureInPicture.requestWindow({ width: 420, height: 480 });
        for (const n of document.querySelectorAll('link[rel="stylesheet"], style')) w.document.head.append(n.cloneNode(true));
        syncPipTheme(w);
        w.document.title = 'Oficina';
        w.document.body.className = 'office-pip';
        w.document.body.append(inner);
        pip = w;
        inner.classList.add('detached');
        moving = true; dlg.close(); moving = false;
        w.addEventListener('pagehide', () => {
          dlg.append(inner);
          inner.classList.remove('detached');
          pip = null;
          stop();
        });
        w.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(draw, 150); });
        draw();
        return;
      } catch { /* sin permiso o no disponible: mini-ventana */ }
    }
    moving = true;
    dlg.close();
    dlg.classList.add('mini');
    dlg.show();
    moving = false;
    draw();
  }

  // La mini-ventana se mueve arrastrando su barra.
  $o('#office-bar').addEventListener('pointerdown', (e) => {
    if (!dlg.classList.contains('mini') || e.target.closest('button')) return;
    const r = dlg.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const bar = e.currentTarget;
    bar.setPointerCapture(e.pointerId);
    const move = (ev) => {
      dlg.style.left = `${Math.min(innerWidth - 60, Math.max(0, ev.clientX - dx))}px`;
      dlg.style.top = `${Math.min(innerHeight - 40, Math.max(0, ev.clientY - dy))}px`;
      dlg.style.right = dlg.style.bottom = 'auto';
    };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });

  $o('#btn-office-detach').addEventListener('click', detach);
  $o('#office-conn').addEventListener('click', (e) => { if (e.target.closest('[data-retry]')) connect(); });
  // Ventana aparte: una ventana normal del navegador con la oficina completa, para moverla a otro monitor y
  // maximizarla (la flotante no se puede maximizar).
  $o('#btn-office-window').addEventListener('click', () => {
    const w = window.open(`${location.origin}${location.pathname}?oficina`, 'oficina', 'popup,width=1400,height=900');
    if (!w) return window.showTip?.('El navegador bloqueó la ventana');
    if (pip) pip.close(); else if (dlg.open) close();
  });
  $o('#btn-office-expand').addEventListener('click', open);
  $o('#btn-close-office').addEventListener('click', close);
  $o('#office-wings').addEventListener('click', (e) => {
    const w = e.target.closest('button')?.dataset.wing;
    if (w) { filter = w; draw(); }
  });

  $o('#office-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-show]'); if (b) { show = b.dataset.show; draw(); } });
  $o('#office-mode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { asList = b.dataset.mode === 'list'; draw(); } });
  $o('#office-desk').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) pick(b.dataset.open); });
  $o('#office-list').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) pick(b.dataset.open); });
  $o('#office-compact').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) pick(b.dataset.open); });
  $o('#flow-list').addEventListener('click', (e) => { const li = e.target.closest('li[data-key]'); if (li) replay(li.dataset.key); });
  $o('#flow-list').addEventListener('keydown', (e) => { const li = e.target.closest('li[data-key]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); replay(li.dataset.key); } });
  $o('#flow-head').addEventListener('click', () => $o('#office-flow').classList.toggle('open'));

  // Tocar una oficina abre esa sesión (si vive en un panel de tmux).
  function pick(el) {
    const s = last?.sessions.find((x) => x.id === (typeof el === 'string' ? el : el.dataset.id));
    if (!s) return;
    if (!s.pane) return window.showTip?.(s.state === 'ended' ? 'Esa sesión ya cerró' : 'Esa sesión no corre en tmux: no se puede abrir desde aquí');
    if (pip) { window.focus(); window.openPane?.(s.pane, true); return; }
    // Ventana aparte: la sesión se abre en la pestaña principal, si sigue abierta.
    if (STANDALONE && window.opener && !window.opener.closed && window.opener.openPane) { window.opener.openPane(s.pane, true); window.opener.focus(); return; }
    if (dlg.classList.contains('mini')) { window.openPane?.(s.pane, true); return; }
    close();
    window.openPane?.(s.pane, true, 'office');   // Atrás, desde esa sesión, vuelve a la oficina
  }
  $o('#office-svg').addEventListener('click', (e) => {
    const r = e.target.closest('.room');
    if (!r) return;
    // Tu oficina es solo visual: tocarla no hace nada.
    if (r.dataset.id === 'tu') return;
    // «+N más»: la lista completa de esa oficina.
    if (e.target.closest('.bench')) { asList = true; focusList = r.dataset.id; draw(); return; }
    pick(r);
  });
  $o('#office-svg').addEventListener('keydown', (e) => {
    const r = e.target.closest('.room');
    if (r && r.dataset.id !== 'tu' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(r); }
  });

  let resizeT = null;
  window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => { if (isOpen()) draw(); }, 150); });
  // El hueco del plano también cambia sin que cambie la ventana (franja de pendientes, panel de flujo).
  new ResizeObserver(() => {
    const w = $o('#office-map');
    if (!w || !isOpen() || `${w.clientWidth}x${w.clientHeight}` === fitSize) return;
    clearTimeout(resizeT); resizeT = setTimeout(draw, 150);
  }).observe($o('#office-map'));

  // La ventana flotante usa el tema de la oficina (data-office) al abrirse; si lo cambias después, lo sigue.
  new MutationObserver(() => { if (pip) syncPipTheme(pip); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-office'] });
  window.office = { open, close };
  if (STANDALONE) {
    document.documentElement.classList.add('office-standalone');
    document.title = 'Oficina · claude-remote';
    dlg.addEventListener('cancel', (e) => e.preventDefault());   // Esc no la cierra: no hay nada detrás
    open();
  }
})();
