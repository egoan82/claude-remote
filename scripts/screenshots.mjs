// Regenerates the README screenshots with fictional demo data (no real sessions, paths or names).
// The API and the terminal WebSocket are mocked, so the server doesn't need to run.
//
//   node scripts/screenshots.mjs [repo-dir] [out-dir]     (defaults: this repo, docs/screenshots)
//
// Needs Playwright with Chromium: `npm i --no-save playwright && npx playwright install chromium`,
// or point PLAYWRIGHT_PATH at an existing playwright / playwright-core folder.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(process.argv[2] || path.join(HERE, '..'));
const OUT = path.resolve(process.argv[3] || path.join(REPO, 'docs/screenshots'));
const require = createRequire(path.join(REPO, 'package.json'));
const load = (m) => { try { return require(m); } catch { return null; } };
const pw = (process.env.PLAYWRIGHT_PATH && load(path.resolve(process.env.PLAYWRIGHT_PATH))) || load('playwright') || load('playwright-core');
if (!pw) { console.error('Playwright not found: npm i --no-save playwright && npx playwright install chromium (or set PLAYWRIGHT_PATH)'); process.exit(1); }
const { chromium } = pw;
fs.mkdirSync(OUT, { recursive: true });
const ORIGIN = 'http://localhost:4999';
const VENDOR = {
  '/vendor/xterm.js': 'node_modules/@xterm/xterm/lib/xterm.js',
  '/vendor/xterm.css': 'node_modules/@xterm/xterm/css/xterm.css',
  '/vendor/addon-fit.js': 'node_modules/@xterm/addon-fit/lib/addon-fit.js',
  '/vendor/highlight.js': 'node_modules/@highlightjs/cdn-assets/highlight.min.js',
  '/vendor/hl-dockerfile.js': 'node_modules/@highlightjs/cdn-assets/languages/dockerfile.min.js',
  '/vendor/hl-nginx.js': 'node_modules/@highlightjs/cdn-assets/languages/nginx.min.js',
  '/vendor/hl-powershell.js': 'node_modules/@highlightjs/cdn-assets/languages/powershell.min.js',
};
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

// ---------------- demo data ----------------
const now = Date.now();
const SESSIONS = [
  { pane: '%1', session: 'acme-shop', account: 'work', tone: 0, target: 'acme-shop:0.0', project: 'acme-shop', title: 'checkout-redesign', cwd: '/home/dev/projects/acme-shop', state: 'waiting', attached: true, activity: now,
    preview: ['Do you want to make this edit to CartSummary.tsx?', '❯ 1. Yes', '  2. Yes, allow all edits during this session', '  3. No, and tell Claude what to do differently'],
    summary: '¿Editar CartSummary.tsx?',
    status: { model: 'Opus 4.5', branch: 'feat/sticky-cart', ctxPct: 42, limit5h: 18, limit7d: 31, cost: '$1.84' },
    prompt: { kind: 'permission', question: 'Do you want to make this edit to CartSummary.tsx?', tool: 'Edit',
      options: ['Yes', 'Yes, allow all edits during this session (shift+tab)', 'No, and tell Claude what to do differently (esc)'] } },
  { pane: '%2', session: 'blog-engine', account: 'personal', tone: 1, target: 'blog-engine:0.0', project: 'blog-engine', title: '', cwd: '/home/dev/projects/blog-engine', state: 'working', attached: false, activity: now - 1000,
    preview: ['● Running the test suite after adding pagination…', '✻ Testing… (34s · ↓ 1.2k tokens · esc to interrupt)'],
    summary: 'Testing… · 34s · 1.2k tokens',
    status: { model: 'Sonnet 4.5', branch: 'feat/cursor-pagination', ctxPct: 67, limit5h: 54, limit7d: 22, cost: '$0.92', mode: 'accept edits on' } },
  { pane: '%5', session: 'mobile-app', account: 'personal', tone: 1, target: 'mobile-app:0.0', project: 'mobile-app', title: 'offline-sync', cwd: '/home/dev/projects/mobile-app', state: 'agents', agents: 2, attached: true, activity: now - 1500,
    preview: ['✻ Waiting for 2 background agents to finish', '  ◯ general-purpose  Writing offline sync tests   2m 10s · ↓ 18.4k tokens', '  ◯ Explore  Mapping the storage layer   48s · ↓ 6.1k tokens'],
    summary: 'general-purpose: Writing offline sync tests',
    status: { model: 'Sonnet 4.5', branch: 'offline-sync', ctxPct: 23, limit5h: 54, cost: '$0.41' } },
  { pane: '%3', session: 'data-pipeline', account: 'work', tone: 0, target: 'data-pipeline:0.0', project: 'data-pipeline', title: '', cwd: '/home/dev/code/data-pipeline', state: 'idle', attached: true, activity: now - 2000,
    preview: ['● Done. The nightly job now retries failed batches.', '>', '  ? for shortcuts'],
    summary: 'Done. The nightly job now retries failed batches.',
    status: { model: 'Opus 4.5', branch: 'main', ctxPct: 12, limit5h: 18, cost: '$0.27' } },
  { pane: '%4', session: 'infra-terraform', account: null, tone: null, target: 'infra-terraform:0.0', project: 'infra-terraform', title: '', cwd: '/home/dev/code/infra-terraform', state: 'term', attached: false, activity: now - 3000,
    summary: '$ terraform plan',
    preview: ['dev@laptop:~/code/infra-terraform$ terraform plan', 'Plan: 2 to add, 1 to change, 0 to destroy.', 'dev@laptop:~/code/infra-terraform$'] },
];
const PROJECTS = ['acme-shop', 'blog-engine', 'data-pipeline', 'design-system', 'dotfiles', 'infra-terraform', 'mobile-app']
  .map((n) => ({ name: n, dir: `/home/dev/${['data-pipeline', 'infra-terraform', 'dotfiles'].includes(n) ? 'code' : 'projects'}/${n}` }));
