// Fish cut-out. TIDEKIN finds the fish in a catch photo by itself (see
// autoFindFish below), or the angler traces along it (head → tail). An
// on-device segmentation model (MediaPipe Interactive Segmenter, vendored in
// vendor/mediapipe/) selects the fish, and we turn it into a transparent,
// level sprite with the head facing right. Nothing leaves the device.

const BASE = new URL('../vendor/mediapipe/', import.meta.url).href;
let segPromise = null;

/** Approximate one-time download size, for the UI. */
export const CUTOUT_DOWNLOAD_MB = 23;

/** Load (once) the segmenter. Errors: cut-offline | cut-load-failed */
export function loadSegmenter() {
  if (segPromise) return segPromise;
  segPromise = (async () => {
    try {
      const { FilesetResolver, InteractiveSegmenter } = await import(BASE + 'vision_bundle.mjs');
      const fileset = await FilesetResolver.forVisionTasks(BASE.replace(/\/$/, ''));
      return await InteractiveSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: BASE + 'magic_touch.tflite', delegate: 'CPU' },
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch (err) {
      console.warn('Segmenter failed to load', err);
      throw new Error(navigator.onLine ? 'cut-load-failed' : 'cut-offline');
    }
  })();
  segPromise.catch(() => { segPromise = null; });
  return segPromise;
}

/** True when the tool's files are already stored for offline use. */
export async function cutoutToolCached() {
  try {
    if (!('caches' in window)) return false;
    const c = await caches.open('tidekin-ml');
    const has = async (f) => Boolean(await c.match(BASE + f));
    return (await has('magic_touch.tflite')) && (await has('efficientnet_lite0.tflite')) && (await has('vision_wasm_internal.wasm'));
  } catch { return false; }
}

/**
 * Segment `img` (HTMLImageElement) along `stroke` (normalized points, head first).
 * Returns { conf: Float32Array, w, h }.
 */
export async function segmentAlong(img, stroke) {
  const seg = await loadSegmenter();
  const pts = thin(stroke, 30);
  const res = seg.segment(img, pts.length > 1 ? { scribble: pts } : { keypoint: pts[0] });
  const m = res.confidenceMasks[0];
  const out = { conf: new Float32Array(m.getAsFloat32Array()), w: m.width, h: m.height };
  res.close?.();
  return out;
}

