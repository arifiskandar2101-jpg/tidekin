// Journal: browse and filter catches and trips.
import { t, getLang } from '../i18n.js';
import { html, raw, icon, fmtDate, fmtWeight, fmtLength, emptyState } from '../ui.js';
import * as store from '../store.js';
import { speciesLabel, speciesId, speciesColor } from '../species.js';
import { navigate } from '../app.js';

export function catchCard(c) {
  const lang = getLang();
  const place = store.placeName(c);
  const size = [c.weightKg !== null ? fmtWeight(c.weightKg) : '', c.lengthCm !== null ? fmtLength(c.lengthCm) : ''].filter(Boolean).join(' · ');
  return html`
    <a class="item" href="#/catch/${c.id}">
      ${c.photoId
        ? html`<img class="thumb" data-photo="${c.photoId}" alt="" loading="lazy">`
        : html`<span class="thumb thumb-ph" style="--tint:${speciesColor(c)}">${icon('fish')}</span>`}
      <span class="item-main">
        <strong>${speciesLabel(c, lang) || t('catch.unknown')}</strong>
        <small>${fmtDate(c.date)}${place ? ` · ${place}` : ''}</small>
        ${size ? html`<small class="size">${size}</small>` : ''}
      </span>
      <span class="badge badge-${c.outcome}">${t('outcome.' + c.outcome)}</span>
    </a>`;
}

export function tripCard(tr) {
  const cs = store.catchesForTrip(tr.id);
  const landed = cs.filter((c) => c.outcome !== 'lost').length;
  const place = store.placeName(tr);
  return html`
    <a class="item" href="#/trip/${tr.id}">
      <span class="thumb thumb-ph trip">${icon('boat')}</span>
      <span class="item-main">
        <strong>${tr.title || t('trip.untitled')}</strong>
        <small>${fmtDate(tr.date)}${place ? ` · ${place}` : ''}</small>
      </span>
      ${cs.length ? html`<span class="count">${t('trip.catchCount', { n: landed })}</span>` : html`<span class="badge badge-blank">${t('trip.blank')}</span>`}
    </a>`;
}

export async function hydratePhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const url = await store.photoURL(img.dataset.photo, 'thumb');
    if (url) img.src = url; else img.replaceWith(Object.assign(document.createElement('span'), { className: 'thumb thumb-ph' }));
  }
}

const ui = { tab: 'catches', q: '', outcome: '', species: '', sort: 'new' };

function monthLabel(d) { return fmtDate(d.slice(0, 7) + '-01', { month: 'long', year: 'numeric' }); }

function grouped(list, cardFn) {
  let cur = null;
  const out = [];
  for (const r of list) {
    const m = r.date.slice(0, 7);
    if (m !== cur) { cur = m; out.push(html`<h3 class="group">${monthLabel(r.date)}</h3>`); }
    out.push(cardFn(r));
  }
  return out;
}

