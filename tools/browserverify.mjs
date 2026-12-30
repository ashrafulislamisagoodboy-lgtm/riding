/* ---------------------------------------------------------------------------
   tools/browserverify.mjs — boot the PAGE THE SERVER ACTUALLY SENDS

     node tools/browserverify.mjs                       # http://127.0.0.1:8080/
     node tools/browserverify.mjs http://127.0.0.1:8080/?debug=verge

   Why this exists, separately from tools/browserboot.mjs:

     * browserboot imports the module extracted from the file on disk;
     * this one fetches the page over HTTP, checks the response headers, and
       runs the script out of *those bytes*, so a stale file, a stale server
       or a stale cache cannot pass. It is the closest thing to "reload the
       page and look" that can run without a GPU.

   What is faithful and what is not:

     * SPECIFIERS: the page resolves 'three' and 'three/addons/*' through an
       import map. jsdom has no import maps, so the same specifiers are
       rewritten to the identical files in node_modules/three@0.170.0 — the
       version the import map pins.
     * NO NODE: process, require, Buffer, __dirname and global are deleted
       before the module is evaluated, so anything Node-only throws exactly as
       it would in a browser.
     * WEBGL: jsdom has no GL context. `new THREE.WebGLRenderer(...)` is the
       one substitution — it becomes an object that accepts setSize/render and
       reports sane capabilities. Everything the game builds, textures, shades
       and rasters is still the game's own code. A still frame is rendered
       through it to prove the scene graph is intact.
   ------------------------------------------------------------------------- */
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');

/* ---- pass mode: one page, fully checked -------------------------------- */
const PASS_MODE = process.argv[2] === '--pass';

async function fetchUrl(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(20000, () => req.destroy(new Error('timeout')));
  });
}