function thin(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

// How far beyond a stroke the fish may reach (in stroke lengths).
const TRIM_TRACE = { back: 0.05, fwd: 1.2, side: 0.45 };

/**
 * Keep the confident region touched by the stroke, level it along its long
 * axis with the head (stroke start) to the right, crop and feather.
 * Returns { canvas, area } where area is the fraction of the image selected.
 * Throws Error('cut-nofish') when the stroke didn't hit anything.
 */
export function buildCutout(img, { conf, w, h }, stroke, { flipH = false, flipV = false, maxSide = 640, trim = TRIM_TRACE } = {}) {
  const N = w * h;
  const on = new Uint8Array(N);
  for (let i = 0; i < N; i++) on[i] = conf[i] >= 0.5 ? 1 : 0;

  // Flood-fill from stroke points that landed on the mask.
  const comp = new Uint8Array(N);
  const stack = [];
  // Look around each point: a finger is much wider than a pixel.
  const R = Math.max(4, Math.round(0.012 * Math.max(w, h)));
  for (const p of stroke) {
    const x = Math.min(w - 1, Math.max(0, Math.round(p.x * (w - 1))));
    const y = Math.min(h - 1, Math.max(0, Math.round(p.y * (h - 1))));
    for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      const i = yy * w + xx;
      if (on[i] && !comp[i]) { comp[i] = 1; stack.push(i); }
    }
  }
  if (!stack.length) throw new Error('cut-nofish');

  // Anything touching the fish (a lip-gripper, a hand) is often selected with it.
  // The trace runs from head to tail, so trim what lies beyond the head, well
  // past the tail, or far to the side of that line.
  const hx0 = stroke[0].x * (w - 1), hy0 = stroke[0].y * (h - 1);
  const last = stroke[stroke.length - 1];
  const tx0 = last.x * (w - 1), ty0 = last.y * (h - 1);
  const L = Math.hypot(tx0 - hx0, ty0 - hy0);
  if (L > 20) {
    const ux = (tx0 - hx0) / L, uy = (ty0 - hy0) / L;
    for (let i = 0; i < N; i++) {
      if (!on[i]) continue;
      const x = i % w, y = (i - x) / w;
      const dx = x - hx0, dy = y - hy0;
      const along = dx * ux + dy * uy, side = Math.abs(dx * uy - dy * ux);
      if (along < -trim.back * L || along > trim.fwd * L || side > trim.side * L) on[i] = 0;
    }
    for (const i of stack) if (!on[i]) comp[i] = 0;
    for (let k = stack.length - 1; k >= 0; k--) if (!on[stack[k]]) stack.splice(k, 1);
    if (!stack.length) throw new Error('cut-nofish');
  }

  let count = 0, sx = 0, sy = 0;
  let minX = w, minY = h, maxX = 0, maxY = 0;
  while (stack.length) {
    const i = stack.pop();
    count++;
    const x = i % w, y = (i - x) / w;
    sx += x; sy += y;
    if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (x > 0 && on[i - 1] && !comp[i - 1]) { comp[i - 1] = 1; stack.push(i - 1); }
    if (x < w - 1 && on[i + 1] && !comp[i + 1]) { comp[i + 1] = 1; stack.push(i + 1); }
    if (y > 0 && on[i - w] && !comp[i - w]) { comp[i - w] = 1; stack.push(i - w); }
    if (y < h - 1 && on[i + w] && !comp[i + w]) { comp[i + w] = 1; stack.push(i + w); }
  }
  if (count < 50) throw new Error('cut-nofish');

  // Principal axis of the region = the fish's body line.
  const cx = sx / count, cy = sy / count;
  let sxx = 0, syy = 0, sxy = 0;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    if (!comp[y * w + x]) continue;
    const dx = x - cx, dy = y - cy;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  let angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  // Point the axis at the head: the stroke started at the head.
  const head = stroke[0];
  const hx = head.x * (w - 1) - cx, hy = head.y * (h - 1) - cy;
  if (hx * Math.cos(angle) + hy * Math.sin(angle) < 0) angle += Math.PI;

  // Masked crop of the original photo (soft edge from model confidence, 2px grown region).
  const pad = 3;
  const bx = Math.max(0, minX - pad), by = Math.max(0, minY - pad);
  const bw = Math.min(w - 1, maxX + pad) - bx + 1, bh = Math.min(h - 1, maxY + pad) - by + 1;
  const crop = document.createElement('canvas');
  crop.width = bw; crop.height = bh;
  const cctx = crop.getContext('2d', { willReadFrequently: true });
  const kx = img.naturalWidth / w, ky = img.naturalHeight / h;
  cctx.drawImage(img, bx * kx, by * ky, bw * kx, bh * ky, 0, 0, bw, bh);
  const data = cctx.getImageData(0, 0, bw, bh);
  const near = (x, y) => {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && comp[yy * w + xx]) return true;
    }
    return false;
  };
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const gi = (y + by) * w + (x + bx);
    let a = 0;
    if (comp[gi]) a = 1;
    else if (!on[gi] && conf[gi] < 0.5 && near(x + bx, y + by)) a = Math.max(0, Math.min(1, (conf[gi] - 0.25) / 0.25));
    data.data[(y * bw + x) * 4 + 3] = Math.round(data.data[(y * bw + x) * 4 + 3] * a);
  }
  cctx.putImageData(data, 0, 0);

  // Rotate so the axis is horizontal, head right; size the canvas to fit.
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  const ocx = cx - bx, ocy = cy - by;
  let rx0 = Infinity, ry0 = Infinity, rx1 = -Infinity, ry1 = -Infinity;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    if (!comp[y * w + x]) continue;
    const dx = x - cx, dy = y - cy;
    const rx = dx * cos - dy * sin, ry = dx * sin + dy * cos;
    if (rx < rx0) rx0 = rx; if (rx > rx1) rx1 = rx; if (ry < ry0) ry0 = ry; if (ry > ry1) ry1 = ry;
  }
  const rw = rx1 - rx0 + 2 * pad, rh = ry1 - ry0 + 2 * pad;
  const scale = Math.min(1, maxSide / Math.max(rw, rh));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(rw * scale));
  out.height = Math.max(1, Math.round(rh * scale));
  const o = out.getContext('2d');
  o.imageSmoothingQuality = 'high';
  // Optional mirrors: ↔ swaps head/tail, ↕ turns the fish belly-down.
  o.translate(flipH ? out.width : 0, flipV ? out.height : 0);
  o.scale(flipH ? -scale : scale, flipV ? -scale : scale);
  o.translate(-rx0 + pad, -ry0 + pad);
  o.rotate(-angle);
  o.drawImage(crop, -ocx, -ocy);
  // The body line's two ends (normalized), "head" being the end the canvas puts on the right.
  const ends = (r) => ({ x: (cx + r * Math.cos(angle)) / (w - 1), y: (cy + r * Math.sin(angle)) / (h - 1) });
  return { canvas: out, area: count / N, comp, axis: { head: ends(rx1), tail: ends(rx0) } };
}

