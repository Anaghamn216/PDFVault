'use strict';
/* Image processing for Scan to PDF: page-edge detection, perspective correction, rotation,
   filters and adjustments. Plain canvas pixel work (no libraries, no ctx.filter) so it behaves
   the same in Safari, Chrome and Firefox. Originals are never modified. */
const ScanImage = (() => {
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const FILTERS = [['original', 'Original'], ['auto', 'Auto Enhance'], ['document', 'Document'], ['bw', 'Black & White'], ['gray', 'Grayscale'], ['color', 'Color Boost'], ['contrast', 'High Contrast']];
  const FULL = () => [[0, 0], [1, 0], [1, 1], [0, 1]];

  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function release(c) { if (c) { c.width = 0; c.height = 0; } }
  function scaled(src, maxDim) {
    const w = src.videoWidth || src.width, h = src.videoHeight || src.height;
    const k = Math.min(1, maxDim / Math.max(w, h));
    const c = canvas(w * k, h * k), x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }

  /* ---- edge detection: the largest bright region, reduced to four corners ---- */
  function detect(src) {
    const c = scaled(src, 280), w = c.width, h = c.height, n = w * h;
    const d = c.getContext('2d').getImageData(0, 0, w, h).data;
    release(c);
    const g = new Uint8Array(n), b = new Uint8Array(n), hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) { s += g[Y * w + X]; k++; } }
      const v = (s / k) | 0; b[y * w + x] = v; hist[v]++;
    }
    // Otsu threshold
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, thr = 127, gap = 0;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; thr = i; gap = mF - mB; }
    }
    if (gap < 35) return null; // not enough contrast between paper and background
    const seen = new Uint8Array(n), queue = new Int32Array(n);
    let top = null;
    for (let s = 0; s < n; s++) {
      if (seen[s] || b[s] <= thr) continue;
      let head = 0, tail = 0; queue[tail++] = s; seen[s] = 1;
      const ext = [[1e9, 0, 0], [-1e9, 0, 0], [-1e9, 0, 0], [1e9, 0, 0]]; // TL, TR, BR, BL
      while (head < tail) {
        const p = queue[head++], x = p % w, y = (p / w) | 0, a = x + y, m = x - y;
        if (a < ext[0][0]) ext[0] = [a, x, y];
        if (m > ext[1][0]) ext[1] = [m, x, y];
        if (a > ext[2][0]) ext[2] = [a, x, y];
        if (m < ext[3][0]) ext[3] = [m, x, y];
        if (x > 0 && !seen[p - 1] && b[p - 1] > thr) { seen[p - 1] = 1; queue[tail++] = p - 1; }
        if (x < w - 1 && !seen[p + 1] && b[p + 1] > thr) { seen[p + 1] = 1; queue[tail++] = p + 1; }
        if (y > 0 && !seen[p - w] && b[p - w] > thr) { seen[p - w] = 1; queue[tail++] = p - w; }
        if (y < h - 1 && !seen[p + w] && b[p + w] > thr) { seen[p + w] = 1; queue[tail++] = p + w; }
      }
      if (!top || tail > top.size) top = { size: tail, pts: ext.map((e) => [e[1], e[2]]) };
    }
    if (!top || top.size < n * 0.18 || top.size > n * 0.95) return null;
    const q = top.pts;
    let area = 0, sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = q[i], bb = q[(i + 1) % 4], cc = q[(i + 2) % 4];
      area += a[0] * bb[1] - bb[0] * a[1];
      const cross = Math.sign((bb[0] - a[0]) * (cc[1] - bb[1]) - (bb[1] - a[1]) * (cc[0] - bb[0]));
      if (!cross || (sign && cross !== sign)) return null; // not convex
      sign = cross;
      if (Math.hypot(bb[0] - a[0], bb[1] - a[1]) < Math.min(w, h) * 0.25) return null;
    }
    area = Math.abs(area) / 2;
    const fill = top.size / area;
    if (fill < 0.72 || fill > 1.3) return null;
    return q.map(([x, y]) => [x / (w - 1), y / (h - 1)]);
  }

  /* ---- perspective correction (homography + bilinear sampling) ---- */
  const isFull = (q) => !q || FULL().every((p, i) => Math.abs(p[0] - q[i][0]) < 0.004 && Math.abs(p[1] - q[i][1]) < 0.004);
  function warp(src, quad, maxDim) {
    if (isFull(quad)) return scaled(src, maxDim);
    const sw = src.width, sh = src.height;
    const q = quad.map(([x, y]) => [x * (sw - 1), y * (sh - 1)]);
    const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let W = (len(q[0], q[1]) + len(q[3], q[2])) / 2, H = (len(q[0], q[3]) + len(q[1], q[2])) / 2;
    const k = Math.min(1, maxDim / Math.max(W, H)); W = Math.max(8, Math.round(W * k)); H = Math.max(8, Math.round(H * k));
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
    const g = (dx3 * dy2 - dx2 * dy3) / det, hh = (dx1 * dy3 - dx3 * dy1) / det;
    const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3;
    const sc = canvas(sw, sh), sx = sc.getContext('2d', { willReadFrequently: true });
    sx.drawImage(src, 0, 0);
    const S = sx.getImageData(0, 0, sw, sh).data;
    release(sc);
    const out = canvas(W, H), ox = out.getContext('2d', { willReadFrequently: true }), img = ox.createImageData(W, H), O = img.data;
    for (let j = 0; j < H; j++) {
      const v = (j + 0.5) / H;
      for (let i = 0; i < W; i++) {
        const u = (i + 0.5) / W, z = g * u + hh * v + 1;
        let X = (a * u + b * v + x0) / z, Y = (d * u + e * v + y0) / z;
        X = X < 0 ? 0 : X > sw - 1.001 ? sw - 1.001 : X; Y = Y < 0 ? 0 : Y > sh - 1.001 ? sh - 1.001 : Y;
        const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, p = (yi * sw + xi) * 4, r = p + sw * 4, o = (j * W + i) * 4;
        for (let c = 0; c < 3; c++) O[o + c] = (S[p + c] * (1 - fx) + S[p + 4 + c] * fx) * (1 - fy) + (S[r + c] * (1 - fx) + S[r + 4 + c] * fx) * fy;
        O[o + 3] = 255;
      }
    }
    ox.putImageData(img, 0, 0);
    return out;
  }

  function rotate(c, deg) {
    deg = ((deg % 360) + 360) % 360;
    if (!deg) return c;
    const side = deg % 180 !== 0, out = canvas(side ? c.height : c.width, side ? c.width : c.height), x = out.getContext('2d', { willReadFrequently: true });
    x.translate(out.width / 2, out.height / 2); x.rotate(deg * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2);
    release(c);
    return out;
  }

  /* ---- filters ---- */
  function levels(D, lo, hi) { // stretch so the lo/hi luminance percentiles become black/white
    const hist = new Uint32Array(256);
    for (let i = 0; i < D.length; i += 4) hist[(D[i] * 77 + D[i + 1] * 150 + D[i + 2] * 29) >> 8]++;
    const total = D.length / 4; let acc = 0, a = 0, b = 255;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > total * lo) { a = i; break; } }
    acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > total * (1 - hi)) { b = i; break; } }
    if (b - a < 40) return; // flat image: stretching would only amplify noise
    const k = 255 / (b - a);
    for (let i = 0; i < D.length; i += 4) for (let c = 0; c < 3; c++) D[i + c] = clamp((D[i + c] - a) * k);
  }
  /* Estimate the paper brightness in a coarse grid and divide it out: removes shadows and uneven light. */
  function flatten(D, w, h) {
    const cell = Math.max(8, Math.round(Math.max(w, h) / 48)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
    const bg = new Float32Array(gw * gh);
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const p = (y * w + x) * 4, l = (D[p] + D[p + 1] + D[p + 2]) / 3, i = ((y / cell) | 0) * gw + ((x / cell) | 0);
      if (l > bg[i]) bg[i] = l;
    }
    const pass = (src, fn) => src.map((_, i) => {
      const x = i % gw, y = (i / gw) | 0, vals = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < gw && Y < gh) vals.push(src[Y * gw + X]); }
      return fn(vals);
    });
    const soft = pass(pass(bg, (v) => Math.max(...v)), (v) => v.reduce((a, b) => a + b, 0) / v.length);
    for (let y = 0; y < h; y++) {
      const gy = Math.max(0, Math.min(gh - 1, y / cell - 0.5)), y0 = gy | 0, y1 = Math.min(gh - 1, y0 + 1), fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = Math.max(0, Math.min(gw - 1, x / cell - 0.5)), x0 = gx | 0, x1 = Math.min(gw - 1, x0 + 1), fx = gx - x0;
        const l = (soft[y0 * gw + x0] * (1 - fx) + soft[y0 * gw + x1] * fx) * (1 - fy) + (soft[y1 * gw + x0] * (1 - fx) + soft[y1 * gw + x1] * fx) * fy;
        const k = 255 / Math.max(70, l), p = (y * w + x) * 4;
        D[p] = clamp(D[p] * k); D[p + 1] = clamp(D[p + 1] * k); D[p + 2] = clamp(D[p + 2] * k);
      }
    }
  }
  const eachGray = (D, fn) => { for (let i = 0; i < D.length; i += 4) D[i] = D[i + 1] = D[i + 2] = clamp(fn((D[i] * 77 + D[i + 1] * 150 + D[i + 2] * 29) >> 8)); };

  function sharpen(D, w, h, amount) {
    const S = new Uint8ClampedArray(D), k = amount / 100, row = w * 4;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const p = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) { const i = p + c; D[i] = clamp(S[i] + k * (4 * S[i] - S[i - 4] - S[i + 4] - S[i - row] - S[i + row])); }
    }
  }

  function enhance(c, filter, adj) {
    const a = adj || {}, touched = a.brightness || a.contrast || a.sharpness || a.exposure;
    if (filter === 'original' && !touched) return c;
    const x = c.getContext('2d', { willReadFrequently: true }), img = x.getImageData(0, 0, c.width, c.height), D = img.data;
    if (filter === 'auto') levels(D, 0.01, 0.99);
    else if (filter === 'document') { flatten(D, c.width, c.height); for (let i = 0; i < D.length; i += 4) for (let k = 0; k < 3; k++) D[i + k] = clamp((D[i + k] - 128) * 1.3 + 122); }
    else if (filter === 'bw') { flatten(D, c.width, c.height); eachGray(D, (v) => (v - 190) * 5 + 128); }
    else if (filter === 'gray') eachGray(D, (v) => v);
    else if (filter === 'color') {
      levels(D, 0.01, 0.99);
      for (let i = 0; i < D.length; i += 4) { const l = (D[i] * 77 + D[i + 1] * 150 + D[i + 2] * 29) >> 8; for (let k = 0; k < 3; k++) D[i + k] = clamp(l + (D[i + k] - l) * 1.4); }
    } else if (filter === 'contrast') { levels(D, 0.05, 0.92); for (let i = 0; i < D.length; i += 4) for (let k = 0; k < 3; k++) D[i + k] = clamp((D[i + k] - 128) * 1.5 + 128); }
    if (a.exposure || a.brightness || a.contrast) {
      const gain = Math.pow(2, (a.exposure || 0) / 100), add = (a.brightness || 0) * 1.1, cv = (a.contrast || 0) * 1.28, f = (259 * (cv + 255)) / (255 * (259 - cv));
      const lut = new Uint8ClampedArray(256);
      for (let v = 0; v < 256; v++) lut[v] = f * (v * gain + add - 128) + 128;
      for (let i = 0; i < D.length; i += 4) { D[i] = lut[D[i]]; D[i + 1] = lut[D[i + 1]]; D[i + 2] = lut[D[i + 2]]; }
    }
    if (a.sharpness) sharpen(D, c.width, c.height, a.sharpness);
    x.putImageData(img, 0, 0);
    return c;
  }

  return { FILTERS, FULL, detect, warp, rotate, enhance, scaled, release, isFull };
})();
