/* ---------------------------------------------------------------------------
   tools/extract.mjs — pull the game's module script out of index.html

   index.html is the whole game: markup, CSS and one <script type="module">.
   The offline still renderer (tools/still.mjs) needs that script as a module
   it can import, so this writes it to tools/.build/game.mjs with the WebGL
   renderer stubbed out — the renderer draws with its own software rasteriser,
   never with WebGL.

   Usage:
     node tools/extract.mjs                     # writes tools/.build/game.mjs
     node tools/extract.mjs out.mjs             # or wherever you like
     node tools/extract.mjs out.mjs other.html  # check some other build
   It also parses the result with acorn and prints the line count, so it doubles
   as the syntax check.
   ------------------------------------------------------------------------- */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, '.build', 'game.mjs');
const input = process.argv[3] ? path.resolve(process.argv[3]) : path.join(repo, 'index.html');

const html = fs.readFileSync(input, 'utf8');
const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!m) { console.error('no module script found in index.html'); process.exit(1); }

let src = m[1];
/* the headless run never touches WebGL, so the renderer becomes a stub that
   swallows setSize/render and reports sane capabilities */
src = src.replace('new THREE.WebGLRenderer(', 'makeStubRenderer(');
src = 'const makeStubRenderer = () => ({ setPixelRatio(){}, setSize(){}, render(){}, '
  + 'capabilities:{ getMaxAnisotropy: () => 8 }, shadowMap:{}, outputColorSpace:null, '
  + 'toneMapping:null, toneMappingExposure:1 });\n' + src;

/* No Node-only globals may survive into the page. The game runs in a browser;
   the offline renderer runs in Node, and that asymmetry once hid a `process.env`
   probe that crashed buildTerrain on load while every still looked fine. So the
   extractor is the gate: strip the comments, then refuse to emit a module that
   reaches for something only Node has. */
const BAD = [
  [/\bprocess\s*\.\s*(env|argv|exit|stdout|stderr|cwd|platform|versions|on|nextTick)\b/, 'process'],
  [/\brequire\s*\(/, 'require()'],
  [/\b__dirname\b|\b__filename\b/, '__dirname / __filename'],
  [/\bmodule\s*\.\s*exports\b/, 'module.exports'],
  [/\bBuffer\s*\.\s*(from|alloc|concat)\b/, 'Buffer'],
  [/\bglobalThis\s*\.\s*process\b/, 'globalThis.process']
];
const stripped = src
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
  .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1);
const offenders = [];
for (const [re, label] of BAD) {
  const probe = new RegExp(re.source, 'g');
  let m;
  while ((m = probe.exec(stripped))) {
    const line = stripped.slice(0, m.index).split('\n').length;
    offenders.push(`${label} at index.html line ~${line}`);
  }
}
if (offenders.length) {
  console.error('BROWSER-UNSAFE: the module script reaches for Node-only globals');
  for (const o of offenders) console.error('  ' + o);
  console.error('index.html runs in the browser; env probes belong in tools/, not in the game.');
  process.exit(1);
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, src);

const acorn = await import('acorn');
try {
  acorn.parse(src, { ecmaVersion: 2023, sourceType: 'module' });
  console.log('SYNTAX OK —', src.split('\n').length, 'lines →', path.relative(repo, out));
} catch (e) {
  console.error('SYNTAX ERROR:', e.message);
  process.exit(1);
}