export function canvasToPNG(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('cut-failed'))), 'image/png'));
}

// ---------------------------------------------------------------------------
// Automatic fish finding. A small on-device image classifier (EfficientNet-Lite0,
// trained on ImageNet, which has many fish classes) first scans the photo for
// fish-looking areas. The segmenter then tries a few short strokes there, and
// each candidate cut-out is shown to the classifier on its own; the most
// fish-like one wins and is refined along its body. Finally head/tail and
// back/belly are guessed from the shape and shading. All on the device.

const FISH_CLASSES = new Set([
  'tench', 'goldfish', 'great white shark', 'tiger shark', 'hammerhead', 'electric ray', 'stingray',
  'barracouta', 'eel', 'coho', 'rock beauty', 'anemone fish', 'sturgeon', 'gar', 'lionfish', 'puffer',
]);
let clfPromise = null;

function loadClassifier() {
  if (clfPromise) return clfPromise;
  clfPromise = (async () => {
    try {
      const { FilesetResolver, ImageClassifier } = await import(BASE + 'vision_bundle.mjs');
      const fileset = await FilesetResolver.forVisionTasks(BASE.replace(/\/$/, ''));
      return await ImageClassifier.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: BASE + 'efficientnet_lite0.tflite', delegate: 'CPU' },
        maxResults: -1,
      });
    } catch (err) {
      console.warn('Classifier failed to load', err);
      throw new Error(navigator.onLine ? 'cut-load-failed' : 'cut-offline');
    }
  })();
  clfPromise.catch(() => { clfPromise = null; });
  return clfPromise;
}

let facePromise = null;
function loadFaceDetector() {
  if (facePromise) return facePromise;
  facePromise = (async () => {
    const { FilesetResolver, FaceDetector } = await import(BASE + 'vision_bundle.mjs');
    const fileset = await FilesetResolver.forVisionTasks(BASE.replace(/\/$/, ''));
    return FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: BASE + 'blaze_face_short_range.tflite', delegate: 'CPU' },
      minDetectionConfidence: 0.5,
    });
  })();
  // Faces only help rule out "angler + fish" candidates; the tool works without them.
  facePromise.catch(() => { facePromise = null; });
  return facePromise;
}

/** Faces in the photo as normalized boxes (empty if the detector is unavailable). */
async function findFaces(img) {
  try {
    const fd = await loadFaceDetector();
    const W = img.naturalWidth, H = img.naturalHeight;
    return fd.detect(img).detections.map(({ boundingBox: b }) => ({
      x0: b.originX / W, y0: b.originY / H, x1: (b.originX + b.width) / W, y1: (b.originY + b.height) / H,
    }));
  } catch { return []; }
}

