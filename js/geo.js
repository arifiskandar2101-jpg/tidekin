// GPS helper with clear, translatable error codes.

export function geoSupported() { return 'geolocation' in navigator; }

/** Resolves {lat, lng, accuracy}; rejects with Error whose message is one of:
 *  geo-unsupported | geo-insecure | geo-denied | geo-unavailable | geo-timeout */
export function getPosition({ timeout = 15000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!geoSupported()) return reject(new Error('geo-unsupported'));
    if (!window.isSecureContext) return reject(new Error('geo-insecure'));
    let settled = false;
    const finish = (fn, v) => { if (!settled) { settled = true; clearTimeout(guard); fn(v); } };
    // The browser's own timeout doesn't run while a permission prompt is open,
    // so guard against a prompt that is never answered.
    const guard = setTimeout(() => finish(reject, new Error('geo-timeout')), timeout + 20000);
    navigator.geolocation.getCurrentPosition(
      (pos) => finish(resolve, { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy) }),
      (err) => finish(reject, new Error(err.code === 1 ? 'geo-denied' : err.code === 3 ? 'geo-timeout' : 'geo-unavailable')),
      { enableHighAccuracy: true, timeout, maximumAge: 30000 },
    );
  });
}

export function parseCoordinate(v, max) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && Math.abs(n) <= max ? n : NaN;
}
