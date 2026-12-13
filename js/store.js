// App data: in-memory state backed by IndexedDB, with record normalization,
// CRUD helpers and backup export/import.
import * as db from './db.js';

export const RECORD_VERSION = 1;
export const state = { catches: [], trips: [], spots: [], ready: false };

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) { try { fn(state); } catch (e) { console.error(e); } } }

export function uid() {
  if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

const num = (x) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));
const str = (x) => (x === null || x === undefined ? '' : String(x));

function normLocation(loc) {
  if (!loc || typeof loc !== 'object') return null;
  const lat = num(loc.lat), lng = num(loc.lng);
  const name = str(loc.name).trim();
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return name ? { lat: null, lng: null, name, accuracy: null, source: 'manual' } : null;
  }
  return { lat, lng, name, accuracy: num(loc.accuracy), source: loc.source || 'manual' };
}

function normConditions(c) {
  c = c && typeof c === 'object' ? c : {};
  return {
    ...c,
    weather: str(c.weather),
    airTempC: num(c.airTempC),
    wind: str(c.wind),
    waterType: str(c.waterType),
    waterClarity: str(c.waterClarity),
    waterTempC: num(c.waterTempC),
    tide: str(c.tide),
  };
}

// Normalizers keep any unknown fields (spread first) so nothing is lost.
export function normalizeCatch(r) {
  const now = new Date().toISOString();
  return {
    ...r,
    v: RECORD_VERSION,
    id: r.id || uid(),
    species: str(r.species).trim(),
    speciesKey: r.speciesKey || null,
    photoId: r.photoId || null,
    date: str(r.date) || localDateTime(new Date()),
    weightKg: num(r.weightKg),
    lengthCm: num(r.lengthCm),
    bait: str(r.bait),
    method: str(r.method),
    outcome: ['kept', 'released', 'lost'].includes(r.outcome) ? r.outcome : 'kept',
    location: normLocation(r.location),
    spotId: r.spotId || null,
    tripId: r.tripId || null,
    conditions: normConditions(r.conditions),
    notes: str(r.notes),
    idSource: r.idSource || 'manual',
    createdAt: r.createdAt || now,
    updatedAt: r.updatedAt || r.createdAt || now,
  };
}

export function normalizeTrip(r) {
  const now = new Date().toISOString();
  return {
    ...r,
    v: RECORD_VERSION,
    id: r.id || uid(),
    title: str(r.title).trim(),
    date: str(r.date).slice(0, 10) || localDateTime(new Date()).slice(0, 10),
    startTime: str(r.startTime),
    endTime: str(r.endTime),
    location: normLocation(r.location),
    spotId: r.spotId || null,
    method: str(r.method),
    conditions: normConditions(r.conditions),
    notes: str(r.notes),
    createdAt: r.createdAt || now,
    updatedAt: r.updatedAt || r.createdAt || now,
  };
}

export function normalizeSpot(r) {
  const now = new Date().toISOString();
  return {
    ...r,
    v: RECORD_VERSION,
    id: r.id || uid(),
    name: str(r.name).trim(),
    lat: num(r.lat),
    lng: num(r.lng),
    notes: str(r.notes),
    createdAt: r.createdAt || now,
    updatedAt: r.updatedAt || r.createdAt || now,
  };
}

export function localDateTime(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt < b.createdAt ? 1 : -1));

export async function load() {
  const [catches, trips, spots] = await Promise.all([db.getAll('catches'), db.getAll('trips'), db.getAll('spots')]);
  state.catches = catches.map(normalizeCatch).sort(byDateDesc);
  state.trips = trips.map(normalizeTrip).sort(byDateDesc);
  state.spots = spots.map(normalizeSpot).sort((a, b) => a.name.localeCompare(b.name));
  state.ready = true;
  emit();
}

async function reload() { await load(); }

// ---------- Photos ----------
export async function savePhoto(full, thumb) {
  const id = uid();
  await db.put('photos', { id, blob: full, thumb, type: full.type, createdAt: new Date().toISOString() });
  return id;
}
export async function getPhoto(id) { return id ? db.get('photos', id) : null; }

