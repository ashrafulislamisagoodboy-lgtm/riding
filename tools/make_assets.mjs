/* tools/make_assets.mjs — paints the two big ground textures the game ships
   and writes them into assets/textures/. No dependencies, no canvas: a
   straight pixel buffer, a value-noise field and a handful of brush stamps,
   then a hand-rolled PNG encoder.

     node tools/make_assets.mjs

   Both tiles are seamless (the noise field wraps, every stamp is repeated
   across the four edges), 1024², and about four times the detail of the
   512² canvases the game can paint at run time — that is the point of the
   asset pipeline: with the files present the road and the hills get the
   sharp version, and if they never arrive the procedural tiles stand in.
*/
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'textures');

/* ---------- tiny deterministic noise ---------------------------------- */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function hash2(ix, iy, seed) {
  let h = ix * 374761393 + iy * 668265263 + seed * 1274126177;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const smooth = (t) => t * t * (3 - 2 * t);
/* value noise on a wrapping lattice, so the tile joins itself */
function vnoise(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = smooth(x - x0), fy = smooth(y - y0);
  const w = (a) => ((a % period) + period) % period;
  const a = hash2(w(x0), w(y0), seed);
  const b = hash2(w(x0 + 1), w(y0), seed);
  const c = hash2(w(x0), w(y0 + 1), seed);
  const d = hash2(w(x0 + 1), w(y0 + 1), seed);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
function fbm(x, y, period, oct, seed) {
  let sum = 0, amp = 0.5, norm = 0, p = period, f = 1;
  for (let o = 0; o < oct; o++) {
    sum += amp * vnoise(x * f, y * f, p * f, seed + o * 977);
    norm += amp;
    f *= 2; amp *= 0.5;
  }
  return sum / norm;
}

/* ---------- a simple RGB canvas --------------------------------------- */
class Tile {
  constructor(size) {
    this.n = size;
    this.d = new Uint8Array(size * size * 3);
  }
  fill([r, g, b]) {
    for (let i = 0; i < this.d.length; i += 3) { this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; }
  }
  add(x, y, [r, g, b], a) {
    const n = this.n;
    x = ((x | 0) % n + n) % n;
    y = ((y | 0) % n + n) % n;
    const i = (y * n + x) * 3;
    this.d[i] = this.d[i] * (1 - a) + r * a;
    this.d[i + 1] = this.d[i + 1] * (1 - a) + g * a;
    this.d[i + 2] = this.d[i + 2] * (1 - a) + b * a;
  }
  /* a soft round dab, wrapped on both axes */
  dab(cx, cy, rx, ry, ang, rgb, a) {
    const n = this.n;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const rMax = Math.ceil(Math.max(rx, ry));
    for (let oy = -n; oy <= n; oy += n) {
      for (let ox = -n; ox <= n; ox += n) {
        for (let y = -rMax; y <= rMax; y++) {
          for (let x = -rMax; x <= rMax; x++) {
            const u = (x * ca + y * sa) / rx;
            const v = (-x * sa + y * ca) / ry;
            const d = u * u + v * v;
            if (d > 1) continue;
            this.add(cx + ox + x, cy + oy + y, rgb, a * (1 - d) * (1 - d));
          }
        }
      }
    }
  }
  /* a wrapped bilinear noise layer multiplied into a channel range */
  shade(fn) {
    const n = this.n;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const k = (y * n + x) * 3;
        const f = fn(x, y);
        this.d[k] *= f; this.d[k + 1] *= f; this.d[k + 2] *= f;
      }
    }
  }
}

