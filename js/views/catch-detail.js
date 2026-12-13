import { t, getLang } from '../i18n.js';
import { html, icon, toast, confirmDialog, fmtDateTime, fmtDate, fmtWeight, fmtLength, fmtTemp, fmtCoords, parseLocal } from '../ui.js';
import * as store from '../store.js';
import { speciesLabel, speciesByKey } from '../species.js';
import { moonPhase } from '../moon.js';
import { createMap, leafletReady, fishIcon } from '../mapkit.js';
import { navigate } from '../app.js';
import { fishPanel } from '../components/fish-panel.js';

export function conditionRows(c, date) {
  const rows = [];
  if (c.weather) rows.push([t('cond.weather'), t('weather.' + c.weather)]);
  if (c.airTempC !== null) rows.push([t('cond.airTemp'), fmtTemp(c.airTempC)]);
  if (c.wind) rows.push([t('cond.wind'), t('wind.' + c.wind)]);
  if (c.tide) rows.push([t('cond.tide'), t('tide.' + c.tide)]);
  if (c.waterType) rows.push([t('cond.waterType'), t('waterType.' + c.waterType)]);
  if (c.waterClarity) rows.push([t('cond.waterClarity'), t('waterClarity.' + c.waterClarity)]);
  if (c.waterTempC !== null) rows.push([t('cond.waterTemp'), fmtTemp(c.waterTempC)]);
  const d = parseLocal(date);
  if (d) { const m = moonPhase(d); rows.push([t('cond.moon'), `${m.emoji} ${t('moon.' + m.key)}`]); }
  return rows;
}

export const dl = (rows) => html`<dl class="facts">${rows.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`;

export default {
  id: 'catch-detail',
  tab: 'journal',
  back: true,
  title: 'catch.detailTitle',
  async render(root, [id]) {
    const c = store.findCatch(id);
    if (!c) { root.innerHTML = html`<div class="empty"><h3>${t('catch.notFound')}</h3><a class="btn" href="#/journal">${t('nav.journal')}</a></div>`.s; return; }
    const lang = getLang();
    const sp = c.speciesKey && speciesByKey(c.speciesKey);
    const trip = c.tripId && store.findTrip(c.tripId);
    const coords = store.coordsOf(c);
    const place = store.placeName(c);
    const photo = c.photoId ? await store.photoURL(c.photoId, 'full') : null;

    const facts = [];
    if (c.weightKg !== null) facts.push([t('catch.weight'), fmtWeight(c.weightKg)]);
    if (c.lengthCm !== null) facts.push([t('catch.length'), fmtLength(c.lengthCm)]);
    if (c.bait) facts.push([t('catch.bait'), c.bait]);
    if (c.method) facts.push([t('catch.method'), t('method.' + c.method)]);

    root.innerHTML = html`
      <article class="detail">
        <div class="hero ${photo ? '' : 'no-photo'}">
          ${photo ? html`<img src="${photo}" alt="${speciesLabel(c, lang)}">` : html`<div class="hero-fish">${icon('fish')}</div>`}
          <span class="badge badge-${c.outcome}">${t('outcome.' + c.outcome)}</span>
        </div>
        <header class="detail-head">
          <h2>${speciesLabel(c, lang)}</h2>
          ${sp ? html`<p class="sci">${sp.sci}</p>` : ''}
          <p class="muted">${fmtDateTime(c.date)}${place ? html` · ${place}` : ''}</p>
          <p class="muted small">${c.idSource === 'service' ? t('id.sourceService') : t('id.sourceManual')}</p>
        </header>
        ${photo ? html`<section class="card" id="fish-panel"></section>` : ''}
        ${facts.length ? html`<section class="card">${dl(facts)}</section>` : ''}
        ${trip ? html`<a class="card link-card" href="#/trip/${trip.id}">${icon('boat')}<span><small>${t('catch.trip')}</small><strong>${trip.title || t('trip.untitled')}</strong> · ${fmtDate(trip.date)}</span>${icon('chevron')}</a>` : ''}
        <section class="card">
          <h3>${icon('pin')} ${t('catch.location')}</h3>
          ${coords ? html`<p class="muted small">${fmtCoords(coords.lat, coords.lng)}${c.location && c.location.source ? ` · ${t('loc.src.' + c.location.source)}` : ''}</p><div class="mini-map" id="mini-map"></div><a class="btn small ghost" href="#/map?focus=${c.id}">${icon('map')} ${t('catch.openMap')}</a>` : html`<p class="muted">${place || t('loc.none')}</p>`}
        </section>
        <section class="card">
          <h3>${icon('cloud')} ${t('cond.title')}</h3>
          ${dl(conditionRows(c.conditions, c.date))}
        </section>
        ${c.notes ? html`<section class="card"><h3>${t('catch.notes')}</h3><p class="notes">${c.notes}</p></section>` : ''}
        <div class="form-actions">
          <button class="btn ghost danger-text" data-act="delete">${icon('trash')} ${t('common.delete')}</button>
          <a class="btn primary" href="#/catch/${c.id}/edit">${icon('edit')} ${t('common.edit')}</a>
        </div>
      </article>`.s;

    if (photo) fishPanel(root.querySelector('#fish-panel'), c.photoId);
    let map = null;
    if (coords && leafletReady()) {
      const el = root.querySelector('#mini-map');
      map = createMap(el, { ...coords, zoom: 13 });
      map.dragging.disable(); map.scrollWheelZoom.disable(); map.touchZoom.disable(); map.doubleClickZoom.disable();
      window.L.marker([coords.lat, coords.lng], { icon: fishIcon(c.outcome) }).addTo(map);
    }

    root.querySelector('[data-act=delete]').addEventListener('click', async () => {
      if (!(await confirmDialog(t('catch.confirmDelete'), { okText: t('common.delete'), danger: true }))) return;
      await store.deleteCatch(c.id);
      toast(t('catch.deleted'));
      navigate('/journal', { replace: true });
    });
    return () => { if (map) map.remove(); };
  },
};
