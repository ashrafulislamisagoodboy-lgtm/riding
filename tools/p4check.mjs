/* ---------------------------------------------------------------------------
   tools/p4check.mjs — Part 4 (the rider), the gate

     node tools/extract.mjs && node tools/shots.mjs close && node tools/p4check.mjs

   Part 4 has one job: replace the node-and-capsule placeholders with a rider
   who is built, not assembled — a face, hair that is a bob, a hoodie with a
   hood and cuffs, hands with fingers, feet on the deck — and keep every
   handle the rest of the game reaches for (the pose rig, the mirror, the
   verifier) exactly where it was.

   Three halves, on purpose:
     [rig]    the parts, the joints and the inks, from the extracted module
     [shots]  the close frame really is a close frame, and it does not disturb
              the chase frames
     [still]  what screens/shot_close.png actually got, measured
   A count of ticks is not a picture — the still is still signed off by eye —
   but the black bar this file guards against was invisible to every other
   gate, so it gets a measurement of its own.
   ------------------------------------------------------------------------- */
import path from 'path';
import fs from 'fs';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { makeSoftCanvas } from './softcanvas.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const mod = process.argv[2] || path.join(here, '.build', 'game.mjs');
const stillFile = path.join(repo, 'screens', 'shot_close.png');

if (!fs.existsSync(mod)) {
  console.error(`${path.relative(repo, mod)} is missing — run node tools/extract.mjs first`);
  process.exit(1);
}
if (!fs.existsSync(stillFile)) {
  console.error('screens/shot_close.png is missing — run node tools/shots.mjs close first');
  process.exit(1);
}

/* ------------------------------------------------------------------ boot ---
   The same harness as every other gate: jsdom, a software 2D canvas so the
   procedural tiles are really painted, and no Node globals while it loads. */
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
const rgbOf = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const dist = (c, hex) => {
  const t = rgbOf(hex);
  return Math.round(Math.sqrt(c.reduce((s, v, i) => s + (v - t[i]) ** 2, 0)));
};

/* the player, as the rest of the game sees it */
const PV = G.playerVisual;
if (!PV || !PV.parts) { console.error('FAIL  GAME.playerVisual.parts is missing'); process.exit(1); }
const P = PV.parts;
const group = G.refs.playerGroup;
group.updateMatrixWorld(true);

/* every mesh under an object, flattened */
function meshesOf(root, out = []) {
  if (root.isMesh) out.push(root);
  for (const c of root.children) meshesOf(c, out);
  return out;
}
const inkOf = (root) => {
  const seen = new Map();
  for (const m of meshesOf(root)) {
    const mat = m.material;
    if (!mat || !mat.color) continue;
    const h = mat.color.getHex();
    seen.set(h, (seen.get(h) || 0) + 1);
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([h]) => h);
};