/* ---------- PNG encode ------------------------------------------------- */
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, c]);
};
function writePng(file, tile) {
  const { n, d } = tile;
  const raw = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n * 3 + 1)] = 0;                       // filter: none
    Buffer.from(d.buffer, y * n * 3, n * 3).copy(raw, y * (n * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
  return { bytes: png.length, sha256: crypto.createHash('sha256').update(png).digest('hex') };
}

/* ---------- 1. the grass ----------------------------------------------- */
/* base #58b368, light #6abf78, shade #3f8c55 — the Part 2 palette. Broad
   weather patches first, then a few thousand brush dabs in the three inks,
   then a whisper of luminance noise so it never bands. */
const GRASS = { base: [0x58, 0xb3, 0x68], light: [0x6a, 0xbf, 0x78], shade: [0x3f, 0x8c, 0x55] };
const GLOW = [0x7c, 0xbe, 0x84];

function makeGrass(size) {
  const t = new Tile(size);
  t.fill(GRASS.base);
  const rnd = rng(0x9E51);

  /* 1. weather: broad wedges of lighter and deeper green */
  for (let i = 0; i < 26; i++) {
    t.dab(rnd() * size, rnd() * size, 90 + rnd() * 190, 70 + rnd() * 150,
      rnd() * Math.PI, GRASS.light, 0.14 + rnd() * 0.12);
  }
  for (let i = 0; i < 20; i++) {
    t.dab(rnd() * size, rnd() * size, 80 + rnd() * 170, 60 + rnd() * 140,
      rnd() * Math.PI, GRASS.shade, 0.09 + rnd() * 0.08);
  }

  /* 2. long sweeps, so the whole hillside has a direction to it */
  for (let i = 0; i < 420; i++) {
    const ink = rnd() < 0.5 ? GRASS.light : rnd() < 0.84 ? GRASS.shade : GLOW;
    t.dab(rnd() * size, rnd() * size, 40 + rnd() * 120, 1.6 + rnd() * 3.4,
      -0.34 + rnd() * 0.68, ink, 0.05 + rnd() * 0.07);
  }

  /* 3. the brush itself: short fat dabs of paint, three inks, three passes */
  for (let i = 0; i < 3400; i++) {
    const pick = rnd();
    const ink = pick < 0.44 ? GRASS.light : pick < 0.76 ? GRASS.shade : GLOW;
    t.dab(rnd() * size, rnd() * size, 4 + rnd() * 15, 1.8 + rnd() * 3.6,
      -0.5 + rnd() * 1.0, ink, 0.05 + rnd() * 0.10);
  }

  /* 4. a light break-up so a big flat area never bands */
  t.shade((x, y) => {
    const n = fbm(x / size * 24, y / size * 24, 24, 3, 0x31);
    const fine = hash2(x, y, 0x77) - 0.5;
    return 0.955 + n * 0.085 + fine * 0.022;
  });
  return t;
}

/* ---------- 2. the asphalt --------------------------------------------- */
/* base #30363f, cool in every channel, with aggregate, polished tyre lanes,
   patched repairs and a few hairline cracks. */
const ASPHALT = [0x30, 0x36, 0x3f];

function makeAsphalt(size) {
  const t = new Tile(size);
  const rnd = rng(0x2C40);

  /* aggregate: two octaves of fine noise, warm-lit grains on a cool base */
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / size * 96, y / size * 96, 96, 3, 0x11);
      const grain = hash2(x, y, 0x5A);
      const v = (n - 0.5) * 26 + (grain - 0.5) * 18;
      const i = (y * size + x) * 3;
      t.d[i] = ASPHALT[0] + v;
      t.d[i + 1] = ASPHALT[1] + v + 2;
      t.d[i + 2] = ASPHALT[2] + v + 5;
    }
  }

  /* the streaks the traffic leaves, running with the V axis (down the road).
     A column field, not a pile of dabs: 190 translucent stamps stacked up
     turned the whole tile pale, which is exactly the flatness this pass is
     here to remove. */
  for (let x = 0; x < size; x++) {
    const col = fbm(x / size * 34, 0.5, 34, 2, 0xC3);
    const lift = Math.max(0, col - 0.42) * 26;
    if (lift <= 0.05) continue;
    for (let y = 0; y < size; y++) {
      const k = (y * size + x) * 3;
      const wobble = 0.72 + 0.28 * fbm(x / size * 6, y / size * 90, 90, 2, 0x8D);
      t.d[k] += lift * wobble * 0.55;
      t.d[k + 1] += lift * wobble * 0.72;
      t.d[k + 2] += lift * wobble * 0.95;
    }
  }

  /* two polished lanes where the wheels run */
  for (const u of [0.31, 0.69]) {
    for (let k = 0; k < size; k++) {
      for (let w = -Math.round(size * 0.075); w <= Math.round(size * 0.075); w++) {
        const a = 0.10 * (1 - Math.abs(w) / (size * 0.075));
        t.add(u * size + w, k, [0x22, 0x27, 0x2e], a);
      }
    }
  }

  /* repairs: soft round patches of newer, greyer tarmac */
  for (let i = 0; i < 30; i++) {
    t.dab(rnd() * size, rnd() * size, 24 + rnd() * 120, 30 + rnd() * 170,
      rnd() * Math.PI, [0x44, 0x4c, 0x57], 0.04 + rnd() * 0.05);
  }

  /* hairline cracks */
  for (let i = 0; i < 22; i++) {
    let x = rnd() * size, y = rnd() * size;
    const steps = 20 + (rnd() * 30 | 0);
    for (let k = 0; k < steps; k++) {
      x += (rnd() - 0.5) * 9;
      y += 3 + rnd() * 7;
      t.dab(x, y, 0.9, 2.2, 0, [0x16, 0x1a, 0x20], 0.30);
    }
  }
  return t;
}

