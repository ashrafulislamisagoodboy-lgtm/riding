/* ---------------------------------------------------------------------------
   tools/p2check.mjs — Part 2 (palette, light, shadows, fog), the gate

     node tools/extract.mjs && node tools/shots.mjs 8s && node tools/p2check.mjs

   Part 2 has one job: take the acid green and the flat baby blue out of the
   picture, light the place with a soft sky and a warm sun, keep the shadows
   short and put a contact shadow under every body that touches the road, and
   haze the distance in light blue. Nothing here touches gameplay, so nothing
   here reads gameplay: it reads the numbers the look is made of, and then it
   reads the still that was rendered from them.

   Two halves, on purpose:
     [module]  the inks and the light rig, from the extracted game module
     [still]   the pixels screens/shot_8s.png actually got, measured
   A count of green ticks is not proof of a picture — but a still that is not
   looked at is not proof either, so this gate only covers what can be
   measured, and the picture is the thing a human signs off.
   ------------------------------------------------------------------------- */
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import { makeSoftCanvas } from './softcanvas.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const mod = process.argv[2] || path.join(here, '.build', 'game.mjs');
const still = path.join(repo, 'screens', 'shot_8s.png');

if (!fs.existsSync(mod)) {
  console.error(`${path.relative(repo, mod)} is missing — run node tools/extract.mjs first`);
  process.exit(1);
}

/* ------------------------------------------------------------------ boot ---
   Same harness as browserboot: jsdom, a software 2D canvas so the procedural
   tiles are really painted, and no Node globals while the module loads. */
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

const saved = { process: global.process, Buffer: global.Buffer, require: global.require, dirname: global.__dirname };
delete global.process;
delete global.require;
delete global.Buffer;
delete global.__dirname;
delete global.__filename;
let failure = null;
try { await import(mod); } catch (err) { failure = err; }
global.process = saved.process;
global.Buffer = saved.Buffer;
global.require = saved.require;
global.__dirname = saved.dirname;
if (failure) {
  console.error('FAIL  the page threw on load:');
  console.error('      ' + (failure.stack || failure).split('\n').slice(0, 4).join('\n      '));
  process.exit(1);
}

const G = global.window.GAME;
if (!G) { console.error('FAIL  window.GAME was never published'); process.exit(1); }