/* ---------------------------------------------------------------- rig ----- */
const needed = ['board', 'torso', 'chest', 'head', 'hair', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const extra = ['hem', 'hemRing', 'hairBack', 'hairNape', 'hairLocks', 'hairStrands'];
const missing = [...needed, ...extra].filter((k) => !P[k]);
ok(!missing.length, 'the rider publishes every handle the pose rig and the verifier reach for',
  missing.length ? 'missing ' + missing.join(', ') : [...needed, ...extra].length + ' handles');

const underPlayer = (o) => { for (let p = o; p; p = p.parent) if (p === group) return true; return false; };
ok(needed.every((k) => P[k].isObject3D !== undefined || P[k].type) && needed.every((k) => underPlayer(P[k])),
  'and every one of them hangs off the player group, not beside it', 'playerGroup → ' + needed.length + ' parts');

/* the joints: an arm with no forearm is a cylinder with a hat on */
const armsOK = ['leftArm', 'rightArm'].every((k) => {
  const a = P[k];
  return a.userData && a.userData.forearm && a.userData.hand
    && a.userData.forearm.isObject3D !== undefined && a.userData.hand.isObject3D !== undefined;
});
ok(armsOK, 'each arm carries its forearm and its hand as children',
  ['leftArm', 'rightArm'].map((k) => k + '→' + (P[k].userData.forearm ? P[k].userData.forearm.type : '—')).join(' '));
const legsOK = ['leftLeg', 'rightLeg'].every((k) => {
  const l = P[k].userData || {};
  return l.thigh && l.shin && l.foot && l.sole;
});
ok(legsOK, 'each leg carries thigh, shin, foot and sole',
  ['leftLeg', 'rightLeg'].map((k) => k + '→' + Object.keys(P[k].userData).filter((x) => ['thigh', 'shin', 'foot', 'sole'].includes(x)).length + '/4').join(' '));

/* hands: fingers, not paddles */
const handMeshes = meshesOf(P.rightArm.userData.hand).length;
ok(handMeshes >= 5, 'a hand is a palm and fingers, not a paddle', handMeshes + ' meshes in the right hand');
const forearmMeshes = meshesOf(P.rightArm.userData.forearm).length;
ok(forearmMeshes >= 3, 'the forearm is its own sleeve with a cuff and a wrist',
  forearmMeshes + ' meshes in the right forearm');

/* she stands on the board, she does not wear it */
const boardBox = new THREE.Box3().setFromObject(P.board);
const footL = new THREE.Box3().setFromObject(P.leftLeg.userData.foot);
const footR = new THREE.Box3().setFromObject(P.rightLeg.userData.foot);
const gap = Math.min(footL.min.y, footR.min.y) - boardBox.max.y;
ok(Math.abs(gap) <= 0.020, 'her soles rest on the top of the deck, not in it and not above it',
  'lowest sole ' + Math.min(footL.min.y, footR.min.y).toFixed(3) + ' m, deck top ' + boardBox.max.y.toFixed(3) + ' m · gap ' + (gap * 1000).toFixed(0) + ' mm');
ok(boardBox.max.x - boardBox.min.x < 0.45 && boardBox.max.z - boardBox.min.z > 0.55,
  'the board is a board: narrow across, long along', (boardBox.max.x - boardBox.min.x).toFixed(2) + ' × ' + (boardBox.max.z - boardBox.min.z).toFixed(2) + ' m');

/* the figure: a girl, not a giant and not a doll */
ok(PV.height > 1.35 && PV.height < 1.75, 'she is between a child and an adult in height',
  PV.height.toFixed(2) + ' m from the deck to the top of her hair');
const headBox = new THREE.Box3();
for (const m of meshesOf(P.head)) {
  let p = m, underHair = false;
  for (let q = m; q; q = q.parent) if (q === P.hair) { underHair = true; break; }
  if (underHair) continue;
  headBox.expandByObject(m);
}
const headH = headBox.max.y - headBox.min.y;
const ratio = PV.height / headH;
ok(ratio > 5.2 && ratio < 7.0, 'a normal teen: six heads tall, not a chibi',
  ratio.toFixed(2) + ' heads tall · head ' + (headH * 100).toFixed(0) + ' cm');
ok(headH > 0.18 && headH < 0.36, 'and the head itself is a head: a little large, the way the reference draws her', (headH * 100).toFixed(0) + ' cm');

/* a rig that has folded into NaN is a rig that renders nothing */
let nan = 0;
for (const k of [...needed, ...extra]) {
  if (Array.isArray(P[k])) { continue; }
  const e = P[k].matrixWorld.elements;
  for (const v of e) if (!Number.isFinite(v)) nan++;
}
ok(nan === 0, 'no joint carries a NaN in its world matrix', nan ? nan + ' bad floats' : 'all finite');

/* hair: a bob with strands, a nape and two cheek locks — and no helmet */
ok(P.hairStrands.length >= 8, 'the bob is built from strands laid over the shell',
  P.hairStrands.length + ' swayable strands');
ok(P.hairLocks.length === 2, 'two longer locks frame the cheeks', P.hairLocks.length + ' locks');
ok(P.hairBack && P.hairNape, 'the back of the bob has a shell and a nape under it', 'hairBack + hairNape');
const shellMats = P.hairBack.material ? [P.hairBack.material] : [];
ok(shellMats.length === 1 && shellMats[0].side === THREE.DoubleSide,
  'the bob shell is drawn on both sides, so no angle shows it as a hole',
  shellMats.length ? 'side ' + shellMats[0].side + ' (DoubleSide ' + THREE.DoubleSide + ')' : 'no material');
const hairOutline = meshesOf(P.hair).filter((m) => m.userData && m.userData.outline);
ok(hairOutline.length === 0, 'no outline hull is wrapped round the hair',
  hairOutline.length + ' outline meshes under hair');

/* outlines exist everywhere else, and they are ink, not a second skin */
const allOutlines = meshesOf(group).filter((m) => m.userData && m.userData.outline);
ok(allOutlines.length >= 5, 'the body, the sleeves and the shoes carry ink outlines',
  allOutlines.length + ' outline meshes on the rider');
const outMat = allOutlines[0] && allOutlines[0].material;
ok(outMat && outMat.side === THREE.BackSide, 'and they are back-side hulls, which is what makes them read as ink',
  outMat ? 'side ' + outMat.side : '—');
ok(outMat && lum(rgbOf(outMat.color.getHex())) < 60, 'the ink is dark', outMat ? hex6(outMat.color.getHex()) : '—');
const fat = allOutlines.filter((m) => m.scale.x > 1.09);
ok(fat.length === 0, 'no hull is scaled far enough to read as a second skin',
  fat.length ? fat.length + ' hulls over 1.09' : 'max ' + Math.max(...allOutlines.map((m) => m.scale.x)).toFixed(3));

/* the inks: the rider is painted from the reference, not from a default */
const hoodieInk = inkOf(P.chest).find((h) => { const c = rgbOf(h); return c[2] > c[0] + 40 && c[2] > 90; });
ok(hoodieInk !== undefined && dist(rgbOf(hoodieInk), 0x355c95) < 70,
  'the hoodie is the denim blue the reference wears, not navy and not a default material',
  hoodieInk !== undefined ? hex6(hoodieInk) + ' · ' + dist(rgbOf(hoodieInk), 0x355c95) + ' from #355c95' : 'no blue found');
const BROWNS = [0x6b4a30, 0x4d3322, 0xa87c50];
const brownOf = (h) => Math.min(...BROWNS.map((b) => dist(rgbOf(h), b)));
const hairInks = inkOf(P.hair).filter((h) => { const c = rgbOf(h); return c[0] > c[1] && c[1] > c[2] && lum(c) > 30 && lum(c) < 190; });
const shades = new Set(hairInks.map(brownOf).filter((d) => d <= 34).length ? hairInks.filter((h) => brownOf(h) <= 34) : []);
ok(shades.size >= 2, 'the hair is painted in the three palette browns — a shade, a mid and a highlight',
  [...shades].map((h) => hex6(h)).join(' '));
ok(hairInks.length > 0 && brownOf(hairInks[0]) <= 34, 'the hair reads brown, not black or grey',
  hairInks.length ? hex6(hairInks[0]) + ' · ' + brownOf(hairInks[0]) + ' from the nearest palette brown' : 'no brown');
const skinInk = inkOf(P.head).find((h) => lum(rgbOf(h)) > 195);
ok(skinInk !== undefined, 'her skin is a pale warm ink', skinInk !== undefined ? hex6(skinInk) : 'none');
const deckInk = inkOf(P.board).find((h) => { const c = rgbOf(h); return c[0] > 200 && c[1] > 90 && c[1] < 190 && c[2] < 90; });
ok(deckInk !== undefined && dist(rgbOf(deckInk), 0xf58324) < 60,
  'the deck is still the Part 3 orange', deckInk !== undefined ? hex6(deckInk) : 'none');
const eyeMeshes = meshesOf(P.head).filter((m) => m.material && lum(rgbOf(m.material.color.getHex())) < 70);
ok(eyeMeshes.length >= 2, 'she has eyes, and they are dark enough to read at a distance',
  eyeMeshes.length + ' dark meshes on the head');

/* the ear, the shorts, the socks and the hand: the four things the pass test
   names that a blob body never has */
const earMeshes = meshesOf(P.head).filter((m) => Math.abs(m.getWorldPosition(new THREE.Vector3()).x - P.head.getWorldPosition(new THREE.Vector3()).x) > 0.075);
ok(earMeshes.length >= 2, 'an ear stands out from each side of her head',
  earMeshes.length + ' ear meshes · ' + (earMeshes.length ? Math.max(...earMeshes.map((m) => Math.abs(m.getWorldPosition(new THREE.Vector3()).x - P.head.getWorldPosition(new THREE.Vector3()).x))).toFixed(3) + ' m out' : '—'));

const hemBottom = new THREE.Box3().setFromObject(P.hem).min.y;
/* the shorts legs ride on the legs now, so count shorts under torso and legs */
const shortsMeshes = [...meshesOf(P.torso), ...meshesOf(P.leftLeg), ...meshesOf(P.rightLeg)].filter((m) => m.material && m.material.color
  && lum(rgbOf(m.material.color.getHex())) < 40 && !(m.userData && m.userData.outline));
const shortsLow = shortsMeshes.length ? Math.min(...shortsMeshes.map((m) => new THREE.Box3().setFromObject(m).min.y)) : 0;
ok(shortsMeshes.length >= 3 && shortsLow < hemBottom - 0.02,
  'black shorts hang below the hoodie hem, where they can be seen',
  shortsMeshes.length + ' shorts meshes · they reach ' + ((hemBottom - shortsLow) * 100).toFixed(0) + ' cm below the hem');

/* the sock ink is the reference's off-white (#f7f5f0), not the old #f4f7f8 */
const sockMeshes = meshesOf(P.leftLeg).filter((m) => m.material && m.material.color
  && m.material.color.getHex() === 0xf7f5f0);
const sockTop = sockMeshes.length ? Math.max(...sockMeshes.map((m) => new THREE.Box3().setFromObject(m).max.y)) : 0;
const sockBottom = sockMeshes.length ? Math.min(...sockMeshes.map((m) => new THREE.Box3().setFromObject(m).min.y)) : 0;
ok(sockMeshes.length >= 1 && (sockTop - sockBottom) < 0.14,
  'the socks are ankle socks, not crew socks', ((sockTop - sockBottom) * 100).toFixed(0) + ' cm of sock');

const handBoxL = new THREE.Box3().setFromObject(P.leftArm.userData.hand);
const sleeveBoxL = new THREE.Box3();
for (const c of P.leftArm.userData.forearm.children) {
  if (c !== P.leftArm.userData.hand) sleeveBoxL.expandByObject(c);
}
const handOut = handBoxL.min.y < sleeveBoxL.min.y - 0.005;
ok(handOut, 'the hand is drawn past the end of the sleeve, not hidden inside it',
  handOut ? 'the hand ends ' + ((sleeveBoxL.min.y - handBoxL.min.y) * 100).toFixed(1) + ' cm below the cuff' : 'hand inside the sleeve');

/* ---------------------------------------------------------------- shots --- */
const cam = G.refs.camera;
const chaseAt = (key) => {
  G.applyShot(key);
  cam.updateMatrixWorld(true);
  return cam.position.distanceTo(group.position);
};
const d8 = chaseAt('8s');
const dc = chaseAt('close');
ok(dc > 1.2 && dc < 5, 'the close frame is a close frame: a few metres off her, not a chase distance',
  dc.toFixed(2) + ' m');
ok(dc < d8 * 0.7, 'and it is unmistakably nearer than the chase lens',
  'close ' + dc.toFixed(2) + ' m vs 8 s ' + d8.toFixed(2) + ' m');
const cfg = G.shotFrames || {};
ok(!!(cfg.close && cfg.close.cam), 'the close frame carries its own camera offset', cfg.close ? Object.keys(cfg.close).join(', ') : 'no close frame');
for (const k of ['back', 'side', 'front']) {
  ok(!!(cfg[k] && cfg[k].cam), 'the ' + k + ' view is a recorded frame with its own lens',
    cfg[k] ? (Math.hypot(cfg[k].cam.ahead, cfg[k].cam.side)).toFixed(2) + ' m out, fov ' + cfg[k].cam.fov : 'missing');
}
chaseAt('start');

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

const { w, h, px } = readPNG(stillFile);
const at = (x, y) => { const i = (y * w + x) * 3; return [px[i], px[i + 1], px[i + 2]]; };
const frac = (x0, y0, x1, y1, f) => {
  let n = 0, t = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { t++; if (f(at(x, y))) n++; }
  return n / t;
};
const med = (x0, y0, x1, y1) => {
  const a = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) a.push(at(x, y));
  a.sort((p, q) => lum(p) - lum(q));
  return a[a.length >> 1];
};

