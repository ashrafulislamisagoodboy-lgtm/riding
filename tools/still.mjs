import { JSDOM } from 'jsdom';
import fs from 'fs';
import zlib from 'zlib';
import * as THREE from 'three';

const VIEW_W = Number(process.env.W || 960), VIEW_H = Number(process.env.H || 540);
const dom = new JSDOM(`<!DOCTYPE html><html><body><canvas id="scene"></canvas><div id="boot"></div><div id="err"></div></body></html>`, { pretendToBeVisual: true });
const { window } = dom;
/* the game derives its vertical lens from the window's shape, so the window
   has to be the size the still will be — otherwise the still is shot through
   a lens the page would never use */
Object.defineProperty(window, 'innerWidth', { value: VIEW_W, configurable: true });
Object.defineProperty(window, 'innerHeight', { value: VIEW_H, configurable: true });
// real (software) 2D canvases so the procedural textures are actually painted
import { makeSoftCanvas } from './softcanvas.mjs';
window.HTMLCanvasElement.prototype.getContext = function (t) {
  if (t !== '2d') return null;
  if (!this.__softCtx) this.__softCtx = makeSoftCanvas(this.width || 300, this.height || 150).getContext('2d');
  return this.__softCtx;
};
const origCreateEl = window.document.createElement.bind(window.document);
window.document.createElement = function (tag) {
  if (String(tag).toLowerCase() === 'canvas') return makeSoftCanvas(300, 150);
  return origCreateEl(tag);
};
global.window=window; global.document=window.document;
Object.defineProperty(global,'navigator',{value:window.navigator,configurable:true});
global.HTMLCanvasElement=window.HTMLCanvasElement;
global.requestAnimationFrame=()=>1; global.cancelAnimationFrame=()=>{};
window.devicePixelRatio=1;
/* the extracted module lives in .build/ — see tools/shots.mjs */
const GAME_MODULE = process.env.GAME_MODULE || new URL('./.build/game.mjs', import.meta.url).pathname;
await import(GAME_MODULE);
const DEBUG_OWNER = process.env.OWNER === '1';

/* RIDER=owner paints every rider mesh a flat colour by its parent's name, so a
   pixel can be traced back to the part that drew it. The legend prints once. */
const OWNER_RIDER = process.env.RIDER === 'owner';
const OWNER_TAGS = new Map();
const OWNER_SWATCH = [[0.95,0.2,0.2],[0.2,0.9,0.3],[0.25,0.45,1],[0.95,0.85,0.2],[0.9,0.3,0.9],
  [0.2,0.9,0.9],[0.95,0.55,0.15],[0.6,0.4,0.9],[0.5,0.85,0.6],[0.95,0.6,0.75],[0.4,0.4,0.45],[0.85,0.75,0.55]];
function ownerSwatch(o) {
  const tag = ((o.parent && (o.parent.name || o.parent.type)) || '?') + (o.userData && o.userData.outline ? '·outline' : '');
  if (!OWNER_TAGS.has(tag)) {
    const i = OWNER_TAGS.size % OWNER_SWATCH.length;
    OWNER_TAGS.set(tag, OWNER_SWATCH[i]);
    console.log(`  owner ${i}: ${tag}  rgb ${OWNER_SWATCH[i].join(',')}`);
  }
  return OWNER_TAGS.get(tag);
}

const G = window.GAME, T = G.track, SET = G.settings, LAND = G.landscape;
const camera = G.refs.camera;

const W = VIEW_W, H = VIEW_H;

/* SHOT=start|8s|16s — freeze on one of the comparison frames exactly as
   ?shot= does in the browser, then render it. */
/* DEBUG_CRATE=1 — park the first crate on the verge ahead so the still shows it */
if (process.env.DEBUG_CRATE) {
  const G0 = window.GAME;
  const c = G0.assets.placed[0].mesh;
  const t = G0.track, i = Math.round(160 / t.step);
  const p3 = t.pos[i], up = t.up[i], right = t.right[i];
  const x = p3.x + right.x * 5.0, z = p3.z + right.z * 5.0;
  c.position.set(x, G0.landscape.heightAt(x, z), z);
}
if (process.env.SHOT) {
  const key = process.env.SHOT === '8' ? '8s' : process.env.SHOT === '16' ? '16s' : process.env.SHOT;
  const shot = window.GAME.applyShot(key, { hud: process.env.HUD !== '0' });
  if (!shot) { console.error('unknown shot key', process.env.SHOT); process.exit(1); }
}

// fast-forward the race to a moment (seconds), then frame it from the chase cam
if (process.env.RIDE) {
  const target = parseFloat(process.env.RIDE);
  const step = 1 / 60;
  const held = (process.env.INPUT || '').split(',').filter(Boolean);
  const heldFrom = parseFloat(process.env.INPUTFROM || '0');
  for (let t = 0; t < target; t += step) {
    const on = t >= heldFrom;
    for (const k of held) if (k in window.GAME.input) window.GAME.input[k] = on;
    window.GAME.advanceRide(step);
    if (window.GAME.stepRen) window.GAME.stepRen(step);
    if (window.GAME.stepTraffic) window.GAME.stepTraffic(step);
    if (window.GAME.stepObstacles) window.GAME.stepObstacles(step);
    if (window.GAME.stepSlide) window.GAME.stepSlide(step);
  }
  if (process.env.SPRAYDBG === '1') console.log('[ride] dist', window.GAME.race.distance.toFixed(0), 'kmh',
    (window.GAME.race.speed * 3.6).toFixed(0), 'phase', window.GAME.race.phase,
    'key', window.GAME.input.slide, 'amt', window.GAME.slide.amt.toFixed(2));
  window.GAME.playerVisual.placeCamera();
}

/* LIVE=8 — play the real frame loop (stepRide, the pose easing, the chase
   rig, the HUD clock) for that many seconds with an optional set of keys
   held, exactly as the browser would.  RIDE skips the pose easing, so a
   still of the rider needs this. */
if (process.env.LIVE) {
  const target = parseFloat(process.env.LIVE);
  const step = 1 / 60;
  const held = (process.env.INPUT || '').split(',').filter(Boolean);
  window.GAME.startRun();
  for (const k of held) if (k in window.GAME.input) window.GAME.input[k] = true;
  for (let t = 0; t < target; t += step) window.GAME.update(step);
  for (const k of held) if (k in window.GAME.input) window.GAME.input[k] = false;
  const R = window.GAME.race;
  console.log('[live] dist', R.distance.toFixed(1), 'kmh', (R.speed * 3.6).toFixed(1),
    'ren', (window.GAME.ren ? (window.GAME.ren.distance - R.distance).toFixed(1) : '-'));
  window.GAME.playerVisual.placeCamera();
}

if (process.env.AT) {
  const d = parseFloat(process.env.AT);
  G.race.distance = d;
  if (G.ren) G.ren.distance = d + 5;
  if (G.stepRen) G.stepRen(0);
  if (G.stepTraffic) G.stepTraffic(0);
  G.playerVisual.place(d, 0);
  if (G.stepObstacles) G.stepObstacles(0);
  if (process.env.HOP) {
    const h = parseFloat(process.env.HOP);
    G.race.hop = h; G.race.airborne = true; G.race.air = 1; G.race.vy = 0.4;
    G.refs.playerGroup.position.y += h;
    G.refs.playerGroup.updateMatrixWorld(true);
  }
  for (const c of G.traffic.cars) c.prevRel = d - c.distance;
  if (process.env.SLIDE) {
    const secs = parseFloat(process.env.SLIDE);
    const wantKmh = parseFloat(process.env.KMH || '0') / 3.6;
    if (process.env.KMH) { G.race.speed = wantKmh; G.race.prevSpeed = wantKmh; }
    G.race.phase = 'ride';
    G.input.slide = true;
    for (let t = 0; t < secs; t += 1 / 60) {
      if (process.env.KMH) G.race.speed = wantKmh;   // hold the speed for the still
      G.advanceRide(1 / 60);
      if (G.stepSlide) G.stepSlide(1 / 60);
    }
    if (process.env.SPRAYDBG === '1') console.log('[slideframes] phase', G.race.phase, 'amt',
      G.slide.amt.toFixed(2), 'kmh', (G.race.speed * 3.6).toFixed(0), 'air', G.race.airborne,
      'emitted', G.spray.emitted);
    G.input.slide = false;
  }
  if (process.env.TRICK) {
    const want = process.env.TRICK;                 // kickflip | left | right
    const secs = parseFloat(process.env.THOLD || '0.30');
    G.race.phase = 'ride';
    for (let t = 0; t < secs; t += 1 / 60) {
      G.input.jump = t === 0;
      G.input.left = want === 'left';
      G.input.right = want === 'right';
      if (process.env.KMH) G.race.speed = parseFloat(process.env.KMH) / 3.6;
      G.advanceRide(1 / 60);
      if (G.stepSlide) G.stepSlide(1 / 60);
      if (G.stepTricks) G.stepTricks(1 / 60);
    }
    G.input.jump = false; G.input.left = false; G.input.right = false;
    if (G.ren) { G.ren.distance = G.race.distance - 70; if (G.stepRen) G.stepRen(0); }
    if (process.env.SPRAYDBG === '1') console.log('[trick] hop', G.race.hop.toFixed(2), 'kind', G.trick.kind,
      'ang', G.trick.ang.toFixed(2), 'amt', G.trick.amt.toFixed(2), 'boardR', G.refs.rig.boardPivot.rotation.z.toFixed(2));
  }
  G.playerVisual.placeCamera();
  G.refs.reflections.sync(G.refs.playerGroup, G.playerVisual.mirror);
  G.refs.reflections.update(d, G.refs.playerGroup.position.y + 0.02);
}

// optional: move the rider (and her puddle reflection) somewhere else on the stage
if (process.env.PDIST) {
  const d = parseFloat(process.env.PDIST);
  G.playerVisual.place(d, 0);
  G.refs.reflections.sync(G.refs.playerGroup, G.playerVisual.mirror);
  G.refs.reflections.update(d, G.refs.playerGroup.position.y + 0.02);
}

