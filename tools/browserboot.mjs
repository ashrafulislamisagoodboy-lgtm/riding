/* ---------------------------------------------------------------------------
   tools/browserboot.mjs — boot the game the way the browser would

     node tools/browserboot.mjs

   The offline renderer runs in Node, and Node is more forgiving than a browser:
   it has `process`, `require`, `Buffer`. That asymmetry once let a `process.env`
   debug probe into index.html — every still rendered perfectly while the page
   threw ReferenceError in buildTerrain on load. This script closes the hole from
   the other side: it boots the extracted module in jsdom and then runs the
   construction path with `process` taken away, so anything Node-only fails here
   instead of in your browser.

   (tools/extract.mjs does the same job statically, before the module is even
   written. Two gates, because this bug is cheap to ship by accident.)
   ------------------------------------------------------------------------- */
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { makeSoftCanvas } from './softcanvas.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const mod = process.argv[2] || path.join(here, '.build', 'game.mjs');
if (!fs.existsSync(mod)) {
  console.error(`${path.relative(repo, mod)} is missing — run node tools/extract.mjs first`);
  process.exit(1);
}

const W = 1280, H = 720;
const dom = new JSDOM('<!DOCTYPE html><html><body><canvas id="scene"></canvas>'
  + '<div id="boot"></div><div id="err"></div></body></html>', { pretendToBeVisual: true });
const { window } = dom;
Object.defineProperty(window, 'innerWidth', { value: W, configurable: true });
Object.defineProperty(window, 'innerHeight', { value: H, configurable: true });
window.HTMLCanvasElement.prototype.getContext = function (t) {
  if (t !== '2d') return null;
  if (!this.__softCtx) this.__softCtx = makeSoftCanvas(this.width || 300, this.height || 150).getContext('2d');
  return this.__softCtx;
};
const origCreate = window.document.createElement.bind(window.document);
window.document.createElement = function (tag) {
  if (String(tag).toLowerCase() === 'canvas') return makeSoftCanvas(300, 150);
  return origCreate(tag);
};
global.window = window;
global.document = window.document;
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true });
global.HTMLCanvasElement = window.HTMLCanvasElement;
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};

/* the page gets no Node: no process, no require, no Buffer, no __dirname */
const saved = { process: global.process };
delete global.process;
delete global.require;
delete global.Buffer;
delete global.__dirname;
delete global.__filename;

let failure = null;
try {
  await import(mod);
} catch (err) {
  failure = err;
}

global.process = saved.process;

if (failure) {
  console.error('FAIL  the page threw on load the way the browser would:');
  console.error('      ' + (failure && failure.stack ? failure.stack.split('\n').slice(0, 4).join('\n      ') : failure));
  process.exit(1);
}

const G = global.window.GAME;
if (!G) { console.error('FAIL  window.GAME was never published'); process.exit(1); }
const checks = [];
const ok = (cond, text, detail) => checks.push({ cond, text, detail });

ok(!!G.landscape && !!G.landscape.heights && G.landscape.heights.length > 1000,
  'the terrain heightfield exists', G.landscape && G.landscape.heights.length + ' heights');
const terr = G.refs && G.refs.scene && G.refs.scene.getObjectByName('terrain');
ok(!!terr && terr.geometry.attributes.position.count > 100000, 'the terrain mesh is built',
  terr && terr.geometry.attributes.position.count + ' vertices');
const verge = G.landscape && G.landscape.verge;
ok(!!verge && verge.geometry.attributes.position.count > 100, 'the dirt verge is built',
  verge && (verge.geometry.attributes.position.count / 2) + ' stations a side');
ok(!!G.track && G.track.length > 1000, 'the road exists', G.track && G.track.length.toFixed(0) + ' m');
const veg = G.refs && G.refs.vegetation;
const planted = veg && veg.trees;
ok(!!planted && planted.length > 100, 'the trees are planted',
  planted && planted.length + ' trees · ' + (veg.meshes ? veg.meshes.length : 0) + ' merged meshes');
const shot = (() => { try { return G.applyShot('8s', { hud: false }); } catch (e) { return e; } })();
ok(shot && shot.key === '8s', 'the 8 s comparison frame still applies',
  shot && shot.key ? 'frozen at ' + shot.frame.t.toFixed(2) + ' s' : String(shot));

let bad = 0;
for (const c of checks) {
  if (!c.cond) bad++;
  console.log(`  ${c.cond ? 'ok  ' : 'FAIL'} ${c.text}${c.detail ? '   ' + c.detail : ''}`);
}
console.log(bad ? `BROWSER BOOT FAILED — ${bad} of ${checks.length}` : `ALL ${checks.length} BROWSER BOOT CHECKS PASSED`);
process.exit(bad ? 1 : 0);