ok(w === 1280 && h === 720, 'the close still is the same size as the chase stills', w + '×' + h);
/* the close still is the head-and-shoulders check; the three views are checked
   at the bottom of the file, where each is opened in turn */

/* the face, at the middle of the frame. These boxes follow the portrait, not
   the model: the close frame now turns her head at the lens, so the face is
   further right and a few pixels taller than it was when she looked away. */
const skinFrac = frac(566, 140, 624, 190, (c) => lum(c) > 195 && c[0] > c[1] && c[1] >= c[2]);
ok(skinFrac > 0.25, 'the close frame is lit on her face, not on the back of her head',
  (skinFrac * 100).toFixed(0) + '% skin in the face box · ' + hex6(0).replace('#000000', '#' + med(566, 140, 624, 190).map((v) => v.toString(16).padStart(2, '0')).join('')));

/* the eyes: dark enough to read, with a highlight. The band is the two almonds
   only — higher up it catches the fringe, which is hair, not eye. */
const darkEye = frac(572, 160, 620, 172, (c) => lum(c) < 95);
const whiteEye = frac(572, 160, 620, 172, (c) => lum(c) > 230);
ok(darkEye > 0.08 && darkEye < 0.42, 'the eyes read as eyes: two dark almonds and no more',
  (darkEye * 100).toFixed(0) + '% of the eye band');