if (process.env.CAM === 'road') {
  const p0 = G.track.getPoint(Number(process.env.S || 40), 0);
  const aim = G.track.getPoint(Number(process.env.S || 40) + 70, 0);
  camera.position.set(p0.x, p0.y + 2.6, p0.z);
  camera.lookAt(aim.x, aim.y + 1.0, aim.z);
} else if (process.env.CAM === 'tree') {
  /* a portrait of one tree type: stand off to the side of the tallest
     specimen of that kind and look at the middle of its crown */
  const want = Number(process.env.KIND || 0);
  const V = G.refs.vegetation;
  const list = V.trees.filter(t => t.kind === want)
    .sort((a, b) => b.height - a.height);
  const t0 = list[Number(process.env.PICK || 0)] || list[0];
  const f = G.track.nearestRoadFrame ? G.track.nearestRoadFrame(t0.x, t0.z) : null;
  const p0 = G.track.getPoint(t0.s, t0.lat);
  const away = Number(process.env.DIST || 13);
  camera.position.set(t0.x + away * 0.8, t0.y + Number(process.env.UP || 3.2), t0.z + away * 0.6);
  camera.lookAt(t0.x, t0.y + Number(process.env.AIMY || t0.height * 0.62), t0.z);
} else if (process.env.CAM === 'top') {
  camera.position.set(LAND.centerX + 1, 1500, LAND.centerZ + 1);
  camera.up.set(0, 0, -1);
  camera.lookAt(LAND.centerX, 0, LAND.centerZ);
} else if (process.env.CAM === 'aerial') {
  const s0 = Number(process.env.S || 260);
  const p0 = G.track.getPoint(s0, 0);
  const aim = G.track.getPoint(s0 + 150, 0);
  camera.position.set(p0.x - 30, p0.y + 78, p0.z + 40);
  camera.lookAt(aim.x, aim.y, aim.z);
} else if (process.env.CAM === 'sign') {
  const sg = G.refs.props.items.signs[Number(process.env.SIGN || 0)];
  const p0 = sg.position;
  camera.position.set(p0.x, p0.y + 2.0, p0.z);
  const aim = new THREE.Vector3(sg.position.x, sg.position.y, sg.position.z);
  const t = G.track.getTangent(sg.at);
  camera.position.x -= t.x * 7; camera.position.z -= t.z * 7;
  camera.lookAt(aim.x, aim.y + 1.95, aim.z);
} else if (process.env.CAM === 'edge') {
  const s0 = Number(process.env.S || 200);
  const p0 = G.track.getPoint(s0, 0);
  const aim = G.track.getPoint(s0 + 30, 0);
  camera.position.set(p0.x, p0.y + 7, p0.z);
  camera.lookAt(aim.x, aim.y, aim.z);
} else if (process.env.CAM === 'ren' || process.env.CAM === 'renfront') {
  const r = G.ren.group.position;
  const t = G.track.getTangent(G.ren.distance);
  const sgn = process.env.CAM === 'ren' ? -1 : 1;
  camera.position.set(
    r.x + t.x * 3.4 * sgn + t.z * 1.2,
    r.y + (process.env.CAM === 'ren' ? 1.55 : 1.35),
    r.z + t.z * 3.4 * sgn - t.x * 1.2
  );
  camera.lookAt(r.x, r.y + 0.95, r.z);
} else if (process.env.CAM === 'look') {
  const d = Number(process.env.LOOK || 150);
  const p0 = G.track.getPoint(d - Number(process.env.BACK || 7), Number(process.env.SIDE || 2.6));
  const aim = G.track.getPoint(d, Number(process.env.AIML || 0));
  camera.position.set(p0.x, p0.y + Number(process.env.UP || 2.0), p0.z);
  camera.lookAt(aim.x, aim.y + Number(process.env.AIMY || 0.4), aim.z);
} else if (process.env.CAM === 'car') {
  const car = G.traffic.cars.find((c) => c.id === (process.env.CARID || 'van-green'));
  const r = car.root.position;
  const t = G.track.getTangent(car.distance);
  const off = parseFloat(process.env.CAROFF || '7.0');
  const side = parseFloat(process.env.CARSIDE || '2.0');
  camera.position.set(r.x - t.x * off + t.z * side, r.y + parseFloat(process.env.CARUP || '2.2'), r.z - t.z * off - t.x * side);
  camera.lookAt(r.x, r.y + 0.85, r.z);
} else if (process.env.CAM === 'water') {
  /* Part 6 portrait: a chest-high lens set back down the road, so the water
     between the camera and her feet is in the frame and her own inverted
     figure lands on it. The game's chase lens sits high enough that her
     mirror image falls just under the bottom edge. */
  const pv = G.playerVisual;
  const back = Number(process.env.WBACK || 6.6), up = Number(process.env.WUP || 1.35);
  const p0 = G.track.getPoint(Math.max(0, pv.distance - back), Number(process.env.WLAT || 0));
  camera.position.set(p0.x, p0.y + up, p0.z);
  const ahead = Number(process.env.WAHEAD || 6.0);
  const p1 = G.track.getPoint(pv.distance + ahead, Number(process.env.WLAT2 || 0));
  camera.lookAt(p1.x, p1.y + Number(process.env.WAIM || 0.35), p1.z);
} else if (process.env.CAM === 'frontlow') {
  /* Part 6: the lens stands up the road and looks back at her, so the water
     between them — the only water that can hold her own reflection — is in
     frame, and it is seen at a grazing angle, where water really does give
     the world back. */
  const pv = G.playerVisual;
  const ahead = Number(process.env.WAHEAD || 9), up = Number(process.env.WUP || 1.25);
  const p0 = G.track.getPoint(pv.distance + ahead, Number(process.env.WLAT || 0));
  camera.position.set(p0.x, p0.y + up, p0.z);
  const p1 = G.track.getPoint(Math.max(0, pv.distance - Number(process.env.WBACK || 1.5)), 0);
  camera.lookAt(p1.x, p1.y + Number(process.env.WAIM || 0.55), p1.z);
} else if (process.env.CAM === 'player') {
  const pv = G.playerVisual;
  camera.position.set(pv.group.position.x, pv.group.position.y + 1.65, pv.group.position.z);
  const t = G.track.getTangent(pv.distance);
  camera.position.x -= t.x * 3.4; camera.position.z -= t.z * 3.4;
  camera.lookAt(pv.group.position.x, pv.group.position.y + 1.05, pv.group.position.z);
} else if (process.env.CAM === 'playerfront') {
  const pv = G.playerVisual;
  camera.position.set(pv.group.position.x, pv.group.position.y + 1.5, pv.group.position.z);
  const t = G.track.getTangent(pv.distance);
  camera.position.x += t.x * 3.2; camera.position.z += t.z * 3.2;
  camera.lookAt(pv.group.position.x, pv.group.position.y + 0.95, pv.group.position.z);
} else if (process.env.CAM === 'quarter') {
  const pv = G.playerVisual;
  const t = G.track.getTangent(pv.distance);
  camera.position.set(
    pv.group.position.x - t.x * 2.7 + t.z * 1.8,
    pv.group.position.y + 1.45,
    pv.group.position.z - t.z * 2.7 - t.x * 1.8
  );
  camera.lookAt(pv.group.position.x, pv.group.position.y + 0.95, pv.group.position.z);
} else if (process.env.CAM === 'side') {
  const pv = G.playerVisual;
  const t = G.track.getTangent(pv.distance);
  // step out along the road's left normal
  camera.position.set(pv.group.position.x - t.z * 2.3, pv.group.position.y + 0.62, pv.group.position.z + t.x * 2.3);
  camera.lookAt(pv.group.position.x, pv.group.position.y + 0.55, pv.group.position.z);
} else if (process.env.CAM === 'face') {
  const pv = G.playerVisual;
  const t = G.track.getTangent(pv.distance);
  camera.position.set(pv.group.position.x + t.x * 1.05, pv.group.position.y + 1.46, pv.group.position.z + t.z * 1.05);
  camera.lookAt(pv.group.position.x, pv.group.position.y + 1.42, pv.group.position.z);
} else if (process.env.CAM === 'torso') {
  const pv = G.playerVisual;
  const t = G.track.getTangent(pv.distance);
  camera.position.set(pv.group.position.x - t.x * 1.5, pv.group.position.y + 1.35, pv.group.position.z - t.z * 1.5);
  camera.lookAt(pv.group.position.x, pv.group.position.y + 1.15, pv.group.position.z);
} else if (process.env.CAM === 'board') {
  const pv = G.playerVisual;
  camera.position.set(pv.group.position.x, pv.group.position.y + 1.2, pv.group.position.z);
  const t = G.track.getTangent(pv.distance);
  camera.position.x -= t.x * 2.0; camera.position.z -= t.z * 2.0;
  camera.lookAt(pv.group.position.x, pv.group.position.y + 0.18, pv.group.position.z);
} else if (process.env.CAM === 'sea') {
  const p0 = G.track.getPoint(300, 0);
  const r = G.track.getRight(300);
  camera.position.set(p0.x + r.x * 40, p0.y + 14, p0.z + r.z * 40);
  camera.lookAt(p0.x + r.x * 400, p0.y - 25, p0.z + r.z * 400);
}
if (process.env.HIDEVEG === '1') {
  G.refs.vegetation.meshes.forEach(m => { m.visible = false; });
  console.log('[hide] vegetation hidden');
}
if (process.env.DEBUG) {
  const rp = G.ren.group.position, pp = G.refs.playerGroup.position;
  console.log('[cam] ' + camera.position.toArray().map(v => v.toFixed(2)).join(',') +
    ' · ren ' + rp.toArray().map(v => v.toFixed(2)).join(',') +
    ' · player ' + pp.toArray().map(v => v.toFixed(2)).join(',') +
    ' · d to ren ' + camera.position.distanceTo(rp).toFixed(2) +
    ' · d to player ' + camera.position.distanceTo(pp).toFixed(2));
}
if (process.env.FOV) camera.fov = Number(process.env.FOV);
camera.aspect = W/H; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);

// clouds ride arcs around the viewer and turn to face it, exactly as the game's
// frame loop does — without this a teleported camera sees them edge-on
if (G.refs.skyClouds) {
  for (const c of G.refs.skyClouds) {
    const rad = c.elev * Math.PI / 180, cosR = Math.cos(rad);
    c.group.position.set(
      camera.position.x + Math.cos(c.az) * cosR * c.dist,
      camera.position.y + Math.sin(rad) * c.dist,
      camera.position.z + Math.sin(c.az) * cosR * c.dist
    );
    c.group.lookAt(camera.position);
    c.group.updateMatrixWorld(true);
  }
}
const viewInv = camera.matrixWorldInverse, proj = camera.projectionMatrix;
const vpMain = new THREE.Matrix4().multiplyMatrices(proj, viewInv);
let vp = vpMain;
const camPos = camera.position;

const C = h => { const c = new THREE.Color(h); return [c.r,c.g,c.b]; };
const fogColor = C(SET.fogColor), fogD = SET.fogDensity;
/* three's scene fog is linear (near → far) and the ocean shader mirrors it
   with smoothstep, so the still has to as well: fogD is only kept for the
   sky's own haze term */
const fogNear = SET.fogNear, fogFar = SET.fogFar;
function fogFactor(d) { return Math.max(0, Math.min(1, (d - fogNear) / (fogFar - fogNear))); }
const seaFogNear = SET.seaFogNear || fogNear, seaFogFar = SET.seaFogFar || fogFar;
function seaFogFactor(d) { return Math.max(0, Math.min(1, (d - seaFogNear) / (seaFogFar - seaFogNear))); }
const wC3of = (c) => [c.r, c.g, c.b];
const sunDir = SET.sunDirection;
const sunCol = C(SET.sunColor);
const hemiSky = C(SET.hemiSky), hemiGround = C(SET.hemiGround);

let px = new Float32Array(W*H*3);
let zbuf = new Float32Array(W*H).fill(Infinity);
let MIRROR = null;   // the reflection buffer, when one has been rendered
const toSrgb = v => v<=0.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-0.055;
const srgb3 = c => c.map(v=>Math.min(255,Math.max(0,toSrgb(Math.min(1,Math.max(0,v)))*255)));

const top=C(SET.skyTop), mid=C(SET.skyMid), hor=C(SET.skyHorizon), under=C(SET.skyUnder);
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
function neutral(c,e=1){ let v=c.map(x=>x*e); const S=0.76,D=0.15; const x=Math.min(...v); const off=x<0.08?x-6.25*x*x:0.04; v=v.map(k=>k-off);
  const peak=Math.max(...v); if(peak<S) return v; const d=1-S; const np=1-d*d/(peak+d-S); v=v.map(k=>k*np/peak); const g=1-1/(D*(peak-np)+1); return v.map(k=>k+(np-k)*g); }

/* =====================================================================
   THE SUN'S SHADOW MAP — a harness copy of what WebGL does
   ---------------------------------------------------------------------
   The still has to show the same short shadow the browser shows, so the
   renderer builds its own depth map from the sun: an orthographic box that
   follows the rider (the same idea as the game's shadow camera), every
   caster in it rasterised to 768², and a 3×3 PCF lookup per ground pixel.
   Only the sun is occluded; the hemisphere fill stays, which is what keeps
   the shade blue-grey instead of black.
   ===================================================================== */
/* Part 2: the box now matches the page's — the same 38 m half-width the
   shadow camera rides with, sampled a little coarser — so a tree inside the
   frame throws the shadow the browser throws, and "short and soft" can be
   seen instead of assumed. */
const SHADOW = {
  res: Math.min(1024, SET.shadowMapSize || 1024),
  half: 38, near: 30, far: 220,
  bias: 0.0016, radius: 1.5, soft: 0.06
};
const lightDir3 = new THREE.Vector3(SET.sunDirection.x, SET.sunDirection.y, SET.sunDirection.z).normalize();
const shadowDepth = new Float32Array(SHADOW.res * SHADOW.res).fill(Infinity);
let lightVP = null, shadowOn = false;
const _v4 = new THREE.Vector4(), _wp = new THREE.Vector3();
const _lA = { x: 0, y: 0, z: 0 }, _lB = { x: 0, y: 0, z: 0 }, _lC = { x: 0, y: 0, z: 0 };

function toLight(v, out) {
  _v4.set(v.x, v.y, v.z, 1).applyMatrix4(lightVP);
  if (_v4.w <= 0.0001) return false;
  out.x = (_v4.x / _v4.w * 0.5 + 0.5) * SHADOW.res;
  out.y = (_v4.y / _v4.w * 0.5 + 0.5) * SHADOW.res;
  out.z = _v4.z / _v4.w;
  return true;
}

