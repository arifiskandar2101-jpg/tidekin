// "Cut out your fish" sheet. TIDEKIN looks for the fish by itself first; if it
// gets it wrong (or can't find it), the angler traces along the fish instead.
import { t } from '../i18n.js';
import { html, icon, toast, openSheet } from '../ui.js';
import * as store from '../store.js';
import {
  loadSegmenter, segmentAlong, buildCutout, canvasToPNG, autoFindFish, guessOrientation, CUTOUT_DOWNLOAD_MB,
} from '../cutout.js';

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('cut-failed'));
    img.src = url;
  });
}

/**
 * Find and save the fish cut-out for a photo without any UI (used when the
 * tool is already on the device). Resolves true if a cut-out was saved.
 */
export async function autoCutout(photoId, onProgress) {
  const url = await store.photoURL(photoId, 'full');
  if (!url) return false;
  try {
    const img = await loadImg(url);
    const r = await autoFindFish(img, onProgress);
    const { canvas } = buildCutout(img, r.mask, r.stroke, { trim: r.trim, flipH: r.flipH, flipV: r.flipV });
    await store.setPhotoCutout(photoId, await canvasToPNG(canvas));
    return true;
  } catch (err) {
    if (err.message !== 'cut-nofish') console.warn('Automatic cut-out failed', err);
    return false;
  }
}