ok(whiteEye > 0.01, 'with a highlight in them', (whiteEye * 100).toFixed(1) + '% near-white');

/* the band above the eyes must be hair, not a black bar — this is the bug that
   a BackSide outline hull round an open hair shell produced, and nothing else
   in the gate could see it */
const browBlack = frac(556, 118, 618, 146, (c) => lum(c) < 32);
/* the bob is dark chocolate now — its roots really are near-black — so the
   bar this catches is a *solid* ink one, which leaves no brown at all */
const browBrown = frac(556, 118, 618, 146, (c) => c[0] > c[1] && c[1] > c[2] && lum(c) > 30 && lum(c) < 125);
ok(browBlack < 0.30 && browBrown > 0.45, 'the brow band is hair, not a black bar across her face',
  (browBlack * 100).toFixed(1) + '% near-black');

/* the four frames she is judged by, one after another: each one has to have
   her brown bob in it, seen from its own side */
const brown = (c) => c[0] > c[1] + 10 && c[1] > c[2] + 4 && lum(c) < 180;
for (const view of ['back', 'side', 'front']) {
  const file = path.join(repo, 'screens', `shot_${view}.png`);
  if (!fs.existsSync(file)) { ok(false, `the ${view} still exists`, 'missing — run node tools/shots.mjs ' + view); continue; }
  const im = readPNG(file);
  const at2 = (x, y) => { const i = (y * im.w + x) * 3; return [im.px[i], im.px[i + 1], im.px[i + 2]]; };
  let nb = 0, nt = 0;
  for (let y = 110; y < 200; y++) for (let x = 540; x < 720; x++) { nt++; if (brown(at2(x, y))) nb++; }
  const f = nb / nt;
  ok(im.w === 1280 && im.h === 720 && f > 0.12,
    `the ${view} still is a 1280x720 frame with her brown bob in it`,
    `${im.w}×${im.h} · ${(f * 100).toFixed(0)}% of the head band is hair`);
}