// Árbol de carpetas falso para el modo «Carpetas» del diálogo de sesión nueva.
const DIRS = {
  '/home/dev': ['code', 'Desktop', 'Documents', 'Downloads', 'notes', 'projects', 'scratch'],
  '/home/dev/projects': ['acme-shop', 'blog-engine', 'design-system', 'mobile-app', 'prototypes'],
};
const SNIPPETS = [
  { id: 'a', name: 'Tests', text: 'npm test -- --watch=false' },
  { id: 'b', name: 'Revisar PR', text: '/code-review high' },
  { id: 'c', name: 'Logs', text: 'docker compose logs -f --tail=100 api' },
];
const day = (d, h, m) => { const x = new Date(now - d * 864e5); x.setHours(h, m, 0, 0); return x.toISOString(); };
const MEM = `[blog-engine] recent context, ${new Date(now).toISOString().slice(0, 10)}\nMode: Code Development (code)\n\nLegend: ●bugfix ◆feature ↻refactor ✓change ○discovery\n\n12 7:02a ◆ Posts API returns plain arrays\n13 7:05a ○ findAll() loads every row\n14 7:20a ✓ Cursor pagination planned`;
const HISTORY = [
  { role: 'note', source: 'claude-mem', title: `[blog-engine] recent context, ${new Date(now).toISOString().slice(0, 10)}`, text: MEM, ts: day(1, 7, 9) },
  { role: 'user', text: 'The posts endpoint returns everything at once. Add cursor pagination to GET /api/posts and keep the old clients working.', ts: day(1, 7, 10) },
  { role: 'assistant', text: 'Let me look at how the posts route and its tests are set up first.', ts: day(1, 7, 11) },
  { role: 'tools', ts: day(1, 7, 11), tools: [
    { name: 'Grep', arg: "router.get('/api/posts'" },
    { name: 'Read', arg: '/home/dev/projects/blog-engine/src/routes/posts.ts' },
    { name: 'Bash', arg: 'npm test -- posts', cmd: 'npm test -- posts' },
  ] },
  { role: 'assistant', text: 'Plan\n\nThe route loads **every** post with `findAll()`. I will:\n\n1. Accept optional `cursor` and `limit` query params\n2. Return `{ items, nextCursor }` only when `cursor` or `limit` is present\n3. Keep the plain array response for old clients\n\n```ts\nconst limit = Math.min(Number(req.query.limit) || 20, 100);\nconst items = await posts.findPage({ after: req.query.cursor, limit: limit + 1 });\nconst nextCursor = items.length > limit ? items.pop().id : null;\nres.json({ items, nextCursor });\n```', ts: day(0, 7, 18) },
  { role: 'tools', ts: day(0, 7, 19), tools: [{ name: 'Edit', arg: '/home/dev/projects/blog-engine/src/routes/posts.ts' }] },
  { role: 'tools', ts: day(0, 7, 21), tools: [{ name: 'Bash', arg: 'cd /home/dev/projects/blog-engine && npm run lint && npm test -- --reporter=dot …',
    cmd: 'cd /home/dev/projects/blog-engine && npm run lint && npm test -- --reporter=dot --coverage | tee /tmp/test.log' }] },
  { role: 'user', text: 'Nice. Also add a Link header?', ts: day(0, 7, 38) },
  { role: 'assistant', text: 'Done — responses now include a `Link: <…?cursor=…>; rel="next"` header when there is a next page.\n\n- 48 tests pass\n- Old clients still get a plain array\n- Added `test/pagination.test.ts`', ts: day(0, 7, 40) },
  { role: 'tools', ts: day(0, 7, 41), tools: [{ name: 'Bash', arg: 'npx playwright screenshot http://localhost:3000/posts /tmp/shots/posts-phone.png', cmd: 'npx playwright screenshot http://localhost:3000/posts /tmp/shots/posts-phone.png' }] },
  { role: 'files', caption: 'The posts page with the new "Load more" button', files: ['/tmp/shots/posts-phone.png', '/tmp/shots/posts-desktop.png'], ts: day(0, 7, 42) },
];
// acme-shop (%1) is waiting on an edit permission: the chat shows the pending diff as a card.
const CART = '/home/dev/projects/acme-shop/src/components/CartSummary.tsx';
const ACME_HISTORY = [
  { role: 'user', text: 'Make the cart summary sticky on mobile and show the item count', ts: day(0, 9, 12) },
  { role: 'assistant', text: "I'll look at how `CartSummary` is rendered first.", ts: day(0, 9, 12) },
  { role: 'tools', ts: day(0, 9, 13), tools: [
    { name: 'Read', arg: CART },
    { name: 'Grep', arg: 'cart-summary' },
    { name: 'Bash', arg: 'npm test -- CartSummary', cmd: 'npm test -- CartSummary' },
  ] },
  { role: 'assistant', text: 'The summary lives inside the scrolling list, so it scrolls away on small screens. I will:\n\n1. Render it as a `<footer>` with `position: sticky` below 640px\n2. Show `items.length` next to the total\n3. Keep the desktop layout as it is', ts: day(0, 9, 14) },
];
const ACME_PENDING = { name: 'Edit', file: CART, diff: [
  { t: '-', s: '<div className="cart-summary">' },
  { t: '+', s: '<footer className="cart-summary sticky">' },
  { t: '+', s: '  <span>{items.length} items</span>' },
  { t: '-', s: '</div>' },
  { t: '+', s: '</footer>' },
] };
const HISTORIES = { '%1': { messages: ACME_HISTORY, pending: ACME_PENDING } };
const CONFIG = { CLAUDE_CMDS: 'claude, claude-work', PROJECT_ROOTS: '~/projects:~/code', ALLOWED_LOGINS: 'dev@example.com', LAPTOP_TERMINAL: 'gnome-terminal --', NOTIFY_ON_STOP: '0' };
// Fake app screenshots that the history "sends" (served by the mocked /api/image).
const POSTS = ['Shipping cursor pagination', 'Why we moved off OFFSET', 'Indexing created_at the right way', 'A tiny Link header helper', 'Testing paginated APIs'];
const postsPage = (wide) => `<html><body style="margin:0;font:16px system-ui,sans-serif;background:#f7f5f1;color:#1d1b18">
<header style="padding:18px 24px;background:#fff;border-bottom:1px solid #e7e2da;font-weight:700;font-size:20px">blog-engine</header>
<main style="max-width:${wide ? 720 : 999}px;margin:0 auto;padding:20px">
${POSTS.map((t, i) => `<article style="background:#fff;border:1px solid #e7e2da;border-radius:12px;padding:16px 18px;margin-bottom:12px"><div style="font-weight:600;font-size:18px">${t}</div><div style="color:#7a736a;font-size:14px;margin-top:6px">${i + 3} min read · dev team</div></article>`).join('')}
<button style="display:block;width:100%;padding:14px;border:0;border-radius:12px;background:#ff7a45;color:#fff;font-size:16px;font-weight:600">Load more</button>
</main></body></html>`;
const IMAGES = {};
const E = '\x1b[';
const TERM = [
  `${E}38;5;209m✻${E}0m ${E}1mWelcome to Claude Code${E}0m`, '',
  `  ${E}2m/help for help · cwd: ~/projects/acme-shop${E}0m`, '',
  `${E}2m>${E}0m Make the cart summary sticky on mobile`, '',
  `${E}38;5;209m●${E}0m I'll make CartSummary.tsx a sticky footer.`, '',
  `${E}38;5;209m●${E}0m ${E}1mUpdate${E}0m(src/components/CartSummary.tsx)`,
  `  ⎿  Updated with ${E}32m12 additions${E}0m and ${E}31m3 removals${E}0m`,
  `     ${E}32m+  <footer className="cart-summary sticky">${E}0m`,
  `     ${E}32m+    <span>{items.length} items</span>${E}0m`, '',
  `${E}38;5;209m●${E}0m ${E}1mBash${E}0m(npm test -- CartSummary)`,
  `  ⎿  ${E}32mPASS${E}0m CartSummary.test.tsx (6 tests)`, '',
  `${E}38;5;209m●${E}0m Now the sticky footer:`, '',
  `${E}1m Edit file${E}0m src/components/CartSummary.tsx`,
  `  ${E}31m12 -  <div className="cart-summary">${E}0m`,
  `  ${E}32m12 +  <footer className="cart-summary sticky">${E}0m`,
  `  ${E}32m13 +    <span>{items.length} items</span>${E}0m`, '',
  ` Do you want to make this edit to CartSummary.tsx?`,
  ` ${E}36m❯ 1. Yes${E}0m`,
  `   2. Yes, allow all edits during this session (shift+tab)`,
  `   3. No, and tell Claude what to do differently (esc)`,
].join('\r\n');
const box = (lines) => [`${E}2m╭────────────────────────────────────╮${E}0m`, `${E}2m│${E}0m > ${E}2m                                 │${E}0m`, `${E}2m╰────────────────────────────────────╯${E}0m`, `  ${E}2m${lines}${E}0m`];
const TERMS = {
  '%1': TERM,
  '%2': [`${E}2m>${E}0m Add cursor pagination to GET /api/posts`, '',
    `${E}38;5;209m●${E}0m ${E}1mUpdate${E}0m(src/routes/posts.ts)`, `  ⎿  Updated with ${E}32m18 additions${E}0m and ${E}31m4 removals${E}0m`, '',
    `${E}38;5;209m●${E}0m Running the test suite after adding pagination…`, '',
    `${E}38;5;209m✻${E}0m Testing… ${E}2m(34s · ↓ 1.2k tokens · esc to interrupt)${E}0m`, '', ...box('⏵⏵ accept edits on')].join('\r\n'),
  '%5': [`${E}2m>${E}0m Write tests for the offline sync queue`, '',
    `${E}38;5;209m●${E}0m Launching 2 agents in parallel.`, '',
    `${E}38;5;209m✻${E}0m Waiting for 2 background agents to finish`,
    `  ${E}2m◯${E}0m general-purpose  Writing offline sync tests`, `  ${E}2m◯${E}0m Explore  Mapping the storage layer`, '', ...box('? for shortcuts')].join('\r\n'),
  '%3': [`${E}2m>${E}0m Retry failed batches in the nightly job`, '',
    `${E}38;5;209m●${E}0m ${E}1mBash${E}0m(pytest tests/test_nightly.py)`, `  ⎿  ${E}32m14 passed${E}0m in 3.2s`, '',
    `${E}38;5;209m●${E}0m Done. The nightly job now retries failed batches.`, '', ...box('? for shortcuts')].join('\r\n'),
  '%4': [`${E}32mdev@laptop${E}0m:${E}34m~/code/infra-terraform${E}0m$ terraform plan`, 'Plan: 2 to add, 1 to change, 0 to destroy.', `${E}32mdev@laptop${E}0m:${E}34m~/code/infra-terraform${E}0m$ `].join('\r\n'),
};
// What is left on screen after /exit: Claude's exit summary and the shell prompt.
const RESUME_ID = '5f3c9a1e-7b2d-4e8a-9c61-2d0b8f4a7e13';
const TERM_ENDED = [
  `${E}2m>${E}0m /exit`,
  `  ⎿  ${E}2mGoodbye!${E}0m`, '',
  `${E}2mResume this session with:${E}0m`,
  `claude --resume ${RESUME_ID}`,
  `${E}32mdev@laptop${E}0m:${E}34m~/code/data-pipeline${E}0m$ `,
].join('\r\n');