/** Fraction of a normalized box covered by the selected region. */
function boxCover(comp, w, h, b) {
  const x0 = Math.max(0, Math.floor(b.x0 * w)), x1 = Math.min(w - 1, Math.ceil(b.x1 * w));
  const y0 = Math.max(0, Math.floor(b.y0 * h)), y1 = Math.min(h - 1, Math.ceil(b.y1 * h));
  let n = 0, t = 0;
  for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { t++; n += comp[y * w + x]; }
  return t ? n / t : 0;
}

function fishProb(result) {
  let p = 0;
  for (const c of result.classifications[0].categories) if (FISH_CLASSES.has(c.categoryName)) p += c.score;
  return p;
}

/** How fish-like a cut-out (transparent canvas) looks on its own, 0–1 (averaged over a few views). */
function scoreCutout(clf, canvas) {
  const S = 224, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const k = S / (Math.max(canvas.width, canvas.height) * 1.1);
  let sum = 0;
  for (const [bg, mirror] of [['#fff', false], ['#fff', true], ['#9a9a9a', false], ['#9a9a9a', true]]) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = bg;
    g.fillRect(0, 0, S, S);
    if (mirror) g.setTransform(-1, 0, 0, 1, S, 0);
    g.drawImage(canvas, (S - canvas.width * k) / 2, (S - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
    sum += fishProb(clf.classify(cv));
  }
  return sum / 4;
}

/**
 * Where is the fish? Hide one patch of the region at a time and see how much
 * the classifier's "fish" score falls: patches that matter are on the fish.
 * Returns per-cell heat on a G×G grid over region R (normalized x,y,w,h).
 */
function fishHeat(clf, img, R, G = 8) {
  const W = img.naturalWidth, H = img.naturalHeight;
  const cw = Math.max(64, Math.round(Math.min(640, R.w * W))), ch = Math.max(64, Math.round(cw * (R.h * H) / (R.w * W)));
  const cv = document.createElement('canvas');
  cv.width = cw; cv.height = ch;
  const g = cv.getContext('2d');
  const draw = () => g.drawImage(img, R.x * W, R.y * H, R.w * W, R.h * H, 0, 0, cw, ch);
  draw();
  const p0 = fishProb(clf.classify(cv));
  const heat = new Float32Array(G * G);
  g.fillStyle = '#808080';
  for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) {
    draw();
    g.fillRect((i * cw) / G, (j * ch) / G, (2 * cw) / G, (2 * ch) / G);
    const d = p0 - fishProb(clf.classify(cv));
    if (d <= 0) continue;
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) heat[(j + dj) * G + i + di] += d;
  }
  return { heat, G, R, p0 };
}

/** The most fish-like square window, as a region to look closer at. */
function bestWindow(clf, img) {
  const W = img.naturalWidth, H = img.naturalHeight, m = Math.min(W, H);
  let best = null;
  for (const f of [0.35, 0.55]) {
    const sw = (f * m) / W, sh = (f * m) / H;
    const nx = Math.max(1, Math.round((1 - sw) / (sw / 2))), ny = Math.max(1, Math.round((1 - sh) / (sh / 2)));
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = ((1 - sw) * i) / nx, y = ((1 - sh) * j) / ny;
      const p = fishProb(clf.classify(img, { regionOfInterest: { left: x, top: y, right: Math.min(1, x + sw), bottom: Math.min(1, y + sh) } }));
      if (!best || p > best.p) best = { x, y, w: sw, h: sh, p };
    }
  }
  // Look a little wider than the window itself.
  const gx = best.w * 0.25, gy = best.h * 0.25;
  const x = Math.max(0, best.x - gx), y = Math.max(0, best.y - gy);
  return { x, y, w: Math.min(1, best.x + best.w + gx) - x, h: Math.min(1, best.y + best.h + gy) - y, p: best.p };
}