function buildShadowMap(centre) {
  if (!SET.shadows) { shadowOn = false; return; }
  const cam = new THREE.OrthographicCamera(-SHADOW.half, SHADOW.half, SHADOW.half, -SHADOW.half, SHADOW.near, SHADOW.far);
  cam.position.copy(centre).addScaledVector(lightDir3, 150);
  cam.up.set(0, 1, 0);
  cam.lookAt(centre);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  lightVP = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

  const casters = [];
  const push = (root) => {
    if (!root) return;
    root.traverse((o) => {
      if (o.isMesh && o.visible && o.material && !o.material.transparent) casters.push(o);
    });
  };
  push(G.refs.playerGroup);
  push(G.ren && G.ren.group);
  if (G.traffic) for (const c of G.traffic.cars) push(c.root);
  if (G.obstacles) {
    for (const c of G.obstacles.cones) push(c.root);
    for (const b of G.obstacles.barriers) push(b.root);
    for (const r of G.obstacles.ramps) push(r.root);
  }
  if (G.refs.assetProps) for (const p of G.refs.assetProps) push(p);
  if (G.refs.props && G.refs.props.meshes) for (const m of G.refs.props.meshes) if (m.isMesh && !m.isInstancedMesh && m.castShadow) push(m);
  /* Part 2: the trees and bushes are instanced, and they are what the player
     actually sees a shadow of — every instance that asks to cast gets its own
     transform here, so a still shows the same short shadows the page does. */
  const instanced = [];
  const pushInst = (m) => { if (m && m.isInstancedMesh && m.visible && m.castShadow) instanced.push(m); };
  if (G.refs.vegetation && G.refs.vegetation.meshes) for (const m of G.refs.vegetation.meshes) pushInst(m);
  if (G.refs.props && G.refs.props.meshes) for (const m of G.refs.props.meshes) pushInst(m);
  if (G.refs.guardrail && G.refs.guardrail.meshes) for (const m of G.refs.guardrail.meshes) pushInst(m);

  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
  const _im = new THREE.Matrix4(), _wm = new THREE.Matrix4();
  const meshList = [];
  for (const mesh of casters) meshList.push({ mesh, matrix: mesh.matrixWorld, inst: 1 });
  for (const im of instanced) {
    const count = im.count || 0;
    meshList.push({ mesh: im, matrix: im.matrixWorld, inst: Math.min(count, 4096) });
  }
  for (const entry of meshList) {
    const mesh = entry.mesh;
    mesh.updateMatrixWorld();
    const geo = mesh.geometry;
    const pos = geo.attributes.position.array;
    const idx = geo.index ? geo.index.array : null;
    const nTri = idx ? idx.length / 3 : pos.length / 9;
    for (let inst = 0; inst < entry.inst; inst++) {
      if (entry.inst > 1) {
        mesh.getMatrixAt(inst, _im);
        _wm.multiplyMatrices(mesh.matrixWorld, _im);
      } else {
        _wm.copy(mesh.matrixWorld);
      }
      for (let t = 0; t < nTri; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      A.fromArray(pos, i0 * 3).applyMatrix4(_wm);
      B.fromArray(pos, i1 * 3).applyMatrix4(_wm);
      Cc.fromArray(pos, i2 * 3).applyMatrix4(_wm);
      if (!toLight(A, _lA) || !toLight(B, _lB) || !toLight(Cc, _lC)) continue;
      const minX = Math.max(0, Math.floor(Math.min(_lA.x, _lB.x, _lC.x)));
      const maxX = Math.min(SHADOW.res - 1, Math.ceil(Math.max(_lA.x, _lB.x, _lC.x)));
      const minY = Math.max(0, Math.floor(Math.min(_lA.y, _lB.y, _lC.y)));
      const maxY = Math.min(SHADOW.res - 1, Math.ceil(Math.max(_lA.y, _lB.y, _lC.y)));
      if (maxX < minX || maxY < minY) continue;
      const area = (_lB.x - _lA.x) * (_lC.y - _lA.y) - (_lC.x - _lA.x) * (_lB.y - _lA.y);
      if (Math.abs(area) < 1e-9) continue;
      const inv = 1 / area;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const cx = x + 0.5, cy = y + 0.5;
          const w0 = ((_lB.x - cx) * (_lC.y - cy) - (_lC.x - cx) * (_lB.y - cy)) * inv;
          const w1 = ((_lC.x - cx) * (_lA.y - cy) - (_lA.x - cx) * (_lC.y - cy)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const d = w0 * _lA.z + w1 * _lB.z + w2 * _lC.z;
          const k = y * SHADOW.res + x;
          if (d < shadowDepth[k]) shadowDepth[k] = d;
        }
      }
      }
    }
  }
  shadowOn = true;
}

/* 1 = fully lit, 0 = in shadow; 3×3 taps for the soft edge */
function shadowVisibility(x, y, z) {
  if (!shadowOn) return 1;
  _v4.set(x, y, z, 1).applyMatrix4(lightVP);
  if (_v4.w <= 0.001) return 1;
  const d = _v4.z / _v4.w;
  const sx = (_v4.x / _v4.w * 0.5 + 0.5) * SHADOW.res;
  const sy = (_v4.y / _v4.w * 0.5 + 0.5) * SHADOW.res;
  if (sx < 2 || sy < 2 || sx >= SHADOW.res - 2 || sy >= SHADOW.res - 2) return 1;
  let lit = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const row = Math.floor(sy + dy * SHADOW.radius);
    for (let dx = -1; dx <= 1; dx++) {
      const dd = shadowDepth[row * SHADOW.res + Math.floor(sx + dx * SHADOW.radius)];
      if (d - SHADOW.bias <= dd) lit++;
    }
  }
  return lit / 9;
}

/* the sun and fill split of a flat-shaded triangle, and the per-pixel
   multiplier that lets the shadow eat the sun and leave the fill */
function lightSplit(nx, ny, nz, flat) {
  const ndl = flat ? Math.max(0, nx * lightDir3.x + ny * lightDir3.y + nz * lightDir3.z) : Math.max(0, Math.abs(nx * lightDir3.x + ny * lightDir3.y + nz * lightDir3.z));
  const hemiT = Math.abs(ny) * 0.5 + 0.5;
  const sun = [0, 1, 2].map((k) => sunCol[k] * ndl * SET.sunIntensity / Math.PI);
  const fill = [0, 1, 2].map((k) => (hemiGround[k] * (1 - hemiT) + hemiSky[k] * hemiT) * SET.hemiIntensity / Math.PI);
  return { sun, fill };
}

// ---------- sky + ocean background via ray casting ----------
const dir = new THREE.Vector3();
for (let j=0;j<H;j++) for (let i=0;i<W;i++){
  const k=(j*W+i)*3;
  dir.set((i+0.5)/W*2-1, 1-(j+0.5)/H*2, 0.5).unproject(camera).sub(camPos).normalize();
  let col, dist = Infinity, waterDepth = Infinity;
  const fwd = camera.getWorldDirection(new THREE.Vector3());
  if (dir.y < -1e-4 && camPos.y > 0.05) {
    const t = -camPos.y / dir.y;
    if (t < 20000) {
      dist = t;
      /* the meshes are depth-tested in view space, so the water has to
         write a view depth too — a ray length would let everything under
         the surface (the sea bed, the feet of the hills) draw over it */
      waterDepth = t * (dir.x * fwd.x + dir.y * fwd.y + dir.z * fwd.z);
      /* Part 8 ocean: the same four-stop depth ramp, foam lines and
         sparkle the page's shader draws, off the same coast field. The
         field's red channel is the 2.6 km ramp, its green the 130 m one. */
      const wx = camPos.x + dir.x*t, wz = camPos.z + dir.z*t;
      const CD = LAND.coast;
      let sea = 1, near = 1;
      if (CD && CD.data) {
        const S2 = CD.size;
        const fx = (wx - CD.minX) / CD.span * S2 - 0.5;
        const fz = (wz - CD.minZ) / CD.span * S2 - 0.5;
        const i0 = Math.max(0, Math.min(S2 - 1, Math.floor(fx)));
        const j0 = Math.max(0, Math.min(S2 - 1, Math.floor(fz)));
        const i1 = Math.min(S2 - 1, i0 + 1), j1 = Math.min(S2 - 1, j0 + 1);
        const tx2 = Math.max(0, Math.min(1, fx - i0)), tz2 = Math.max(0, Math.min(1, fz - j0));
        const atC = (i, j, c) => CD.data[(j * S2 + i) * 4 + c] / 255;
        const bil = (c) => (atC(i0, j0, c) * (1 - tx2) + atC(i1, j0, c) * tx2) * (1 - tz2) +
                           (atC(i0, j1, c) * (1 - tx2) + atC(i1, j1, c) * tx2) * tz2;
        sea = bil(0);
        near = bil(1);
      }
      /* the shader's own colours, so the still cannot drift from the page */
      const OU = LAND.oceanUniforms || {};
      const shallowSea = OU.uShallow ? wC3of(OU.uShallow.value) : C(0x9ff3e6);
      const shore = OU.uShore ? wC3of(OU.uShore.value) : C(0x22ccd6);
      const midSea = OU.uMid ? wC3of(OU.uMid.value) : C(0x1096bd);
      const deepSea = OU.uDeep ? wC3of(OU.uDeep.value) : C(0x0a5c93);
      const foamC = OU.uFoamColor ? wC3of(OU.uFoamColor.value) : C(0xffffff);
      const sunC = OU.uSunColor ? wC3of(OU.uSunColor.value) : C(0xfff6d8);
      const T8 = (LAND.oceanUniforms && LAND.oceanUniforms.uTime ? LAND.oceanUniforms.uTime.value : 0);
      /* a stand-in for the foam texture: soft tiling blobs, three scales */
      const foamAt = (x, z) => {
        const a = Math.sin(x * 0.021 + z * 0.013 + 1.7) * Math.sin(x * 0.0071 - z * 0.019 + 0.4);
        const b = Math.sin(x * 0.043 - z * 0.031 + 2.9) * Math.sin(x * 0.017 + z * 0.038 + 1.1);
        return Math.min(1, Math.max(0, 0.5 + 0.5 * (a * 0.62 + b * 0.38)));
      };
      col = mix(shallowSea, shore, ss(0, 0.16, near));
      const sandC = OU.uSand ? wC3of(OU.uSand.value) : C(0xe8dcb4);
      const sandBed = ss(0.62, 0.010, near) * (0.78 + 0.22 * foamAt(wx * 0.61, wz * 0.61));
      col = mix(col, sandC, sandBed);
      col = mix(col, midSea, ss(0.010, 0.115, sea));
      col = mix(col, deepSea, ss(0.075, 0.42, sea));
      const swell1 = foamAt(wx + T8 * 0.011, wz - T8 * 0.004);
      const swell2 = foamAt(wx * 0.42 - T8 * 0.005, wz * 0.42 + T8 * 0.007);
      col = col.map(v => v * (0.950 + 0.100 * swell1));
      col = mix(col, midSea, 0.10 * ss(0.35, 0.85, swell2));
      const gaps = ss(0.16, 0.56, foamAt(wx * 1.62, wz * 1.62 - T8 * 0.008));
      const phase = sea * 26.0 - T8 * 0.42;
      const band = Math.sin(phase * 6.2831) * 0.5 + 0.5;
      const crest = Math.pow(ss(0.70, 1.0, band), 2.0);
      const live = ss(0.006, 0.05, sea) * (1 - ss(0.10, 0.21, sea));
      const lines = crest * gaps * live;
      const collar = ss(0.235, 0.015, near);
      const surf = collar * (0.50 + 0.50 * gaps) * (0.55 + 0.45 * band);
      col = mix(col, foamC, Math.min(1, lines * 0.55 + surf * 0.90));
      /* stretched along the swell: a glint is a dash, not a dot */
      const sp1 = foamAt(wx * 1.31 + T8 * 0.026, wz * 6.55 + T8 * 0.052);
      const sp2 = foamAt(wx * 1.96 - T8 * 0.016, wz * 9.43 - T8 * 0.036);
      const sparkle = Math.pow(Math.max(0, sp1 * sp2 * 2.05 - 0.94) * 2.4, 2.0);
      const band2 = ss(0.010, 0.070, sea) * (1 - ss(0.34, 0.66, sea));
      col = col.map((v, kk) => v + sunC[kk] * sparkle * 0.90 * band2);
      if (process.env.SEADBG === i + ',' + j) {
        console.log('[sea] px ' + i + ',' + j + ' sea ' + sea.toFixed(3) + ' near ' + near.toFixed(3) +
          ' dist ' + dist.toFixed(0) + ' lines ' + lines.toFixed(2) + ' surf ' + surf.toFixed(2) +
          ' swell1 ' + swell1.toFixed(2) + ' sparkle ' + sparkle.toFixed(3) + ' col ' + col.map(v => v.toFixed(2)).join(','));
      }
    }
  }
  if (dist === Infinity) {
    /* Part 7: the same long ramp the page uses — pale at the sky line,
       deep by the top of the frame, no sun, no glare */
    const h = dir.y;
    const t7 = Math.pow(Math.min(1, Math.max(0, h)), 0.62);
    /* the ramp's four stops live in SET, so the page's shader and this
       still can never drift apart (Part 2) */
    const RP = SET.skyRamp;
    col = mix(hor, mid, ss(RP.midLo, RP.midHi, t7));
    col = mix(col, top, ss(RP.topLo, RP.topHi, t7));
    col = mix(col, under, ss(0, -0.40, h));
    px[k]=col[0]; px[k+1]=col[1]; px[k+2]=col[2];
    zbuf[j*W+i] = Infinity;
    continue;
  }
  const fog = seaFogFactor(dist);
  if (process.env.SEADBG === i + ',' + j) console.log('[sea] fog ' + fog.toFixed(3) + ' fogColor ' + fogColor.map(v=>v.toFixed(2)).join(','));
  const out = col.map((c,kk)=>c*(1-fog)+fogColor[kk]*fog);
  const s3 = srgb3(out);
  px[k]=out[0]; px[k+1]=out[1]; px[k+2]=out[2];
  zbuf[j*W+i] = waterDepth;
}

// ---------- generic mesh rasteriser ----------
const v4a = new THREE.Vector4(), v4b = new THREE.Vector4(), v4c = new THREE.Vector4();
const pA = {x:0,y:0,w:0}, pB = {x:0,y:0,w:0}, pC = {x:0,y:0,w:0};
function projectVec(v, out){
  v4a.set(v.x, v.y, v.z, 1).applyMatrix4(vp);
  if (v4a.w <= 0.01) return false;
  out.x = (v4a.x/v4a.w*0.5+0.5)*W;
  out.y = (1-(v4a.y/v4a.w*0.5+0.5))*H;
  out.w = v4a.w;
  return true;
}
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _nrm = new THREE.Vector3(), _toCam = new THREE.Vector3();
const toLin = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const texPixelCache = new Map();
function texPixelsOf(tex) {
  if (texPixelCache.has(tex)) return texPixelCache.get(tex);
  const img = tex && tex.image;
  let entry = null;
  if (img && typeof img.getImageData === 'function') {
    const d = img.getImageData(0, 0, img.width, img.height);
    entry = { w: img.width, h: img.height, data: d.data };
  }
  texPixelCache.set(tex, entry);
  return entry;
}
/* ---------- texture sampling: wrap + bilinear ------------------------ */
/* the road repeats its tile down the hill (v runs to ~120), so a clamp
   would smear one texel row across the whole road. Wrap, then take four
   taps so a 1024² tile does not alias into a moiré grid at distance. */