// Office view: a fixed snapshot sent once over /api/office/watch (SSE). Same demo projects as the list.
const osub = (id, type, tool, running = true) => ({ id, type, parent: null, depth: 1, model: 'demo', background: true, running, tool, startedAt: now - 60000, activeAt: now });
const osess = (id, wing, name, state, extra = {}) => ({ id, pid: 0, wing, name, project: name, cwd: `/home/dev/projects/${name}`, kind: 'interactive', status: state === 'idle' ? 'idle' : 'busy', tmux: `${name}:0.0`, pane: extra.pane || '', startedAt: now - 3600e3, activeAt: now - 2000, tool: null, subagents: [], state, ...extra });
const OFFICE = {
  at: now,
  wings: [{ id: 'work', dir: '/home/dev/.claude-work' }, { id: 'personal', dir: '/home/dev/.claude' }],
  sessions: [
    osess('s1', 'work', 'acme-shop', 'waiting', { pane: '%1', wait: { kind: 'permission', since: now - 40000 } }),
    osess('s2', 'work', 'payments-api', 'agents', { tool: 'Agent', subagents: [osub('a1', 'Explore', 'Grep'), osub('a2', 'general-purpose', 'Bash'), osub('a3', 'Plan', null)] }),
    osess('s3', 'work', 'design-system', 'working', { tool: 'Edit' }),
    osess('s4', 'personal', 'blog-engine', 'working', { pane: '%2', tool: 'Bash' }),
    osess('s5', 'personal', 'mobile-app', 'agents', { pane: '%5', tool: 'Agent', subagents: [osub('b1', 'general-purpose', 'Write'), osub('b2', 'Explore', 'Read')] }),
    osess('s6', 'personal', 'data-pipeline', 'waiting', { pane: '%3', wait: { kind: 'question', since: now - 15000 } }),
    osess('s7', 'personal', 'dotfiles', 'idle'),
  ],
  messages: [
    { from: 's3', to: 's2', fromName: 'design-system', toName: 'payments-api', ts: now - 90000, delivered: true },
    { from: 's2', to: 's3', fromName: 'payments-api', toName: 'design-system', ts: now - 30000, delivered: true, reply: true },
  ],
};