/** Strokes to try, from the heat map: along the hot area's long axis, and across its hottest spot. */
function strokesFromHeat({ heat, G, R }, aspect) {
  let max = 0, peak = 0;
  for (let k = 0; k < heat.length; k++) if (heat[k] > max) { max = heat[k]; peak = k; }
  if (max <= 0.02) return [];
  // Work in a square-pixel frame so angles are true.
  const px = (i) => ((i + 0.5) / G) * R.w * aspect, py = (j) => ((j + 0.5) / G) * R.h;
  let sw = 0, sx = 0, sy = 0;
  const hot = [];
  for (let k = 0; k < heat.length; k++) {
    if (heat[k] < 0.45 * max) continue;
    const i = k % G, j = (k - i) / G, wgt = heat[k];
    hot.push([px(i), py(j), wgt]);
    sw += wgt; sx += px(i) * wgt; sy += py(j) * wgt;
  }
  const cx = sx / sw, cy = sy / sw;
  let xx = 0, yy = 0, xy = 0;
  for (const [x, y, wgt] of hot) { xx += wgt * (x - cx) ** 2; yy += wgt * (y - cy) ** 2; xy += wgt * (x - cx) * (y - cy); }
  const ang = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ux = Math.cos(ang), uy = Math.sin(ang);
  let lo = Infinity, hi = -Infinity;
  for (const [x, y] of hot) { const t = (x - cx) * ux + (y - cy) * uy; lo = Math.min(lo, t); hi = Math.max(hi, t); }
  const cell = Math.min(R.w * aspect, R.h) / G;
  const toImg = (x, y) => ({ x: clamp01(R.x + x / aspect), y: clamp01(R.y + y) });
  const seg = (x, y, a, half) => line(toImg(x - half * Math.cos(a), y - half * Math.sin(a)), toImg(x + half * Math.cos(a), y + half * Math.sin(a)));
  const out = [];
  // Along the hot area: from 15% to 85% of its extent (plus a cell, since cells have size).
  const a0 = lo - cell / 2, a1 = hi + cell / 2, mid = (a0 + a1) / 2, half = Math.max(cell * 0.6, 0.35 * (a1 - a0));
  out.push(seg(cx + ux * mid, cy + uy * mid, ang, half));
  // Short strokes through the hottest spot, in a few directions.
  const pi = peak % G, pj = (peak - pi) / G;
  for (const a of [ang, ang + Math.PI / 2, Math.PI / 2, 0]) out.push(seg(px(pi), py(pj), a, cell * 0.7));
  return out;
}

// The photo's pixels at a given size (cached: several steps need them).
const pixelCache = new WeakMap();
function pixelsAt(img, w, h) {
  const hit = pixelCache.get(img);
  if (hit && hit.w === w && hit.h === h) return hit.data;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h).data;
  pixelCache.set(img, { w, h, data });
  return data;
}

/** A copy of the photo no bigger than `max` px (detection doesn't need more). */
function workingCopy(img, max = 800) {
  const W = img.naturalWidth, H = img.naturalHeight, k = Math.min(1, max / Math.max(W, H));
  if (k === 1) return img;
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * k); cv.height = Math.round(H * k);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  cv.naturalWidth = cv.width; cv.naturalHeight = cv.height; // read like an <img> below
  return cv;
}

function line(a, b, n = 12) {
  return Array.from({ length: n }, (_, k) => ({ x: a.x + ((b.x - a.x) * k) / (n - 1), y: a.y + ((b.y - a.y) * k) / (n - 1) }));
}
const clamp01 = (v) => Math.min(0.999, Math.max(0.001, v));

/**
 * Guess which way the fish faces in a levelled cut-out (head currently right).
 * Tail: the end that narrows to a "wrist" and then flares into a fin.
 * Back: the darker half (most fish are dark above, pale below).
 */
