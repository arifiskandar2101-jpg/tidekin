// Location input used by catch and trip forms:
// saved spot, GPS, pick on map, or typed coordinates + place name.
import { t } from '../i18n.js';
import { html, raw, icon, toast, openSheet, fmtCoords, esc } from '../ui.js';
import { getPosition, geoSupported, parseCoordinate } from '../geo.js';
import { state, findSpot } from '../store.js';
import { createMap, leafletReady, DEFAULT_VIEW, spotIcon } from '../mapkit.js';

/**
 * @param {HTMLElement} root  empty container
 * @param {{location, spotId}} initial
 * @param {() => void} onChange
 * @returns {{ get: () => {location, spotId, saveAsSpot, spotName} }}
 */
export function locationField(root, initial = {}, onChange = () => {}) {
  let loc = initial.location ? { ...initial.location } : null;
  let spotId = initial.spotId || null;
  let busy = false;

  function render() {
    const spot = spotId && findSpot(spotId);
    const hasCoords = loc && loc.lat !== null && loc.lat !== undefined;
    const srcLabel = loc && loc.source ? t('loc.src.' + loc.source) : '';
    root.innerHTML = html`
      <div class="locfield">
        ${state.spots.length ? html`
          <label class="field">
            <span>${t('loc.savedSpot')}</span>
            <select data-lf="spot">
              <option value="">${t('loc.noSpot')}</option>
              ${state.spots.map((s) => html`<option value="${s.id}" ${s.id === spotId ? raw('selected') : ''}>${s.name}</option>`)}
            </select>
          </label>` : ''}
        ${spot ? html`<p class="loc-status">${icon('pin')} ${spot.name}${spot.lat !== null ? html` <small>${fmtCoords(spot.lat, spot.lng)}</small>` : ''}</p>` : html`
          <div class="loc-actions">
            <button type="button" class="btn small" data-lf="gps" ${busy ? raw('disabled') : ''}>${icon('gps')} ${busy ? t('loc.locating') : t('loc.useGps')}</button>
            <button type="button" class="btn small" data-lf="map">${icon('map')} ${t('loc.pickMap')}</button>
            ${loc ? html`<button type="button" class="btn small ghost" data-lf="clear">${icon('x')} ${t('loc.clear')}</button>` : ''}
          </div>
          <p class="loc-status ${hasCoords ? '' : 'muted'}">${hasCoords
            ? html`${icon('pin')} ${fmtCoords(loc.lat, loc.lng)} <small>${srcLabel}${loc.accuracy ? ` · ±${loc.accuracy} m` : ''}</small>`
            : t('loc.none')}</p>
          <label class="field">
            <span>${t('loc.placeName')}</span>
            <input type="text" data-lf="name" maxlength="80" value="${(loc && loc.name) || ''}" placeholder="${t('loc.placeNameHint')}" autocomplete="off">
          </label>
          <details class="coords" ${hasCoords && loc.source === 'manual' ? raw('open') : ''}>
            <summary>${t('loc.enterCoords')}</summary>
            <div class="grid2">
              <label class="field"><span>${t('loc.lat')}</span><input inputmode="decimal" data-lf="lat" value="${hasCoords ? loc.lat : ''}" placeholder="3.1390"></label>
              <label class="field"><span>${t('loc.lng')}</span><input inputmode="decimal" data-lf="lng" value="${hasCoords ? loc.lng : ''}" placeholder="101.6869"></label>
            </div>
            <p class="err" data-lf="coordErr" hidden>${t('loc.badCoords')}</p>
          </details>
          ${hasCoords ? html`
            <label class="check"><input type="checkbox" data-lf="saveSpot"> <span>${t('loc.saveAsSpot')}</span></label>` : ''}
        `}
      </div>`.s;
  }

  function set(newLoc) {
    const name = loc && loc.name;
    loc = newLoc ? { name: name || '', ...newLoc } : null;
    render();
    onChange();
  }

  async function useGps() {
    if (!geoSupported()) { toast(t('err.geo-unsupported')); return; }
    busy = true; render();
    try {
      const p = await getPosition();
      busy = false;
      set({ ...p, source: 'gps' });
      toast(t('loc.gotFix'));
    } catch (err) {
      busy = false; render();
      toast(t('err.' + err.message), { ms: 6000 });
    }
  }

  function pickOnMap() {
    if (!leafletReady()) { toast(t('err.mapUnavailable')); return; }
    const start = loc && loc.lat !== null ? { lat: loc.lat, lng: loc.lng, zoom: 14 } : DEFAULT_VIEW;
    let picked = loc && loc.lat !== null ? { lat: loc.lat, lng: loc.lng } : null;
    const sheet = openSheet(html`
      <div class="sheet-body map-sheet">
        <div class="row between"><h2>${t('loc.pickMap')}</h2><button class="icon-btn" data-close aria-label="${t('common.close')}">${icon('x')}</button></div>
        <p class="muted small">${t('loc.tapMap')}</p>
        <div class="pick-map" id="pick-map"></div>
        <p class="muted small offline-only">${t('map.offlineTiles')}</p>
        <div class="row end">
          <button class="btn ghost" data-act="here">${icon('gps')} ${t('loc.centerMe')}</button>
          <button class="btn primary" data-act="use" ${picked ? '' : raw('disabled')}>${t('loc.useThis')}</button>
        </div>
      </div>`, { className: 'tall' });
    const map = createMap(sheet.el.querySelector('#pick-map'), start);
    const L = window.L;
    let marker = picked ? L.marker([picked.lat, picked.lng], { icon: spotIcon() }).addTo(map) : null;
    for (const s of state.spots) {
      if (s.lat !== null) L.marker([s.lat, s.lng], { icon: spotIcon(), opacity: 0.55 }).addTo(map).bindTooltip(esc(s.name));
    }
    map.on('click', (e) => {
      picked = { lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) };
      if (marker) marker.setLatLng(e.latlng); else marker = L.marker(e.latlng, { icon: spotIcon() }).addTo(map);
      sheet.el.querySelector('[data-act=use]').disabled = false;
    });
    sheet.el.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'use' && picked) { sheet.close(); set({ ...picked, accuracy: null, source: 'map' }); }
      if (act === 'here') {
        try { const p = await getPosition(); map.setView([p.lat, p.lng], 15); } catch (err) { toast(t('err.' + err.message), { ms: 6000 }); }
      }
    });
    sheet.el.addEventListener('close', () => map.remove());
  }

  function readCoords() {
    const latEl = root.querySelector('[data-lf=lat]'), lngEl = root.querySelector('[data-lf=lng]');
    if (!latEl) return;
    const lat = parseCoordinate(latEl.value, 90), lng = parseCoordinate(lngEl.value, 180);
    const errEl = root.querySelector('[data-lf=coordErr]');
    const bad = Number.isNaN(lat) || Number.isNaN(lng) || ((lat === null) !== (lng === null));
    errEl.hidden = !bad;
    if (bad) return;
    if (lat === null) { if (loc && loc.lat !== null) { loc = loc.name ? { ...loc, lat: null, lng: null, source: 'manual' } : null; render(); onChange(); } return; }
    loc = { ...(loc || {}), lat, lng, accuracy: null, source: 'manual' };
    render();
    onChange();
  }

  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-lf]')?.dataset.lf;
    if (act === 'gps') useGps();
    else if (act === 'map') pickOnMap();
    else if (act === 'clear') { loc = null; render(); onChange(); }
  });
  root.addEventListener('change', (e) => {
    const k = e.target.dataset.lf;
    if (k === 'spot') { spotId = e.target.value || null; render(); onChange(); }
    else if (k === 'lat' || k === 'lng') readCoords();
  });
  root.addEventListener('input', (e) => {
    if (e.target.dataset.lf === 'name') {
      const v = e.target.value;
      loc = loc ? { ...loc, name: v } : (v ? { lat: null, lng: null, name: v, source: 'manual' } : null);
      onChange();
    }
  });

  render();
  return {
    get() {
      const save = root.querySelector('[data-lf=saveSpot]');
      return {
        spotId,
        location: spotId ? null : (loc && (loc.lat !== null || (loc.name || '').trim()) ? { ...loc, name: (loc.name || '').trim() } : null),
        saveAsSpot: Boolean(save && save.checked),
      };
    },
    /** Coordinates, if any (from spot or own location). */
    coords() {
      const s = spotId && findSpot(spotId);
      if (s && s.lat !== null) return { lat: s.lat, lng: s.lng };
      return loc && loc.lat !== null && loc.lat !== undefined ? { lat: loc.lat, lng: loc.lng } : null;
    },
  };
}