/* ---------- a mip pyramid, so distance averages instead of aliasing ---- */
/* a 1024² tile seen at 40 m is a quarter-texel per pixel; sampling it nearest
   turns a worn white line into a string of dots and the aggregate into a moiré
   grid. WebGL fixes that with mipmaps, so the still has to as well. */
const MIP_CACHE = new Map();
function mipsOf(td, TW, TH) {
  const key = td.length + ':' + TW + 'x' + TH;
  const hit = MIP_CACHE.get(key);
  if (hit) return hit;
  const levels = [{ w: TW, h: TH, d: td }];
  let cur = levels[0];
  while (cur.w > 8 && cur.h > 8) {
    const w = cur.w >> 1, h = cur.h >> 1;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = ((y * 2) * cur.w + x * 2) * 4, b = a + 4;
      const c = (((y * 2) + 1) * cur.w + x * 2) * 4, d2 = c + 4;
      for (let k = 0; k < 4; k++) out[(y * w + x) * 4 + k] =
        (cur.d[a + k] + cur.d[b + k] + cur.d[c + k] + cur.d[d2 + k]) * 0.25;
    }
    cur = { w, h, d: out };
    levels.push(cur);
  }
  MIP_CACHE.set(key, levels);
  return levels;
}
/* the level whose texel is about one screen pixel across */
function mipLevel(levels, texelsPerPixel) {
  if (!(texelsPerPixel > 1)) return levels[0];
  const l = Math.log2(texelsPerPixel);
  return levels[Math.min(levels.length - 1, Math.round(l))];
}

const TAP = [0, 0, 0, 0];
function sampleBilinear(td, TW, TH, u, v) {
  let uu = u - Math.floor(u), vv = v - Math.floor(v);
  const fx = uu * TW - 0.5, fy = (1 - vv) * TH - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const ax = fx - x0, ay = fy - y0;
  const xa = ((x0 % TW) + TW) % TW, xb = ((x0 + 1) % TW + TW) % TW;
  const ya = ((y0 % TH) + TH) % TH, yb = ((y0 + 1) % TH + TH) % TH;
  const i00 = (ya * TW + xa) * 4, i10 = (ya * TW + xb) * 4;
  const i01 = (yb * TW + xa) * 4, i11 = (yb * TW + xb) * 4;
  const w00 = (1 - ax) * (1 - ay), w10 = ax * (1 - ay), w01 = (1 - ax) * ay, w11 = ax * ay;
  TAP[0] = td[i00] * w00 + td[i10] * w10 + td[i01] * w01 + td[i11] * w11;
  TAP[1] = td[i00 + 1] * w00 + td[i10 + 1] * w10 + td[i01 + 1] * w01 + td[i11 + 1] * w11;
  TAP[2] = td[i00 + 2] * w00 + td[i10 + 2] * w10 + td[i01 + 2] * w01 + td[i11 + 2] * w11;
  TAP[3] = td[i00 + 3] * w00 + td[i10 + 3] * w10 + td[i01 + 3] * w01 + td[i11 + 3] * w11;
  return TAP;
}

function drawMesh(mesh, albedo, useVertexColor, bias=0, toon=false, tex=null){
  mesh.updateMatrixWorld(); const M = mesh.matrixWorld;
  /* A character is not a tree: it is meant to be smooth-shaded, and the face
     normal this rasteriser uses everywhere else turns a bob into a helmet and
     a hoodie into a blob. Meshes flagged userData.smooth get the light
     interpolated across the triangle from their vertex normals instead. */
  const smoothWanted = !!(mesh.userData && mesh.userData.smooth && mesh.geometry.attributes.normal);
  const nMat = smoothWanted ? new THREE.Matrix3().getNormalMatrix(M) : null;
  const vN = new THREE.Vector3();
  const toonStep = (x) => (x < -0.5 ? 0.30 : x < 0 ? 0.45 : x < 0.5 ? 0.80 : 1.0);
  const geo = mesh.geometry;
  geo.computeBoundingSphere();
  const pos = geo.attributes.position.array;
  const idx = geo.index ? geo.index.array : null;
  const colAttr = geo.attributes.color;
  const uvAttr = tex ? geo.attributes.uv : null;
  const texPix = uvAttr ? texPixelsOf(tex) : null;
  if (process.env.TEXDBG === '1') console.log('[tex]', mesh.name, 'uv', !!uvAttr, 'pix', texPix && texPix.w + 'x' + texPix.h);
  const nTri = idx ? idx.length/3 : pos.length/9;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
  const nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t=0;t<nTri;t++){
    const i0 = idx?idx[t*3]:t*3, i1 = idx?idx[t*3+1]:t*3+1, i2 = idx?idx[t*3+2]:t*3+2;
    A.fromArray(pos, i0*3).applyMatrix4(M); B.fromArray(pos, i1*3).applyMatrix4(M); Cc.fromArray(pos, i2*3).applyMatrix4(M);
    if (!projectVec(A,pA) || !projectVec(B,pB) || !projectVec(Cc,pC)) continue;
    const minX = Math.max(0, Math.floor(Math.min(pA.x,pB.x,pC.x)));
    const maxX = Math.min(W-1, Math.ceil(Math.max(pA.x,pB.x,pC.x)));
    const minY = Math.max(0, Math.floor(Math.min(pA.y,pB.y,pC.y)));
    const maxY = Math.min(H-1, Math.ceil(Math.max(pA.y,pB.y,pC.y)));
    if (maxX < minX || maxY < minY) continue;
    e1.subVectors(B,A); e2.subVectors(Cc,A); nrm.crossVectors(e1,e2).normalize();
    if (nrm.y < 0) nrm.negate();
    const depthMin = Math.min(pA.w, pB.w, pC.w) - bias;
    // flat stylised lambert + hemisphere
    const rawNL = nrm.dot(sunDir);
    const ndl = toon
      ? (rawNL < -0.5 ? 0.30 : rawNL < 0 ? 0.45 : rawNL < 0.5 ? 0.80 : 1.0)
      : Math.max(0, rawNL);
    const hemiT = nrm.y*0.5+0.5;
    // matches three's physically based lights: irradiance / PI * albedo
    const sunPart = [0,1,2].map(k => sunCol[k]*ndl*SET.sunIntensity/Math.PI);
    const fillPart = [0,1,2].map(k => (hemiGround[k]*(1-hemiT) + hemiSky[k]*hemiT)*SET.hemiIntensity/Math.PI);
    const light = [0,1,2].map(k => sunPart[k] + fillPart[k]);
    const litTotal = [0,1,2].map(k => (fillPart[k] + sunPart[k]) || 1);
    const sunShare = sunPart[0] + sunPart[1] + sunPart[2] > 1e-5;
    let base = albedo;
    if (useVertexColor && colAttr) {
      const c0 = [colAttr.array[i0*3],colAttr.array[i0*3+1],colAttr.array[i0*3+2]];
      const c1 = [colAttr.array[i1*3],colAttr.array[i1*3+1],colAttr.array[i1*3+2]];
      const c2 = [colAttr.array[i2*3],colAttr.array[i2*3+1],colAttr.array[i2*3+2]];
      base = [0,1,2].map(k=>albedo[k]*(c0[k]+c1[k]+c2[k])/3);
    }
    let col = [0,1,2].map(k=> base[k]*light[k]);
    if (DEBUG_OWNER) col = albedo;
    let uv0 = null, uv1 = null, uv2 = null;
    if (texPix) {
      uv0 = [uvAttr.getX(i0), uvAttr.getY(i0)];
      uv1 = [uvAttr.getX(i1), uvAttr.getY(i1)];
      uv2 = [uvAttr.getX(i2), uvAttr.getY(i2)];
    }
    /* vertex light for the smooth path: two numbers per corner, interpolated */
    let sv0 = 0, sv1 = 0, sv2 = 0, sh0 = 0, sh1 = 0, sh2 = 0;
    if (smoothWanted) {
      const na = geo.attributes.normal.array;
      vN.set(na[i0*3], na[i0*3+1], na[i0*3+2]).applyMatrix3(nMat).normalize();
      sv0 = toonStep(vN.dot(sunDir)); sh0 = vN.y * 0.5 + 0.5;
      vN.set(na[i1*3], na[i1*3+1], na[i1*3+2]).applyMatrix3(nMat).normalize();
      sv1 = toonStep(vN.dot(sunDir)); sh1 = vN.y * 0.5 + 0.5;
      vN.set(na[i2*3], na[i2*3+1], na[i2*3+2]).applyMatrix3(nMat).normalize();
      sv2 = toonStep(vN.dot(sunDir)); sh2 = vN.y * 0.5 + 0.5;
    }
    const area = (pB.x-pA.x)*(pC.y-pA.y)-(pC.x-pA.x)*(pB.y-pA.y);
    if (Math.abs(area) < 1e-9) continue;
    /* side: the outline is a hull drawn back-faces-only, so the faces that
       point at the camera are skipped — the same culling WebGL does */
    const sideMode = mesh.material && mesh.material.side;
    if (sideMode === THREE.BackSide || sideMode === THREE.DoubleSide) {
      _e1.subVectors(B, A); _e2.subVectors(Cc, A); _nrm.crossVectors(_e1, _e2);
      _toCam.subVectors(camPos, A);
      const facing = _nrm.dot(_toCam);
      if (sideMode === THREE.BackSide && facing > 0) continue;
      if (sideMode === THREE.FrontSide && facing < 0) continue;
    }
    const inv = 1/area;
    for (let y=minY;y<=maxY;y++){
      for (let x=minX;x<=maxX;x++){
        const cx=x+0.5, cy=y+0.5;
        const w0 = ((pB.x-cx)*(pC.y-cy)-(pC.x-cx)*(pB.y-cy))*inv;
        const w1 = ((pC.x-cx)*(pA.y-cy)-(pA.x-cx)*(pC.y-cy))*inv;
        const w2 = 1-w0-w1;
        if (w0<0 || w1<0 || w2<0) continue;
        const depth = 1/(w0/pA.w + w1/pB.w + w2/pC.w) - bias;
        const kk=y*W+x;
        if (depth >= zbuf[kk]) continue;
        zbuf[kk]=depth;
        const fog = fogFactor(depth);
        const k3=kk*3;
        let r0 = col[0], g0 = col[1], b0 = col[2];
        let sp0 = sunPart[0], sp1 = sunPart[1], sp2 = sunPart[2];
        let fp0 = fillPart[0], fp1 = fillPart[1], fp2 = fillPart[2];
        let lt0 = litTotal[0], lt1 = litTotal[1], lt2 = litTotal[2];
        let share = sunShare;
        if (smoothWanted) {
          const ndlS = sv0*w0 + sv1*w1 + sv2*w2;
          const hemiS = sh0*w0 + sh1*w1 + sh2*w2;
          sp0 = sunCol[0]*ndlS*SET.sunIntensity/Math.PI;
          sp1 = sunCol[1]*ndlS*SET.sunIntensity/Math.PI;
          sp2 = sunCol[2]*ndlS*SET.sunIntensity/Math.PI;
          fp0 = (hemiGround[0]*(1-hemiS) + hemiSky[0]*hemiS)*SET.hemiIntensity/Math.PI;
          fp1 = (hemiGround[1]*(1-hemiS) + hemiSky[1]*hemiS)*SET.hemiIntensity/Math.PI;
          fp2 = (hemiGround[2]*(1-hemiS) + hemiSky[2]*hemiS)*SET.hemiIntensity/Math.PI;
          r0 = base[0]*(sp0+fp0); g0 = base[1]*(sp1+fp1); b0 = base[2]*(sp2+fp2);
          lt0 = (fp0+sp0)||1; lt1 = (fp1+sp1)||1; lt2 = (fp2+sp2)||1;
          share = sp0+sp1+sp2 > 1e-5;
          if (DEBUG_OWNER) { r0 = albedo[0]; g0 = albedo[1]; b0 = albedo[2]; }
        }
        if (shadowOn && share) {
          /* interpolate the world point of this pixel, then ask the sun's map */
          const wx = w0*A.x + w1*B.x + w2*Cc.x;
          const wy = w0*A.y + w1*B.y + w2*Cc.y;
          const wz = w0*A.z + w1*B.z + w2*Cc.z;
          const vis = shadowVisibility(wx, wy, wz);
          if (vis < 1) {
            r0 *= (fp0 + sp0*vis)/lt0;
            g0 *= (fp1 + sp1*vis)/lt1;
            b0 *= (fp2 + sp2*vis)/lt2;
          }
        }
        if (texPix) {
          let uu = uv0[0]*w0 + uv1[0]*w1 + uv2[0]*w2;
          let vv = uv0[1]*w0 + uv1[1]*w1 + uv2[1]*w2;
          uu = uu - Math.floor(uu); vv = vv - Math.floor(vv);
          const tx = Math.min(texPix.w - 1, Math.floor(uu * texPix.w));
          const ty = Math.min(texPix.h - 1, Math.floor((1 - vv) * texPix.h));
          const t4 = (ty * texPix.w + tx) * 4;
          r0 *= toLin(texPix.data[t4]);
          g0 *= toLin(texPix.data[t4 + 1]);
          b0 *= toLin(texPix.data[t4 + 2]);
        }
        px[k3]=r0*(1-fog)+fogColor[0]*fog;
        px[k3+1]=g0*(1-fog)+fogColor[1]*fog;
        px[k3+2]=b0*(1-fog)+fogColor[2]*fog;
      }
    }
  }
}

