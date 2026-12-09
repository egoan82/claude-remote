// Datos inventados: proyectos y sesiones ficticias para el GIF.
(() => {
  const T0 = Date.now();
  const W = [{ id: 'trabajo', dir: '/demo/trabajo' }, { id: 'personal', dir: '/demo/personal' }];
  const base = (id, name, wing) => ({ id, pid: 0, wing, name, project: name, cwd: '/demo/' + name, kind: 'interactive', status: 'busy', tmux: name, pane: '%' + id, startedAt: T0 - 3600e3, activeAt: T0, tool: null, subagents: [], state: 'idle' });
  const S = { a: base('a', 'tienda-web', 'trabajo'), b: base('b', 'api-pagos', 'trabajo'), c: base('c', 'blog-recetas', 'personal'), d: base('d', 'app-gimnasio', 'personal') };
  const msgs = [];
  const sub = (id, type, tool, running = true) => ({ id, type, parent: null, depth: 1, running, tool, startedAt: T0, activeAt: T0 });
  // [segundo, cambio]
  const steps = [
    [0, () => { S.a.state = 'working'; S.a.tool = 'Read'; S.c.state = 'working'; S.c.tool = 'Edit'; }],
    [2, () => { msgs.push({ from: 'a', to: 'b', fromName: 'tienda-web', toName: 'api-pagos', ts: T0 + 2000, delivered: false }); S.a.tool = 'SendMessage'; }],
    [4.5, () => { msgs[0].delivered = true; S.b.state = 'working'; S.b.tool = 'Grep'; S.a.state = 'idle'; S.a.tool = null; }],
    [6, () => { S.b.state = 'agents'; S.b.subagents = [sub('s1', 'Explore', 'Grep'), sub('s2', 'general-purpose', 'Bash')]; }],
    [7.5, () => { S.c.state = 'waiting'; S.c.tool = null; S.c.wait = { kind: 'question', since: Date.now() }; }],
    [9.5, () => { S.d.state = 'waiting'; S.d.wait = { kind: 'permission', since: Date.now() }; }],
    [10.5, () => { S.b.subagents[0].tool = 'Read'; S.b.subagents.push(sub('s3', 'Plan', null)); }],
    [16.5, () => { S.c.state = 'working'; S.c.tool = 'Write'; delete S.c.wait; }],
    [18.5, () => { S.b.subagents[0].running = false; }],
    [20, () => { S.d.state = 'working'; S.d.tool = 'Bash'; delete S.d.wait; S.b.subagents[1].running = false; }],
    [21.5, () => { S.b.subagents[2].running = false; S.b.state = 'working'; S.b.tool = 'Edit'; }],
    [23.5, () => { msgs.push({ from: 'b', to: 'a', fromName: 'api-pagos', toName: 'tienda-web', ts: T0 + 23500, delivered: false, reply: true }); S.b.tool = 'SendMessage'; }],
    [26, () => { msgs[1].delivered = true; S.b.state = 'idle'; S.b.tool = null; S.b.subagents = []; S.a.state = 'working'; S.a.tool = 'Edit'; }],
    [27.5, () => { S.c.state = 'idle'; S.c.tool = null; S.d.tool = 'WebFetch'; }],
    [29.5, () => { S.a.tool = 'Bash'; }],
  ];
  const snap = () => JSON.parse(JSON.stringify({ at: Date.now(), wings: W, sessions: Object.values(S), messages: msgs }));
  window.__storyLen = 30;
  const Real = window.EventSource;
  window.EventSource = class {
    constructor(url) {
      if (!String(url).includes('/api/office/watch')) return new Real(url);
      this.readyState = 1; this.url = url;
      let i = 0; const t0 = performance.now();
      const tick = () => {
        const el = (performance.now() - t0) / 1000;
        let changed = false;
        while (i < steps.length && steps[i][0] <= el) { steps[i][1](); i++; changed = true; }
        if (changed || !this.sent) { this.sent = true; this.onmessage?.({ data: JSON.stringify(snap()) }); }
        this._t = setTimeout(tick, 100);
      };
      window.__storyStart = () => { i = 0; tick(); };
      setTimeout(tick, 0);
    }
    close() { clearTimeout(this._t); this.readyState = 2; }
  };
  window.EventSource.OPEN = 1; window.EventSource.CONNECTING = 0; window.EventSource.CLOSED = 2;
})();
