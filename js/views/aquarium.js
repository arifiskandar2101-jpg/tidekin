// Personal aquarium: each saved catch swims as a fish. Catch photos are wrapped
// onto a fish-shaped body; catches without a photo get a tinted body.
import { t, getLang } from '../i18n.js';
import { html, icon, fmtDate, fmtWeight, fmtLength } from '../ui.js';
import * as store from '../store.js';
import * as settings from '../settings.js';
import { speciesLabel, speciesColor } from '../species.js';
import { openCutoutEditor } from '../components/cutout-editor.js';

const MAX_FISH = 40;

function loadImg(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function avgColor(img) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4;
    return `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`;
  } catch { return '#8fa7b0'; }
}

function bodyPath(ctx, w, h) {
  // Head points right (+x). Body spans x in [-w/2, w/2].
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.bezierCurveTo(w * 0.42, -h * 0.62, -w * 0.2, -h * 0.6, -w / 2, -h * 0.08);
  ctx.lineTo(-w / 2, h * 0.08);
  ctx.bezierCurveTo(-w * 0.2, h * 0.6, w * 0.42, h * 0.62, w / 2, 0);
  ctx.closePath();
}

/** Pre-render the fish body (photo or tint, shading, eye) to an offscreen canvas. */
function renderBody(w, h, dpr, img, tint) {
  const pad = 4;
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * dpr);
  c.height = Math.ceil((h + pad * 2) * dpr);
  const x = c.getContext('2d');
  x.scale(dpr, dpr);
  x.translate(w / 2 + pad, h / 2 + pad);
  x.save();
  bodyPath(x, w, h);
  x.clip();
  if (img) {
    // Cover-fit the photo inside the body.
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
    x.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  } else {
    x.fillStyle = tint;
    x.fillRect(-w / 2, -h / 2, w, h);
    x.globalAlpha = 0.18;
    x.fillStyle = '#000';
    for (let i = -2; i <= 2; i++) x.fillRect(i * w * 0.14 - w * 0.02, -h / 2, w * 0.04, h);
    x.globalAlpha = 1;
  }
  const g = x.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,20,30,0.35)');
  x.fillStyle = g;
  x.fillRect(-w / 2, -h / 2, w, h);
  // Gill line
  x.strokeStyle = 'rgba(0,0,0,0.25)';
  x.lineWidth = Math.max(1, w * 0.012);
  x.beginPath();
  x.arc(w * 0.18, 0, h * 0.34, -1.1, 1.1);
  x.stroke();
  x.restore();
  bodyPath(x, w, h);
  x.strokeStyle = 'rgba(10,30,35,0.45)';
  x.lineWidth = 1.5;
  x.stroke();
  // Eye
  const er = Math.max(2.5, h * 0.1);
  x.fillStyle = '#fff';
  x.beginPath(); x.arc(w * 0.33, -h * 0.1, er, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#10232a';
  x.beginPath(); x.arc(w * 0.34, -h * 0.1, er * 0.55, 0, Math.PI * 2); x.fill();
  return { canvas: c, pad };
}