/* --------------------------------------------------------------- helpers --- */
const checks = [];
const ok = (cond, text, detail) => checks.push({ cond: !!cond, text, detail });
const hex6 = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0');
const lin = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const srgb = (v) => Math.min(255, Math.max(0, (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) * 255));
const rgbOf = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const nearC = (c, hex, tol) => {
  const t = rgbOf(hex);
  return c.every((v, i) => Math.abs(v - t[i]) <= tol);
};
const dist = (c, hex) => {
  const t = rgbOf(hex);
  return Math.round(Math.sqrt(c.reduce((s, v, i) => s + (v - t[i]) ** 2, 0)));
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/* ---------------------------------------------------------------- module --- */
const SET = G.settings;

/* the sky, as inks */
ok(SET.skyTop === 0x0b6fe0, 'sky zenith ink is the Part 2 blue #0b6fe0', hex6(SET.skyTop));
ok(SET.skyHorizon === 0xc9efff, 'sky horizon ink is the Part 2 pale #c9efff', hex6(SET.skyHorizon));
const R = SET.skyRamp || {};
ok(R.topHi > R.topLo && R.midHi > R.midLo && R.topHi <= 0.5,
  'the sky ramp does its travelling inside the band the chase lens sees',
  `mid ${R.midLo}–${R.midHi}, top ${R.topLo}–${R.topHi}`);

/* the ocean, as inks: turquoise near, blue far — never a cyan sheet */
ok(dist(rgbOf(SET.oceanShore), 0x1fb6c9) <= 90, 'the shore band is turquoise (#1fb6c9 family)',
  hex6(SET.oceanShore) + ' · ' + dist(rgbOf(SET.oceanShore), 0x1fb6c9) + ' from target');
ok(lum(rgbOf(SET.oceanDeep)) < lum(rgbOf(SET.oceanMid)) &&
   lum(rgbOf(SET.oceanMid)) < lum(rgbOf(SET.oceanShore)),
  'the sea ramps shallow → deep, not the other way round',
  `${hex6(SET.oceanShore)} → ${hex6(SET.oceanMid)} → ${hex6(SET.oceanDeep)}`);

/* the light rig: one warm sun, one soft cool sky, balanced */
const sunC = rgbOf(SET.sunColor), hemiC = rgbOf(SET.hemiSky), hemiG = rgbOf(SET.hemiGround);
ok(sunC[0] > sunC[1] && sunC[1] > sunC[2], 'the sun is warm', hex6(SET.sunColor));
const elev = Math.asin(SET.sunDirection.y / Math.hypot(SET.sunDirection.x, SET.sunDirection.y, SET.sunDirection.z)) * 180 / Math.PI;
ok(elev > 55 && elev < 75, 'the sun is high, so every shadow it throws is short',
  elev.toFixed(1) + '° above the horizon');
ok(hemiC[2] > hemiC[1] && hemiC[2] > hemiC[0], 'the hemisphere sky half is cool', hex6(SET.hemiSky));
ok(hemiG[1] > hemiG[0] && hemiG[1] > hemiG[2], 'the hemisphere ground half is the grass it bounces', hex6(SET.hemiGround));
const sunPart = sunC.map((v) => lin(v) * SET.sunIntensity / Math.PI);
const hemiPart = hemiC.map((v) => lin(v) * SET.hemiIntensity / Math.PI);
ok(sunPart[1] < hemiPart[1] * 1.6 && sunPart[1] > hemiPart[1] * 0.5,
  'the two lights are balanced — neither a glare nor a black shade',
  `sun ${sunPart[1].toFixed(2)} · sky ${hemiPart[1].toFixed(2)} (irradiance/π)`);
const litUp = sunPart[1] + hemiPart[1];
ok(litUp > 0.85 && litUp < 1.9, 'a sunlit up-facing surface receives about one unit of light',
  (litUp * SET.exposure).toFixed(2) + ' after exposure');

/* the shadow rig: tight box, soft edge */
const sc = G.refs.sun && G.refs.sun.shadow && G.refs.sun.shadow.camera;
ok(sc && (sc.right - sc.left) <= 90, 'the sun\'s shadow box rides tight with her (short, sharp, no streaks)',
  sc ? (sc.right - sc.left).toFixed(0) + ' m across' : 'no sun');
ok(G.refs.sun && G.refs.sun.shadow.mapSize.x >= 1024, 'the shadow map is dense enough to stay soft, not stair-stepped',
  G.refs.sun ? G.refs.sun.shadow.mapSize.x + '²' : '—');
ok(G.refs.sun && G.refs.sun.shadow.radius >= 2, 'the shadow edge is blurred (PCFSoft radius)',
  G.refs.sun ? String(G.refs.sun.shadow.radius) : '—');

/* contact shadows, under every body that touches the road */
const ctex = G.refs.contactTexture;
ok(!!ctex, 'there is one contact-shadow texture', ctex ? ctex.image.width + '²' : '—');
const contacts = [];
G.refs.scene.traverse((o) => { if (o.isMesh && o.material && o.material.map === ctex) contacts.push(o); });
ok(contacts.length >= 2, 'the player and the cars all wear a contact shadow', contacts.length + ' quads');
const playerContact = contacts.find((o) => o.name === 'player-contact-shadow');
ok(!!playerContact, 'her own contact shadow is a named quad in the scene, under the deck',
  playerContact ? 'opacity ' + (playerContact.material.opacity || 0).toFixed(2) + ' · ' +
    playerContact.position.y.toFixed(2) + ' m up' : '—');
const carRoots = (G.traffic && G.traffic.cars) || [];
ok(carRoots.length > 0 && contacts.length >= carRoots.length,
  'every car in the traffic has one too', `${contacts.length} quads for ${carRoots.length} cars`);

/* the grass tile: painted #58b368, and the tint over it only lifts or dips */
const img = G.refs.landscape ? null : null;
const grassTex = G.landscape && G.landscape.grassTexture;
function medianTex(tex) {
  if (!tex || !tex.image || !tex.image.getImageData) return null;
  const im = tex.image, w = im.width, h = im.height;
  const d = im.getImageData(0, 0, w, h).data;
  const ch = [[], [], []];
  for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) ch[k].push(d[i * 4 + k]);
  return ch.map((a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; });
}
const gmed = medianTex(grassTex);
ok(gmed && dist(gmed, 0x58b368) <= 40, 'the grass tile\'s median is the Part 2 green', gmed ? '#' + gmed.map((v) => v.toString(16).padStart(2, '0')).join('') + ' · ' + dist(gmed, 0x58b368) : '—');
const amed = medianTex(G.refs.roadTextures && G.refs.roadTextures.asphalt);
ok(amed && dist(amed, 0x30363f) <= 16, 'the asphalt tile\'s median is #30363f', amed ? '#' + amed.map((v) => v.toString(16).padStart(2, '0')).join('') + ' · ' + dist(amed, 0x30363f) : '—');