// ---------------- mocked server ----------------
async function setup(page, { sessions = SESSIONS, term } = {}) {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const u = new URL(route.request().url());
    const p = u.pathname;
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (p === '/api/sessions') return json(sessions);
    const hist = p.match(/^\/api\/panes\/([^/]+)\/history$/);
    if (hist) return json(HISTORIES[decodeURIComponent(hist[1])] || { messages: HISTORY, pending: null });
    if (p === '/api/office/watch') return route.fulfill({ status: 200, contentType: 'text/event-stream', body: `retry: 600000\n\ndata: ${JSON.stringify(OFFICE)}\n\n` });
    if (/\/watch$/.test(p)) return route.fulfill({ status: 204, body: '' }); // SSE: no live updates in the demo
    if (p === '/api/config') return json(CONFIG);
    if (p === '/api/push/prefs') return json({ subscribed: true, stop: false });
    if (/\/relaunch$/.test(p)) return json({ cmd: 'claude', resume: RESUME_ID });
    if (p === '/api/projects') return json(PROJECTS);
    if (p === '/api/dirs') {
      const d = (u.searchParams.get('path') || '~').replace(/^~/, '/home/dev');
      return json({ path: d, parent: d === '/' ? null : path.dirname(d), dirs: DIRS[d] || [] });
    }
    if (p === '/api/favorites') return json([]);
    if (p === '/api/version') return json({ version: '0.1.0', commit: 'a1b2c3d' });
    if (p === '/api/commands') return json(['claude', 'claude --continue']);
    if (p === '/api/snippets') return json(SNIPPETS);
    if (p === '/api/image') { const img = IMAGES[u.searchParams.get('path')]; return img ? route.fulfill({ status: 200, contentType: 'image/png', body: img }) : json({ error: 'no encontrado' }, 404); }
    if (p.startsWith('/api/')) return json({});
    const file = VENDOR[p] ? path.join(REPO, VENDOR[p]) : path.join(REPO, 'public', p === '/' ? 'index.html' : p);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  await page.routeWebSocket(/\/ws\?/, (ws) => {
    const pane = new URL(ws.url()).searchParams.get('pane');
    setTimeout(() => ws.send(term || TERMS[pane] || TERM), 300);
    ws.onMessage(() => {});
  });
}