/* ---------- run -------------------------------------------------------- */
const report = {};
/* the tile is multiplied by the terrain's vertex tints, which sit near 1.0,
   so its own mean has to land on the painted green the palette asks for:
   #58b368. The brushwork darkens the base a little, so the last step gains
   it back (78,161,95 → 85,175,104). */
{
  const gt = makeGrass(1024);
  for (let i = 0; i < gt.d.length; i += 3) {
    gt.d[i] = Math.min(255, gt.d[i] * 1.09);
    gt.d[i + 1] = Math.min(255, gt.d[i + 1] * 1.09);
    gt.d[i + 2] = Math.min(255, gt.d[i + 2] * 1.09);
  }
  report.grass = writePng(path.join(OUT, 'grass_1024.png'), gt);
}
report.asphalt = writePng(path.join(OUT, 'asphalt_1024.png'), makeAsphalt(1024));
const kb = (n) => (n / 1024).toFixed(1) + ' KB';
for (const [k, v] of Object.entries(report)) {
  console.log(k.padEnd(8), kb(v.bytes).padStart(9), ' sha256', v.sha256.slice(0, 16) + '…');
}
fs.writeFileSync(path.join(OUT, '..', 'textures.json'), JSON.stringify(report, null, 2) + '\n');
console.log('written to assets/textures/');

/* =====================================================================
   3. the crate — an authored glTF 2.0 binary
   ---------------------------------------------------------------------
   Thirteen boxes welded into one mesh (four boards, a lid, four corner
   battens, two braces, two bands), one material, one 256² timber texture
   packed into the GLB's own buffer. Nothing is fetched: this repo owns
   the file outright, which is why assets/LICENSES.md can dedicate it CC0.

   The game loads it with GLTFLoader like any other model, and builds its
   own textured crate if the load never lands (see buildCrateFallback).
   ===================================================================== */
const WOOD = { base: [0x8a, 0x62, 0x39], dark: [0x69, 0x47, 0x28], light: [0xa8, 0x79, 0x4b] };