/* the terrain tint is a light, not a colour filter — the acid-green bug */
const tintArr = G.landscape && G.landscape.terrain && G.landscape.terrain.geometry.attributes.color.array;
if (tintArr) {
  const ch = [[], [], []];
  for (let i = 0; i < tintArr.length; i += 3) for (let k = 0; k < 3; k++) ch[k].push(tintArr[i + k]);
  const med = ch.map((a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; });
  const spread = Math.max(...med) - Math.min(...med);
  ok(spread < 0.16, 'the terrain tint is near-neutral, so the meadow keeps the colour it was painted',
    'median ' + med.map((v) => v.toFixed(2)).join('/') + ' · spread ' + spread.toFixed(2));
  ok(Math.max(...med) > 0.6, 'and it does not darken the hillside on its own', 'max ' + Math.max(...med).toFixed(2));
} else {
  ok(false, 'the terrain\'s vertex tint is readable', 'no colour attribute');
}

/* the fog: light blue, and far enough out to keep the near ridges */
const fog = rgbOf(SET.fogColor);
ok(fog[2] > fog[1] && fog[1] > fog[0] && lum(fog) > 180, 'the distance fog is a light blue', hex6(SET.fogColor));
ok(SET.fogNear >= 300 && SET.fogFar > SET.fogNear * 3, 'the haze starts past the near hills and ends at the ridges',
  `${SET.fogNear} → ${SET.fogFar} m`);

/* ---------------------------------------------------------------- still --- */
function readPNG(file) {
  const buf = fs.readFileSync(file);
  let p = 8, w = 0, h = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8);
    const d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); }
    if (type === 'IDAT') idat.push(d);
    p += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 3 + 1;
  const px = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) raw.copy(px, y * w * 3, y * stride + 1, y * stride + 1 + w * 3);
  return { w, h, px };
}