/* the sun's depth map, built from where the frame puts her */
buildShadowMap(G.refs.playerGroup ? G.refs.playerGroup.position : camera.position);

// terrain
const HIDEGEO = (process.env.HIDEGEO || '').split(',');
if (!HIDEGEO.includes('terrain'))
drawMesh(LAND.terrain, DEBUG_OWNER ? [0.15,0.6,0.15] : [1,1,1], !DEBUG_OWNER, 0, false, LAND.grassTexture);   // G5: the painted grass tile
// Part 9: the dirt verge, laid on the same heightfield the road sits on
if (LAND.verge && !HIDEGEO.includes('verge'))
  drawMesh(LAND.verge, [1, 1, 1], true, 0.015, false, LAND.vergeTexture);
// road + shoulders + lines
const tg = G.refs.trackGroup;
const byName = {};
for (const ch of tg.children) byName[ch.name || ch.uuid] = ch;
for (const ch of tg.children) {
  if (ch.name !== 'road') continue;
  /* the tarmac is a texture (#30363f with aggregate and repairs), so the
     still has to show that texture, not a flat stand-in for it */
  if (ch.material && ch.material.map) drawTexturedMesh(ch, 0.05);
  else drawMesh(ch, DEBUG_OWNER ? [0.9,0.15,0.15] : [0.052,0.056,0.064], false, 0.05);
}
const isLine = (ch) => ch === byName['centre-line'] ||
  (ch.material && ch.material.color && ch.material.color.getHex() > 0xf00000 &&
   ch.geometry.attributes.position.count === 2468);
for (const ch of tg.children) {
  if (ch.name === 'road') continue;
  if (isLine(ch) && process.env.NOLINES === '1') continue;
  /* Part 4: the shoulders are gravel and the paint is worn, so every member of
     the track group is sampled from its own map, not filled with a flat stand-in */
  if (ch.material && ch.material.map) drawTexturedMesh(ch, isLine(ch) ? 0.60 : 0.05);
  else if (isLine(ch)) drawMesh(ch, DEBUG_OWNER ? [0.2,0.4,1] : [0.86,0.90,0.93], false, 0.12);
  else drawMesh(ch, [0.34,0.33,0.30], false, 0.05);
}

// ---------- Part 6: the planar reflection ----------
/* The page renders the scene from a camera mirrored about each live puddle's
   own plane and samples it projectively. A still renderer can do the same
   thing the other way round and get the identical picture: mirror the world
   about the plane, keep the camera, and the reflection falls on the very
   pixel the water is on. So: reflect every point through y = 2P - y, draw the
   hill above the water into its own buffer, and let the water read it. */
function mirrorMatrixY(planeY) {
  return new THREE.Matrix4().set(1,0,0,0, 0,-1,0,2*planeY, 0,0,1,0, 0,0,0,1);
}
const _mDir = new THREE.Vector3();
function fillMirrorSky() {
  /* the inverted sky: the same ramp, sampled along the reflected ray */
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = (j * W + i) * 3;
    _mDir.set((i + 0.5) / W * 2 - 1, 1 - (j + 0.5) / H * 2, 0.5).unproject(camera).sub(camPos).normalize();
    const h = Math.max(0, -_mDir.y);           // reflected: up becomes down
    let col = mix(hor, mid, ss(0, 0.34, h));
    col = mix(col, top, ss(0.28, 0.92, h));
    px[k] = col[0]; px[k+1] = col[1]; px[k+2] = col[2];
  }
}
function drawMirrorWorld() {
  const skip = (process.env.SKIP || '').split(',').filter(Boolean);
  const hide = (process.env.HIDE || '').split(',').filter(Boolean);
  if (G.refs.vegetation) {
    for (const m of G.refs.vegetation.meshes) {
      if (skip.some(k => m.name.includes(k))) continue;
      if (m.isInstancedMesh) drawInstanced(m, [1, 1, 1], 0.05);
      else drawMesh(m, [1, 1, 1], true, 0.02);
    }
  }
  if (G.refs.props) {
    for (const m of G.refs.props.meshes) {
      if (skip.some(k => (m.name || '').includes(k))) continue;
      if (m.isInstancedMesh) drawInstanced(m, [1, 1, 1], 0.06);
      else if (m.isLineSegments) drawLineSegments(m);
      else if (m.isMesh && m.material && m.material.map) drawTexturedMesh(m, 0.03);
      else if (m.isMesh) {
        const vc = !!m.geometry.attributes.color;
        drawMesh(m, vc ? [1, 1, 1] : [0.34, 0.36, 0.38], vc, 0.03);
      }
    }
  }
  if (process.env.PLY !== '0') {
    if (hide.indexOf('player') === -1) drawRider(G.refs.playerGroup);
    if (hide.indexOf('ren') === -1) drawRider(G.ren && G.ren.group);
    const drawGroup = (root) => {
      if (!root) return;
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (!o.isMesh || !o.visible || o.material.transparent) return;
        drawMesh(o, o.material.color ? [o.material.color.r, o.material.color.g, o.material.color.b] : [1,1,1],
          !!o.geometry.attributes.color, 0.30, o.material.isMeshToonMaterial === true);
      });
    };
    if (G.traffic) for (const c of G.traffic.cars) drawGroup(c.root);
  }
}
function renderMirrorPass(planeY) {
  const savePx = px, saveZ = zbuf, saveVp = vp;
  px = new Float32Array(W * H * 3);
  zbuf = new Float32Array(W * H).fill(Infinity);
  vp = new THREE.Matrix4().multiplyMatrices(saveVp, mirrorMatrixY(planeY));
  renderShadowlessWorld();
  if (process.env.MIRRORDBG === '1') {
    const hv = G.refs.playerGroup.position.clone();
    hv.y += 1.6;
    const q = { x: 0, y: 0, w: 0 };
    projectVec(hv, q);
    vp = saveVp;
    const q2 = { x: 0, y: 0, w: 0 };
    projectVec(hv, q2);
    vp = new THREE.Matrix4().multiplyMatrices(saveVp, mirrorMatrixY(planeY));
    console.log('[mirror] plane', planeY.toFixed(2), 'head y mirrored', q.y.toFixed(1), 'unmirrored', q2.y.toFixed(1));
  }
  if (process.env.MIRRORONLY === '1') {
    const g = G.refs.playerGroup;
    g.updateMatrixWorld(true);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, nMesh = 0, nVis = 0;
    const q = { x: 0, y: 0, w: 0 };
    g.traverse((o) => {
      if (!o.isMesh) return;
      nMesh++; if (!o.visible) return; nVis++;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (!projectVec(v, q)) continue;
        x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x);
        y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
      }
    });
    console.log('[only] meshes', nMesh, 'visible', nVis, 'bbox', x0.toFixed(0), y0.toFixed(0), x1.toFixed(0), y1.toFixed(0), 'frame', W, H);
  }
  const buf = px;
  px = savePx; zbuf = saveZ; vp = saveVp;
  return buf;
}
function renderShadowlessWorld() {
  const wasOn = shadowOn;
  shadowOn = false;
  fillMirrorSky();
  drawMirrorWorld();
  shadowOn = wasOn;
}

// ---------- Part 5: the wet patches, as shape ----------
/* the page shades these in GLSL; this is the same arithmetic in JS — the same
   band, the same frayed edge, the same dry islands, the same dark wash — so
   the still shows exactly what the page draws */
const WG = G.wet;
const WU = WG.uniforms;
const SH = WG.shape;
const wC3 = (c) => [c.r, c.g, c.b];
const wBase = wC3(WU.uWetBase.value), wSheen = wC3(WU.uSheen.value);
const wMix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const wSS = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q); };
const wFract = (v) => v - Math.floor(v);
const wHash = (x, y) => {
  let px2 = wFract(x * 123.34), py2 = wFract(y * 456.21);
  const d = px2 * (px2 + 45.32) + py2 * (py2 + 45.32);
  px2 += d; py2 += d;
  return wFract(px2 * py2);
};
const wNoise = (x, y) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = wHash(ix, iy), b = wHash(ix + 1, iy), c = wHash(ix, iy + 1), d = wHash(ix + 1, iy + 1);
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return ab + (cd - ab) * uy;
};

const wA = new THREE.Vector3(), wB = new THREE.Vector3(), wD = new THREE.Vector3();
const wT = { x: 0, y: 0, w: 0 }, wT2 = { x: 0, y: 0, w: 0 }, wT3 = { x: 0, y: 0, w: 0 };