/** Opens the editor for a saved photo. Resolves true if a cut-out was saved or removed. */
export function openCutoutEditor(photoId) {
  return new Promise(async (resolve) => {
    let changed = false;
    const existing = await store.hasCutout(photoId);
    const url = await store.photoURL(photoId, 'full');
    if (!url) { toast(t('err.photoFailed')); resolve(false); return; }

    const sheet = openSheet(html`
      <div class="sheet-body cutout-sheet">
        <div class="row between"><h2>${t('cut.title')}</h2><button class="icon-btn" data-close aria-label="${t('common.close')}">${icon('x')}</button></div>
        <p class="small" id="cut-hint">${t('cut.intro')}</p>
        <div class="cut-stage" id="cut-stage">
          <img id="cut-img" alt="${t('catch.photoAlt')}" src="${url}">
          <canvas id="cut-draw" aria-label="${t('cut.howto')}"></canvas>
        </div>
        <progress class="cut-progress" id="cut-progress" max="1" value="0" hidden></progress>
        <p class="cut-status small" id="cut-status" role="status"></p>
        <div class="cut-result" id="cut-result" hidden>
          <div class="cut-preview"><canvas id="cut-preview"></canvas><small>${t('cut.swimsRight')}</small></div>
          <div class="row wrap">
            <button type="button" class="btn small ghost" data-act="flipH">↔ ${t('cut.flipH')}</button>
            <button type="button" class="btn small ghost" data-act="flipV">↕ ${t('cut.flipV')}</button>
          </div>
        </div>
        <div class="row wrap end cut-actions">
          ${existing ? html`<button type="button" class="btn ghost" data-act="remove">${t('cut.useWhole')}</button>` : ''}
          <button type="button" class="btn ghost" data-act="trace" hidden>${icon('edit')} ${t('cut.traceSelf')}</button>
          <button type="button" class="btn ghost" data-act="auto" hidden>${icon('sparkle')} ${t('cut.autoAgain')}</button>
          <button type="button" class="btn primary" data-act="save" disabled>${icon('check')} ${t('cut.save')}</button>
        </div>
        <p class="muted small">${t('cut.private')}</p>
      </div>`, { className: 'tall', onClose: () => resolve(changed) });

    const el = sheet.el;
    const img = el.querySelector('#cut-img');
    const draw = el.querySelector('#cut-draw');
    const status = el.querySelector('#cut-status');
    const hint = el.querySelector('#cut-hint');
    const progress = el.querySelector('#cut-progress');
    const resultBox = el.querySelector('#cut-result');
    const saveBtn = el.querySelector('[data-act=save]');
    const traceBtn = el.querySelector('[data-act=trace]');
    const autoBtn = el.querySelector('[data-act=auto]');
    let stroke = [];        // what the user drew (tracing)
    let drawing = false;
    let sel = null;         // current selection: { mask, stroke, trim }
    let result = null;      // { canvas, comp, area, overlay }
    let flipH = false, flipV = false;
    let ready = false, busy = false, closed = false;
    el.addEventListener('close', () => { closed = true; });

    const setStatus = (msg, kind = '') => { status.textContent = msg; status.className = 'cut-status small ' + kind; };
    const setButtons = ({ trace = false, auto = false } = {}) => {
      traceBtn.hidden = !trace;
      autoBtn.hidden = !auto;
      saveBtn.disabled = !result;
      resultBox.hidden = !result;
    };

    await loadImg(url).catch(() => {});
    function sizeCanvas() {
      const r = img.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      draw.width = Math.round(r.width * dpr);
      draw.height = Math.round(r.height * dpr);
      draw.style.width = r.width + 'px';
      draw.style.height = r.height + 'px';
      redraw();
    }

    function redraw() {
      const ctx = draw.getContext('2d');
      ctx.clearRect(0, 0, draw.width, draw.height);
      if (result) ctx.drawImage(result.overlay, 0, 0, draw.width, draw.height);
      if (stroke.length) {
        ctx.strokeStyle = 'rgba(224,151,58,0.95)';
        ctx.lineWidth = Math.max(4, draw.width / 90);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        stroke.forEach((p, i) => (i ? ctx.lineTo(p.x * draw.width, p.y * draw.height) : ctx.moveTo(p.x * draw.width, p.y * draw.height)));
        ctx.stroke();
        ctx.fillStyle = '#fff'; // head marker
        ctx.beginPath();
        ctx.arc(stroke[0].x * draw.width, stroke[0].y * draw.height, ctx.lineWidth, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function renderPreview() {
      if (!result) return;
      const pc = el.querySelector('#cut-preview');
      const W = 260, H = 130;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      pc.width = W * dpr; pc.height = H * dpr;
      pc.style.width = W + 'px'; pc.style.height = H + 'px';
      const x = pc.getContext('2d');
      x.scale(dpr, dpr);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#2c8a91'); g.addColorStop(1, '#0f4a55');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      const c = result.canvas;
      const k = Math.min((W - 20) / c.width, (H - 16) / c.height);
      x.drawImage(c, (W - c.width * k) / 2, (H - c.height * k) / 2, c.width * k, c.height * k);
    }

    function rebuild() {
      const { mask, stroke: s, trim } = sel;
      result = buildCutout(img, mask, s, { flipH, flipV, ...(trim ? { trim } : {}) });
      // Tint the selected region on the photo.
      const m = document.createElement('canvas');
      m.width = mask.w; m.height = mask.h;
      const mx = m.getContext('2d');
      const id = mx.createImageData(mask.w, mask.h);
      for (let i = 0; i < result.comp.length; i++) {
        if (result.comp[i]) { id.data[i * 4] = 95; id.data[i * 4 + 1] = 220; id.data[i * 4 + 2] = 200; id.data[i * 4 + 3] = 120; }
      }
      mx.putImageData(id, 0, 0);
      result.overlay = m;
      renderPreview();
    }

    function clearResult() {
      result = null; sel = null;
      resultBox.hidden = true;
      saveBtn.disabled = true;
    }

    // Automatic: find the fish, level it, guess which way it faces.
    async function runAuto() {
      if (!ready || busy) return;
      busy = true;
      stroke = []; clearResult(); redraw();
      hint.textContent = t('cut.intro');
      setButtons();
      setStatus(t('cut.finding'));
      progress.hidden = false; progress.value = 0;
      try {
        const r = await autoFindFish(img, (f) => { progress.value = f; });
        if (closed) return;
        sel = { mask: r.mask, stroke: r.stroke, trim: r.trim };
        flipH = r.flipH; flipV = r.flipV;
        rebuild();
        setStatus(t('cut.found'), 'ok');
        setButtons({ trace: true });
      } catch (err) {
        if (closed) return;
        clearResult();
        if (err.message === 'cut-nofish') {
          hint.textContent = t('cut.howto');
          setStatus(t('cut.notFound'), 'warn');
          setButtons();
        } else {
          setStatus(t('err.' + (err.message.startsWith('cut-') ? err.message : 'cut-failed')), 'warn');
          setButtons({ auto: true });
        }
      } finally {
        progress.hidden = true;
        busy = false;
        redraw();
      }
    }

    // Tracing: segment along the user's head → tail line.
    async function runTrace() {
      if (!ready || busy || !stroke.length) return;
      busy = true;
      setStatus(t('cut.working'));
      try {
        const mask = await segmentAlong(img, stroke);
        sel = { mask, stroke: stroke.slice(), trim: null };
        flipH = false; flipV = false;
        rebuild();
        // The trace says where the head is; shading says which side is the back.
        if (guessOrientation(result.canvas).flipV) { flipV = true; rebuild(); }
        setStatus(result.area > 0.45 ? t('cut.tooBig') : t('cut.done'), result.area > 0.45 ? 'warn' : 'ok');
      } catch (err) {
        clearResult();
        setStatus(t('err.' + (err.message.startsWith('cut-') ? err.message : 'cut-failed')), 'warn');
      } finally {
        busy = false;
        setButtons({ auto: true });
        redraw();
      }
    }

    function startTracing() {
      stroke = []; clearResult();
      hint.textContent = t('cut.howto');
      setStatus(t('cut.ready'));
      setButtons({ auto: true });
      redraw();
    }

    function point(e) {
      const r = draw.getBoundingClientRect();
      return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    }
    draw.addEventListener('pointerdown', (e) => {
      if (busy) return;
      e.preventDefault();
      draw.setPointerCapture(e.pointerId);
      drawing = true;
      stroke = [point(e)];
      clearResult();
      hint.textContent = t('cut.howto');
      redraw();
    });
    draw.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      e.preventDefault();
      const p = point(e), last = stroke[stroke.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > 0.006) { stroke.push(p); redraw(); }
    });
    const end = () => {
      if (!drawing) return;
      drawing = false;
      if (ready) runTrace(); else setStatus(t('cut.loading', { mb: CUTOUT_DOWNLOAD_MB }));
    };
    draw.addEventListener('pointerup', end);
    draw.addEventListener('pointercancel', end);

    el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act || busy) return;
      if (act === 'trace') startTracing();
      else if (act === 'auto') runAuto();
      else if ((act === 'flipH' || act === 'flipV') && sel) {
        if (act === 'flipH') flipH = !flipH; else flipV = !flipV;
        rebuild();
      } else if (act === 'save' && result) {
        saveBtn.disabled = true;
        try {
          await store.setPhotoCutout(photoId, await canvasToPNG(result.canvas));
          changed = true;
          toast(t('cut.saved'));
          sheet.close();
        } catch (err) {
          console.error(err);
          saveBtn.disabled = false;
          toast(t('err.saveFailed'));
        }
      } else if (act === 'remove') {
        await store.setPhotoCutout(photoId, null);
        changed = true;
        toast(t('cut.removed'));
        sheet.close();
      }
    });

    const ro = new ResizeObserver(sizeCanvas);
    ro.observe(img);
    el.addEventListener('close', () => ro.disconnect());
    sizeCanvas();

    setStatus(t('cut.loading', { mb: CUTOUT_DOWNLOAD_MB }));
    try {
      await loadSegmenter();
      ready = true;
      if (stroke.length && !drawing) runTrace(); else if (!busy) runAuto();
    } catch (err) {
      setStatus(t('err.' + err.message), 'warn');
    }
  });
}