export default {
  id: 'journal',
  tab: 'journal',
  title: 'nav.journal',
  async render(root, _p, query) {
    if (query.get('tab')) ui.tab = query.get('tab') === 'trips' ? 'trips' : 'catches';
    const lang = getLang();

    function filteredCatches() {
      const q = ui.q.trim().toLowerCase();
      let list = store.state.catches.filter((c) => {
        if (ui.outcome && c.outcome !== ui.outcome) return false;
        if (ui.species && speciesId(c) !== ui.species) return false;
        if (!q) return true;
        return [speciesLabel(c, lang), c.species, c.bait, c.notes, store.placeName(c), c.method && t('method.' + c.method)]
          .some((s) => s && s.toLowerCase().includes(q));
      });
      const by = { new: null, old: (a, b) => (a.date < b.date ? -1 : 1), heavy: (a, b) => (b.weightKg ?? -1) - (a.weightKg ?? -1), long: (a, b) => (b.lengthCm ?? -1) - (a.lengthCm ?? -1) }[ui.sort];
      if (by) list = [...list].sort(by);
      return list;
    }
    function filteredTrips() {
      const q = ui.q.trim().toLowerCase();
      return store.state.trips.filter((tr) => !q || [tr.title, tr.notes, store.placeName(tr)].some((s) => s && s.toLowerCase().includes(q)));
    }

    const speciesOptions = [...new Map(store.state.catches.map((c) => [speciesId(c), speciesLabel(c, lang)])).entries()]
      .filter(([k]) => k).sort((a, b) => a[1].localeCompare(b[1]));

    function renderList() {
      const box = root.querySelector('#journal-list');
      if (ui.tab === 'catches') {
        const list = filteredCatches();
        const total = store.state.catches.length;
        box.innerHTML = (!total
          ? emptyState('fish', t('journal.noCatches'), t('journal.noCatchesBody'), html`<a class="btn primary" href="#/catch/new">${icon('plus')} ${t('log.catch')}</a>`)
          : !list.length ? emptyState('search', t('journal.noMatches'), '')
          : html`<p class="muted small">${t('journal.showing', { n: list.length, total })}</p><div class="list">${ui.sort === 'new' || ui.sort === 'old' ? grouped(list, catchCard) : list.map(catchCard)}</div>`).s;
        hydratePhotos(box);
      } else {
        const list = filteredTrips();
        box.innerHTML = (!store.state.trips.length
          ? emptyState('boat', t('journal.noTrips'), t('journal.noTripsBody'), html`<a class="btn primary" href="#/trip/new">${icon('plus')} ${t('log.trip')}</a>`)
          : !list.length ? emptyState('search', t('journal.noMatches'), '')
          : html`<div class="list">${grouped(list, tripCard)}</div>`).s;
      }
    }

    root.innerHTML = html`
      <div class="tabs" role="tablist">
        <button role="tab" data-tab="catches" aria-selected="${ui.tab === 'catches'}">${icon('fish')} ${t('journal.catches')} <span class="count">${store.state.catches.length}</span></button>
        <button role="tab" data-tab="trips" aria-selected="${ui.tab === 'trips'}">${icon('boat')} ${t('journal.trips')} <span class="count">${store.state.trips.length}</span></button>
      </div>
      <div class="filters">
        <label class="search">${icon('search')}<input type="search" id="q" value="${ui.q}" placeholder="${t('journal.search')}" aria-label="${t('journal.search')}"></label>
        <div class="row wrap catch-only" ${ui.tab === 'trips' ? raw('hidden') : ''}>
          <select id="f-outcome" aria-label="${t('catch.outcome')}">
            <option value="">${t('journal.allOutcomes')}</option>
            ${['kept', 'released', 'lost'].map((o) => html`<option value="${o}" ${ui.outcome === o ? raw('selected') : ''}>${t('outcome.' + o)}</option>`)}
          </select>
          <select id="f-species" aria-label="${t('catch.species')}">
            <option value="">${t('journal.allSpecies')}</option>
            ${speciesOptions.map(([k, label]) => html`<option value="${k}" ${ui.species === k ? raw('selected') : ''}>${label}</option>`)}
          </select>
          <select id="f-sort" aria-label="${t('journal.sort')}">
            ${['new', 'old', 'heavy', 'long'].map((s) => html`<option value="${s}" ${ui.sort === s ? raw('selected') : ''}>${t('journal.sort.' + s)}</option>`)}
          </select>
        </div>
      </div>
      <div id="journal-list"></div>`.s;

    root.querySelector('.tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      ui.tab = b.dataset.tab;
      navigate('/journal?tab=' + ui.tab, { replace: true });
    });
    root.querySelector('#q').addEventListener('input', (e) => { ui.q = e.target.value; renderList(); });
    root.querySelector('#f-outcome').addEventListener('change', (e) => { ui.outcome = e.target.value; renderList(); });
    root.querySelector('#f-species').addEventListener('change', (e) => { ui.species = e.target.value; renderList(); });
    root.querySelector('#f-sort').addEventListener('change', (e) => { ui.sort = e.target.value; renderList(); });
    renderList();
  },
};