function drawWater(plate) {
  const mesh = plate.mesh;
  if (!mesh || (!mesh.visible && !plate.live)) return;
  mesh.updateMatrixWorld();
  const geo = mesh.geometry, M = mesh.matrixWorld;
  const pos = geo.attributes.position.array, uv = geo.attributes.uv.array;
  const trk = geo.attributes.aTrack ? geo.attributes.aTrack.array : null;
  if (!trk) return;
  const idx = geo.index ? geo.index.array : null;
  const nTri = idx ? idx.length / 3 : pos.length / 9;
  for (let t = 0; t < nTri; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
    wA.fromArray(pos, i0 * 3).applyMatrix4(M);
    wB.fromArray(pos, i1 * 3).applyMatrix4(M);
    wD.fromArray(pos, i2 * 3).applyMatrix4(M);
    if (!projectVec(wA, wT) || !projectVec(wB, wT2) || !projectVec(wD, wT3)) continue;
    const minX = Math.max(0, Math.floor(Math.min(wT.x, wT2.x, wT3.x)));
    const maxX = Math.min(W - 1, Math.ceil(Math.max(wT.x, wT2.x, wT3.x)));
    const minY = Math.max(0, Math.floor(Math.min(wT.y, wT2.y, wT3.y)));
    const maxY = Math.min(H - 1, Math.ceil(Math.max(wT.y, wT2.y, wT3.y)));
    if (maxX < minX || maxY < minY) continue;
    const area = (wT2.x - wT.x) * (wT3.y - wT.y) - (wT3.x - wT.x) * (wT2.y - wT.y);
    if (Math.abs(area) < 1e-9) continue;
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cx = x + 0.5, cy = y + 0.5;
        const b0 = ((wT2.x - cx) * (wT3.y - cy) - (wT3.x - cx) * (wT2.y - cy)) * inv;
        const b1 = ((wT3.x - cx) * (wT.y - cy) - (wT.x - cx) * (wT3.y - cy)) * inv;
        const b2 = 1 - b0 - b1;
        if (b0 < 0 || b1 < 0 || b2 < 0) continue;
        const depth = 1 / (b0 / wT.w + b1 / wT2.w + b2 / wT3.w);
        const kk = y * W + x, k3 = kk * 3;

        const station = trk[i0 * 2] * b0 + trk[i1 * 2] * b1 + trk[i2 * 2] * b2;
        const lat = trk[i0 * 2 + 1] * b0 + trk[i1 * 2 + 1] * b1 + trk[i2 * 2 + 1] * b2;
        const vv = uv[i0 * 2 + 1] * b0 + uv[i1 * 2 + 1] * b1 + uv[i2 * 2 + 1] * b2;

        /* --- the same shape the page computes ------------------------- */
        const widen = wNoise(station * SH.widen, 4.7);
        const halfW = 3.8 * (SH.base + SH.amp * widen);
        const rag = (wNoise(station * SH.ragA, lat * 0.9) - 0.5) * 0.95 +
                    (wNoise(station * SH.ragB, lat * 0.3) - 0.5) * 0.80;
        const sway = (wNoise(station * SH.drift, 9.1) - 0.5) * 2 * SH.sway;
        const dEdge = Math.abs(lat - sway) + rag - halfW;
        let m = 1 - wSS(-SH.melt, SH.melt, dEdge);
        const rim = Math.exp(-Math.pow(dEdge / 0.26, 2)) * 0.34;
        const island = wNoise(station * SH.island + 11.3, lat * 0.45 + 3.1);
        m *= wSS(SH.islandLo, SH.islandHi, island);
        const edge = wSS(0, SH.side, 3.8 - Math.abs(lat));
        const ends = wSS(0, 0.035, Math.min(vv, 1 - vv));
        const alpha = WU.uOpacity.value * m * edge * ends;
        if (alpha < 0.012) continue;
        if (process.env.WETDEBUG === '1') {
          px[k3] = 1; px[k3 + 1] = 0; px[k3 + 2] = 1;
          continue;
        }

        /* --- the view ray, and the Fresnel every wet surface has ------- */
        const wy = wA.y * b0 + wB.y * b1 + wD.y * b2;
        const wx = wA.x * b0 + wB.x * b1 + wD.x * b2;
        const wz = wA.z * b0 + wB.z * b1 + wD.z * b2;
        const vx = camPos.x - wx, vz = camPos.z - wz;
        let vy = camPos.y - wy;
        const len = Math.hypot(vx, vy, vz) || 1;
        vy /= len;
        const vxn = vx / len, vzn = vz / len;
        const fres = Math.pow(1 - Math.min(1, Math.max(0, vy)), 3.2);

        let col, alphaUse = alpha;
        if (plate.mirrorBuf) {
          /* --- a live mirror: the world, inverted, through the water --- */
          const r1 = Math.sin(wz * 2.6 + WU.uTime.value * 1.35) + Math.sin(wx * 3.4 - WU.uTime.value * 0.9);
          const r2 = wNoise(wx * 1.6 + WU.uTime.value * 0.05, wz * 2.1 - WU.uTime.value * 0.07) - 0.5;
          const r3 = wNoise(wz * 5.5 - WU.uTime.value * 0.11, wx * 4.7 + WU.uTime.value * 0.08) - 0.5;
          const wobX = r1 * 0.0032 + r2 * 0.0060 + r3 * 0.0028;
          const wobY = (r1 * 0.7 + r2 * 1.4 + r3 * 0.9) * 0.0032;
          const sx = Math.min(W - 1, Math.max(0, Math.round(x + wobX * W)));
          const sy = Math.min(H - 1, Math.max(0, Math.round(y + wobY * H)));
          const sk = (sy * W + sx) * 3;
          const buf = plate.mirrorBuf;
          const shim = wNoise(wx * 2.3 + WU.uTime.value * 0.33, wz * 3.1 - WU.uTime.value * 0.47);
          const sh = 0.84 + 0.32 * shim;
          const refl = [buf[sk] * sh, buf[sk + 1] * sh, buf[sk + 2] * sh];
          const MU = WG.mirror.mirrors[0].uniforms;
          const tintC = wC3(MU.uTint.value), gain = MU.uGain.value, tm = MU.uTintMix.value;
          const tinted = [0, 1, 2].map((q) => (refl[q] + (refl[q] * tintC[q] * 1.45 - refl[q]) * tm) * gain);
          const k2 = Math.min(1, Math.max(0, 0.16 + 0.84 * fres + rim * 0.30)) * 0.92;
          col = wMix(wBase, tinted, k2).map((v) => v * (0.90 + 0.16 * rim));
          alphaUse = MU.uOpacity.value * m * edge * ends;
        } else {
          /* --- the far material: the sky it would give back ------------- */
          const R = [-vxn, Math.max(0, vy), -vzn];
          let sky = wMix(hor, mid, wSS(SET.skyRamp.midLo, SET.skyRamp.midHi, R[1]));
          sky = wMix(sky, top, wSS(SET.skyRamp.topLo, SET.skyRamp.topHi, R[1]));
          const cl = wNoise(R[0] * 3.1 + WU.uTime.value * 0.004, R[2] * 3.1) *
                     wNoise(R[0] * 1.7 - 2.3, R[2] * 1.7 + 1.1);
          sky = wMix(sky, wC3(WU.uCloud.value), wSS(0.16, 0.52, cl) * 0.60);
          sky = sky.map((v) => v * 1.12);
          const sheenC = wMix(wSheen, sky, WU.uSkyMix.value);
          const mott = wNoise(station * 0.55, lat * 1.4) - 0.5;
          const Rg = WU.uSheenLo.value * 0.8 + (1 - WU.uSheenLo.value * 0.8) * fres;
          const gloss = Math.min(1, Math.max(0, Rg + rim * 0.30 + mott * 0.16)) * (0.82 + 0.18 * m);
          col = wMix(wBase, sheenC, gloss);
          const deep = 1 - 0.26 * wSS(0.35, 1.0, m) * (1 - Rg * 0.55);
          col = [col[0] * deep, col[1] * deep, col[2] * deep];
          const rip = wNoise(wz * 1.7, wx * 2.4);
          col = [col[0] * (0.93 + 0.13 * rip), col[1] * (0.93 + 0.13 * rip), col[2] * (0.93 + 0.13 * rip)];
        }

        const fog = fogFactor(depth);
        px[k3] = (col[0] * (1 - fog) + fogColor[0] * fog) * alphaUse + px[k3] * (1 - alphaUse);
        px[k3 + 1] = (col[1] * (1 - fog) + fogColor[1] * fog) * alphaUse + px[k3 + 1] * (1 - alphaUse);
        px[k3 + 2] = (col[2] * (1 - fog) + fogColor[2] * fog) * alphaUse + px[k3 + 2] * (1 - alphaUse);
      }
    }
  }
}
if (process.env.NOWET !== '1') {
  /* one reflection per live mirror, each about its own plane */
  const liveM = (WG.mirror ? WG.mirror.mirrors : []).filter(m => m.live && m.plate);
  for (const m of liveM) {
    m.plate.mirrorBuf = renderMirrorPass(m.planePoint.y);
    m.plate.mirrorSpan = [m.plate.start, m.plate.end];
  }
  for (const pl of WG.puddle.plates) drawWater(pl);
  if (liveM.length) globalThis.MIRRORSHOT = liveM[0].plate.mirrorBuf;
  if (process.env.MIRRORDBG === '1') console.log('[mirror] passes', liveM.length,
    liveM.map(m => m.plate.start.toFixed(0) + '-' + m.plate.end.toFixed(0)).join(' '));
}

// ---------- ridges + islands (unlit silhouettes) ----------
function drawFlat(mesh){
  mesh.updateMatrixWorld(); const M = mesh.matrixWorld;
  const geo = mesh.geometry;
  const pos = geo.attributes.position.array;
  const colAttr = geo.attributes.color;
  const idx = geo.index ? geo.index.array : null;
  const nTri = idx ? idx.length/3 : pos.length/9;
  const A=new THREE.Vector3(), B=new THREE.Vector3(), Cc=new THREE.Vector3();
  for (let t=0;t<nTri;t++){
    const i0=idx?idx[t*3]:t*3, i1=idx?idx[t*3+1]:t*3+1, i2=idx?idx[t*3+2]:t*3+2;
    A.fromArray(pos,i0*3).applyMatrix4(M); B.fromArray(pos,i1*3).applyMatrix4(M); Cc.fromArray(pos,i2*3).applyMatrix4(M);
    if(!projectVec(A,pA)||!projectVec(B,pB)||!projectVec(Cc,pC)) continue;
    const minX=Math.max(0,Math.floor(Math.min(pA.x,pB.x,pC.x))), maxX=Math.min(W-1,Math.ceil(Math.max(pA.x,pB.x,pC.x)));
    const minY=Math.max(0,Math.floor(Math.min(pA.y,pB.y,pC.y))), maxY=Math.min(H-1,Math.ceil(Math.max(pA.y,pB.y,pC.y)));
    if(maxX<minX||maxY<minY) continue;
    const depthMin=Math.min(pA.w,pB.w,pC.w);
    const A0 = colAttr?[colAttr.array[i0*3],colAttr.array[i0*3+1],colAttr.array[i0*3+2]]:[0.5,0.7,0.7];
    const A1 = colAttr?[colAttr.array[i1*3],colAttr.array[i1*3+1],colAttr.array[i1*3+2]]:[0.5,0.7,0.7];
    const A2 = colAttr?[colAttr.array[i2*3],colAttr.array[i2*3+1],colAttr.array[i2*3+2]]:[0.5,0.7,0.7];
    const area=(pB.x-pA.x)*(pC.y-pA.y)-(pC.x-pA.x)*(pB.y-pA.y); if(Math.abs(area)<1e-9) continue;
    const inv=1/area;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const cx=x+0.5, cy=y+0.5;
      const w0=((pB.x-cx)*(pC.y-cy)-(pC.x-cx)*(pB.y-cy))*inv;
      const w1=((pC.x-cx)*(pA.y-cy)-(pA.x-cx)*(pC.y-cy))*inv;
      const w2=1-w0-w1;
      if(w0<0||w1<0||w2<0) continue;
      const depth = 1/(w0/pA.w + w1/pB.w + w2/pC.w);
      const kk=y*W+x; if(depth>=zbuf[kk]) continue;
      zbuf[kk]=depth; const k3=kk*3;
      const m0=w0, m1=w1, m2=w2;
      px[k3]  = A0[0]*m0 + A1[0]*m1 + A2[0]*m2;
      px[k3+1]= A0[1]*m0 + A1[1]*m1 + A2[1]*m2;
      px[k3+2]= A0[2]*m0 + A1[2]*m1 + A2[2]*m2;
    }
  }
}
const FLATHIDE = (process.env.FLATHIDE || '').split(',').filter(Boolean);
for (const ch of G.refs.scene.children) {
  if (ch.name === 'ridges' || ch.name === 'islands') {
    if (FLATHIDE.includes(ch.name)) continue;
    ch.children.forEach(drawFlat);
  }
}



// ---------- instanced vegetation ----------
function drawInstanced(mesh, albedo, bias = 0) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position.array;
  const idx = geo.index ? geo.index.array : null;
  const colAttr = geo.attributes.color;
  const nTri = idx ? idx.length / 3 : pos.length / 9;
  const mI = new THREE.Matrix4(), M = new THREE.Matrix4();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
  const nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let inst = 0; inst < mesh.count; inst++) {
    mesh.getMatrixAt(inst, mI);
    M.multiplyMatrices(mesh.matrixWorld, mI);
    let tint = [1, 1, 1];
    if (mesh.instanceColor) tint = [mesh.instanceColor.getX(inst), mesh.instanceColor.getY(inst), mesh.instanceColor.getZ(inst)];
    for (let t = 0; t < nTri; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      A.fromArray(pos, i0 * 3).applyMatrix4(M); B.fromArray(pos, i1 * 3).applyMatrix4(M); Cc.fromArray(pos, i2 * 3).applyMatrix4(M);
      if (!projectVec(A, pA) || !projectVec(B, pB) || !projectVec(Cc, pC)) continue;
      const minX = Math.max(0, Math.floor(Math.min(pA.x, pB.x, pC.x))), maxX = Math.min(W - 1, Math.ceil(Math.max(pA.x, pB.x, pC.x)));
      const minY = Math.max(0, Math.floor(Math.min(pA.y, pB.y, pC.y))), maxY = Math.min(H - 1, Math.ceil(Math.max(pA.y, pB.y, pC.y)));
      if (maxX < minX || maxY < minY) continue;
      e1.subVectors(B, A); e2.subVectors(Cc, A); nrm.crossVectors(e1, e2).normalize();
      const ndl = Math.max(0, nrm.dot(sunDir));
      const hemiT = nrm.y * 0.5 + 0.5;
      const light = [0, 1, 2].map(k => (sunCol[k] * ndl * SET.sunIntensity + (hemiGround[k] * (1 - hemiT) + hemiSky[k] * hemiT) * SET.hemiIntensity) / Math.PI);
      let base = albedo;
      if (colAttr) {
        const c0 = [colAttr.array[i0 * 3], colAttr.array[i0 * 3 + 1], colAttr.array[i0 * 3 + 2]];
        const c1 = [colAttr.array[i1 * 3], colAttr.array[i1 * 3 + 1], colAttr.array[i1 * 3 + 2]];
        const c2 = [colAttr.array[i2 * 3], colAttr.array[i2 * 3 + 1], colAttr.array[i2 * 3 + 2]];
        base = [0, 1, 2].map(k => albedo[k] * (c0[k] + c1[k] + c2[k]) / 3 * tint[k]);
      }
      const col = [0, 1, 2].map(k => base[k] * light[k]);
      const area = (pB.x - pA.x) * (pC.y - pA.y) - (pC.x - pA.x) * (pB.y - pA.y);
      if (Math.abs(area) < 1e-9) continue;
      const inv = 1 / area;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const cx = x + 0.5, cy = y + 0.5;
          const w0 = ((pB.x - cx) * (pC.y - cy) - (pC.x - cx) * (pB.y - cy)) * inv;
          const w1 = ((pC.x - cx) * (pA.y - cy) - (pA.x - cx) * (pC.y - cy)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const depth = 1 / (w0 / pA.w + w1 / pB.w + w2 / pC.w) - bias;
          const kk = y * W + x;
          if (depth >= zbuf[kk]) continue;
          zbuf[kk] = depth;
          const fog = fogFactor(depth);
          const k3 = kk * 3;
          px[k3] = col[0] * (1 - fog) + fogColor[0] * fog;
          px[k3 + 1] = col[1] * (1 - fog) + fogColor[1] * fog;
          px[k3 + 2] = col[2] * (1 - fog) + fogColor[2] * fog;
        }
      }
    }
  }
}
const SKIP = (process.env.SKIP || '').split(',').filter(Boolean);
if (G.refs.vegetation) {
  for (const m of G.refs.vegetation.meshes) {
    if (SKIP.some(k => m.name.includes(k))) continue;
    if (m.isInstancedMesh) drawInstanced(m, [1, 1, 1], 0.05);
    else drawMesh(m, [1, 1, 1], true, 0.02);
  }
}