class Fish {
  constructor(rec, img, tint, W, H, dpr, calm, sprite = null) {
    this.rec = rec;
    const len = rec.lengthCm;
    const scale = Math.min(1, Math.max(0.55, Math.min(W, 900) / 700));
    this.w = (len ? Math.min(170, Math.max(56, 50 + len * 1.3)) : 80 + Math.random() * 30) * scale;
    this.sprite = sprite;
    if (sprite) {
      // A real cut-out fish: keep its own shape (head faces right in the sprite).
      this.w = (len ? Math.min(210, Math.max(95, 70 + len * 1.7)) : 110 + Math.random() * 30) * scale;
      this.h = Math.min(this.w * 0.75, this.w * (sprite.naturalHeight / sprite.naturalWidth));
      this.w = Math.min(this.w, this.h / (sprite.naturalHeight / sprite.naturalWidth));
      this.body = null;
    } else {
      this.h = this.w * 0.48;
      this.tint = img ? avgColor(img) : tint;
      this.body = renderBody(this.w, this.h, dpr, img, tint);
    }
    this.x = Math.random() * W;
    this.y = H * 0.15 + Math.random() * H * 0.6;
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.face = this.dir;
    this.speed = (calm ? 10 : 22) + Math.random() * (calm ? 10 : 28);
    this.ty = this.y;
    this.phase = Math.random() * 6.28;
    this.nextTurn = 3 + Math.random() * 8;
    this.target = null;
  }
  update(dt, W, H, calm) {
    const top = H * 0.1 + this.h, bottom = H * 0.82 - this.h * 0.5;
    this.nextTurn -= dt;
    if (this.target) {
      const dx = this.target.x - this.x;
      this.dir = dx >= 0 ? 1 : -1;
      this.ty = this.target.y;
    } else if (this.nextTurn <= 0) {
      this.nextTurn = 4 + Math.random() * 9;
      if (Math.random() < 0.35) this.dir *= -1;
      this.ty = top + Math.random() * Math.max(10, bottom - top);
    }
    const sp = this.target ? this.speed * 2.2 : this.speed;
    this.x += this.dir * sp * dt;
    this.y += (this.ty - this.y) * Math.min(1, dt * 0.6);
    const m = this.w * 0.6;
    if (this.x > W - m && this.dir > 0) { this.dir = -1; this.nextTurn = 3 + Math.random() * 6; }
    if (this.x < m && this.dir < 0) { this.dir = 1; this.nextTurn = 3 + Math.random() * 6; }
    this.y = Math.min(bottom, Math.max(top, this.y));
    this.face += (this.dir - this.face) * Math.min(1, dt * 4);
    this.phase += dt * (calm ? 3 : 6) * (sp / 30);
  }
  drawSprite(ctx, bob) {
    // Body wave: the photo is drawn in vertical strips that sway more toward the tail (left).
    const img = this.sprite;
    const n = 18;
    const sw = img.naturalWidth / n, dw = this.w / n;
    ctx.save();
    ctx.translate(this.x, this.y + bob);
    ctx.scale(this.face, 1);
    ctx.rotate(Math.sin(this.phase * 0.5) * 0.04);
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const amp = this.h * 0.11 * (1 - k) * (1 - k);
      const off = Math.sin(this.phase - k * 2.6) * amp;
      ctx.drawImage(img, i * sw, 0, sw + 0.5, img.naturalHeight, -this.w / 2 + i * dw, -this.h / 2 + off, dw + 0.7, this.h);
    }
    ctx.restore();
  }
  draw(ctx) {
    const bob = Math.sin(this.phase * 0.35) * 2;
    if (this.sprite) { this.drawSprite(ctx, bob); return; }
    ctx.save();
    ctx.translate(this.x, this.y + bob);
    ctx.scale(this.face, 1);
    // Tail
    const wag = Math.sin(this.phase) * 0.35;
    ctx.save();
    ctx.translate(-this.w / 2 + 2, 0);
    ctx.rotate(wag);
    ctx.fillStyle = this.tint;
    ctx.strokeStyle = 'rgba(10,30,35,0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.quadraticCurveTo(-this.w * 0.18, -this.h * 0.2, -this.w * 0.3, -this.h * 0.55);
    ctx.quadraticCurveTo(-this.w * 0.22, 0, -this.w * 0.3, this.h * 0.55);
    ctx.quadraticCurveTo(-this.w * 0.18, this.h * 0.2, 2, 0);
    ctx.fill(); ctx.stroke();
    ctx.restore();
    // Dorsal fin
    ctx.fillStyle = this.tint;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(this.w * 0.12, -this.h * 0.44);
    ctx.quadraticCurveTo(-this.w * 0.05, -this.h * (0.8 + Math.sin(this.phase * 0.5) * 0.04), -this.w * 0.22, -this.h * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    const { canvas, pad } = this.body;
    ctx.drawImage(canvas, -this.w / 2 - pad, -this.h / 2 - pad, this.w + pad * 2, this.h + pad * 2);
    ctx.restore();
  }
  hit(px, py) {
    const dx = (px - this.x) / (this.w * 0.6), dy = (py - this.y) / (this.h * 0.7);
    return dx * dx + dy * dy <= 1;
  }
}