function makeWoodTexture(size) {
  const t = new Tile(size);
  const rnd = rng(0x5EED);
  t.fill(WOOD.base);
  /* planks with a seam every 1/4 of the tile */
  for (let p = 0; p < 4; p++) {
    const x0 = (p * size) / 4;
    const shade = 0.86 + rnd() * 0.26;
    for (let y = 0; y < size; y++) {
      for (let x = x0; x < x0 + size / 4; x++) {
        const g = fbm(x / size * 26, y / size * 5, 26, 3, 0x1F + p);
        const f = shade * (0.86 + g * 0.30);
        const i = (y * size + x) * 3;
        t.d[i] = WOOD.base[0] * f;
        t.d[i + 1] = WOOD.base[1] * f;
        t.d[i + 2] = WOOD.base[2] * f;
      }
    }
    /* the seam itself */
    for (let y = 0; y < size; y++) {
      t.add(x0, y, WOOD.dark, 0.75);
      t.add(x0 + 1, y, WOOD.light, 0.18);
    }
  }
  /* grain: long thin dabs along the plank */
  for (let i = 0; i < 520; i++) {
    const x = rnd() * size, y = rnd() * size;
    t.dab(x, y, 1.2 + rnd() * 2.4, 18 + rnd() * 60, 0, rnd() < 0.5 ? WOOD.dark : WOOD.light, 0.05 + rnd() * 0.09);
  }
  /* a few knots */
  for (let i = 0; i < 6; i++) {
    const x = rnd() * size, y = rnd() * size;
    for (let r = 9; r > 0; r -= 1.5) t.dab(x, y, r, r * 1.5, 0.4, WOOD.dark, 0.05);
  }
  return t;
}

/* a box: 24 vertices (4 per face, flat normals, whole-tile UVs) */
function boxFaces(cx, cy, cz, sx, sy, sz, rotY) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const faces = [
    { n: [1, 0, 0], c: [[hx, -hy, -hz], [hx, -hy, hz], [hx, hy, hz], [hx, hy, -hz]] },
    { n: [-1, 0, 0], c: [[-hx, -hy, hz], [-hx, -hy, -hz], [-hx, hy, -hz], [-hx, hy, hz]] },
    { n: [0, 1, 0], c: [[-hx, hy, -hz], [hx, hy, -hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, -1, 0], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, -hy, -hz], [-hx, -hy, -hz]] },
    { n: [0, 0, 1], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
    { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] }
  ];
  const ca = Math.cos(rotY || 0), sa = Math.sin(rotY || 0);
  const out = [];
  for (const f of faces) {
    const nx = f.n[0] * ca + f.n[2] * sa;
    const nz = -f.n[0] * sa + f.n[2] * ca;
    for (const v of f.c) {
      const x = v[0] * ca + v[2] * sa;
      const z = -v[0] * sa + v[2] * ca;
      out.push({ p: [cx + x, cy + v[1], cz + z], n: [nx, f.n[1], nz] });
    }
  }
  return out;
}