// ---------- thin lines (power wires) ----------
function drawLineSegments(obj) {
  const pos = obj.geometry.attributes.position.array;
  obj.updateMatrixWorld();
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  const lc = obj.material.color;
  /* the browser blends a transparent line against whatever is behind it;
     the still has to do the same or a faint wire renders as a hard edge */
  const op = (obj.material.transparent && obj.material.opacity !== undefined) ? obj.material.opacity : 1;
  const depthWrite = obj.material.depthWrite !== false;
  for (let i = 0; i < pos.length; i += 6) {
    A.fromArray(pos, i).applyMatrix4(obj.matrixWorld);
    B.fromArray(pos, i + 3).applyMatrix4(obj.matrixWorld);
    if (!projectVec(A, pA) || !projectVec(B, pB)) continue;
    const steps = Math.min(300, Math.max(2, Math.ceil(Math.hypot(pB.x - pA.x, pB.y - pA.y))));
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const x = Math.round(pA.x + (pB.x - pA.x) * t);
      const y = Math.round(pA.y + (pB.y - pA.y) * t);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const depth = pA.w + (pB.w - pA.w) * t;
      const kk = y * W + x;
      if (depth >= zbuf[kk]) continue;
      if (depthWrite) zbuf[kk] = depth;
      const fog = fogFactor(depth);
      const k3 = kk * 3;
      const cr = lc.r * (1 - fog) + fogColor[0] * fog;
      const cg = lc.g * (1 - fog) + fogColor[1] * fog;
      const cb = lc.b * (1 - fog) + fogColor[2] * fog;
      px[k3] = cr * op + px[k3] * (1 - op);
      px[k3 + 1] = cg * op + px[k3 + 1] * (1 - op);
      px[k3 + 2] = cb * op + px[k3 + 2] * (1 - op);
    }
  }
}

// ---------- textured quads (curve signs), with alpha test ----------
function drawTexturedMesh(mesh, bias = 0) {
  const tex = mesh.material.map;
  const img = tex.image;
  if (!img || !img.getImageData) return;
  const td = img.getImageData(0, 0, img.width, img.height).data;
  const TW = img.width, TH = img.height;
  const MIPS = mipsOf(td, TW, TH);
  const mc = mesh.material.color;
  const mul = mc ? [mc.r, mc.g, mc.b] : [1, 1, 1];
  mesh.updateMatrixWorld();
  const M = mesh.matrixWorld;
  const geo = mesh.geometry;
  const pos = geo.attributes.position.array;
  const uv = geo.attributes.uv.array;
  const idx = geo.index ? geo.index.array : null;
  const nTri = idx ? idx.length / 3 : pos.length / 9;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
  const nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const ua = { u: 0, v: 0 }, ub = { u: 0, v: 0 }, uc = { u: 0, v: 0 };
  for (let t = 0; t < nTri; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
    A.fromArray(pos, i0 * 3).applyMatrix4(M); B.fromArray(pos, i1 * 3).applyMatrix4(M); Cc.fromArray(pos, i2 * 3).applyMatrix4(M);
    ua.u = uv[i0 * 2]; ua.v = uv[i0 * 2 + 1];
    ub.u = uv[i1 * 2]; ub.v = uv[i1 * 2 + 1];
    uc.u = uv[i2 * 2]; uc.v = uv[i2 * 2 + 1];
    if (!projectVec(A, pA) || !projectVec(B, pB) || !projectVec(Cc, pC)) continue;
    const minX = Math.max(0, Math.floor(Math.min(pA.x, pB.x, pC.x))), maxX = Math.min(W - 1, Math.ceil(Math.max(pA.x, pB.x, pC.x)));
    const minY = Math.max(0, Math.floor(Math.min(pA.y, pB.y, pC.y))), maxY = Math.min(H - 1, Math.ceil(Math.max(pA.y, pB.y, pC.y)));
    if (maxX < minX || maxY < minY) continue;
    e1.subVectors(B, A); e2.subVectors(Cc, A); nrm.crossVectors(e1, e2).normalize();
    if (nrm.y < 0) nrm.negate();
    const facing = nrm.dot(sunDir);
    const ndl = Math.max(0, Math.abs(facing));
    const hemiT = Math.abs(nrm.y) * 0.5 + 0.5;
    const sunPart = [0, 1, 2].map(k => sunCol[k] * ndl * SET.sunIntensity / Math.PI);
    const fillPart = [0, 1, 2].map(k => (hemiGround[k] * (1 - hemiT) + hemiSky[k] * hemiT) * SET.hemiIntensity / Math.PI);
    const litTotal = [0, 1, 2].map(k => (fillPart[k] + sunPart[k]) || 1);
    const sunShare = sunPart[0] + sunPart[1] + sunPart[2] > 1e-5;
    const area = (pB.x - pA.x) * (pC.y - pA.y) - (pC.x - pA.x) * (pB.y - pA.y);
    if (Math.abs(area) < 1e-9) continue;
    const inv = 1 / area;
    /* the footprint of this triangle in texels, axis by axis. An area-only
       estimate over-blurs a road running to the horizon — across it a texel is
       already a pixel, along it a texel covers ten — so take the smaller of the
       two axes and give a little ground back for the anisotropy. */
    const dwdx0 = (pB.y - pC.y) * inv, dwdy0 = (pC.x - pB.x) * inv;
    const dwdx1 = (pC.y - pA.y) * inv, dwdy1 = (pA.x - pC.x) * inv;
    const dwdx2 = -(dwdx0 + dwdx1), dwdy2 = -(dwdy0 + dwdy1);
    const dudx = (dwdx0 * ua.u + dwdx1 * ub.u + dwdx2 * uc.u) * TW;
    const dudy = (dwdy0 * ua.u + dwdy1 * ub.u + dwdy2 * uc.u) * TW;
    const dvdx = (dwdx0 * ua.v + dwdx1 * ub.v + dwdx2 * uc.v) * TH;
    const dvdy = (dwdy0 * ua.v + dwdy1 * ub.v + dwdy2 * uc.v) * TH;
    const JA = dudx * dudx + dvdx * dvdx, JB = dudy * dudy + dvdy * dvdy;
    const JC = dudx * dudy + dvdx * dvdy;
    const Jd = Math.sqrt(Math.max(0, (JA - JB) * (JA - JB) + 4 * JC * JC));
    const s1 = Math.sqrt(Math.max(0, 0.5 * (JA + JB + Jd)));
    const s2 = Math.sqrt(Math.max(0, 0.5 * (JA + JB - Jd)));
    const aniso = s1 / Math.max(s2, 1e-6);
    const lod = Math.min(MIPS.length - 1, Math.round(Math.log2(Math.max(1, s2 * Math.pow(aniso, 0.35)))));
    const mip = MIPS[lod];
    const mtd = mip.d, MTW = mip.w, MTH = mip.h;
    /* a painted line seen down the road is thinner than one pixel: without
       antialiasing the pixel-centre test would drop most of it and the paint
       would read as dashes. Anything under a pixel is drawn a pixel wide. */
    const edgeMax = Math.max(
      Math.hypot(pB.x - pA.x, pB.y - pA.y),
      Math.hypot(pC.x - pB.x, pC.y - pB.y),
      Math.hypot(pA.x - pC.x, pA.y - pC.y)) || 1;
    const alt = 2 * Math.abs(area) / edgeMax;
    const grow = alt < 1 ? (1 - alt) / (2 * Math.max(alt, 0.15)) : 0;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cx = x + 0.5, cy = y + 0.5;
        const w0 = ((pB.x - cx) * (pC.y - cy) - (pC.x - cx) * (pB.y - cy)) * inv;
        const w1 = ((pC.x - cx) * (pA.y - cy) - (pA.x - cx) * (pC.y - cy)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < -grow || w1 < -grow || w2 < -grow) continue;
        const u = Math.max(0, w0) * ua.u + Math.max(0, w1) * ub.u + Math.max(0, w2) * uc.u;
        const v = Math.max(0, w0) * ua.v + Math.max(0, w1) * ub.v + Math.max(0, w2) * uc.v;
        const tap = sampleBilinear(mtd, MTW, MTH, u, v);
        if (tap[3] < 110) continue;
        const depth = 1 / (w0 / pA.w + w1 / pB.w + w2 / pC.w) - bias;
        const kk = y * W + x;
        if (depth >= zbuf[kk]) continue;
        zbuf[kk] = depth;
        const fog = fogFactor(depth);
        const k3 = kk * 3;
        let sh = 1;
        if (shadowOn && sunShare) {
          const wx = w0 * A.x + w1 * B.x + w2 * Cc.x;
          const wy = w0 * A.y + w1 * B.y + w2 * Cc.y;
          const wz = w0 * A.z + w1 * B.z + w2 * Cc.z;
          sh = shadowVisibility(wx, wy, wz);
        }
        for (let k = 0; k < 3; k++) {
          const lin = Math.pow(tap[k] / 255, 2.2) * mul[k];
          const lightK = shadowOn && sunShare ? fillPart[k] + sunPart[k] * sh : fillPart[k] + sunPart[k];
          const c = lin * lightK;
          px[k3 + k] = c * (1 - fog) + fogColor[k] * fog;
        }
      }
    }
  }
}

/* ---------- contact shadows: the soft gradient quads under her and the cars ---------- */
function drawContactShadow(mesh, strength) {
  const tex = mesh.material.map;
  const img = tex && tex.image;
  if (!img || !img.getImageData) return;
  const td = img.getImageData(0, 0, img.width, img.height).data;
  const TW = img.width, TH = img.height;
  mesh.updateMatrixWorld();
  const geo = mesh.geometry;
  const pos = geo.attributes.position.array;
  const uv = geo.attributes.uv.array;
  const idx = geo.index ? geo.index.array : null;
  const nTri = idx ? idx.length / 3 : pos.length / 9;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3();
  for (let t = 0; t < nTri; t++) {
    const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
    A.fromArray(pos, i0 * 3).applyMatrix4(mesh.matrixWorld);
    B.fromArray(pos, i1 * 3).applyMatrix4(mesh.matrixWorld);
    Cc.fromArray(pos, i2 * 3).applyMatrix4(mesh.matrixWorld);
    if (!projectVec(A, pA) || !projectVec(B, pB) || !projectVec(Cc, pC)) continue;
    const minX = Math.max(0, Math.floor(Math.min(pA.x, pB.x, pC.x))), maxX = Math.min(W - 1, Math.ceil(Math.max(pA.x, pB.x, pC.x)));
    const minY = Math.max(0, Math.floor(Math.min(pA.y, pB.y, pC.y))), maxY = Math.min(H - 1, Math.ceil(Math.max(pA.y, pB.y, pC.y)));
    if (maxX < minX || maxY < minY) continue;
    const area = (pB.x - pA.x) * (pC.y - pA.y) - (pC.x - pA.x) * (pB.y - pA.y);
    if (Math.abs(area) < 1e-9) continue;
    const inv = 1 / area;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const cx = x + 0.5, cy = y + 0.5;
        const w0 = ((pB.x - cx) * (pC.y - cy) - (pC.x - cx) * (pB.y - cy)) * inv;
        const w1 = ((pC.x - cx) * (pA.y - cy) - (pA.x - cx) * (pC.y - cy)) * inv;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const depth = 1 / (w0 / pA.w + w1 / pB.w + w2 / pC.w);
        const kk = y * W + x;
        /* only on the surface behind it — never over her board or her legs */
        if (depth > zbuf[kk] + 1e-3) continue;
        const u = w0 * uv[i0 * 2] + w1 * uv[i1 * 2] + w2 * uv[i2 * 2];
        const v = w0 * uv[i0 * 2 + 1] + w1 * uv[i1 * 2 + 1] + w2 * uv[i2 * 2 + 1];
        const tx = Math.min(TW - 1, Math.max(0, Math.floor(u * TW)));
        const ty = Math.min(TH - 1, Math.max(0, Math.floor((1 - v) * TH)));
        const a = (td[(ty * TW + tx) * 4 + 3] / 255) * strength;
        if (a <= 0.002) continue;
        const k3 = kk * 3;
        px[k3] *= (1 - a); px[k3 + 1] *= (1 - a); px[k3 + 2] *= (1 - a);
      }
    }
  }
}
const NOSHADOW = process.env.NOSHADOW === '1';
if (!NOSHADOW && G.refs.contactTexture) {
  const ctex = G.refs.contactTexture;
  const quads = [];
  G.refs.scene.traverse((o) => {
    if (o.isMesh && o.material && o.material.map === ctex) quads.push(o);
  });
  for (const q of quads) drawContactShadow(q, Math.min(0.62, (q.material.opacity || 0.34) + 0.18));
  if (process.env.DEBUG_SHADOW) console.log('contact quads drawn', quads.length);
}

// ---------- the asset props (Part 1: the crates on the verge) ----------
if (G.refs.assetProps) {
  for (const root of G.refs.assetProps) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.material.transparent) return;
      if (o.material.map) drawTexturedMesh(o, 0.04);
      else {
        const vc = !!o.geometry.attributes.color;
        drawMesh(o, vc ? [1, 1, 1] : [0.55, 0.38, 0.22], vc, 0.04);
      }
    });
  }
}

// ---------- roadside props ----------
if (G.refs.props) {
  for (const m of G.refs.props.meshes) {
    if (SKIP.some(k => (m.name || '').includes(k))) continue;
    if (m.isInstancedMesh) drawInstanced(m, [1, 1, 1], 0.06);
    else if (m.isLineSegments) drawLineSegments(m);
    else if (m.isMesh && m.material && m.material.map) drawTexturedMesh(m, 0.03);
    else if (m.isMesh) {
      const vc = !!m.geometry.attributes.color;
      drawMesh(m, vc ? [1, 1, 1] : [0.34, 0.36, 0.38], vc, 0.03);
    }
  }
}