export default {
  id: 'aquarium',
  tab: 'aquarium',
  title: 'nav.aquarium',
  async render(root) {
    const lang = getLang();
    const st = settings.get();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let calm = st.aquarium.motion === 'calm' || reduce;
    let filter = st.aquarium.filter;

    root.innerHTML = html`
      <div class="tank-wrap">
        <canvas id="tank" class="tank" aria-label="${t('aq.canvasLabel')}" role="img"></canvas>
        <div class="tank-top">
          <select id="aq-filter" aria-label="${t('aq.show')}">
            ${['all', 'kept', 'released', 'photos'].map((k) => html`<option value="${k}" ${filter === k ? 'selected' : ''}>${t('aq.filter.' + k)}</option>`)}
          </select>
          <button class="chip toggle" id="aq-calm" aria-pressed="${calm}">${t('aq.calm')}</button>
          <span class="pill" id="aq-count"></span>
        </div>
        <p class="tank-hint">${t('aq.hint')}</p>
        <div class="tank-tip" id="aq-tip" hidden>${icon('sparkle')}<span>${t('aq.cutTip')}</span><button class="icon-btn" data-act="close-tip" aria-label="${t('common.close')}">${icon('x')}</button></div>
        <div class="tank-empty card" id="aq-empty" hidden></div>
        <div class="tank-card card" id="aq-card" hidden></div>
      </div>`.s;
    root.querySelector('#aq-filter').value = filter;

    const canvas = root.querySelector('#tank');
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
    let fish = [], food = [], bubbles = [], weeds = [];
    let raf = 0, last = performance.now(), alive = true;
    let cardFish = null, tipDismissed = false;

    function size() {
      const r = canvas.getBoundingClientRect();
      W = r.width; H = r.height;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      weeds = Array.from({ length: Math.max(4, Math.round(W / 90)) }, (_, i) => ({
        x: (i + 0.3 + Math.random() * 0.4) * (W / Math.max(4, Math.round(W / 90))),
        h: H * (0.12 + Math.random() * 0.2), ph: Math.random() * 6, c: Math.random() < 0.5 ? '#2f6b4f' : '#3d7d5a',
      }));
    }

    async function populate() {
      const list = store.state.catches
        .filter((c) => c.outcome !== 'lost')
        .filter((c) => filter === 'all' || (filter === 'photos' ? c.photoId : c.outcome === filter))
        .slice(0, MAX_FISH);
      const made = [];
      let wholePhotos = 0;
      for (const c of list) {
        const cutUrl = c.photoId ? await store.photoURL(c.photoId, 'cutout') : null;
        const sprite = cutUrl ? await loadImg(cutUrl) : null;
        const url = c.photoId && !sprite ? await store.photoURL(c.photoId, 'thumb') : null;
        const img = url ? await loadImg(url) : null;
        if (!alive) return;
        if (img) wholePhotos++;
        made.push(new Fish(c, img, speciesColor(c), W, H, dpr, calm, sprite));
      }
      fish = made;
      const tip = root.querySelector('#aq-tip');
      tip.hidden = !wholePhotos || tipDismissed;
      const total = store.state.catches.filter((c) => c.outcome !== 'lost').length;
      root.querySelector('#aq-count').textContent = t('aq.count', { n: fish.length });
      const empty = root.querySelector('#aq-empty');
      empty.hidden = fish.length > 0;
      if (!fish.length) {
        empty.innerHTML = (total
          ? html`<p>${t('aq.emptyFilter')}</p>`
          : html`<h3>${t('aq.emptyTitle')}</h3><p>${t('aq.emptyBody')}</p><a class="btn primary" href="#/catch/new">${icon('camera')} ${t('log.catch')}</a>`).s;
      }
    }

    function drawScene(dt, time) {
      // Water
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#2c8a91'); g.addColorStop(0.55, '#145a66'); g.addColorStop(1, '#0b3440');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // Light rays
      ctx.save();
      ctx.globalAlpha = 0.07;
      ctx.fillStyle = '#e8fbff';
      for (let i = 0; i < 4; i++) {
        const x = ((i + 0.5) * W) / 4 + Math.sin(time / 4000 + i) * 30;
        ctx.beginPath(); ctx.moveTo(x - 30, 0); ctx.lineTo(x + 40, 0); ctx.lineTo(x + 120, H * 0.85); ctx.lineTo(x - 10, H * 0.85); ctx.fill();
      }
      ctx.restore();
      // Sand
      const sy = H * 0.86;
      const sg = ctx.createLinearGradient(0, sy, 0, H);
      sg.addColorStop(0, '#c8b48a'); sg.addColorStop(1, '#9c8763');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      for (let x = 0; x <= W; x += 40) ctx.quadraticCurveTo(x + 20, sy + Math.sin(x * 0.05) * 6 - 4, x + 40, sy + Math.sin((x + 40) * 0.05) * 4);
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
      // Pebbles
      ctx.fillStyle = 'rgba(80,70,55,0.35)';
      for (let i = 0; i < 12; i++) { ctx.beginPath(); ctx.ellipse(((i * 97) % W), sy + 12 + ((i * 37) % 20), 6 + (i % 3) * 3, 3 + (i % 2) * 2, 0, 0, 6.28); ctx.fill(); }
      // Weeds
      for (const w of weeds) {
        ctx.strokeStyle = w.c; ctx.lineWidth = 6; ctx.lineCap = 'round';
        const sway = Math.sin(time / (calm ? 2200 : 1400) + w.ph) * 14;
        ctx.beginPath(); ctx.moveTo(w.x, sy + 8);
        ctx.quadraticCurveTo(w.x + sway, sy - w.h / 2, w.x + sway * 1.4, sy - w.h);
        ctx.stroke();
      }
      // Bubbles
      if (Math.random() < dt * (calm ? 1.5 : 3)) bubbles.push({ x: W * 0.1 + Math.random() * 12, y: sy, r: 2 + Math.random() * 4, s: 30 + Math.random() * 30 });
      ctx.strokeStyle = 'rgba(230,250,255,0.6)'; ctx.lineWidth = 1.2;
      bubbles = bubbles.filter((b) => b.y > -10);
      for (const b of bubbles) {
        b.y -= b.s * dt; b.x += Math.sin(b.y / 18) * 0.3;
        ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.28); ctx.stroke();
      }
    }

    function frame(now) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      drawScene(dt, now);
      // Food sinks; nearest fish chase it.
      ctx.fillStyle = '#e8b25c';
      for (const p of food) {
        p.y = Math.min(H * 0.84, p.y + 18 * dt);
        ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, 6.28); ctx.fill();
      }
      for (const f of fish) {
        if (f.target && !food.includes(f.target)) f.target = null;
        if (f.target && Math.hypot(f.target.x - f.x, f.target.y - f.y) < f.w * 0.4) {
          food = food.filter((p) => p !== f.target);
          f.target = null;
        }
      }
      for (const f of fish) { f.update(dt, W, H, calm); f.draw(ctx); }
      raf = requestAnimationFrame(frame);
    }

    function showCard(f) {
      const c = f.rec;
      const card = root.querySelector('#aq-card');
      const size = [c.weightKg !== null ? fmtWeight(c.weightKg) : '', c.lengthCm !== null ? fmtLength(c.lengthCm) : ''].filter(Boolean).join(' · ');
      card.innerHTML = html`
        <div class="row between"><strong>${speciesLabel(c, lang)}</strong><button class="icon-btn" data-act="close-card" aria-label="${t('common.close')}">${icon('x')}</button></div>
        <small class="muted">${fmtDate(c.date)}${size ? ` · ${size}` : ''} · ${t('outcome.' + c.outcome)}</small>
        <div class="row wrap">
          <a class="btn small" href="#/catch/${c.id}">${t('aq.openCatch')}</a>
          ${c.photoId ? html`<button class="btn small ${f.sprite ? 'ghost' : 'primary'}" data-act="cut-card">${icon('sparkle')} ${f.sprite ? t('cut.redo') : t('cut.start')}</button>` : ''}
        </div>`.s;
      cardFish = f;
      card.hidden = false;
    }

    canvas.addEventListener('click', (e) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const hit = [...fish].reverse().find((f) => f.hit(x, y));
      if (hit) { showCard(hit); return; }
      if (y > H * 0.84) return;
      const pellets = Array.from({ length: 3 }, (_, i) => ({ x: x + (i - 1) * 8, y: y + Math.random() * 6 }));
      food.push(...pellets);
      if (food.length > 30) food = food.slice(-30);
      const near = [...fish].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y)).slice(0, 3);
      near.forEach((f, i) => { f.target = pellets[i % pellets.length]; });
    });
    root.addEventListener('click', async (e) => {
      if (e.target.closest('[data-act=close-card]')) root.querySelector('#aq-card').hidden = true;
      if (e.target.closest('[data-act=close-tip]')) { tipDismissed = true; root.querySelector('#aq-tip').hidden = true; }
      if (e.target.closest('[data-act=cut-card]') && cardFish) {
        root.querySelector('#aq-card').hidden = true;
        if (await openCutoutEditor(cardFish.rec.photoId)) populate();
      }
    });
    root.querySelector('#aq-filter').addEventListener('change', (e) => {
      filter = e.target.value;
      settings.update({ aquarium: { filter } });
      root.querySelector('#aq-card').hidden = true;
      populate();
    });
    root.querySelector('#aq-calm').addEventListener('click', (e) => {
      calm = !calm;
      e.currentTarget.setAttribute('aria-pressed', String(calm));
      settings.update({ aquarium: { motion: calm ? 'calm' : 'normal' } });
      for (const f of fish) f.speed = (calm ? 10 : 22) + Math.random() * (calm ? 10 : 28);
    });

    const ro = new ResizeObserver(() => { size(); for (const f of fish) { f.x = Math.min(f.x, W); f.y = Math.min(f.y, H); } });
    size();
    ro.observe(canvas);
    await populate();
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
  },
};
