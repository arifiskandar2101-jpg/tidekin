// "Cut out your fish" sheet: trace along the fish (head → tail), preview, save.
import { t } from '../i18n.js';
import { html, icon, toast, openSheet } from '../ui.js';
import * as store from '../store.js';
import { loadSegmenter, segmentAlong, buildCutout, canvasToPNG, CUTOUT_DOWNLOAD_MB } from '../cutout.js';

function loadImg(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('cut-failed'));
    img.src = url;
  });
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
        <p class="small">${t('cut.howto')}</p>
        <div class="cut-stage" id="cut-stage">
          <img id="cut-img" alt="${t('catch.photoAlt')}" src="${url}">
          <canvas id="cut-draw" aria-label="${t('cut.howto')}"></canvas>
        </div>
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
          <button type="button" class="btn ghost" data-act="retry" hidden>${t('cut.retry')}</button>
          <button type="button" class="btn primary" data-act="save" disabled>${icon('check')} ${t('cut.save')}</button>
        </div>
        <p class="muted small">${t('cut.private')}</p>
      </div>`, { className: 'tall', onClose: () => resolve(changed) });

    const el = sheet.el;
    const img = el.querySelector('#cut-img');
    const draw = el.querySelector('#cut-draw');
    const status = el.querySelector('#cut-status');
    const resultBox = el.querySelector('#cut-result');
    const saveBtn = el.querySelector('[data-act=save]');
    const retryBtn = el.querySelector('[data-act=retry]');
    let stroke = [];
    let drawing = false;
    let seg = null; // last segmentation {conf,w,h}
    let result = null; // {canvas, comp...}
    let flipH = false, flipV = false;
    let ready = false;
    let busy = false;

    const setStatus = (msg, kind = '') => { status.textContent = msg; status.className = 'cut-status small ' + kind; };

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
      if (result && result.mask) ctx.drawImage(result.mask, 0, 0, draw.width, draw.height);
      if (stroke.length) {
        ctx.strokeStyle = 'rgba(224,151,58,0.95)';
        ctx.lineWidth = Math.max(4, draw.width / 90);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.beginPath();
        stroke.forEach((p, i) => (i ? ctx.lineTo(p.x * draw.width, p.y * draw.height) : ctx.moveTo(p.x * draw.width, p.y * draw.height)));
        ctx.stroke();
        // Head marker
        ctx.fillStyle = '#fff';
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
      result = buildCutout(img, seg, stroke, { flipH, flipV });
      // Tint of the selected region for the photo overlay.
      const m = document.createElement('canvas');
      m.width = seg.w; m.height = seg.h;
      const mx = m.getContext('2d');
      const id = mx.createImageData(seg.w, seg.h);
      for (let i = 0; i < result.comp.length; i++) {
        if (result.comp[i]) { id.data[i * 4] = 95; id.data[i * 4 + 1] = 220; id.data[i * 4 + 2] = 200; id.data[i * 4 + 3] = 110; }
      }
      mx.putImageData(id, 0, 0);
      result.mask = m;
    }

    async function run() {
      if (!ready || busy || !stroke.length) return;
      busy = true;
      setStatus(t('cut.working'));
      try {
        seg = await segmentAlong(img, stroke);
        flipH = false; flipV = false;
        rebuild();
        resultBox.hidden = false;
        saveBtn.disabled = false;
        retryBtn.hidden = false;
        renderPreview();
        setStatus(result.area > 0.45 ? t('cut.tooBig') : t('cut.done'), result.area > 0.45 ? 'warn' : 'ok');
      } catch (err) {
        result = null;
        resultBox.hidden = true;
        saveBtn.disabled = true;
        setStatus(t('err.' + (err.message.startsWith('cut-') ? err.message : 'cut-failed')), 'warn');
      } finally {
        busy = false;
        redraw();
      }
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
      result = null;
      redraw();
    });
    draw.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const p = point(e), last = stroke[stroke.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > 0.006) { stroke.push(p); redraw(); }
    });
    const end = () => {
      if (!drawing) return;
      drawing = false;
      if (ready) run(); else setStatus(t('cut.loading', { mb: CUTOUT_DOWNLOAD_MB }));
    };
    draw.addEventListener('pointerup', end);
    draw.addEventListener('pointercancel', end);

    el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'retry') {
        stroke = []; result = null; seg = null;
        resultBox.hidden = true; saveBtn.disabled = true; retryBtn.hidden = true;
        setStatus(t('cut.ready'));
        redraw();
      } else if ((act === 'flipH' || act === 'flipV') && seg) {
        if (act === 'flipH') flipH = !flipH; else flipV = !flipV;
        rebuild(); renderPreview();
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
      if (stroke.length && !drawing) run(); else if (!busy) setStatus(t('cut.ready'));
    } catch (err) {
      setStatus(t('err.' + err.message), 'warn');
    }
  });
}