// ---------- the riders ----------
function drawRider(group) {
  if (!group) return;
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const mat = o.material;
    const col = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [1, 1, 1];
    const vc = !!o.geometry.attributes.color;
    if (OWNER_RIDER) { drawMesh(o, ownerSwatch(o), false, 0.30, false); return; }
    drawMesh(o, col, vc, 0.30, mat.isMeshToonMaterial === true);
  });
}
const HIDE = (process.env.HIDE || '').split(',').filter(Boolean);
if (HIDE.indexOf('rider') !== -1) {
  /* the girl without her board — used to measure her own height */
  const root = G.playerVisual && G.playerVisual.parts && G.playerVisual.parts.root;
  if (root) root.traverse((o) => { o.visible = false; });
}
if (HIDE.indexOf('board') !== -1) {
  /* the deck and its wheels, without the girl standing on them */
  const board = G.playerVisual && G.playerVisual.parts && G.playerVisual.parts.board;
  if (board) board.traverse((o) => { o.visible = false; });
}
if (process.env.PLY !== '0') {
  if (HIDE.indexOf('player') === -1) drawRider(G.refs.playerGroup);
  if (HIDE.indexOf('ren') === -1) drawRider(G.ren && G.ren.group);
  const drawGroup = (root) => {
    if (!root) return;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || !o.visible || o.material.transparent) return;
      const mat = o.material;
      const col = mat.color ? [mat.color.r, mat.color.g, mat.color.b] : [1, 1, 1];
      drawMesh(o, col, !!o.geometry.attributes.color, 0.30, mat.isMeshToonMaterial === true);
    });
  };
  if (G.traffic && HIDE.indexOf('cars') === -1) for (const c of G.traffic.cars) drawGroup(c.root);
  if (G.obstacles) {
    for (const c of G.obstacles.cones) drawGroup(c.root);
    for (const b of G.obstacles.barriers) drawGroup(b.root);
    for (const r of G.obstacles.ramps) drawGroup(r.root);
  }
}

// ---------- the slide spray: three.Points splatted as soft discs ----------
if (process.env.SPRAY !== '0' && G.spray && G.spray.life) {
  const S = G.spray;
  const _sv = new THREE.Vector3(), _sp = { x: 0, y: 0, w: 0 };
  let drawn = 0;
  for (let i = 0; i < S.max; i++) {
    if (S.life[i] <= 0) continue;
    _sv.set(S.pos[i * 3], S.pos[i * 3 + 1], S.pos[i * 3 + 2]);
    if (!projectVec(_sv, _sp)) continue;
    const depth = _sp.w;
    const rr = Math.max(1.5, S.size[i] * 300.0 / Math.max(0.6, depth) * 0.5);
    const a0 = 0.72 * (S.life[i] / Math.max(1e-4, S.maxLife[i]));
    const x0 = Math.floor(_sp.x - rr), x1 = Math.ceil(_sp.x + rr);
    const y0 = Math.floor(_sp.y - rr), y1 = Math.ceil(_sp.y + rr);
    for (let y = y0; y <= y1; y++) {
      if (y < 0 || y >= H) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= W) continue;
        const dx = (x + 0.5 - _sp.x) / rr, dy = (y + 0.5 - _sp.y) / rr;
        const d2 = dx * dx + dy * dy;
        if (d2 > 1) continue;
        const kk = y * W + x;
        if (depth >= zbuf[kk]) continue;
        const a = a0 * (1 - d2);
        const k3 = kk * 3;
        px[k3] = px[k3] * (1 - a) + a;
        px[k3 + 1] = px[k3 + 1] * (1 - a) + a;
        px[k3 + 2] = px[k3 + 2] * (1 - a) + a;
        drawn++;
      }
    }
  }
  let liveN = 0; for (let i = 0; i < S.max; i++) if (S.life[i] > 0) liveN++;
  if (process.env.SPRAYDBG === '1') console.log('[spray] splats', drawn, 'live', liveN, 'emitted', S.emitted, 'amt', (G.slide ? G.slide.amt : -1).toFixed(2), 'camd', camera.position.distanceTo(G.refs.playerGroup.position).toFixed(1));
}

// ---------- sprite billboards (clouds, sun glow) ----------
if (process.env.SPR !== '0') {
  const sprites = [];
  G.refs.scene.traverse(o => { if (o.isSprite) sprites.push(o); });
  sprites.sort((a, b) => b.position.distanceTo(camPos) - a.position.distanceTo(camPos));
  const rightV = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const upV = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const texCache = new Map();
  const texPixels = (tex) => {
    if (texCache.has(tex)) return texCache.get(tex);
    const img = tex.image;
    let entry = null;
    if (img && typeof img.getImageData === 'function') {
      const d = img.getImageData(0, 0, img.width, img.height);
      entry = { w: img.width, h: img.height, data: d.data };
    }
    texCache.set(tex, entry);
    return entry;
  };

  const worldOf = new THREE.Vector3();
  for (const sp of sprites) {
    sp.updateWorldMatrix(true, false);
    worldOf.setFromMatrixPosition(sp.matrixWorld);   // clouds live in groups
    const mat = sp.material;
    const px2 = mat.map ? texPixels(mat.map) : null;
    const additive = mat.blending === THREE.AdditiveBlending;
    const opacity = mat.opacity === undefined ? 1 : mat.opacity;
    const col = mat.color || new THREE.Color(1, 1, 1);
    const rot = mat.rotation || 0;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const ex = rightV.clone().multiplyScalar(cr).add(upV.clone().multiplyScalar(sr)).multiplyScalar(sp.scale.x * 0.5);
    const ey = upV.clone().multiplyScalar(cr).sub(rightV.clone().multiplyScalar(sr)).multiplyScalar(sp.scale.y * 0.5);
    const c0 = worldOf;
    const quad = [
      { p: c0.clone().sub(ex).sub(ey), u: 0, v: 0 },
      { p: c0.clone().add(ex).sub(ey), u: 1, v: 0 },
      { p: c0.clone().add(ex).add(ey), u: 1, v: 1 },
      { p: c0.clone().sub(ex).add(ey), u: 0, v: 1 }
    ];
    const dist = camPos.distanceTo(c0);
    for (const tri of [[0, 1, 2], [0, 2, 3]]) {
      const A2 = quad[tri[0]], B2 = quad[tri[1]], C2 = quad[tri[2]];
      const pa = { x: 0, y: 0, w: 0 }, pb = { x: 0, y: 0, w: 0 }, pc = { x: 0, y: 0, w: 0 };
      if (!projectVec(A2.p, pa) || !projectVec(B2.p, pb) || !projectVec(C2.p, pc)) continue;
      const minX = Math.max(0, Math.floor(Math.min(pa.x, pb.x, pc.x)));
      const maxX = Math.min(W - 1, Math.ceil(Math.max(pa.x, pb.x, pc.x)));
      const minY = Math.max(0, Math.floor(Math.min(pa.y, pb.y, pc.y)));
      const maxY = Math.min(H - 1, Math.ceil(Math.max(pa.y, pb.y, pc.y)));
      if (maxX < minX || maxY < minY) continue;
      const area = (pb.x - pa.x) * (pc.y - pa.y) - (pc.x - pa.x) * (pb.y - pa.y);
      if (Math.abs(area) < 1e-9) continue;
      const inv = 1 / area;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const cx = x + 0.5, cy = y + 0.5;
          const w0 = ((pb.x - cx) * (pc.y - cy) - (pc.x - cx) * (pb.y - cy)) * inv;
          const w1 = ((pc.x - cx) * (pa.y - cy) - (pa.x - cx) * (pc.y - cy)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const kk = y * W + x;
          if (dist >= zbuf[kk]) continue;
          let sr2, sg2, sb2, sa;
          if (px2) {
            let u = A2.u * w0 + B2.u * w1 + C2.u * w2;
            let v = A2.v * w0 + B2.v * w1 + C2.v * w2;
            u = Math.min(0.999, Math.max(0, u));
            v = Math.min(0.999, Math.max(0, v));
            const tx = Math.floor(u * px2.w), ty = Math.floor((1 - v) * px2.h);
            const t4 = (ty * px2.w + tx) * 4;
            sa = px2.data[t4 + 3] / 255;
            sr2 = px2.data[t4] / 255; sg2 = px2.data[t4 + 1] / 255; sb2 = px2.data[t4 + 2] / 255;
          } else {
            sa = 1; sr2 = sg2 = sb2 = 1;
          }
          sa *= opacity;
          if (sa <= 0.003) continue;
          const k3 = kk * 3;
          if (additive) {
            px[k3] += sr2 * col.r * sa; px[k3 + 1] += sg2 * col.g * sa; px[k3 + 2] += sb2 * col.b * sa;
          } else {
            px[k3] = sr2 * col.r * sa + px[k3] * (1 - sa);
            px[k3 + 1] = sg2 * col.g * sa + px[k3 + 1] * (1 - sa);
            px[k3 + 2] = sb2 * col.b * sa + px[k3 + 2] * (1 - sa);
          }
        }
      }
    }
  }
  console.log('sprites drawn:', sprites.length);
  if (process.env.CLOUDDBG === '1') {
    const tmp = { x: 0, y: 0, w: 0 };
    for (const c of G.refs.skyClouds) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, n2 = 0;
      for (const p of c.puffs) {
        p.sprite.updateWorldMatrix(true, false);
        const wp = new THREE.Vector3().setFromMatrixPosition(p.sprite.matrixWorld);
        if (!projectVec(wp, tmp)) continue;
        n2++;
        x0 = Math.min(x0, tmp.x); x1 = Math.max(x1, tmp.x);
        y0 = Math.min(y0, tmp.y); y1 = Math.max(y1, tmp.y);
      }
      if (!n2 || x1 < 0 || x0 > W || y1 < 0 || y0 > H) continue;
      console.log('  cluster ' + (x1 - x0).toFixed(0) + '×' + (y1 - y0).toFixed(0) + ' px at ' +
        x0.toFixed(0) + '..' + x1.toFixed(0) + ',' + y0.toFixed(0) + '..' + y1.toFixed(0) +
        ' · declared ' + c.width.toFixed(0) + '×' + c.height.toFixed(0) + ' m @ ' + c.dist.toFixed(0) + ' m elev ' + c.elev.toFixed(1) +
        ' · local x ' + Math.min(...c.puffs.map(q => q.sprite.position.x)).toFixed(0) + '..' + Math.max(...c.puffs.map(q => q.sprite.position.x)).toFixed(0) +
        ' · rotY ' + c.group.rotation.y.toFixed(2) + ' rotX ' + c.group.rotation.x.toFixed(2) + ' rotZ ' + c.group.rotation.z.toFixed(2));
    }
  }
}

// debug overlay: road centreline
{
  const q = {x:0,y:0,w:0}, prev = {x:0,y:0,w:0};
  let has = false;
  const v = new THREE.Vector3();
  for (let i=0;i<=T.count;i++){
    v.copy(T.pos[i]);
    if (!projectVec(v, q)) { has = false; continue; }
    if (has) {
      const steps = Math.ceil(Math.hypot(q.x-prev.x, q.y-prev.y));
      for (let s2=0;s2<=steps;s2++){
        const t=s2/steps, x=Math.round(prev.x+(q.x-prev.x)*t), y=Math.round(prev.y+(q.y-prev.y)*t);
        for (let dy=-1;dy<=1;dy++) for (let dx=-1;dx<=1;dx++){
          const xx=x+dx, yy=y+dy; if(xx<0||yy<0||xx>=W||yy>=H) continue;
          const k=(yy*W+xx)*3; px[k]=255; px[k+1]=20; px[k+2]=120;
        }
      }
    }
    prev.x=q.x; prev.y=q.y; prev.w=q.w; has = true;
  }
}

// ---------- write png ----------
if (process.env.MIRRORSHOW === '1' && globalThis.MIRRORSHOT) {
  for (let i = 0; i < W * H * 3; i++) px[i] = globalThis.MIRRORSHOT[i];
}
const out = new Uint8Array(W*H*3);
for (let i=0;i<W*H*3;i+=3){
  const c = neutral([px[i],px[i+1],px[i+2]], SET.exposure).map(v=>Math.min(1,Math.max(0,v)));
  out[i]=toSrgb(c[0])*255; out[i+1]=toSrgb(c[1])*255; out[i+2]=toSrgb(c[2])*255;
}
const crcTable=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
const crc32=b=>{let c=0xffffffff;for(let i=0;i<b.length;i++)c=crcTable[(c^b[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0;};
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const tt=Buffer.from(t,'ascii');const c=Buffer.alloc(4);c.writeUInt32BE(crc32(Buffer.concat([tt,d])));return Buffer.concat([l,tt,d,c]);};
const ihdr=Buffer.alloc(13); ihdr.writeUInt32BE(W,0); ihdr.writeUInt32BE(H,4); ihdr[8]=8; ihdr[9]=2;
const raw=Buffer.alloc((W*3+1)*H);
for(let y=0;y<H;y++){ raw[y*(W*3+1)]=0; Buffer.from(out.buffer,y*W*3,W*3).copy(raw,y*(W*3+1)+1); }
fs.writeFileSync(process.env.OUT || new URL('../screens/still.png', import.meta.url).pathname, Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]));
console.log('scene3.png written');