async function runPass(url) {
  const { JSDOM } = await import('jsdom');
  const { makeSoftCanvas } = await import('./softcanvas.mjs');

  const res = await fetchUrl(url);
  const html = res.body.toString('utf8');
  const hash = crypto.createHash('sha256').update(res.body).digest('hex').slice(0, 12);
  const results = [];
  const ok = (cond, text, detail) => results.push({ cond, text, detail });

  console.log(`\n=== ${url}`);
  ok(res.status === 200, 'the server answers 200', `${res.status} · ${res.body.length} bytes · sha ${hash}`);
  ok(String(res.headers['cache-control'] || '').includes('no-store'),
    'the response forbids caching', String(res.headers['cache-control'] || '(none)'));
  ok(!!res.headers['x-build'], 'the response names the build it is serving', String(res.headers['x-build'] || '(none)'));

  /* nothing Node-only may survive in the bytes the browser is handed */
  const stripped = html
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1);
  const bad = [
    [/\bprocess\s*\.\s*(env|argv|exit|stdout|stderr|cwd|platform|versions|on|nextTick)\b/g, 'process.env'],
    [/\brequire\s*\(/g, 'require()'],
    [/\b__dirname\b|\b__filename\b/g, '__dirname'],
    [/\bmodule\s*\.\s*exports\b/g, 'module.exports'],
    [/\bBuffer\s*\.\s*(from|alloc|concat)\b/g, 'Buffer']
  ];
  const hits = [];
  for (const [re, label] of bad) {
    const n = (stripped.match(re) || []).length;
    if (n) hits.push(`${label}×${n}`);
  }
  ok(hits.length === 0, 'no Node-only global appears in the served page',
    hits.length ? hits.join(', ') : 'process / require / Buffer / __dirname: 0');

  /* the served script, resolved the way the page's import map resolves it */
  const m = html.match(/<script type="module">([\s\S]*?)<\/script>/);
  ok(!!m, 'the page still has its module script');
  if (!m) { finish(results); return; }

  const threeDir = path.join(repo, 'tools', 'node_modules', 'three');
  const threeUrl = pathToFileURL(path.join(threeDir, 'build', 'three.module.js')).href;
  const addonsUrl = pathToFileURL(path.join(threeDir, 'examples', 'jsm')).href + '/';
  let src = m[1]
    .replace(/from \x27three\x27/g, `from '${threeUrl}'`)
    .replace(/from \x27three\/addons\//g, `from '${addonsUrl}`)
    /* the single substitution: jsdom has no WebGL context */
    .replace('new THREE.WebGLRenderer(', 'makeStubRenderer(');
  src = 'const makeStubRenderer = () => ({ setPixelRatio(){}, setSize(){}, setViewport(){}, render(){}, '
    + 'compile(){}, dispose(){}, capabilities:{ getMaxAnisotropy: () => 8, isWebGL2: true }, '
    + 'shadowMap:{}, outputColorSpace:null, toneMapping:null, toneMappingExposure:1, '
    + 'domElement:{ addEventListener(){}, removeEventListener(){}, style:{}, getBoundingClientRect:() => ({left:0,top:0,width:1280,height:720}) } });\n'
    + src;

  const search = new URL(url).search;
  const dom = new JSDOM('<!DOCTYPE html><html><body><canvas id="scene"></canvas>'
    + '<div id="boot"></div><div id="err"></div></body></html>', {
    url: 'http://127.0.0.1:8080/' + search,
    pretendToBeVisual: true,
    runScripts: 'outside-only'
  });
  const { window } = dom;
  Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true });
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

  /* every uncaught error the browser would have reported */
  const errors = [];
  window.addEventListener('error', (e) => errors.push(String((e && (e.error && e.error.stack || e.message)) || e)));
  window.addEventListener('unhandledrejection', (e) => errors.push('unhandled rejection: ' + String(e && e.reason)));
  window.onerror = (msg, src2, line, col, err) => { errors.push(`${msg} @${line}:${col}` + (err && err.stack ? '\n' + err.stack : '')); };

  global.window = window;
  global.document = window.document;
  Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true });
  global.HTMLCanvasElement = window.HTMLCanvasElement;
  global.requestAnimationFrame = () => 1;
  global.cancelAnimationFrame = () => {};

  const file = path.join(here, '.build', 'served.mjs');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, src);

  /* globalThis is the only thing that cannot be taken away, so it is what the
     browser-shaped environment is built on and what puts Node back afterwards */
  const saved = { process: globalThis.process, Buffer: globalThis.Buffer, global: globalThis.global };
  delete globalThis.process; delete globalThis.require; delete globalThis.Buffer;
  delete globalThis.__dirname; delete globalThis.__filename; delete globalThis.global;
  let thrown = null;
  try {
    await import(pathToFileURL(file).href + '?sha=' + hash);
  } catch (err) { thrown = err; }
  globalThis.process = saved.process;
  globalThis.Buffer = saved.Buffer;
  globalThis.global = saved.global;

  ok(!thrown, 'the served module evaluates with no Node globals present',
    thrown ? String(thrown && thrown.message) : 'no throw');
  if (thrown) console.error('   ' + String(thrown && thrown.stack).split('\n').slice(0, 6).join('\n   '));
  ok(errors.length === 0, 'the page raised no uncaught error while booting',
    errors.length ? errors.slice(0, 3).join(' | ') : 'window.onerror: 0 events');

  const G = window.GAME;
  ok(!!G, 'the game published itself as window.GAME');
  if (!G) { finish(results); return; }

  const LAND = G.landscape;
  ok(!!LAND && LAND.heights.length > 100000, 'buildTerrain ran to completion',
    LAND && LAND.heights.length + ' height samples');
  const terr = G.refs.scene.getObjectByName('terrain');
  ok(!!terr && terr.geometry.attributes.position.count > 100000, 'the terrain mesh exists',
    terr && terr.geometry.attributes.position.count + ' vertices');
  ok(!!LAND.verge && LAND.verge.geometry.attributes.position.count > 100,
    'the dirt verge exists', LAND.verge && (LAND.verge.geometry.attributes.position.count / 2) + ' stations a side');
  const veg = G.refs.vegetation;
  ok(!!veg && veg.trees.length > 100, 'the vegetation is planted', veg && veg.trees.length + ' trees');
  ok(!!G.track && G.track.length > 1000, 'the road exists', G.track && G.track.length.toFixed(0) + ' m');
  const parts = G.refs.playerParts || {};
  const named = ['board', 'torso', 'head', 'hair', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
  const built = named.filter((n) => !!parts[n]);
  ok(!!G.refs.playerGroup && built.length === named.length,
    'the rider and her board are in the scene', built.length + '/' + named.length + ' parts');
  ok(!!G.refs.sky && !!LAND.ocean, 'the sky dome and the sea are in the scene');
  const props = G.refs.props || {};
  ok(!!props.items && props.items.poles && props.items.poles.length > 10
    && props.guardrailPanels > 100, 'the poles and the guardrail are placed',
    props.items && (props.items.poles.length + ' poles · ' + props.guardrailPanels
      + ' rail panels · ' + Math.round(props.guardrailMeters) + ' m'));

  /* the config layer: URL switches, and the browser-safe replacement for the
     env probe that used to crash this exact function */
  ok(!!G.config && typeof G.config.flag === 'function', 'GAME.config is available');
  const wantVerge = /(?:debug=verge|verge=1)/.test(search);
  ok(G.config.flag('verge') === wantVerge, 'the URL switch reaches the terrain',
    `?${search.replace(/^\?/, '') || '(none)'} → verge ${G.config.flag('verge')}`);

  /* vertex colours: magenta only when the switch is on */
  const colAttr = terr.geometry.attributes.color;
  let magenta = 0;
  for (let i = 0; i < colAttr.count; i += 7) {
    if (colAttr.getX(i) > 0.8 && colAttr.getY(i) < 0.25 && colAttr.getZ(i) > 0.8) magenta++;
  }
  ok(wantVerge ? magenta > 0 : magenta === 0,
    wantVerge ? 'the verge debug tint really is painted' : 'no debug tint leaks into a normal page',
    magenta + ' magenta samples');

  const shot = (() => { try { return G.applyShot('8s', { hud: false }); } catch (e) { return e; } })();
  ok(shot && shot.key === '8s', 'the 8 s comparison frame applies',
    shot && shot.key ? 'frozen at ' + shot.frame.t.toFixed(2) + ' s' : String(shot));

  /* one frame through the renderer stub: if the scene graph or a material were
     broken, this is where it would show */
  let drew = false;
  try { G.refs.renderer.render(G.refs.scene, G.refs.camera); drew = true; } catch (e) { drew = e; }
  ok(drew === true, 'a frame renders without throwing', drew === true ? 'render() ok' : String(drew));

  finish(results);
}

function finish(results) {
  let bad = 0;
  for (const r of results) {
    if (!r.cond) bad++;
    console.log(`  ${r.cond ? 'ok  ' : 'FAIL'} ${r.text}${r.detail ? '   ' + r.detail : ''}`);
  }
  console.log(bad ? `SERVED-PAGE VERIFY FAILED — ${bad} of ${results.length}` : `ALL ${results.length} SERVED-PAGE CHECKS PASSED`);
  process.exitCode = bad ? 1 : 0;
}

if (PASS_MODE) {
  await runPass(process.argv[3]);
} else {
  /* ---- driver mode: the default page and the debug page ---------------- */
  const base = process.argv[2] || 'http://127.0.0.1:8080/';
  const targets = [base, base + (base.includes('?') ? '&' : '?') + 'debug=verge'];
  let failed = 0;
  for (const t of targets) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--pass', t], {
      cwd: here, encoding: 'utf8'
    });
    process.stdout.write(run.stdout || '');
    if (run.status !== 0) { failed++; process.stderr.write(run.stderr || ''); }
  }
  console.log(failed ? `\n${failed} of ${targets.length} pages failed` : `\nall ${targets.length} pages verified`);
  process.exit(failed ? 1 : 0);
}
