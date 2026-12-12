// XP, levels, achievements and monthly challenges.
// Everything is DERIVED from saved catches and trips every time, so progress always
// matches the real journal (edit or delete a catch and XP updates accordingly).
import { speciesId } from './species.js';

export const XP = {
  catch: 50, photo: 10, measured: 10, located: 5, released: 15, newSpecies: 40,
  lost: 10, trip: 25, blankTrip: 10,
};

const landed = (c) => c.outcome !== 'lost';
const hour = (c) => Number((c.date || '').slice(11, 13));
const hasTime = (c) => /T\d{2}:\d{2}/.test(c.date || '');
const monthOf = (s) => (s || '').slice(0, 7);

export const ACHIEVEMENTS = [
  { id: 'first_catch', xp: 25, target: 1, value: (s) => s.landed.length },
  { id: 'catch_10', xp: 75, target: 10, value: (s) => s.landed.length },
  { id: 'catch_50', xp: 200, target: 50, value: (s) => s.landed.length },
  { id: 'species_5', xp: 50, target: 5, value: (s) => s.species.size },
  { id: 'species_10', xp: 120, target: 10, value: (s) => s.species.size },
  { id: 'first_release', xp: 25, target: 1, value: (s) => s.released },
  { id: 'release_10', xp: 100, target: 10, value: (s) => s.released },
  { id: 'first_trip', xp: 25, target: 1, value: (s) => s.trips.length },
  { id: 'trips_10', xp: 100, target: 10, value: (s) => s.trips.length },
  { id: 'blank_trip', xp: 25, target: 1, value: (s) => s.blankTrips },
  { id: 'big_fish', xp: 75, target: 1, value: (s) => (s.biggestKg >= 5 ? 1 : 0) },
  { id: 'dawn', xp: 25, target: 1, value: (s) => s.dawn },
  { id: 'night', xp: 25, target: 1, value: (s) => s.night },
  { id: 'methods_3', xp: 50, target: 3, value: (s) => s.methods.size },
  { id: 'photos_10', xp: 50, target: 10, value: (s) => s.photos },
  { id: 'spots_5', xp: 50, target: 5, value: (s) => s.places.size },
];

export const CHALLENGES = [
  { id: 'm_trips', xp: 60, target: 3, value: (m) => m.trips.length },
  { id: 'm_species', xp: 80, target: 3, value: (m) => new Set(m.landed.map(speciesId)).size },
  { id: 'm_release', xp: 60, target: 2, value: (m) => m.landed.filter((c) => c.outcome === 'released').length },
  { id: 'm_catches', xp: 60, target: 5, value: (m) => m.landed.length },
];

export const xpForLevel = (level) => 50 * level * (level - 1);
export const levelForXp = (xp) => Math.max(1, Math.floor((1 + Math.sqrt(1 + xp / 12.5)) / 2));
export const MAX_TITLE = 10;

function placeKey(rec) {
  if (rec.spotId) return 'spot:' + rec.spotId;
  const l = rec.location;
  if (l && l.lat !== null && l.lng !== null) return `${l.lat.toFixed(2)},${l.lng.toFixed(2)}`;
  if (l && l.name) return 'name:' + l.name.toLowerCase();
  return null;
}

export function computeProgress(catches, trips, now = new Date()) {
  const events = [];
  const chrono = [...catches].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const seenSpecies = new Set();

  for (const c of chrono) {
    if (!landed(c)) {
      events.push({ date: c.date, xp: XP.lost, key: 'xp.lost', ref: { type: 'catch', id: c.id } });
      continue;
    }
    let xp = XP.catch;
    if (c.photoId) xp += XP.photo;
    if (c.weightKg !== null || c.lengthCm !== null) xp += XP.measured;
    if (placeKey(c)) xp += XP.located;
    if (c.outcome === 'released') xp += XP.released;
    const sid = speciesId(c);
    const isNew = sid && !seenSpecies.has(sid);
    if (isNew) { xp += XP.newSpecies; seenSpecies.add(sid); }
    events.push({ date: c.date, xp, key: isNew ? 'xp.newSpecies' : 'xp.catch', ref: { type: 'catch', id: c.id } });
  }

  const catchCountByTrip = new Map();
  for (const c of catches) if (c.tripId) catchCountByTrip.set(c.tripId, (catchCountByTrip.get(c.tripId) || 0) + 1);
  let blankTrips = 0;
  for (const tr of trips) {
    const blank = !catchCountByTrip.get(tr.id);
    if (blank) blankTrips++;
    events.push({ date: tr.date, xp: XP.trip + (blank ? XP.blankTrip : 0), key: blank ? 'xp.blankTrip' : 'xp.trip', ref: { type: 'trip', id: tr.id } });
  }

  const landedList = catches.filter(landed);
  const stats = {
    landed: landedList,
    trips,
    blankTrips,
    species: new Set(landedList.map(speciesId).filter(Boolean)),
    released: landedList.filter((c) => c.outcome === 'released').length,
    biggestKg: Math.max(0, ...landedList.map((c) => c.weightKg || 0)),
    dawn: landedList.filter((c) => hasTime(c) && hour(c) >= 5 && hour(c) < 8).length,
    night: landedList.filter((c) => hasTime(c) && (hour(c) >= 20 || hour(c) < 5)).length,
    methods: new Set([...catches, ...trips].map((r) => r.method).filter(Boolean)),
    photos: catches.filter((c) => c.photoId).length,
    places: new Set([...catches, ...trips].map(placeKey).filter(Boolean)),
  };

  const achievements = ACHIEVEMENTS.map((a) => {
    const value = a.value(stats);
    const unlocked = value >= a.target;
    if (unlocked) events.push({ date: null, xp: a.xp, key: 'xp.achievement', params: { id: a.id } });
    return { id: a.id, xp: a.xp, target: a.target, value: Math.min(value, a.target), unlocked };
  });

  // Monthly challenges: evaluated for every month that has activity.
  const months = new Map();
  const bucket = (k) => { if (!months.has(k)) months.set(k, { landed: [], trips: [] }); return months.get(k); };
  for (const c of landedList) bucket(monthOf(c.date)).landed.push(c);
  for (const tr of trips) bucket(monthOf(tr.date)).trips.push(tr);
  const p2 = (n) => String(n).padStart(2, '0');
  const currentMonth = `${now.getFullYear()}-${p2(now.getMonth() + 1)}`;
  let completedChallenges = 0;
  for (const [mk, m] of months) {
    for (const ch of CHALLENGES) {
      if (ch.value(m) >= ch.target) {
        completedChallenges++;
        events.push({ date: null, xp: ch.xp, key: 'xp.challenge', params: { id: ch.id, month: mk } });
      }
    }
  }
  const cur = months.get(currentMonth) || { landed: [], trips: [] };
  const challenges = CHALLENGES.map((ch) => {
    const value = ch.value(cur);
    return { id: ch.id, xp: ch.xp, target: ch.target, value: Math.min(value, ch.target), done: value >= ch.target };
  });

  const xp = events.reduce((n, e) => n + e.xp, 0);
  const level = levelForXp(xp);
  return {
    xp,
    level,
    titleIndex: Math.min(level, MAX_TITLE),
    levelStart: xpForLevel(level),
    levelEnd: xpForLevel(level + 1),
    achievements,
    challenges,
    completedChallenges,
    month: currentMonth,
    events,
    stats: {
      catches: landedList.length,
      lost: catches.length - landedList.length,
      species: stats.species.size,
      trips: trips.length,
      released: stats.released,
      biggestKg: stats.biggestKg || null,
    },
  };
}
