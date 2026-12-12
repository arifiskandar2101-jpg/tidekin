// Saved fishing spots: list, add (GPS / coordinates), rename, delete.
import { t } from '../i18n.js';
import { html, icon, toast, confirmDialog, promptText, openSheet, fmtCoords, emptyState } from '../ui.js';
import * as store from '../store.js';
import { getPosition, parseCoordinate } from '../geo.js';

function coordsSheet() {
  return new Promise((resolve) => {
    let result = null;
    const sheet = openSheet(html`
      <form class="sheet-body">
        <div class="sheet-grip"></div>
        <h2>${t('spots.addCoords')}</h2>
        <label class="field"><span>${t('spots.name')} *</span><input name="name" required maxlength="80"></label>
        <div class="grid2">
          <label class="field"><span>${t('loc.lat')} *</span><input name="lat" inputmode="decimal" required placeholder="3.1390"></label>
          <label class="field"><span>${t('loc.lng')} *</span><input name="lng" inputmode="decimal" required placeholder="101.6869"></label>
        </div>
        <p class="err" hidden>${t('loc.badCoords')}</p>
        <div class="row end"><button type="button" class="btn ghost" data-close>${t('common.cancel')}</button><button class="btn primary">${t('common.save')}</button></div>
      </form>`, { onClose: () => resolve(result) });
    const form = sheet.el.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const f = form.elements;
      const lat = parseCoordinate(f.lat.value, 90), lng = parseCoordinate(f.lng.value, 180);
      const bad = lat === null || lng === null || Number.isNaN(lat) || Number.isNaN(lng);
      form.querySelector('.err').hidden = !bad;
      if (bad || !f.name.value.trim()) return;
      result = { name: f.name.value.trim(), lat, lng };
      sheet.close();
    });
  });
}

export default {
  id: 'spots',
  tab: 'map',
  back: true,
  title: 'spots.title',
  async render(root) {
    function render() {
      const spots = store.state.spots;
      root.innerHTML = html`
        <div class="row wrap">
          <button class="btn" data-act="gps">${icon('gps')} ${t('spots.addHere')}</button>
          <button class="btn ghost" data-act="coords">${icon('edit')} ${t('spots.addCoords')}</button>
          <a class="btn ghost" href="#/map">${icon('map')} ${t('spots.addOnMap')}</a>
        </div>
        ${spots.length ? html`<div class="list">${spots.map((s) => {
          const nc = store.state.catches.filter((c) => c.spotId === s.id).length;
          const nt = store.state.trips.filter((tr) => tr.spotId === s.id).length;
          return html`<div class="item">
            <span class="thumb thumb-ph">${icon('pin')}</span>
            <span class="item-main"><strong>${s.name}</strong><small>${s.lat !== null ? fmtCoords(s.lat, s.lng) : ''}</small><small>${t('spots.catchCount', { n: nc })} · ${t('spots.tripCount', { n: nt })}</small></span>
            <span class="item-actions">
              <a class="icon-btn" href="#/catch/new?spot=${s.id}" aria-label="${t('map.logHere')}" title="${t('map.logHere')}">${icon('plus')}</a>
              <button class="icon-btn" data-rename="${s.id}" aria-label="${t('spots.rename')}" title="${t('spots.rename')}">${icon('edit')}</button>
              <button class="icon-btn" data-delete="${s.id}" aria-label="${t('common.delete')}" title="${t('common.delete')}">${icon('trash')}</button>
            </span>
          </div>`;
        })}</div>` : emptyState('pin', t('spots.none'), t('spots.noneBody'))}`.s;
    }
    render();

    root.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const ren = e.target.closest('[data-rename]')?.dataset.rename;
      const delId = e.target.closest('[data-delete]')?.dataset.delete;
      if (act === 'gps') {
        const btn = e.target.closest('button');
        btn.disabled = true;
        try {
          const p = await getPosition();
          const name = await promptText(t('spots.addHere'), { label: t('spots.name') });
          if (name) { await store.saveSpot({ name, lat: p.lat, lng: p.lng }); toast(t('spots.saved')); render(); }
        } catch (err) {
          toast(t('err.' + err.message), { ms: 6000 });
        } finally { btn.disabled = false; }
      } else if (act === 'coords') {
        const r = await coordsSheet();
        if (r) { await store.saveSpot(r); toast(t('spots.saved')); render(); }
      } else if (ren) {
        const s = store.findSpot(ren);
        const name = await promptText(t('spots.rename'), { label: t('spots.name'), value: s.name });
        if (name) { await store.saveSpot({ id: s.id, name }); render(); }
      } else if (delId) {
        if (!(await confirmDialog(t('spots.confirmDelete'), { okText: t('common.delete'), danger: true }))) return;
        await store.deleteSpot(delId);
        toast(t('spots.deleted'));
        render();
      }
    });
  },
};
