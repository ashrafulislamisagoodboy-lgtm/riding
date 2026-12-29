/* ---------------------------------------------------------------------------
   tools/extract.mjs — pull the game's module script out of index.html

   index.html is the whole game: markup, CSS and one <script type="module">.
   The offline still renderer (tools/still.mjs) needs that script as a module
   it can import, so this writes it to tools/.build/game.mjs with the WebGL
   renderer stubbed out — the renderer draws with its own software rasteriser,
   never with WebGL.

   Usage:
     node tools/extract.mjs              # writes tools/.build/game.mjs
     node tools/extract.mjs out.mjs      # or wherever you like
   It also parses the result with acorn and prints the line count, so it doubles
   as the syntax check.
   ------------------------------------------------------------------------- */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(here, '.build', 'game.mjs');

const html = fs.readFileSync(path.join(repo, 'index.html'), 'utf8');
const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
if (!m) { console.error('no module script found in index.html'); process.exit(1); }

let src = m[1];
/* the headless run never touches WebGL, so the renderer becomes a stub that
   swallows setSize/render and reports sane capabilities */
src = src.replace('new THREE.WebGLRenderer(', 'makeStubRenderer(');
src = 'const makeStubRenderer = () => ({ setPixelRatio(){}, setSize(){}, render(){}, '
  + 'capabilities:{ getMaxAnisotropy: () => 8 }, shadowMap:{}, outputColorSpace:null, '
  + 'toneMapping:null, toneMappingExposure:1 });\n' + src;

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