export function guessOrientation(canvas) {
  const w = canvas.width, h = canvas.height;
  if (w < 20 || h < 8) return { flipH: false, flipV: false };
  const d = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const height = new Float32Array(w);
  let topL = 0, topN = 0, botL = 0, botN = 0;
  for (let x = 0; x < w; x++) {
    let y0 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128) continue;
      if (y0 < 0) y0 = y;
      y1 = y;
    }
    if (y0 < 0) continue;
    height[x] = y1 - y0 + 1;
    const mid = (y0 + y1) / 2;
    for (let y = y0; y <= y1; y++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] < 128) continue;
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (y < mid) { topL += l; topN++; } else { botL += l; botN++; }
    }
  }
  const band = (a, b) => { // mean height over a fraction of the length
    let s = 0, n = 0;
    for (let x = Math.floor(a * w); x < Math.ceil(b * w); x++) { s += height[x]; n++; }
    return n ? s / n : 0;
  };
  const minBand = (a, b) => {
    let m = Infinity;
    for (let x = Math.floor(a * w); x < Math.ceil(b * w); x++) m = Math.min(m, height[x]);
    return m === Infinity ? 0 : m;
  };
  // Flare: how much the very end widens past the narrowest point nearby.
  const flareL = band(0, 0.08) / Math.max(1, minBand(0.08, 0.35));
  const flareR = band(0.92, 1) / Math.max(1, minBand(0.65, 0.92));
  // Bulk: a head end is thick close in, a tail end is thin.
  const bulkL = band(0.12, 0.3), bulkR = band(0.7, 0.88);
  const tailRight = (flareR - flareL) + (bulkL - bulkR) / Math.max(1, Math.max(bulkL, bulkR)) > 0;
  const bellyUp = topN && botN && topL / topN > botL / botN + 6;
  return { flipH: Boolean(tailRight), flipV: Boolean(bellyUp) };
}

/**
 * Find the fish in `img` without help. Resolves to
 * { stroke, mask, trim, score, flipH, flipV } — give the photo, mask, stroke and
 * trim (and the flips) to buildCutout — or throws Error('cut-nofish').
 * `onProgress(fraction)` is called as work proceeds.
 */
