/* Minimal software 2D canvas: enough of the API for the game's procedural
   textures (rects, circles, ellipses, linear/radial gradients, source-atop). */
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

function parseColor(str) {
  if (typeof str !== 'string') return [0, 0, 0, 1];
  str = str.trim();
  if (str[0] === '#') {
    let hex = str.slice(1);
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    const n = parseInt(hex, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  }
  const m = str.match(/rgba?\(([^)]+)\)/);
  if (!m) return [0, 0, 0, 1];
  const p = m[1].split(',').map(s => parseFloat(s));
  return [p[0] / 255, p[1] / 255, p[2] / 255, p.length > 3 ? p[3] : 1];
}

class Gradient {
  constructor(kind, a) { this.kind = kind; this.a = a; this.stops = []; }
  addColorStop(t, c) { this.stops.push([clamp01(t), parseColor(c)]); this.stops.sort((x, y) => x[0] - y[0]); }
  at(x, y) {
    const s = this.stops;
    if (!s.length) return [0, 0, 0, 0];
    let t;
    if (this.kind === 'linear') {
      const [x0, y0, x1, y1] = this.a;
      const dx = x1 - x0, dy = y1 - y0;
      const len2 = dx * dx + dy * dy;
      t = len2 < 1e-9 ? 0 : ((x - x0) * dx + (y - y0) * dy) / len2;
    } else {
      const [x0, y0, r0, x1, y1, r1] = this.a;
      const d = Math.hypot(x - x1, y - y1);
      t = r1 - r0 < 1e-6 ? 0 : (d - r0) / (r1 - r0);
    }
    t = clamp01(t);
    if (t <= s[0][0]) return s[0][1];
    for (let i = 1; i < s.length; i++) {
      if (t <= s[i][0]) {
        const [t0, c0] = s[i - 1], [t1, c1] = s[i];
        const k = (t - t0) / Math.max(1e-6, t1 - t0);
        return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k,
                c0[2] + (c1[2] - c0[2]) * k, c0[3] + (c1[3] - c0[3]) * k];
      }
    }
    return s[s.length - 1][1];
  }
}

