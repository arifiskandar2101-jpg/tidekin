import { t } from '../i18n.js';
import { html, icon, toast, confirmDialog, fmtDate, fmtCoords } from '../ui.js';
import * as store from '../store.js';
import { navigate } from '../app.js';
import { conditionRows, dl } from './catch-detail.js';
import { catchCard, hydratePhotos } from './journal.js';

export default {
  id: 'trip-detail',
  tab: 'journal',
  back: true,
  title: 'trip.detailTitle',
  async render(root, [id]) {
    const tr = store.findTrip(id);
    if (!tr) { root.innerHTML = html`<div class="empty"><h3>${t('trip.notFound')}</h3><a class="btn" href="#/journal?tab=trips">${t('nav.journal')}</a></div>`.s; return; }
    const catches = store.catchesForTrip(tr.id);
    const coords = store.coordsOf(tr);
    const place = store.placeName(tr);
    const time = [tr.startTime, tr.endTime].filter(Boolean).join(' – ');
    const facts = [];
    if (time) facts.push([t('trip.time'), time]);
    if (tr.method) facts.push([t('catch.method'), t('method.' + tr.method)]);
    if (place || coords) facts.push([t('catch.location'), html`${place}${coords ? html` <small class="muted">${fmtCoords(coords.lat, coords.lng)}</small>` : ''}`]);
    const landed = catches.filter((c) => c.outcome !== 'lost').length;

    root.innerHTML = html`
      <article class="detail">
        <header class="detail-head trip-head">
          <span class="trip-ico">${icon('boat')}</span>
          <div><h2>${tr.title || t('trip.untitled')}</h2><p class="muted">${fmtDate(tr.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p></div>
        </header>
        <section class="card stat-row">
          <div><strong>${landed}</strong><small>${t('stats.catches')}</small></div>
          <div><strong>${catches.filter((c) => c.outcome === 'released').length}</strong><small>${t('outcome.released')}</small></div>
          <div><strong>${catches.filter((c) => c.outcome === 'lost').length}</strong><small>${t('outcome.lost')}</small></div>
        </section>
        ${facts.length ? html`<section class="card">${dl(facts)}</section>` : ''}
        <section class="card">
          <div class="row between"><h3>${icon('fish')} ${t('trip.catches')}</h3><a class="btn small" href="#/catch/new?trip=${tr.id}">${icon('plus')} ${t('trip.addCatch')}</a></div>
          ${catches.length ? html`<div class="list">${catches.map(catchCard)}</div>` : html`<p class="muted">${t('trip.noCatches')}</p>`}
        </section>
        <section class="card"><h3>${icon('cloud')} ${t('cond.title')}</h3>${dl(conditionRows(tr.conditions, `${tr.date}T${tr.startTime || '12:00'}`))}</section>
        ${tr.notes ? html`<section class="card"><h3>${t('catch.notes')}</h3><p class="notes">${tr.notes}</p></section>` : ''}
        <div class="form-actions">
          <button class="btn ghost danger-text" data-act="delete">${icon('trash')} ${t('common.delete')}</button>
          <a class="btn primary" href="#/trip/${tr.id}/edit">${icon('edit')} ${t('common.edit')}</a>
        </div>
      </article>`.s;
    hydratePhotos(root);

    root.querySelector('[data-act=delete]').addEventListener('click', async () => {
      const msg = catches.length ? t('trip.confirmDeleteWithCatches', { n: catches.length }) : t('trip.confirmDelete');
      if (!(await confirmDialog(msg, { okText: t('common.delete'), danger: true }))) return;
      await store.deleteTrip(tr.id);
      toast(t('trip.deleted'));
      navigate('/journal?tab=trips', { replace: true });
    });
  },
};