function buildCrateGlb(woodPng) {
  const boxes = [];
  const W = 0.92;                        // the crate's footprint
  const T = 0.055;                       // board thickness
  const H = 0.86;
  /* four boards + a lid */
  boxes.push([0, H / 2, W / 2 - T / 2, W, H, T, 0]);
  boxes.push([0, H / 2, -W / 2 + T / 2, W, H, T, 0]);
  boxes.push([W / 2 - T / 2, H / 2, 0, T, H, W, 0]);
  boxes.push([-W / 2 + T / 2, H / 2, 0, T, H, W, 0]);
  boxes.push([0, H - T / 2, 0, W, T, W, 0]);
  /* corner battens */
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      boxes.push([sx * (W / 2 - 0.02), H / 2, sz * (W / 2 - 0.02), 0.075, H + 0.04, 0.075, 0]);
    }
  }
  /* two horizontal bands */
  boxes.push([0, H * 0.26, 0, W + 0.015, 0.055, W + 0.015, 0]);
  boxes.push([0, H * 0.74, 0, W + 0.015, 0.055, W + 0.015, 0]);
  /* two diagonal braces on the long faces */
  boxes.push([0, H / 2, W / 2 + 0.005, W * 1.22, 0.075, 0.03, 0]);
  boxes.push([0, H / 2, -W / 2 - 0.005, W * 1.22, 0.075, 0.03, 0]);

  const verts = [];
  for (const b of boxes) {
    const faces = boxFaces(b[0], b[1], b[2], b[3], b[4], b[5], b[6]);
    if (b[3] > b[4] * 1.2) {
      /* a brace: rotate it 45° in the XY plane so it reads as a diagonal */
      const ang = Math.PI / 4;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (const v of faces) {
        const x = v.p[0], y = v.p[1] - H / 2;
        v.p[0] = x * ca - y * sa;
        v.p[1] = x * sa + y * ca + H / 2;
        const nx = v.n[0], ny = v.n[1];
        v.n[0] = nx * ca - ny * sa;
        v.n[1] = nx * sa + ny * ca;
      }
    }
    verts.push(...faces);
  }

  const n = verts.length;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = verts[i].p[0]; pos[i * 3 + 1] = verts[i].p[1]; pos[i * 3 + 2] = verts[i].p[2];
    nor[i * 3] = verts[i].n[0]; nor[i * 3 + 1] = verts[i].n[1]; nor[i * 3 + 2] = verts[i].n[2];
    const q = i % 4;
    uv[i * 2] = (q === 0 || q === 3) ? 0 : 1;
    uv[i * 2 + 1] = (q < 2) ? 0 : 1;
  }
  const idx = new Uint16Array(n / 4 * 6);
  for (let f = 0; f < n / 4; f++) {
    const b = f * 4;
    idx[f * 6] = b; idx[f * 6 + 1] = b + 1; idx[f * 6 + 2] = b + 2;
    idx[f * 6 + 3] = b; idx[f * 6 + 4] = b + 2; idx[f * 6 + 5] = b + 3;
  }

  /* pack: positions, normals, uvs, indices, texture — each 4-byte aligned */
  const parts = [];
  let offset = 0;
  const push = (buf, align) => {
    const pad = (align - (offset % align)) % align;
    if (pad) { parts.push(Buffer.alloc(pad)); offset += pad; }
    const start = offset;
    parts.push(buf); offset += buf.length;
    return { start, length: buf.length };
  };
  const posView = push(Buffer.from(pos.buffer), 4);
  const norView = push(Buffer.from(nor.buffer), 4);
  const uvView = push(Buffer.from(uv.buffer), 4);
  const idxView = push(Buffer.from(idx.buffer), 4);
  const imgView = push(woodPng, 4);
  const bin = Buffer.concat(parts);

  const gltf = {
    asset: { version: '2.0', generator: 'riding/tools/make_assets.mjs', copyright: 'CC0-1.0 — generated for this project' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'crate', mesh: 0 }],
    meshes: [{
      name: 'crate',
      primitives: [{
        attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
        indices: 3,
        material: 0,
        mode: 4
      }]
    }],
    materials: [{
      name: 'crate-timber',
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicFactor: 0.0,
        roughnessFactor: 0.86
      },
      doubleSided: false
    }],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ bufferView: 4, mimeType: 'image/png' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: [minOf(pos, 3, 0), minOf(pos, 3, 1), minOf(pos, 3, 2)], max: [maxOf(pos, 3, 0), maxOf(pos, 3, 1), maxOf(pos, 3, 2)] },
      { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' },
      { bufferView: 3, componentType: 5123, count: idx.length, type: 'SCALAR' }
    ],
    bufferViews: [
      { buffer: 0, byteOffset: posView.start, byteLength: posView.length, target: 34962 },
      { buffer: 0, byteOffset: norView.start, byteLength: norView.length, target: 34962 },
      { buffer: 0, byteOffset: uvView.start, byteLength: uvView.length, target: 34962 },
      { buffer: 0, byteOffset: idxView.start, byteLength: idxView.length, target: 34963 },
      { buffer: 0, byteOffset: imgView.start, byteLength: imgView.length }
    ],
    buffers: [{ byteLength: bin.length }]
  };

  let json = Buffer.from(JSON.stringify(gltf), 'utf8');
  while (json.length % 4) json = Buffer.concat([json, Buffer.from(' ')]);
  const binPad = (4 - (bin.length % 4)) % 4;
  const binBuf = binPad ? Buffer.concat([bin, Buffer.alloc(binPad)]) : bin;

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);                       // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + binBuf.length, 8);
  const jsonChunk = Buffer.alloc(8);
  jsonChunk.writeUInt32LE(json.length, 0);
  jsonChunk.writeUInt32LE(0x4e4f534a, 4);                    // 'JSON'
  const binChunk = Buffer.alloc(8);
  binChunk.writeUInt32LE(binBuf.length, 0);
  binChunk.writeUInt32LE(0x004e4942, 4);                     // 'BIN'
  return Buffer.concat([header, jsonChunk, json, binChunk, binBuf]);
}
function minOf(arr, stride, k) { let m = Infinity; for (let i = k; i < arr.length; i += stride) m = Math.min(m, arr[i]); return m; }
function maxOf(arr, stride, k) { let m = -Infinity; for (let i = k; i < arr.length; i += stride) m = Math.max(m, arr[i]); return m; }

