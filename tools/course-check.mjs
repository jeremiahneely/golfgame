/**
 * Says in one page what a course still needs, or what a pull request with a course changes.
 *
 *     node tools/course-check.mjs <id>                     everything a course must have, its own tests and the type check, about 20 s
 *     node tools/course-check.mjs --review <base> [head]   what changed between two commits, without running any of it
 *
 * The second reads the changes through git alone, so it is safe on a stranger's branch when this file itself comes from `main`. It sorts
 * them into the course's own files, the lists every course adds a line to, and everything else, and points out code worth a close look.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';

const MB = 1024 * 1024, LIMIT = 6 * MB, PICTURES = ['view', 'view-tall', 'golfer', 'golfer-tall', 'thumb'];

/** Files that belong to one course and to nothing else. */
const own = (id) => [
  `tools/courses/${id}.py`, `tools/courses/${id}.md`, `tools/courses/${id}-map.json`, `tools/courses/${id.replaceAll('-', '_')}_survey.py`, `public/assets/${id}.json`, `public/assets/${id}.b64.txt`,
  `src/courses/${id}.json`, `src/courses/${id}.ts`, `src/courses/${id}-clubhouse.ts`, `src/courses/planting/${id}.json`, `src/menu/maps/${id}.json`, `test/courses/${id}.ts`, ...PICTURES.map((p) => `public/menu/${id}-${p}.webp`),
];
/** Lists that every new course adds a few lines to. */
const LISTS = ['src/course/bars.ts', 'src/tour/events.ts', 'src/course/weather.ts', 'src/course/climate.json', 'src/course/walking.ts', 'src/menu/places.ts', 'src/menu/menu-data.json', 'test/cards.ts', 'test/every-course.ts', 'test/walking.test.ts', 'tools/climate.py', 'tools/roads.py', 'tools/menu-pictures.mjs', 'README.md'];
/** Lists that are written by a tool, so that a changed line says nothing. */
const WRITTEN = ['src/menu/menu-data.json', 'src/course/climate.json'];