if (!fs.existsSync(still)) {
  ok(false, 'the 8 s still exists to be measured', 'run node tools/shots.mjs 8s');
} else {
  const { w, h, px } = readPNG(still);
  const at = (x, y) => { const i = (y * w + x) * 3; return [px[i], px[i + 1], px[i + 2]]; };
  const boxMed = (x0, y0, x1, y1) => {
    const l = [[], [], []];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const c = at(x, y);
      for (let k = 0; k < 3; k++) l[k].push(c[k]);
    }
    return l.map((a) => { a.sort((p2, q2) => p2 - q2); return a[a.length >> 1]; });
  };
  const frac = (x0, y0, x1, y1, fn) => {
    let hit = 0, all = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { all++; if (fn(at(x, y))) hit++; }
    return hit / Math.max(1, all);
  };

  const top = boxMed(4, 4, Math.round(w * 0.09), Math.round(h * 0.09));
  ok(dist(top, 0x0b6fe0) <= 45, 'the top of the frame is the deep zenith blue', '#' + top.map((v) => v.toString(16).padStart(2, '0')).join('') + ' · ' + dist(top, 0x0b6fe0) + ' from #0b6fe0');
  ok(top[1] < 135 && lum(top) < 165, 'and it is not the flat baby blue it used to be',
    'green ' + top[1] + ' · luminance ' + lum(top).toFixed(0));

  /* the same column, half-way down the sky: the ramp has to have travelled */
  const skyMid = boxMed(4, Math.round(h * 0.385), Math.round(w * 0.045), Math.round(h * 0.405));
  ok(lum(skyMid) > lum(top) + 12 && skyMid[2] >= 200,
    'the sky graduates pale towards the sky line instead of one flat sheet',
    'just above the sky line ' + lum(skyMid).toFixed(0) + ' vs zenith ' + lum(top).toFixed(0));

  const grass = boxMed(Math.round(w * 0.01), Math.round(h * 0.57), Math.round(w * 0.07), Math.round(h * 0.65));
  ok(dist(grass, 0x58b368) <= 75, 'the sunlit grass reads as the Part 2 green',
    '#' + grass.map((v) => v.toString(16).padStart(2, '0')).join('') + ' · ' + dist(grass, 0x58b368) + ' from #58b368');
  ok(!(grass[1] > grass[0] * 1.9 && grass[2] < 60), 'and it is not acid: green is not double the red with no blue',
    `r${grass[0]} g${grass[1]} b${grass[2]}`);

  const sea = boxMed(Math.round(w * 0.70), Math.round(h * 0.45), Math.round(w * 0.92), Math.round(h * 0.49));
  ok(sea[2] > sea[1] && sea[2] > sea[0], 'the sea is a blue-turquoise band, not a cyan sheet',
    '#' + sea.map((v) => v.toString(16).padStart(2, '0')).join(''));

  const haze = boxMed(Math.round(w * 0.44), Math.round(h * 0.35), Math.round(w * 0.56), Math.round(h * 0.40));
  ok(haze[2] >= haze[1] && haze[1] > haze[0] && lum(haze) > 150 && lum(haze) < 225,
    'the far hills sit in light blue distance haze',
    '#' + haze.map((v) => v.toString(16).padStart(2, '0')).join('') + ' · luminance ' + lum(haze).toFixed(0));

  const cloudFrac = frac(0, 0, w, Math.round(h * 0.35), (c) => lum(c) > 235 && Math.abs(c[0] - c[2]) < 18);
  ok(cloudFrac > 0.02, 'the clouds are white, not grey', (cloudFrac * 100).toFixed(1) + '% of the sky band');

  /* no long black shadow streaks: the tarmac band must stay a lit surface */
  const darkFrac = frac(Math.round(w * 0.10), Math.round(h * 0.72), Math.round(w * 0.90), Math.round(h * 0.98),
    (c) => lum(c) < 26);
  ok(darkFrac < 0.02, 'no long black streak lies across the road', (darkFrac * 100).toFixed(2) + '% near-black pixels');
}

/* -------------------------------------------------------------- summary --- */
let pass = 0;
for (const c of checks) {
  console.log(`  ${c.cond ? 'ok  ' : 'FAIL'} ${c.text}${c.detail ? '  ·  ' + c.detail : ''}`);
  if (c.cond) pass++;
}
const bad = checks.length - pass;
if (bad) {
  console.error(`\n${bad} of ${checks.length} PART 2 CHECKS FAILED`);
  process.exit(1);
}
console.log(`\nALL ${checks.length} PART 2 CHECKS PASSED`);
