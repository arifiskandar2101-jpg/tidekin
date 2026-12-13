// Fish cut-out: the angler traces along the fish (head → tail); an on-device
// segmentation model (MediaPipe Interactive Segmenter, vendored in
// vendor/mediapipe/) finds the fish, and we turn it into a transparent,
// level sprite with the head facing right. Nothing leaves the device.

const BASE = new URL('../vendor/mediapipe/', import.meta.url).href;
let segPromise = null;

/** Approximate one-time download size, for the UI. */
export const CUTOUT_DOWNLOAD_MB = 17;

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
    return Boolean(await c.match(BASE + 'magic_touch.tflite')) && Boolean(await c.match(BASE + 'vision_wasm_internal.wasm'));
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

/**
 * Keep the confident region touched by the stroke, level it along its long
 * axis with the head (stroke start) to the right, crop and feather.
 * Returns { canvas, area } where area is the fraction of the image selected.
 * Throws Error('cut-nofish') when the stroke didn't hit anything.
 */
export function buildCutout(img, { conf, w, h }, stroke, { flipH = false, flipV = false, maxSide = 640 } = {}) {
  const N = w * h;
  const on = new Uint8Array(N);
  for (let i = 0; i < N; i++) on[i] = conf[i] >= 0.5 ? 1 : 0;

  // Flood-fill from stroke points that landed on the mask.
  const comp = new Uint8Array(N);
  const stack = [];
  for (const p of stroke) {
    const x = Math.min(w - 1, Math.max(0, Math.round(p.x * (w - 1))));
    const y = Math.min(h - 1, Math.max(0, Math.round(p.y * (h - 1))));
    // Look in a small neighbourhood: a finger is wider than a pixel.
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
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
      if (along < -0.05 * L || along > 1.2 * L || side > 0.45 * L) on[i] = 0;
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
  return { canvas: out, area: count / N, comp };
}

export function canvasToPNG(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('cut-failed'))), 'image/png'));
}