const browser = await chromium.launch();
for (const [file, wide] of [['/tmp/shots/posts-phone.png', false], ['/tmp/shots/posts-desktop.png', true]]) {
  const ctx = await browser.newContext({ viewport: wide ? { width: 1280, height: 800 } : { width: 390, height: 760 }, deviceScaleFactor: wide ? 1 : 2 });
  const page = await ctx.newPage();
  await page.setContent(postsPage(wide));
  IMAGES[file] = await page.screenshot();
  await ctx.close();
}
const FONTS = ['400 16px "IBM Plex Sans"', '500 16px "IBM Plex Sans"', '600 16px "IBM Plex Sans"', '700 16px "IBM Plex Sans"', '400 16px "IBM Plex Mono"', '500 16px "IBM Plex Mono"', '600 16px "IBM Plex Mono"'];
const shot = async (name, { phone = true, sessions, term, act } = {}) => {
  const ctx = await browser.newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', locale: 'es', colorScheme: 'dark' }
    : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'es', colorScheme: 'dark' });
  // Dark theme, terminal view, no remembered tabs: every shot starts from the same state.
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('demo-init')) return;
    sessionStorage.setItem('demo-init', '1');
    Object.entries({ theme: 'dark', darkTerm: '1', sessionView: 'term', openTabs: '[]', listFilter: 'all', splitLayout: 'grid', hideTools: '0' }).forEach(([k, v]) => localStorage.setItem(k, v));
  });
  const page = await ctx.newPage();
  await setup(page, { sessions, term });
  await page.goto(`${ORIGIN}/`);
  await page.waitForSelector('#sessions li');
  // IBM Plex comes from Google Fonts: load every weight before xterm measures its cells.
  await page.evaluate((f) => Promise.all(f.map((x) => document.fonts.load(x))).then(() => document.fonts.ready), FONTS);
  if (act) await act(page);
  if (!phone) await page.mouse.move(1279, 799); // no hover leftovers on the sidebar cards
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await ctx.close();
};
// Sessions open in chat by default, so the terminal is picked explicitly.
const openTerm = async (page, pane = '%1') => { await page.click(`#sessions .card[data-pane="${pane}"]`); await page.click('#view-seg [data-view="term"]'); await page.waitForSelector('#term-view:not(.hidden) .xterm'); await page.waitForTimeout(900); };
// Chat view (sibling of the terminal inside #term-view), switched with the Terminal | Chat segment.
const openChat = async (page, { pane = '%1', scroll = 'bottom', expand = false } = {}) => {
  await openTerm(page, pane);
  await page.click('#view-seg [data-view="chat"]');
  await page.waitForSelector('#history-chat:not(.hidden) .msg');
  if (pane === '%1') await page.waitForSelector('#perm');
  if (expand) await page.evaluate(() => document.querySelectorAll('#history-chat details.msg.tools').forEach((d) => { if (d.querySelector('.cmd')) d.open = true; }));
  await page.waitForTimeout(300);
  await page.evaluate((s) => { const c = document.querySelector('#history-chat'); c.scrollTop = s === 'top' ? 0 : c.scrollHeight; }, scroll);
};

