import { t, setLang, LANG_NAMES } from '../i18n.js';
import { html, raw, icon, toast, confirmDialog } from '../ui.js';
import * as settings from '../settings.js';
import * as store from '../store.js';
import { installState, promptInstall, onInstallChange, swActive } from '../pwa.js';
import { identifyConfigured, identifyServiceName } from '../identify.js';
import { weatherEnabled } from '../weather.js';
import { rerender, applyTheme } from '../app.js';
import { APP_VERSION } from '../version.js';
import { cutoutToolCached, CUTOUT_DOWNLOAD_MB } from '../cutout.js';

const TILE_CACHE = 'tidekin-tiles';

function radios(name, options, value, labelFn) {
  return html`<div class="segmented">${options.map((o) => html`<label><input type="radio" name="${name}" value="${o}" ${o === value ? raw('checked') : ''}><span>${labelFn(o)}</span></label>`)}</div>`;
}

function fmtBytes(b) {
  if (!Number.isFinite(b)) return '?';
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  if (b < 1024 ** 3) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${(b / 1024 ** 3).toFixed(1)} GB`;
}

export default {
  id: 'settings',
  tab: null,
  back: true,
  title: 'nav.settings',
  async render(root) {
    async function render() {
      const s = settings.get();
      const inst = installState();
      const sw = await swActive();
      let tiles = null;
      try { if ('caches' in window) tiles = (await (await caches.open(TILE_CACHE)).keys()).length; } catch { tiles = null; }
      const cutCached = await cutoutToolCached();
      let est = null, persisted = null;
      try { if (navigator.storage?.estimate) est = await navigator.storage.estimate(); } catch { /* ignore */ }
      try { if (navigator.storage?.persisted) persisted = await navigator.storage.persisted(); } catch { /* ignore */ }

      root.innerHTML = html`
        <section class="card fields">
          <h3>${t('settings.language')}</h3>
          ${radios('lang', ['en', 'ms', 'zh'], s.lang, (l) => LANG_NAMES[l])}
        </section>

        <section class="card fields">
          <h3>${t('settings.appearance')}</h3>
          ${radios('theme', ['auto', 'light', 'dark'], s.theme, (o) => t('settings.theme.' + o))}
        </section>

        <section class="card fields">
          <h3>${t('settings.units')}</h3>
          <div class="field"><span>${t('catch.weight')}</span>${radios('weight', ['kg', 'lb'], s.units.weight, (o) => t('unit.' + o))}</div>
          <div class="field"><span>${t('catch.length')}</span>${radios('length', ['cm', 'in'], s.units.length, (o) => t('unit.' + o))}</div>
          <div class="field"><span>${t('settings.temperature')}</span>${radios('temp', ['c', 'f'], s.units.temp, (o) => (o === 'c' ? '°C' : '°F'))}</div>
        </section>

        <section class="card">
          <h3>${icon('install')} ${t('install.title')}</h3>
          ${inst === 'installed' ? html`<p>${icon('check')} ${t('install.installed')}</p>`
            : inst === 'available' ? html`<p class="muted">${t('install.body')}</p><button class="btn primary" data-act="install">${t('install.button')}</button>`
            : inst === 'ios' ? html`<p class="muted">${t('install.ios')}</p>`
            : html`<p class="muted">${t('install.unavailable')}</p>`}
        </section>

        <section class="card">
          <h3>${icon('offline')} ${t('settings.offline')}</h3>
          <p class="${sw ? '' : 'muted'}">${sw ? t('settings.offlineReady') : t('settings.offlineNot')}</p>
          ${tiles !== null ? html`<p class="muted small">${t('settings.tiles', { n: tiles })}</p>${tiles ? html`<button class="btn small ghost" data-act="clear-tiles">${t('settings.clearTiles')}</button>` : ''}` : ''}
        </section>

        <section class="card">
          <h3>${t('settings.storage')}</h3>
          <p class="muted small">${t('settings.localOnly')}</p>
          ${est ? html`<p class="small">${t('settings.used', { used: fmtBytes(est.usage), quota: fmtBytes(est.quota) })}</p>` : ''}
          ${persisted === true ? html`<p class="small">${icon('check')} ${t('settings.persisted')}</p>`
            : persisted === false ? html`<p class="small muted">${t('settings.notPersisted')}</p><button class="btn small ghost" data-act="persist">${t('settings.persist')}</button>` : ''}
          <div class="row wrap">
            <button class="btn" data-act="export">${icon('download')} ${t('settings.export')}</button>
            <label class="btn ghost">${icon('upload')} ${t('settings.import')}<input type="file" accept="application/json,.json" data-act="import" hidden></label>
          </div>
          <p class="muted small">${t('settings.backupHint')}</p>
        </section>

        <section class="card">
          <h3>${icon('sparkle')} ${t('settings.integrations')}</h3>
          <dl class="facts">
            <div><dt>${t('settings.photoId')}</dt><dd>${identifyConfigured() ? t('settings.photoIdOn', { name: identifyServiceName() }) : t('settings.photoIdOff')}</dd></div>
            <div><dt>${t('settings.cutout')}</dt><dd>${cutCached ? t('settings.cutoutReady') : t('settings.cutoutLater', { mb: CUTOUT_DOWNLOAD_MB })}</dd></div>
            <div><dt>${t('settings.weather')}</dt><dd>${weatherEnabled() ? t('settings.weatherOn') : t('settings.off')}</dd></div>
            <div><dt>${t('settings.mapTiles')}</dt><dd>${t('settings.mapTilesInfo')}</dd></div>
            <div><dt>${t('settings.sync')}</dt><dd>${t('settings.syncNone')}</dd></div>
          </dl>
        </section>

        <section class="card">
          <h3>${t('spots.title')}</h3>
          <a class="btn ghost" href="#/spots">${icon('pin')} ${t('settings.manageSpots', { n: store.state.spots.length })}</a>
        </section>

        <section class="card danger-zone">
          <h3>${t('settings.danger')}</h3>
          <button class="btn danger" data-act="wipe">${icon('trash')} ${t('settings.wipe')}</button>
        </section>

        <p class="muted small center">TIDEKIN ${APP_VERSION}</p>`.s;
    }
    await render();

    root.addEventListener('change', async (e) => {
      const { name, value } = e.target;
      if (name === 'lang') { settings.update({ lang: value }); setLang(value); rerender(); }
      else if (name === 'theme') { settings.update({ theme: value }); applyTheme(); }
      else if (name === 'weight' || name === 'length' || name === 'temp') { settings.update({ units: { [name]: value } }); }
      else if (e.target.dataset.act === 'import') {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          const n = await store.importBackup(data);
          toast(t('settings.imported', { c: n.catches, t: n.trips, s: n.spots }), { ms: 6000 });
          render();
        } catch (err) {
          console.error(err);
          toast(t('settings.importFailed'), { ms: 6000 });
        }
      }
    });

    root.addEventListener('click', async (e) => {
      const act = e.target.closest('button[data-act]')?.dataset.act;
      if (!act) return;
      if (act === 'install') { await promptInstall(); render(); }
      if (act === 'persist') {
        const ok = await navigator.storage.persist().catch(() => false);
        toast(ok ? t('settings.persisted') : t('settings.persistDenied'), { ms: 5000 });
        render();
      }
      if (act === 'clear-tiles') { await caches.delete(TILE_CACHE); toast(t('settings.tilesCleared')); render(); }
      if (act === 'export') {
        const btn = e.target.closest('button');
        btn.disabled = true;
        try {
          const data = await store.exportBackup(settings.get());
          const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `tidekin-backup-${new Date().toISOString().slice(0, 10)}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          toast(t('settings.exported'));
        } catch (err) {
          console.error(err);
          toast(t('err.saveFailed'));
        } finally { btn.disabled = false; }
      }
      if (act === 'wipe') {
        if (!(await confirmDialog(t('settings.wipeConfirm1'), { okText: t('common.continue'), danger: true }))) return;
        if (!(await confirmDialog(t('settings.wipeConfirm2'), { okText: t('settings.wipe'), danger: true }))) return;
        await store.wipeAll();
        try { localStorage.removeItem('tidekin.draft.catch'); } catch { /* ignore */ }
        toast(t('settings.wiped'));
        render();
      }
    });
    return onInstallChange(render);
  },
};