const urlCache = new Map();
export async function photoURL(id, which = 'thumb') {
  if (!id) return null;
  const key = id + ':' + which;
  if (urlCache.has(key)) return urlCache.get(key);
  const rec = await db.get('photos', id);
  if (!rec) return null;
  const blob = which === 'full' ? rec.blob : which === 'cutout' ? rec.cutout : (rec.thumb || rec.blob);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}
function forgetPhoto(id) {
  for (const which of ['thumb', 'full', 'cutout']) {
    const k = id + ':' + which;
    if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
  }
}

/** Store (or with null, remove) the aquarium cut-out (transparent PNG) for a photo. */
export async function setPhotoCutout(id, blob) {
  const rec = await db.get('photos', id);
  if (!rec) throw new Error('photo-missing');
  const next = { ...rec };
  if (blob) { next.cutout = blob; next.cutoutAt = new Date().toISOString(); } else { delete next.cutout; delete next.cutoutAt; }
  await db.put('photos', next);
  const k = id + ':cutout';
  if (urlCache.has(k)) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
  emit();
}

export async function hasCutout(id) {
  const rec = id ? await db.get('photos', id) : null;
  return Boolean(rec && rec.cutout);
}

// ---------- Catches ----------
export const findCatch = (id) => state.catches.find((c) => c.id === id) || null;
export const findTrip = (id) => state.trips.find((t) => t.id === id) || null;
export const findSpot = (id) => state.spots.find((s) => s.id === id) || null;

export async function saveCatch(data) {
  const existing = data.id ? findCatch(data.id) : null;
  const rec = normalizeCatch({ ...(existing || {}), ...data, updatedAt: new Date().toISOString() });
  const ops = [{ store: 'catches', type: 'put', value: rec }];
  // Replaced photo: remove the old one.
  if (existing && existing.photoId && existing.photoId !== rec.photoId) {
    ops.push({ store: 'photos', type: 'delete', id: existing.photoId });
    forgetPhoto(existing.photoId);
  }
  await db.batch(ops);
  await reload();
  return rec;
}

export async function deleteCatch(id) {
  const c = findCatch(id);
  if (!c) return;
  const ops = [{ store: 'catches', type: 'delete', id }];
  if (c.photoId) { ops.push({ store: 'photos', type: 'delete', id: c.photoId }); forgetPhoto(c.photoId); }
  await db.batch(ops);
  await reload();
}

// ---------- Trips ----------
export const catchesForTrip = (tripId) => state.catches.filter((c) => c.tripId === tripId);

export async function saveTrip(data) {
  const existing = data.id ? findTrip(data.id) : null;
  const rec = normalizeTrip({ ...(existing || {}), ...data, updatedAt: new Date().toISOString() });
  await db.put('trips', rec);
  await reload();
  return rec;
}

/** Deleting a trip keeps its catches; they are just unlinked. */
export async function deleteTrip(id) {
  const ops = [{ store: 'trips', type: 'delete', id }];
  for (const c of catchesForTrip(id)) {
    ops.push({ store: 'catches', type: 'put', value: { ...c, tripId: null, updatedAt: new Date().toISOString() } });
  }
  await db.batch(ops);
  await reload();
}

// ---------- Spots ----------
export async function saveSpot(data) {
  const existing = data.id ? findSpot(data.id) : null;
  const rec = normalizeSpot({ ...(existing || {}), ...data, updatedAt: new Date().toISOString() });
  await db.put('spots', rec);
  await reload();
  return rec;
}

export async function deleteSpot(id) {
  const now = new Date().toISOString();
  const spot = findSpot(id);
  // Records keep the spot's position and name, so no location history is lost.
  const keep = (r) => (r.location && r.location.lat !== null ? r.location
    : spot ? { lat: spot.lat, lng: spot.lng, name: spot.name, accuracy: null, source: 'manual' } : r.location);
  const ops = [{ store: 'spots', type: 'delete', id }];
  for (const c of state.catches.filter((x) => x.spotId === id)) ops.push({ store: 'catches', type: 'put', value: { ...c, spotId: null, location: keep(c), updatedAt: now } });
  for (const t of state.trips.filter((x) => x.spotId === id)) ops.push({ store: 'trips', type: 'put', value: { ...t, spotId: null, location: keep(t), updatedAt: now } });
  await db.batch(ops);
  await reload();
}