/** Code that a course has no need of. */
const ODD = [
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/, 'talks to the network'], [/\beval\b|\bnew Function\b|\.constructor\s*\(/, 'runs text as code'], [/\bimport\s*\(/, 'loads code on the fly'],
  [/\b(localStorage|sessionStorage|indexedDB|cookie|navigator|serviceWorker|clipboard)\b/, 'reads the player\'s browser'], [/\b(innerHTML|outerHTML|insertAdjacentHTML|createElement|document)\b/, 'touches the page'], [/(?<![.\w])window\s*[.[]|\b(globalThis|postMessage)\b/, 'reaches outside its module'],
  [/\b(subprocess|child_process|os\.(system|popen|environ)|process\.env|pickle|__import__|spawn)\b|(?<!\.)\bexec\w*\s*\(/, 'runs programs or reads the machine'], [/\ballow_pickle\b/, 'loads files that can carry code'], [/https?:\/\//, 'names an address'], [/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/, 'has invisible characters'],
  [/<\s*(script|img|svg|iframe|object|a)\b|\bon(error|load|click)\s*=|javascript:/i, 'holds markup'],
  [/(api[_-]?key|secret|token|password)\s*[:=]/i, 'looks like a credential'], [/ignore (all|any|previous|the above)|you are an? (AI|agent|assistant)|approve this|safe to merge/i, 'speaks to whoever reviews it'],
];

/** What is odd in notes and data too. */
const ANYWHERE = /invisible|reviews|markup|credential/;

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * MB });
const size = (n) => (n > MB / 10 ? `${(n / MB).toFixed(1)} MB` : `${Math.ceil(n / 1024)} kB`);

function review(base, head = 'HEAD') {
  const from = git('merge-base', base, head).trim(), z = git('diff', '--name-status', '--no-renames', '-z', from, head).split('\0'), files = []; for (let i = 0; i + 1 < z.length; i += 2) files.push({ kind: z[i], path: z[i + 1] });
  const listed = git('ls-tree', '--name-only', head, 'src/courses/').split('\n').filter((p) => p.endsWith('.json')).map((p) => p.slice(12, -5)), named = files.map((f) => f.path);
  const ids = listed.filter((id) => own(id).some((p) => named.includes(p))), mine = new Set(ids.flatMap(own)), fresh = ids.filter((id) => files.some((f) => f.kind === 'A' && f.path === `src/courses/${id}.json`));
  const weigh = (path) => Number(git('cat-file', '-s', `${head}:${path}`)), out = [], look = [];
  // Links, programs and submodules have no place in a course.
  const modes = Object.fromEntries(git('ls-tree', '-r', '-z', head).split('\0').filter(Boolean).map((l) => [l.slice(l.indexOf('\t') + 1), l.slice(0, 6)]));
  const about = (f) => { const [plus, minus] = git('diff', '--numstat', '--no-renames', from, head, '--', f.path).split('\t'); return plus === '-' ? 'a picture or other data' : `+${plus} −${minus}`; };
  out.push(`Courses: ${ids.map((id) => `${id}${fresh.includes(id) ? ' (new)' : ' (changed)'}`).join(', ') || 'none'}`, `Commits: ${git('rev-list', '--count', `${from}..${head}`).trim()}, files: ${files.length}`);
  for (const id of ids) {
    const all = [`public/assets/${id}.json`, `public/assets/${id}.b64.txt`].filter((p) => modes[p]).reduce((a, p) => a + weigh(p), 0); out.push(`${id}: the player downloads ${size(all)}${all > LIMIT ? ', OVER the 6 MB limit' : ''}`);
    const lacking = own(id).filter((p) => /\.(md|webp)$|assets|maps|tools\/courses\/[^_]*\.py$/.test(p) && !modes[p]); if (lacking.length) out.push(`${id}: MISSING ${lacking.join(', ')}`);
  }
  const lists = files.filter((f) => LISTS.includes(f.path) && !mine.has(f.path)), rest = files.filter((f) => !mine.has(f.path) && !LISTS.includes(f.path));
  out.push('', `Lists every course joins: ${lists.map((f) => `${f.path} ${about(f)}`).join('; ') || 'none'}`, '', rest.length ? `ANYTHING ELSE, which a course should not need (${rest.length}):` : 'Nothing else is changed.');
  for (const f of rest.slice(0, 60)) out.push(`  ${{ A: 'new', D: 'DELETED', M: 'changed' }[f.kind] ?? f.kind} ${f.path} ${f.kind === 'D' ? '' : about(f)}`); if (rest.length > 60) out.push(`  and ${rest.length - 60} more`);
  for (const f of files) {
    if (f.kind !== 'D' && !['100644', '100755'].includes(modes[f.path])) look.push(`${f.path} is a link or a submodule`); if (f.kind === 'D') { if (!rest.includes(f)) look.push(`${f.path} is deleted`); continue; }
    if (WRITTEN.includes(f.path) || /\.(webp|png|jpg|glb|ogg|mp3|b64\.txt)$/.test(f.path)) continue;
    const data = /^(public|src\/courses|src\/menu\/maps)\/.*\.json$|-map\.json$/.test(f.path); let line = 0;
    const lines = git('diff', '-U0', '--no-renames', '--text', from, head, '--', f.path).split('\n'), seen = new Map();
    // A list may grow, but nothing that was on it should go.
    if (LISTS.includes(f.path)) { const words = (sign) => lines.filter((l) => l.startsWith(sign) && !l.startsWith(sign.repeat(3))).join('\n').match(/[\w.'-]+/g)?.map((w) => w.replace(/^[-+]/, '')) ?? [], now = new Set(words('+')), gone = [...new Set(words('-'))].filter((w) => w && !now.has(w)); if (gone.length) look.push(`${f.path}: taken off the list: ${gone.slice(0, 14).join(' ')}`); }
    for (const l of lines) {
      const at = /^@@ -\S+ \+(\d+)/.exec(l); if (at) { line = Number(at[1]) - 1; continue; }
      if (!l.startsWith('+') || l.startsWith('+++')) continue; line++;
      for (const [what, why] of ODD) { const m = what.exec(l); if (!m || (/\.md$/.test(f.path) && !ANYWHERE.test(why)) || (data && !ANYWHERE.test(why) && why !== 'names an address')) continue; const k = seen.get(why); if (k) k.push(line); else { seen.set(why, [line]); look.push({ why, lines: seen.get(why), path: f.path, text: l.slice(Math.max(1, m.index - 30), m.index + 70).trim() }); } }
      if (!data && l.length > 6000) look.push(`${f.path}:${line} is ${l.length} characters long; hidden code?`);
    }
  }
  out.push('', look.length ? `Look closely at these ${look.length}:` : 'No odd code found.', ...look.slice(0, 50).map((l) => (typeof l === 'string' ? `  ${l}` : `  ${l.path}:${l.lines.slice(0, 8).join(',')}${l.lines.length > 8 ? '…' : ''} ${l.why}: ${l.text}`))); if (look.length > 50) out.push(`  and ${look.length - 50} more`);
  out.push('', 'This finds the usual, not everything. Read the course\'s own .ts and .py files, and every line of a list, before saying that they are safe.');
  console.log(out.join('\n'));
}

async function complete(id) {
  const has = (path, what) => (existsSync(path) && readFileSync(path, 'utf8').includes(what)), need = [];
  const want = (ok, what, how) => { if (!ok) need.push(`${what}\n    → ${how}`); };
  want(existsSync(`tools/courses/${id}.py`), 'a config', `write tools/courses/${id}.py`);
  want(existsSync(`src/courses/${id}.json`) && existsSync(`public/assets/${id}.b64.txt`), 'fetched data', `python3 tools/fetch_course.py ${id}`);
  want(existsSync(`tools/courses/${id}.md`), 'notes', `write tools/courses/${id}.md: sources, licences, what is guessed`);
  want(has('tools/roads.py', `'${id}'`), 'a map projection for its roads', `add it to FRAMES in tools/roads.py, then python3 tools/roads.py ${id}`);
  want(has('src/course/bars.ts', `'${id}'`), 'a clubhouse bar', 'add it to src/course/bars.ts');
  want(has('src/course/weather.ts', `'${id}'`), 'a climate', 'add it to PLACES in src/course/weather.ts; a new climate also needs tools/climate.py');
  want(has('src/tour/events.ts', `'${id}'`) || has('src/tour/events.ts', `  ${id}:`), 'a tournament', 'add an invented one to src/tour/events.ts');
  want(has('test/cards.ts', `'${id}'`) || has('test/cards.ts', `  ${id}:`), 'its scorecard in the tests', 'add it to test/cards.ts');
  want(existsSync(`src/menu/maps/${id}.json`), 'the menus\' data', `MENU_COURSES=${id} npm run assets:menu`);
  want(new RegExp(`['" ]${id}['"]?: \\[`).test(readFileSync('tools/menu-pictures.mjs', 'utf8')), 'a line for its pictures', 'add it to SHOTS in tools/menu-pictures.mjs');
  const short = PICTURES.filter((p) => !existsSync(`public/menu/${id}-${p}.webp`)); want(!short.length, `menu pictures (${short.join(', ')})`, 'tools/menu-pictures.mjs, then tools/menu-pictures.py');
  want(has('README.md', `${JSON.parse(existsSync(`src/courses/${id}.json`) ? readFileSync(`src/courses/${id}.json`, 'utf8') : '{}').name}`), 'a mention in README.md', 'a short section under "What is measured and what is inferred"');
  const all = [`public/assets/${id}.json`, `public/assets/${id}.b64.txt`].filter(existsSync).reduce((a, p) => a + statSync(p).size, 0); want(all <= LIMIT, `to be lighter: ${size(all)} to download, 6 MB at most`, 'a larger cell or a tighter extent');
  console.log(need.length ? `${id} still needs:\n  ${need.join('\n  ')}` : `${id} has every part a course needs (${size(all)} to download).`);
  if (!existsSync(`src/courses/${id}.json`)) return process.exit(1);
  const run = (name, args, env = {}) => new Promise((done) => { const p = spawn('npx', args, { env: { ...process.env, ...env, NO_COLOR: '1' } }); let text = ''; p.stdout.on('data', (d) => (text += d)); p.stderr.on('data', (d) => (text += d)); p.on('close', (code) => done({ name, code, text })); });
  const ran = await Promise.all([run('types', ['tsc', '--noEmit']), run('tests', ['vitest', 'run', 'every-course'], { COURSE: id })]);
  for (const { name, code, text } of ran) { if (!code) { console.log(`${name}: pass`); continue; } const lines = text.split('\n').filter((l) => (name === 'types' ? /error TS/ : /^\s*[×✗]|AssertionError|Error:/).test(l)); console.log(`${name}: FAIL\n${[...new Set(lines)].slice(0, 40).map((l) => `  ${l.trim().slice(0, 700)}`).join('\n')}`); }
  process.exit(need.length || ran.some((r) => r.code) ? 1 : 0);
}

const [, , first, ...more] = process.argv;
if (!first || (first === '--review' && !more[0])) { console.error('usage: node tools/course-check.mjs <id> | --review <base> [head]'); process.exit(1); }
if (first === '--review') review(...more); else await complete(first);
