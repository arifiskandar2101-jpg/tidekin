// Map of catches and saved spots.
import { t, getLang } from '../i18n.js';
import { html, icon, toast, promptText, fmtDate, fmtWeight } from '../ui.js';
import * as store from '../store.js';
import { speciesLabel } from '../species.js';
import { createMap, mapAlive, leafletReady, fishIcon, spotIcon, hereIcon, DEFAULT_VIEW } from '../mapkit.js';
import { getPosition } from '../geo.js';

const layersOn = { catches: true, spots: true };

export default {
  id: 'map',
  tab: 'map',
  title: 'nav.map',
  async render(root, _p, query) {
    if (!leafletReady()) {
      root.innerHTML = html`<div class="empty">${icon('map', 'empty-icon')}<h3>${t('err.mapUnavailable')}</h3></div>`.s;
      return;
    }
    const lang = getLang();
    root.innerHTML = html`
      <div class="map-wrap">
        <div id="map" class="map"></div>
        <div class="map-top">
          <div class="chips">
            <button class="chip toggle" data-layer="catches" aria-pressed="${layersOn.catches}">${icon('fish')} ${t('map.catches')}</button>
            <button class="chip toggle" data-layer="spots" aria-pressed="${layersOn.spots}">${icon('pin')} ${t('map.spots')}</button>
          </div>
          <div class="notice subtle offline-only">${icon('offline')}<span>${t('map.offlineTiles')}</span></div>
          <div class="notice subtle" id="tile-notice" hidden>${icon('offline')}<span>${t('map.tilesFailed')}</span></div>
          <div class="notice" id="add-hint" hidden>${icon('pin')}<span>${t('map.tapToAdd')}</span><button class="btn small ghost" data-act="cancel-add">${t('common.cancel')}</button></div>
        </div>
        <div class="map-fabs">
          <button class="fab" data-act="locate" aria-label="${t('loc.centerMe')}" title="${t('loc.centerMe')}">${icon('gps')}</button>
          <button class="fab" data-act="add-spot" aria-label="${t('map.addSpot')}" title="${t('map.addSpot')}">${icon('plus')}</button>
          <a class="fab" href="#/spots" aria-label="${t('spots.title')}" title="${t('spots.title')}">${icon('book')}</a>
        </div>
        <div class="map-empty card" id="map-empty" hidden>${t('map.empty')}</div>
      </div>`.s;

    const L = window.L;
    const mapEl = root.querySelector('#map');
    const map = createMap(mapEl, DEFAULT_VIEW);
    mapEl.addEventListener('tiles-unavailable', () => { root.querySelector('#tile-notice').hidden = navigator.onLine === false; });
    const catchLayer = L.layerGroup();
    const spotLayer = L.layerGroup();
    const markerByCatch = new Map();
    let hereMarker = null;
    let adding = false;

    function build() {
      catchLayer.clearLayers(); spotLayer.clearLayers(); markerByCatch.clear();
      const bounds = [];
      // Group catches at (almost) the same place into one marker.
      const groups = new Map();
      for (const c of store.state.catches) {
        const p = store.coordsOf(c);
        if (!p) continue;
        const k = `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
        if (!groups.has(k)) groups.set(k, { p, list: [] });
        groups.get(k).list.push(c);
      }
      for (const { p, list } of groups.values()) {
        const top = list[0];
        const m = L.marker([p.lat, p.lng], { icon: fishIcon(list.length > 1 ? 'group' : top.outcome, list.length > 1 ? String(list.length) : '') });
        m.bindPopup(() => html`<div class="pop">
          ${list.slice(0, 8).map((c) => html`<a href="#/catch/${c.id}"><strong>${speciesLabel(c, lang)}</strong> <small>${fmtDate(c.date)}${c.weightKg !== null ? ` · ${fmtWeight(c.weightKg)}` : ''} · ${t('outcome.' + c.outcome)}</small></a>`)}
          ${list.length > 8 ? html`<small>${t('map.more', { n: list.length - 8 })}</small>` : ''}
        </div>`.s);
        m.addTo(catchLayer);
        list.forEach((c) => markerByCatch.set(c.id, m));
        bounds.push([p.lat, p.lng]);
      }
      for (const s of store.state.spots) {
        if (s.lat === null) continue;
        const n = store.state.catches.filter((c) => c.spotId === s.id).length;
        L.marker([s.lat, s.lng], { icon: spotIcon() }).bindPopup(html`<div class="pop">
          <strong>${s.name}</strong><small>${t('spots.catchCount', { n })}</small>
          <a class="btn small" href="#/catch/new?spot=${s.id}">${t('map.logHere')}</a>
        </div>`.s).addTo(spotLayer);
        bounds.push([s.lat, s.lng]);
      }
      if (layersOn.catches) catchLayer.addTo(map); else catchLayer.remove();
      if (layersOn.spots) spotLayer.addTo(map); else spotLayer.remove();
      root.querySelector('#map-empty').hidden = bounds.length > 0;
      return bounds;
    }

    const bounds = build();
    const focus = query.get('focus') && markerByCatch.get(query.get('focus'));
    if (focus) { map.setView(focus.getLatLng(), 15); setTimeout(() => { if (mapAlive(map)) focus.openPopup(); }, 300); }
    else if (bounds.length === 1) map.setView(bounds[0], 13);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });

    map.on('click', async (e) => {
      if (!adding) return;
      setAdding(false);
      const name = await promptText(t('map.addSpot'), { label: t('spots.name') });
      if (!name) return;
      await store.saveSpot({ name, lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6) });
      toast(t('spots.saved'));
      build();
    });

    function setAdding(on) {
      adding = on;
      root.querySelector('#add-hint').hidden = !on;
      mapEl.classList.toggle('adding', on);
    }

    root.addEventListener('click', async (e) => {
      const layer = e.target.closest('[data-layer]');
      if (layer) {
        const k = layer.dataset.layer;
        layersOn[k] = !layersOn[k];
        layer.setAttribute('aria-pressed', String(layersOn[k]));
        build();
        return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'add-spot') setAdding(!adding);
      if (act === 'cancel-add') setAdding(false);
      if (act === 'locate') {
        try {
          const p = await getPosition();
          if (hereMarker) hereMarker.setLatLng([p.lat, p.lng]);
          else hereMarker = L.marker([p.lat, p.lng], { icon: hereIcon(), interactive: false }).addTo(map);
          map.setView([p.lat, p.lng], 14);
        } catch (err) {
          toast(t('err.' + err.message), { ms: 6000 });
        }
      }
    });
    return () => map.remove();
  },
};