/** Coordinates for a record: its own location, or its saved spot's. */
export function coordsOf(rec) {
  if (rec.location && rec.location.lat !== null && rec.location.lng !== null) return { lat: rec.location.lat, lng: rec.location.lng };
  const s = rec.spotId && findSpot(rec.spotId);
  if (s && s.lat !== null && s.lng !== null) return { lat: s.lat, lng: s.lng };
  return null;
}
export function placeName(rec) {
  const s = rec.spotId && findSpot(rec.spotId);
  return (s && s.name) || (rec.location && rec.location.name) || '';
}

// ---------- Backup ----------
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}
async function dataURLToBlob(url) {
  const res = await fetch(url);
  return res.blob();
}

export async function exportBackup(settings) {
  const photos = [];
  for (const p of await db.getAll('photos')) {
    photos.push({
      id: p.id, createdAt: p.createdAt,
      data: p.blob ? await blobToDataURL(p.blob) : null,
      thumb: p.thumb ? await blobToDataURL(p.thumb) : null,
      cutout: p.cutout ? await blobToDataURL(p.cutout) : null,
    });
  }
  return {
    app: 'tidekin',
    format: 1,
    exportedAt: new Date().toISOString(),
    settings,
    catches: await db.getAll('catches'),
    trips: await db.getAll('trips'),
    spots: await db.getAll('spots'),
    photos,
  };
}

/** Merge a backup into the current data. Records with the same id keep the most recently updated copy. */
export async function importBackup(data) {
  if (!data || data.app !== 'tidekin' || !Array.isArray(data.catches)) throw new Error('invalid-backup');
  const ops = [];
  const counts = { catches: 0, trips: 0, spots: 0 };
  const merge = async (storeName, list, normalize) => {
    const current = new Map((await db.getAll(storeName)).map((r) => [r.id, r]));
    for (const raw of list || []) {
      if (!raw || !raw.id) continue;
      const rec = normalize(raw);
      const cur = current.get(rec.id);
      if (cur && (cur.updatedAt || '') >= (rec.updatedAt || '')) continue;
      ops.push({ store: storeName, type: 'put', value: rec });
      counts[storeName]++;
    }
  };
  await merge('catches', data.catches, normalizeCatch);
  await merge('trips', data.trips, normalizeTrip);
  await merge('spots', data.spots, normalizeSpot);
  const existingPhotos = new Set(await db.getAllKeys('photos'));
  for (const p of data.photos || []) {
    if (!p || !p.id || !p.data) continue;
    if (existingPhotos.has(p.id)) {
      // Same photo already here: only add a cut-out it doesn't have yet.
      if (p.cutout) {
        const cur = await db.get('photos', p.id);
        if (cur && !cur.cutout) ops.push({ store: 'photos', type: 'put', value: { ...cur, cutout: await dataURLToBlob(p.cutout) } });
      }
      continue;
    }
    const blob = await dataURLToBlob(p.data);
    const thumb = p.thumb ? await dataURLToBlob(p.thumb) : blob;
    const value = { id: p.id, blob, thumb, type: blob.type, createdAt: p.createdAt };
    if (p.cutout) value.cutout = await dataURLToBlob(p.cutout);
    ops.push({ store: 'photos', type: 'put', value });
  }
  await db.batch(ops);
  await reload();
  return counts;
}

export async function wipeAll() {
  for (const k of [...urlCache.keys()]) { URL.revokeObjectURL(urlCache.get(k)); urlCache.delete(k); }
  await db.clearAll();
  await reload();
}

export async function deletePhoto(id) {
  if (!id) return;
  forgetPhoto(id);
  await db.del('photos', id);
}

/** Remove photos no catch refers to (e.g. picked but never saved). keep: ids to spare (drafts). */
export async function cleanOrphanPhotos(keep = []) {
  const used = new Set([...state.catches.map((c) => c.photoId).filter(Boolean), ...keep.filter(Boolean)]);
  const ids = await db.getAllKeys('photos');
  const ops = ids.filter((id) => !used.has(id)).map((id) => ({ store: 'photos', type: 'delete', id }));
  if (ops.length) await db.batch(ops);
  return ops.length;
}
