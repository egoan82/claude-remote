// Skills que ve una sesión de Claude Code, leídas de los SKILL.md en disco (como el /skills de la terminal,
// que en el chat no se ve porque es un menú interactivo). Fuentes: <config>/skills, .claude/skills del
// proyecto (y de sus carpetas padre) y los plugins activos de esa cuenta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TTL = 30_000;
const cache = new Map();

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// Encabezado YAML mínimo: name y description, con valores entre comillas o en bloque (| o >).
function frontmatter(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8').slice(0, 8192); } catch { return null; }
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const out = {};
  const lines = m[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([\w-]+):\s*(.*)$/);
    if (!kv || !['name', 'description'].includes(kv[1])) continue;
    let v = kv[2].trim();
    if (/^[|>][-+]?$/.test(v)) {
      const block = [];
      while (i + 1 < lines.length && (/^\s/.test(lines[i + 1]) || !lines[i + 1].trim())) block.push(lines[++i].trim());
      v = block.join(' ').trim();
    } else if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    out[kv[1]] = v.replace(/\s+/g, ' ');
  }
  return out;
}

function scan(dir, source, prefix = '') {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  const list = [];
  for (const d of names) {
    const file = path.join(dir, d, 'SKILL.md');
    if (!fs.existsSync(file)) continue;   // sigue enlaces simbólicos
    const fm = frontmatter(file);
    if (!fm) continue;
    // Se invoca por el nombre de la carpeta (algunos plugins ponen en name un título con espacios).
    const name = fm.name && /^[\w.:-]+$/.test(fm.name) ? fm.name : d;
    list.push({ name: prefix + name, description: fm.description || '', source });
  }
  return list;
}

function pluginSkills(config, cwd) {
  const enabled = readJson(path.join(config, 'settings.json'))?.enabledPlugins || {};
  const installed = readJson(path.join(config, 'plugins', 'installed_plugins.json'))?.plugins || {};
  const list = [];
  for (const [key, entries] of Object.entries(installed)) {
    if (!enabled[key]) continue;
    // Una instalación de usuario, o la del proyecto si la sesión está dentro de él.
    const inst = (entries || []).find((e) => e.scope === 'project' && cwd && (cwd + '/').startsWith(e.projectPath + '/'))
      || (entries || []).find((e) => e.scope !== 'project');
    if (!inst?.installPath) continue;
    const plugin = key.split('@')[0];
    const roots = [inst.installPath, inst.entryDeclarations?.relativeSource && path.join(inst.installPath, inst.entryDeclarations.relativeSource)];
    const seen = new Set();
    for (const r of roots.filter(Boolean)) {
      for (const s of scan(path.join(r, 'skills'), `plugin ${plugin}`, `${plugin}:`)) {
        if (!seen.has(s.name)) { seen.add(s.name); list.push(s); }
      }
    }
  }
  return list;
}

// .claude/skills del proyecto: desde la carpeta de la sesión hacia arriba, sin incluir el home (ese es el de usuario).
function projectSkills(cwd) {
  if (!cwd) return [];
  const home = os.homedir();
  const list = [];
  for (let d = path.resolve(cwd); d !== home && d !== path.dirname(d); d = path.dirname(d)) {
    list.push(...scan(path.join(d, '.claude', 'skills'), 'proyecto'));
  }
  return list;
}

export function list(config, cwd) {
  const key = `${config}\0${cwd || ''}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.list;
  const all = [...projectSkills(cwd), ...scan(path.join(config, 'skills'), 'usuario'), ...pluginSkills(config, cwd)];
  const seen = new Set();
  const out = all.filter((s) => !seen.has(s.name) && seen.add(s.name)).sort((a, b) => a.name.localeCompare(b.name));
  cache.set(key, { at: Date.now(), list: out });
  return out;
}