export async function autoFindFish(photo, onProgress = () => {}) {
  const [clf, seg] = await Promise.all([loadClassifier(), loadSegmenter()]);
  const img = workingCopy(photo);
  const tick = () => new Promise((r) => setTimeout(r, 0)); // let the UI breathe
  const faces = await findFaces(img);
  const aspect = img.naturalWidth / img.naturalHeight;
  onProgress(0.05);
  await tick();

  // 1. Where is the fish? Whole photo first; if it barely looks fishy (a small
  //    fish in a big scene), look closer at the most fish-like part.
  let heat = fishHeat(clf, img, { x: 0, y: 0, w: 1, h: 1 });
  onProgress(0.3);
  await tick();
  if (heat.p0 < 0.15) {
    const win = bestWindow(clf, img);
    onProgress(0.4);
    await tick();
    if (win.p > heat.p0) heat = fishHeat(clf, img, win);
  }
  const tries = strokesFromHeat(heat, aspect);
  onProgress(0.5);

  // 2. Cut out along each stroke; keep what the classifier finds most fish-like.
  const attempt = (stroke, trim) => {
    const res = seg.segment(img, { scribble: stroke });
    const m = res.confidenceMasks[0];
    const mask = { conf: new Float32Array(m.getAsFloat32Array()), w: m.width, h: m.height };
    res.close?.();
    try {
      const cut = buildCutout(img, mask, stroke, { trim, maxSide: 320 });
      if (cut.area > 0.4 || cut.area < 0.002) return null;
      // An angler holding a fish "looks like a fish" to the classifier: reject
      // anything that takes in a face, and favour long, fish-like shapes.
      if (faces.some((f) => boxCover(cut.comp, mask.w, mask.h, f) > 0.2)) return null;
      const cand = cleaned(clf, img, { stroke, mask, cut, trim, score: 0 });
      const long2 = Math.max(cand.cut.canvas.width, cand.cut.canvas.height) / Math.max(1, Math.min(cand.cut.canvas.width, cand.cut.canvas.height));
      cand.score = (cand.score || scoreCutout(clf, cand.cut.canvas)) * (long2 < 1.6 ? 0.6 : 1);
      return cand;
    } catch { return null; }
  };
  const LOOSE = { back: 0.8, fwd: 1.8, side: 0.7 };
  const cands = [];
  // The classifier says *whether* it's a fish; among fish-like candidates, the
  // more complete one (more fish kept after cleaning) wins.
  const pick = () => {
    const ok = cands.filter((c) => c.score >= 0.3);
    if (!ok.length) return null;
    // Colours of the most confidently fish-like candidate are "fish colours";
    // purity = how much of a candidate has them (a sleeve or a hand doesn't).
    const ref = ok.reduce((a, c) => (c.score > a.score ? c : a));
    const { w, h } = ref.mask;
    const px = pixelsAt(img, w, h);
    const q = (i) => ((px[i * 4] >> 5) << 6) | ((px[i * 4 + 1] >> 5) << 3) | (px[i * 4 + 2] >> 5);
    const hist = new Float32Array(512);
    let n = 0;
    for (let i = 0; i < w * h; i++) if (ref.cut.comp[i]) { hist[q(i)]++; n++; }
    let self = 0;
    for (let i = 0; i < w * h; i++) if (ref.cut.comp[i]) self += hist[q(i)];
    self /= n;
    for (const c of ok) {
      let s = 0, m = 0;
      for (let i = 0; i < w * h; i++) if (c.cut.comp[i]) { s += hist[q(i)] / self >= 0.04 ? 1 : 0; m++; }
      c.purity = m ? s / m : 0;
    }
    const top = ref.score, area = Math.max(...ok.map((c) => c.cut.area));
    const val = (c) => (c.score >= 0.55 * top ? 1 : 0.5) * Math.min(1, c.score / 0.5) * (c.cut.area / area) * c.purity ** 3;
    return ok.reduce((a, c) => (val(c) > val(a) ? c : a));
  };
  for (let k = 0; k < tries.length; k++) {
    await tick();
    const r = attempt(tries[k], LOOSE);
    if (r) cands.push(r);
    onProgress(0.5 + (0.3 * (k + 1)) / tries.length);
  }
  let best = pick();
  if (!best) throw new Error('cut-nofish');

  // 3. Refine: trace the chosen fish's own body line, as a person would
  //    (a little past each end, so the nose and tail aren't lost).
  for (const [f0, f1] of [[0.03, 0.97], [-0.06, 1.06]]) {
    await tick();
    const { head, tail } = best.cut.axis;
    const along = (f) => ({ x: clamp01(head.x + (tail.x - head.x) * f), y: clamp01(head.y + (tail.y - head.y) * f) });
    const r = attempt(line(along(f0), along(f1), 16), { back: 0.12, fwd: 1.12, side: 0.5 });
    if (r) cands.push(r);
    onProgress(f0 < 0 ? 0.95 : 0.88);
  }
  best = pick();

  // 4. Which way is it facing? (head right, back up)
  const { flipH, flipV } = guessOrientation(best.cut.canvas);
  return { stroke: best.stroke, mask: best.mask, trim: best.trim, score: best.score, flipH, flipV };
}

/**
 * Remove things attached to the ends of the fish (a lip-gripper, a hand, a
 * sleeve). Along the body line the selection narrows at "necks"; whatever lies
 * beyond a neck is dropped unless its colours match the fish's body (a tail fin
 * does; a red gripper or a dark sleeve usually doesn't).
 * Returns { f0, f1 }: fractions to cut from the head and tail ends.
 */