await shot('phone-list');
await shot('phone-empty', { sessions: [] });
await shot('phone-new-session', { act: async (p) => { await p.click('#btn-new'); await p.waitForSelector('#project-list li'); await p.fill('#new-search', 'shop'); await p.dispatchEvent('#new-search', 'input'); await p.click('#project-list li[data-dir]'); } });
await shot('phone-new-folder', { act: async (p) => { await p.click('#btn-new'); await p.waitForSelector('#project-list li'); await p.click('#pick-mode [data-mode=dirs]'); await p.click('#project-list li[data-dir="/home/dev/projects"]'); await p.waitForSelector('#project-list li[data-dir$="/prototypes"]'); await p.mouse.move(0, 0); await p.evaluate(() => document.querySelectorAll('#new, #new *').forEach((el) => { el.scrollTop = 0; })); } });
await shot('phone-terminal', { act: (p) => openTerm(p) });
await shot('phone-history', { act: (p) => openChat(p, { pane: '%2', scroll: 'top' }) });
await shot('phone-chat', { act: (p) => openChat(p) });
await shot('phone-snippets', { act: async (p) => { await openTerm(p); await p.click('#btn-snippets'); await p.waitForSelector('#snippet-list li[data-id]'); } });
await shot('phone-settings', { act: async (p) => { await p.click('#btn-settings-m'); await p.waitForSelector('#set-config .kv'); } });
await shot('phone-help', { act: async (p) => { await p.click('#btn-settings-m'); await p.click('#btn-help'); await p.waitForSelector('#help-body li'); } });
const ENDED = SESSIONS.map((s) => (s.pane === '%3' ? { ...s, state: 'ended', status: undefined, summary: 'Toca para retomar o empezar otra', preview: ['Resume this session with:', `claude --resume ${RESUME_ID}`, 'dev@laptop:~/code/data-pipeline$'] } : s));
await shot('phone-viewer', { act: async (p) => { await openChat(p, { pane: '%2' }); await p.waitForTimeout(400); await p.click('#history-chat .thumb'); await p.waitForFunction(() => document.querySelector('#viewer-img').naturalWidth > 0); } });
await shot('phone-ended', { sessions: ENDED, term: TERM_ENDED, act: async (p) => { await p.click('.card[data-pane="%3"]'); await p.waitForSelector('#relaunch:not(.hidden)'); await p.waitForTimeout(600); } });
await shot('phone-switcher', { act: async (p) => { await openTerm(p, '%2'); await p.click('#btn-switch'); await p.waitForSelector('#switch-list li'); } });
await shot('desktop-list', { phone: false });
await shot('desktop-terminal', { phone: false, act: (p) => openTerm(p) });
await shot('desktop-split', { phone: false, act: async (p) => { for (const pane of ['%2', '%5', '%3', '%1']) await openTerm(p, pane); await p.click('#btn-split'); await p.waitForFunction(() => document.querySelectorAll('#tiles .xterm').length >= 4); await p.waitForTimeout(1200); } });
await shot('desktop-history', { phone: false, act: (p) => openChat(p, { expand: true }) });
// Office: the live map of every session (fitted to the window on desktop), its list view and the phone layout.
const openOffice = async (page, mode) => {
  await page.locator('#btn-office:visible, #btn-office-m:visible').first().click();
  await page.waitForSelector('#office-svg .room[data-id="s1"]');
  if (mode === 'list') { await page.click('#office-mode [data-mode="list"]'); await page.waitForSelector('#office-list:not(.hidden) section'); }
  await page.waitForTimeout(1500);
};
await shot('desktop-office', { phone: false, act: (p) => openOffice(p) });
await shot('desktop-office-light', { phone: false, act: async (p) => { await p.evaluate(() => { localStorage.setItem('officeTheme', 'light'); applyTheme(); }); await openOffice(p); } });
await shot('phone-office', { act: (p) => openOffice(p) });
await shot('phone-office-list', { act: (p) => openOffice(p, 'list') });

// Hero: list, terminal and chat (with the permission card) on a dark background.
const b64 = (n) => fs.readFileSync(path.join(OUT, `${n}.png`)).toString('base64');
const ctx = await browser.newContext({ viewport: { width: 1400, height: 760 } });
const page = await ctx.newPage();
await page.setContent(`<html><body style="margin:0;width:1400px;height:760px;background:radial-gradient(ellipse at 50% 110%,#0f3a33 0%,#0c0f13 58%);display:flex;align-items:center;justify-content:center;gap:44px">
${['phone-list', 'phone-terminal', 'phone-chat'].map((n, i) => `<div style="width:300px;height:650px;border-radius:38px;padding:8px;background:#12161b;box-shadow:0 30px 60px rgba(0,0,0,.6),0 0 0 2px #242b33;${i === 1 ? 'transform:translateY(-26px)' : ''}"><img src="data:image/png;base64,${b64(n)}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:30px"></div>`).join('')}
</body></html>`);
await page.waitForTimeout(300);
await page.screenshot({ path: path.join(OUT, 'hero.png') });
await browser.close();
console.log('ok', fs.readdirSync(OUT).join(' '));