export function makeSoftCanvas(w, h) {
  let W = Math.max(1, w | 0), H = Math.max(1, h | 0);
  let px = new Float32Array(W * H * 4);        // premultiplied RGBA, 0..1
  const el = {
    nodeName: 'CANVAS',
    __soft: true,
    get width() { return W; },
    set width(v) { W = Math.max(1, v | 0); },
    get height() { return H; },
    set height(v) { H = Math.max(1, v | 0); },
    getContext(kind) {
      if (kind !== '2d') return null;
      // the caller sizes the canvas before asking for a context, so this is
      // where the pixel buffer gets allocated
      if (px.length !== W * H * 4) px = new Float32Array(W * H * 4);
      return ctx;
    },
    getImageData(x, y, gw, gh) {
      const out = new Uint8ClampedArray(gw * gh * 4);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const s = ((j + y) * W + (i + x)) * 4, d = (j * gw + i) * 4;
        const a = px[s + 3];
        const k = a > 1e-5 ? 1 / a : 0;
        out[d] = px[s] * k * 255; out[d + 1] = px[s + 1] * k * 255;
        out[d + 2] = px[s + 2] * k * 255; out[d + 3] = a * 255;
      }
      return { width: gw, height: gh, data: out };
    }
  };

  let gco = 'source-over';
  let galpha = 1;
  let fillStyle = '#000';
  let strokeStyle = '#000';
  let path = null;                       // {kind:'circle'|'ellipse', ...}
  let poly = null;                       // [[x,y], ...] polygon subpath
  let polyClosed = false;

  function insidePolygon(poly, x, y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  /* 3x3 supersampled polygon fill */
  function fillPolygon(poly, put) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pt of poly) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
    const x0 = Math.max(0, Math.floor(minX)), x1 = Math.min(W - 1, Math.ceil(maxX));
    const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(H - 1, Math.ceil(maxY));
    const off = [1 / 6, 3 / 6, 5 / 6];
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      let hits = 0;
      for (const oy of off) for (const ox of off) if (insidePolygon(poly, i + ox, j + oy)) hits++;
      if (hits) put(i, j, hits / 9);
    }
  }
  /* anti-aliased thick line segment */
  function strokeSegment(a, b, w, put) {
    const half = w * 0.5 + 0.5;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - half));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0]) + half));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - half));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1]) + half));
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const px2 = i + 0.5, py2 = j + 0.5;
      let t = ((px2 - a[0]) * dx + (py2 - a[1]) * dy) / len2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const cx2 = a[0] + dx * t, cy2 = a[1] + dy * t;
      const d = Math.hypot(px2 - cx2, py2 - cy2);
      const cov = Math.min(1, Math.max(0, half - d));
      if (cov > 0) put(i, j, cov);
    }
  }

  const ctx = {
    canvas: el,
    get globalCompositeOperation() { return gco; },
    set globalCompositeOperation(v) { gco = v || 'source-over'; },
    get globalAlpha() { return galpha; },
    set globalAlpha(v) { galpha = v; },
    get fillStyle() { return fillStyle; },
    set fillStyle(v) { fillStyle = v; },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v) { strokeStyle = v; },
    lineWidth: 1, font: '', textAlign: '', textBaseline: '', shadowBlur: 0, shadowColor: '',
    createLinearGradient(x0, y0, x1, y1) { return new Gradient('linear', [x0, y0, x1, y1]); },
    createRadialGradient(x0, y0, r0, x1, y1, r1) { return new Gradient('radial', [x0, y0, r0, x1, y1, r1]); },
    clearRect(x, y, cw, ch) {
      for (let j = Math.max(0, y | 0); j < Math.min(H, (y + ch) | 0); j++)
        for (let i = Math.max(0, x | 0); i < Math.min(W, (x + cw) | 0); i++) {
          const k = (j * W + i) * 4; px[k] = px[k + 1] = px[k + 2] = px[k + 3] = 0;
        }
    },
    fillRect(x, y, cw, ch) {
      const x0 = Math.max(0, Math.floor(x)), x1 = Math.min(W, Math.ceil(x + cw));
      const y0 = Math.max(0, Math.floor(y)), y1 = Math.min(H, Math.ceil(y + ch));
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const c = typeof fillStyle === 'object' ? fillStyle.at(i + 0.5, j + 0.5) : parseColor(fillStyle);
        blend(i, j, c[0], c[1], c[2], c[3] * galpha);
      }
    },
    beginPath() { path = null; poly = null; polyClosed = false; },
    closePath() { if (poly) polyClosed = true; },
    moveTo(x, y) { poly = [[x, y]]; polyClosed = false; },
    lineTo(x, y) { if (!poly) poly = []; poly.push([x, y]); },
    quadraticCurveTo() {}, bezierCurveTo() {},
    arc(x, y, r, a0, a1) { path = { kind: 'ellipse', x, y, rx: r, ry: r }; },
    ellipse(x, y, rx, ry, rot) { path = { kind: 'ellipse', x, y, rx, ry }; },
    rect(x, y, rw, rh) { path = { kind: 'rect', x, y, w: rw, h: rh }; },
    fill() {
      if (poly && poly.length >= 3) {
        const c = typeof fillStyle === 'object' ? null : parseColor(fillStyle);
        fillPolygon(poly, (i, j, cov) => {
          const col = c || fillStyle.at(i + 0.5, j + 0.5);
          blend(i, j, col[0], col[1], col[2], col[3] * galpha * cov);
        });
        return;
      }
      if (!path) return;
      const p = path;
      if (p.kind === 'rect') { ctx.fillRect(p.x, p.y, p.w, p.h); return; }
      const rx = Math.max(0.5, p.rx), ry = Math.max(0.5, p.ry);
      const x0 = Math.max(0, Math.floor(p.x - rx)), x1 = Math.min(W, Math.ceil(p.x + rx));
      const y0 = Math.max(0, Math.floor(p.y - ry)), y1 = Math.min(H, Math.ceil(p.y + ry));
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) {
        const dx = (i + 0.5 - p.x) / rx, dy = (j + 0.5 - p.y) / ry;
        const d = Math.hypot(dx, dy);
        if (d > 1) continue;
        // 1px soft edge so shapes never look jagged
        const cov = Math.min(1, (1 - d) * Math.max(rx, ry));
        const c = typeof fillStyle === 'object' ? fillStyle.at(i + 0.5, j + 0.5) : parseColor(fillStyle);
        blend(i, j, c[0], c[1], c[2], c[3] * galpha * cov);
      }
    },
    stroke() {
      if (!poly || poly.length < 2) return;
      const w = Math.max(0.4, ctx.lineWidth);
      const segs = polyClosed ? poly.length : poly.length - 1;
      for (let n = 0; n < segs; n++) {
        const a = poly[n], b = poly[(n + 1) % poly.length];
        strokeSegment(a, b, w, (i, j, cov) => {
          const col = typeof strokeStyle === 'object' ? strokeStyle.at(i + 0.5, j + 0.5) : parseColor(strokeStyle);
          blend(i, j, col[0], col[1], col[2], col[3] * galpha * cov);
        });
      }
    },
    fillText() {}, strokeRect() {}, setTransform() {},
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, clip() {},
    createImageData(iw, ih) { return { width: iw, height: ih, data: new Uint8ClampedArray(iw * ih * 4) }; },
    putImageData(img, dx, dy) {
      for (let j = 0; j < img.height; j++) for (let i = 0; i < img.width; i++) {
        const sx = i, sy = j, tx2 = i + (dx | 0), ty2 = j + (dy | 0);
        if (tx2 < 0 || ty2 < 0 || tx2 >= W || ty2 >= H) continue;
        const s4 = (sy * img.width + sx) * 4, d4 = (ty2 * W + tx2) * 4;
        const a = img.data[s4 + 3] / 255;
        px[d4] = img.data[s4] / 255 * a;
        px[d4 + 1] = img.data[s4 + 1] / 255 * a;
        px[d4 + 2] = img.data[s4 + 2] / 255 * a;
        px[d4 + 3] = a;
      }
    },
    drawImage() {}, measureText() { return { width: 0 }; }
  };

  function blend(i, j, r, g, b, a) {
    if (a <= 0) return;
    const k = (j * W + i) * 4;
    const sr = r * a, sg = g * a, sb = b * a;
    if (gco === 'source-atop') {
      const da = px[k + 3];
      px[k] = sr * da + px[k] * (1 - a);
      px[k + 1] = sg * da + px[k + 1] * (1 - a);
      px[k + 2] = sb * da + px[k + 2] * (1 - a);
      // alpha unchanged
    } else if (gco === 'destination-over') {
      const da = px[k + 3];
      px[k] = px[k] + sr * (1 - da);
      px[k + 1] = px[k + 1] + sg * (1 - da);
      px[k + 2] = px[k + 2] + sb * (1 - da);
      px[k + 3] = da + a * (1 - da);
    } else {
      const da = px[k + 3];
      px[k] = sr + px[k] * (1 - a);
      px[k + 1] = sg + px[k + 1] * (1 - a);
      px[k + 2] = sb + px[k + 2] * (1 - a);
      px[k + 3] = a + da * (1 - a);
    }
  }

  el.__pixels = px;
  return el;
}