function cleanEnds(img, mask, cut) {
  const { w, h } = mask, { comp } = cut;
  const { head, tail } = cut.axis;
  const hx = head.x * (w - 1), hy = head.y * (h - 1), tx = tail.x * (w - 1), ty = tail.y * (h - 1);
  const L2 = (tx - hx) ** 2 + (ty - hy) ** 2;
  if (L2 < 400) return { f0: 0, f1: 0, purity: 0 };
  const B = 40;
  const width = new Float32Array(B);
  const binOf = new Int16Array(w * h).fill(-1);
  for (let i = 0; i < w * h; i++) {
    if (!comp[i]) continue;
    const x = i % w, y = (i - x) / w;
    const t = ((x - hx) * (tx - hx) + (y - hy) * (ty - hy)) / L2;
    const b = Math.min(B - 1, Math.max(0, Math.floor(t * B)));
    binOf[i] = b;
    width[b]++;
  }
  const sm = width.map((_, b) => (width[Math.max(0, b - 1)] + width[b] + width[Math.min(B - 1, b + 1)]) / 3);
  let peak = 0;
  for (let b = 1; b < B; b++) if (sm[b] > sm[peak]) peak = b;
  const max = sm[peak];

  // Colours of the fish's middle, as a coarse RGB histogram.
  const px = pixelsAt(img, w, h);
  const q = (i) => ((px[i * 4] >> 5) << 6) | ((px[i * 4 + 1] >> 5) << 3) | (px[i * 4 + 2] >> 5);
  const hist = new Float32Array(512);
  const core0 = Math.max(0, peak - 6), core1 = Math.min(B - 1, peak + 6);
  let coreN = 0;
  for (let i = 0; i < w * h; i++) if (binOf[i] >= core0 && binOf[i] <= core1) { hist[q(i)]++; coreN++; }
  if (!coreN) return { f0: 0, f1: 0, purity: 0 };
  for (let k = 0; k < 512; k++) hist[k] /= coreN;
  let self = 0;
  for (let i = 0; i < w * h; i++) if (binOf[i] >= core0 && binOf[i] <= core1) self += hist[q(i)];
  self /= coreN;
  const likeness = (from, to) => { // how fish-coloured bins [from, to] are, relative to the core
    let s = 0, n = 0;
    for (let i = 0; i < w * h; i++) { const b = binOf[i]; if (b >= from && b <= to) { s += hist[q(i)]; n++; } }
    return n ? s / n / self : 1;
  };

  const prof = Array.from({ length: B }, (_, k) => likeness(k, k));
  const cutAt = (dir) => { // dir -1: toward the head end (bin 0); +1: toward the tail end
    const end = dir < 0 ? 0 : B - 1;
    for (let k = peak + dir * 2; dir < 0 ? k >= end : k <= end; k += dir) {
      if (prof[k] >= 0.35) continue;
      let sum = 0, n = 0;
      for (let j = k; dir < 0 ? j >= end : j <= end; j += dir) { sum += prof[j]; n++; }
      // A short end piece may be a tail fin (often a different colour): be stricter.
      if (sum / n < (n <= 6 ? 0.22 : 0.38)) return dir < 0 ? (k + 1) / B : (B - k) / B;
    }
    return 0;
  };
  const f0 = cutAt(-1), f1 = cutAt(1);
  // Purity: how consistently fish-coloured what's kept is (0–1).
  let ps = 0, pn = 0;
  for (let k = Math.round(f0 * B); k < B - Math.round(f1 * B); k++) { ps += Math.min(1, prof[k]) * width[k]; pn += width[k]; }
  return { f0, f1, purity: pn ? ps / pn : 0 };
}

/** Apply cleanEnds to a candidate and re-score it. */
function cleaned(clf, img, cand) {
  const { f0, f1, purity } = cleanEnds(img, cand.mask, cand.cut);
  if (!f0 && !f1) return { ...cand, purity };
  const stroke = line(cand.cut.axis.head, cand.cut.axis.tail, 24);
  const trim = { back: -f0, fwd: 1 - f1, side: 0.7 };
  try {
    const cut = buildCutout(img, cand.mask, stroke, { trim, maxSide: 320 });
    return { ...cand, stroke, cut, trim, purity, score: scoreCutout(clf, cut.canvas) };
  } catch { return { ...cand, purity }; }
}