/* ---------- PNG encode for the packed texture -------------------------- */
function pngBuffer(tile) {
  const { n, d } = tile;
  const raw = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    raw[y * (n * 3 + 1)] = 0;
    Buffer.from(d.buffer, y * n * 3, n * 3).copy(raw, y * (n * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0); ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/* ---------- run -------------------------------------------------------- */
const MODELS = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'models');
{
  const wood = makeWoodTexture(256);
  const glb = buildCrateGlb(pngBuffer(wood));
  fs.mkdirSync(MODELS, { recursive: true });
  fs.writeFileSync(path.join(MODELS, 'crate.glb'), glb);
  report.crate = { bytes: glb.length, sha256: crypto.createHash('sha256').update(glb).digest('hex') };
  console.log('crate'.padEnd(8), kb(glb.length).padStart(9), ' sha256', report.crate.sha256.slice(0, 16) + '…');
  fs.writeFileSync(path.join(OUT, '..', 'textures.json'), JSON.stringify(report, null, 2) + '\n');
}

/* ---------- the manifest -------------------------------------------------
   Byte counts and hashes come from the files that were just written, so the
   manifest can never drift from the assets it describes. */
{
  const assetsDir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets');
  const manifest = {
    version: 1,
    name: 'coastal-downhill',
    generated: new Date().toISOString().slice(0, 10),
    generator: 'tools/make_assets.mjs',
    note: 'Every file listed here is authored in this repository and dedicated CC0-1.0. '
        + 'Load it with ?assets=1 (default on) — the game falls back to its own procedural '
        + 'textures and a hand-built crate if any file is missing.',
    items: [
      {
        id: 'grass', kind: 'texture', url: 'textures/grass_1024.png',
        bytes: report.grass.bytes, sha256: report.grass.sha256,
        license: 'CC0-1.0', author: 'in-repo — tools/make_assets.mjs',
        use: 'terrain albedo (replaces the 512² canvas tile at run time)',
        fallback: 'makeGrassTexture() — the painted canvas tile'
      },
      {
        id: 'asphalt', kind: 'texture', url: 'textures/asphalt_1024.png',
        bytes: report.asphalt.bytes, sha256: report.asphalt.sha256,
        license: 'CC0-1.0', author: 'in-repo — tools/make_assets.mjs',
        use: 'road albedo (replaces the 512² canvas tile at run time)',
        fallback: 'makeAsphaltTexture() — the painted canvas tile'
      },
      {
        id: 'crate', kind: 'model', url: 'models/crate.glb',
        bytes: report.crate.bytes, sha256: report.crate.sha256,
        license: 'CC0-1.0', author: 'in-repo — tools/make_assets.mjs',
        use: 'roadworks crate standing on the verge',
        fallback: 'buildCrateFallback() — a textured crate built in the scene graph'
      }
    ]
  };
  fs.writeFileSync(path.join(assetsDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log('manifest.json —', manifest.items.length, 'items');
}
