// Leaflet helpers (Leaflet is bundled locally in vendor/, so the map UI works offline;
// tiles come from OpenStreetMap and are cached by the service worker once viewed).
export const DEFAULT_VIEW = { lat: 4.2, lng: 101.9, zoom: 6 }; // Peninsular Malaysia

/** False once map.remove() has run (delayed callbacks must not touch it). */
export const mapAlive = (map) => Boolean(map && map._mapPane);

export const leafletReady = () => typeof window.L !== 'undefined';

export function createMap(el, { lat, lng, zoom } = DEFAULT_VIEW) {
  const L = window.L;
  const map = L.map(el, { zoomControl: true, attributionControl: true, tap: true }).setView([lat, lng], zoom);
  const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    crossOrigin: true,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  });
  tiles.addTo(map);
  let tileErrors = 0;
  tiles.on('tileerror', () => { tileErrors++; if (tileErrors === 3) el.dispatchEvent(new CustomEvent('tiles-unavailable')); });
  // Maps inside dialogs/flex layouts need a size recalculation once visible.
  setTimeout(() => { if (mapAlive(map)) map.invalidateSize(); }, 60);
  return map;
}

export function fishIcon(outcome = 'kept', label = '') {
  return window.L.divIcon({
    className: 'mk mk-fish mk-' + outcome,
    html: `<svg viewBox="0 0 24 24"><path d="M2.5 12c3-4.5 7-6 10.5-6 3.8 0 6.5 2.5 8.5 6-2 3.5-4.7 6-8.5 6-3.5 0-7.5-1.5-10.5-6zM2.5 12 1 8.5M2.5 12 1 15.5"/></svg>${label ? `<b>${label}</b>` : ''}`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -14],
  });
}

export function spotIcon() {
  return window.L.divIcon({
    className: 'mk mk-spot',
    html: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    iconSize: [32, 32],
    iconAnchor: [16, 30],
    popupAnchor: [0, -26],
  });
}

export function hereIcon() {
  return window.L.divIcon({ className: 'mk mk-here', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] });
}