/* the hoodie is blue and it is over a body, not a blob */
const hoodieBlue = frac(565, 215, 640, 255, (c) => c[2] > c[0] + 40);
ok(hoodieBlue > 0.9, 'her chest is the hoodie blue, not sky showing through her',
  (hoodieBlue * 100).toFixed(0) + '% blue · ' + '#' + med(565, 215, 640, 255).map((v) => v.toString(16).padStart(2, '0')).join(''));

/* the whole rider: black shorts and pale legs both show below the hem */
const shorts = frac(600, 380, 700, 430, (c) => lum(c) < 70);
ok(shorts > 0.08, 'the black shorts show below the hem', (shorts * 100).toFixed(0) + '% dark in the hip band');
const legs = frac(520, 470, 700, 560, (c) => lum(c) > 170 && c[0] > c[1]);
ok(legs > 0.25, 'and her legs read as pale skin, not as trouser', (legs * 100).toFixed(0) + '% skin in the leg band');

/* -------------------------------------------------------------- summary --- */
let pass = 0;
for (const c of checks) {
  console.log(`  ${c.cond ? 'ok  ' : 'FAIL'} ${c.text}${c.detail ? '  ·  ' + c.detail : ''}`);
  if (c.cond) pass++;
}
const bad = checks.length - pass;
if (bad) {
  console.error(`\n${bad} of ${checks.length} PART 4 CHECKS FAILED`);
  process.exit(1);
}
console.log(`\nALL ${checks.length} PART 4 CHECKS PASSED`);
