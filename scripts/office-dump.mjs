// Muestra lo que ve la vista «Oficina» ahora (o lo vigila con --watch): sesiones, subagentes y mensajes.
// Uso: node scripts/office-dump.mjs [--watch] [--json]
import * as office from '../lib/office.js';

const args = new Set(process.argv.slice(2));
const hhmm = (t) => (t ? new Date(t).toTimeString().slice(0, 8) : '--:--:--');

function show() {
  const o = office.snapshot();
  if (args.has('--json')) return console.log(JSON.stringify(o, null, 2));
  console.log(`\n== ${hhmm(o.at)} · alas: ${o.wings.map((w) => w.id).join(', ')}`);
  for (const s of o.sessions) {
    console.log(`[${s.wing}] ${s.name}  estado=${s.state}${s.tool ? ` tool=${s.tool}` : ''}  pid=${s.pid}  activo=${hhmm(s.activeAt)}`);
    for (const a of s.subagents) console.log(`   ${'  '.repeat(a.depth - 1)}└ ${a.type}${a.parent ? ` (hijo de ${a.parent.slice(0, 6)})` : ''} ${a.running ? `corre${a.tool ? ` · ${a.tool}` : ''}` : 'terminó'}`);
  }
  for (const m of o.messages.slice(-8)) console.log(`   ${hhmm(m.ts)} ${m.fromName} ${m.reply ? '↩' : '✉'}→ ${m.toName}${m.delivered ? '' : ' (en camino)'}`);
}

show();
if (args.has('--watch')) setInterval(show, 2000);
