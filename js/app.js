// TIDEKIN bootstrap and hash router.
import * as settings from './settings.js';
import * as store from './store.js';
import { setLang, t, translateDOM } from './i18n.js';
import { html, toast, openSheet, icon } from './ui.js';
import { registerSW } from './pwa.js';
import { draftPhotoId } from './views/catch-form.js';

import home from './views/home.js';
import journal from './views/journal.js';
import catchForm from './views/catch-form.js';
import catchDetail from './views/catch-detail.js';
import tripForm from './views/trip-form.js';
import tripDetail from './views/trip-detail.js';
import mapView from './views/map.js';
import aquarium from './views/aquarium.js';
import progressView from './views/progress.js';
import settingsView from './views/settings.js';
import spots from './views/spots.js';

const ROUTES = [
  [/^\/?$/, home],
  [/^\/journal$/, journal],
  [/^\/catch\/new$/, catchForm],
  [/^\/catch\/([^/]+)\/edit$/, catchForm],
  [/^\/catch\/([^/]+)$/, catchDetail],
  [/^\/trip\/new$/, tripForm],
  [/^\/trip\/([^/]+)\/edit$/, tripForm],
  [/^\/trip\/([^/]+)$/, tripDetail],
  [/^\/map$/, mapView],
  [/^\/aquarium$/, aquarium],
  [/^\/progress$/, progressView],
  [/^\/settings$/, settingsView],
  [/^\/spots$/, spots],
];

const viewEl = document.getElementById('view');
let cleanup = null;
let leaveGuard = null;
let currentHash = null;
let ignoreHash = false;
let routeToken = 0;

/** Views with unsaved edits register a guard: async () => true to allow leaving. */
export function setLeaveGuard(fn) { leaveGuard = fn; }

export function navigate(path, { replace = false } = {}) {
  const hash = '#' + path;
  if (replace) { history.replaceState(null, '', hash); route(); } else location.hash = hash;
}

export function applyTheme() {
  const theme = settings.get().theme;
  document.documentElement.dataset.theme = theme === 'auto' ? '' : theme;
}

function parseHash() {
  const h = decodeURIComponent((location.hash || '#/').slice(1));
  const [path, qs] = h.split('?');
  return { path: path || '/', query: new URLSearchParams(qs || '') };
}

async function route() {
  if (ignoreHash) { ignoreHash = false; return; }
  if (leaveGuard && currentHash !== null && location.hash !== currentHash) {
    const ok = await leaveGuard();
    if (!ok) {
      ignoreHash = true;
      location.hash = currentHash;
      return;
    }
  }
  leaveGuard = null;
  currentHash = location.hash;
  const { path, query } = parseHash();
  let view = null, params = [];
  for (const [re, v] of ROUTES) {
    const m = re.exec(path);
    if (m) { view = v; params = m.slice(1); break; }
  }
  if (!view) { navigate('/', { replace: true }); return; }
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }

  document.body.dataset.view = view.id;
  document.querySelectorAll('.tabbar [data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === view.tab));
  const titleEl = document.getElementById('page-title');
  const brand = document.getElementById('brand');
  const back = document.getElementById('back-btn');
  const title = view.title ? t(view.title) : '';
  titleEl.textContent = title;
  titleEl.hidden = !title;
  brand.hidden = Boolean(title);
  back.hidden = !view.back;
  document.title = title ? `${title} · TIDEKIN` : 'TIDEKIN';

  // Each visit renders into a fresh container, so a slow (async) view that
  // finishes after the user has moved on only writes into a detached node.
  const page = document.createElement('div');
  page.className = 'page';
  viewEl.replaceChildren(page);
  window.scrollTo(0, 0);
  const token = ++routeToken;
  try {
    const c = (await view.render(page, params, query)) || null;
    if (token === routeToken) cleanup = c;
    else if (c) c();
  } catch (err) {
    console.error(err);
    page.innerHTML = html`<div class="empty"><h3>${t('error.view')}</h3><p>${String(err.message || err)}</p><a class="btn" href="#/">${t('nav.home')}</a></div>`.s;
  }
}

/** Re-render the current view (after language/unit changes). */
export function rerender() {
  translateDOM();
  currentHash = null;
  route();
}

function openLogSheet() {
  const sheet = openSheet(html`
    <div class="sheet-body">
      <div class="sheet-grip"></div>
      <h2>${t('log.title')}</h2>
      <a class="log-choice" href="#/catch/new" data-close>
        <span class="log-ico">${icon('fish')}</span>
        <span><strong>${t('log.catch')}</strong><small>${t('log.catchHint')}</small></span>
      </a>
      <a class="log-choice" href="#/trip/new" data-close>
        <span class="log-ico">${icon('boat')}</span>
        <span><strong>${t('log.trip')}</strong><small>${t('log.tripHint')}</small></span>
      </a>
      <button class="btn ghost block" data-close>${t('common.cancel')}</button>
    </div>`);
  return sheet;
}

function setOnline() {
  document.getElementById('offline-pill').hidden = navigator.onLine;
  document.body.classList.toggle('is-offline', !navigator.onLine);
}

async function boot() {
  settings.load();
  setLang(settings.get().lang);
  applyTheme();
  translateDOM();
  setOnline();
  window.addEventListener('online', () => { setOnline(); toast(t('status.backOnline')); });
  window.addEventListener('offline', () => { setOnline(); toast(t('status.wentOffline')); });
  document.getElementById('log-btn').addEventListener('click', openLogSheet);
  document.getElementById('back-btn').addEventListener('click', () => {
    if (history.length > 1) history.back(); else navigate('/');
  });

  try {
    await store.load();
  } catch (err) {
    console.error(err);
    viewEl.innerHTML = html`<div class="empty">${icon('info', 'empty-icon')}<h3>${t('error.storageTitle')}</h3><p>${t('error.storageBody')}</p><button class="btn primary" onclick="location.reload()">${t('common.retry')}</button></div>`.s;
    return;
  }

  // Ask the browser to keep our data (best effort; silently ignored if unsupported).
  if (navigator.storage && navigator.storage.persist && (store.state.catches.length || store.state.trips.length)) {
    navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist().catch(() => {}); }).catch(() => {});
  }

  // Photos picked for a catch that was never saved (app closed, cancelled) are removed.
  store.cleanOrphanPhotos([draftPhotoId()]).catch(() => {});

  window.addEventListener('hashchange', route);
  route();

  registerSW((apply) => {
    toast(t('status.updateReady'), { action: t('status.reload'), onAction: apply, ms: 0 });
  });
}

boot();
