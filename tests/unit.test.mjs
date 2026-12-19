// Unit checks that need no browser: translations, progress maths, SW precache list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import en from '../js/locales/en.js';
import ms from '../js/locales/ms.js';
import zh from '../js/locales/zh.js';
import { OPTIONS } from '../js/options.js';
import { ACHIEVEMENTS, CHALLENGES, computeProgress, levelForXp, xpForLevel } from '../js/progress.js';
import { PHASES } from '../js/moon.js';

const root = new URL('..', import.meta.url).pathname;
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const jsFiles = walk(join(root, 'js')).filter((f) => f.endsWith('.js'));

function requiredKeys() {
  const keys = new Set();
  const src = jsFiles.filter((f) => !f.includes('/locales/')).map((f) => readFileSync(f, 'utf8')).join('\n') + readFileSync(join(root, 'index.html'), 'utf8');
  for (const m of src.matchAll(/['"]((?:nav|common|status|error|log|home|stats|install|journal|catch|outcome|method|id|loc|cond|weather|wind|waterType|waterClarity|tide|moon|trip|map|spots|spot|aq|progress|level|challenge|ach|xp|settings|unit|err|cut)\.[A-Za-z0-9_.-]+)['"]/g)) {
    if (!m[1].endsWith('.') && !/\.(jpg|png|js)$/.test(m[1])) keys.add(m[1]);
  }
  for (const [group, vals] of Object.entries(OPTIONS)) for (const v of vals) keys.add(`${group}.${v}`);
  for (const a of ACHIEVEMENTS) { keys.add(`ach.${a.id}.name`); keys.add(`ach.${a.id}.desc`); }
  for (const c of CHALLENGES) { keys.add(`challenge.${c.id}`); keys.add(`challenge.${c.id}.short`); }
  for (const p of PHASES) keys.add(`moon.${p}`);
  for (let i = 1; i <= 10; i++) keys.add(`level.title.${i}`);
  for (const k of ['all', 'kept', 'released', 'photos']) keys.add(`aq.filter.${k}`);
  for (const k of ['new', 'old', 'heavy', 'long']) keys.add(`journal.sort.${k}`);
  for (const k of ['auto', 'light', 'dark']) keys.add(`settings.theme.${k}`);
  for (const k of ['kg', 'lb', 'cm', 'in']) keys.add(`unit.${k}`);
  for (const k of ['gps', 'map', 'manual']) keys.add(`loc.src.${k}`);
  for (const k of ['geo-unsupported', 'geo-insecure', 'geo-denied', 'geo-unavailable', 'geo-timeout', 'wx-offline', 'wx-too-old', 'wx-future', 'wx-failed', 'id-not-configured', 'id-offline', 'id-failed', 'cut-offline', 'cut-load-failed', 'cut-nofish', 'cut-failed']) keys.add(`err.${k}`);
  for (const k of ['night', 'morning', 'afternoon', 'evening']) keys.add(`home.${k}`);
  for (const k of ['catch', 'newSpecies', 'lost', 'trip', 'blankTrip']) keys.add(`xp.${k}`);
  return keys;
}

const has = (dict, k) => k in dict || `${k}_other` in dict;

for (const [name, dict] of Object.entries({ en, ms, zh })) {
  test(`locale ${name} has every key used by the app`, () => {
    const missing = [...requiredKeys()].filter((k) => !has(dict, k));
    assert.deepEqual(missing, []);
  });
  test(`locale ${name} has no keys unknown to English`, () => {
    const extra = Object.keys(dict).filter((k) => !(k in en) && !(k.replace(/_(one|other)$/, '_other') in en));
    assert.deepEqual(extra, []);
  });
  test(`locale ${name} keeps the same {placeholders} as English`, () => {
    for (const [k, v] of Object.entries(dict)) {
      const ek = k in en ? k : k.replace(/_(one|other)$/, '_other');
      const ph = (s) => [...new Set((s.match(/\{\w+\}/g) || []))].sort().join();
      assert.equal(ph(v), ph(en[ek]), `${name}:${k}`);
    }
  });
}

test('levels: thresholds are consistent', () => {
  assert.equal(levelForXp(0), 1);
  assert.equal(levelForXp(99), 1);
  assert.equal(levelForXp(100), 2);
  assert.equal(levelForXp(300), 3);
  for (let l = 1; l < 30; l++) {
    assert.equal(levelForXp(xpForLevel(l)), l);
    assert.equal(levelForXp(xpForLevel(l + 1) - 1), l);
  }
});

const mk = (o) => ({ id: Math.random().toString(36), species: 'Barramundi', speciesKey: 'barramundi', photoId: null, date: '2026-12-01T09:00', weightKg: null, lengthCm: null, outcome: 'kept', location: null, spotId: null, tripId: null, method: '', ...o });

test('progress is derived from saved data and follows deletions', () => {
  const now = new Date(2026, 11, 12);
  assert.equal(computeProgress([], [], now).xp, 0);
  const c1 = mk({ photoId: 'p', weightKg: 6, outcome: 'released', location: { lat: 3, lng: 101, name: '' } });
  const trip = { id: 't1', date: '2026-12-02', method: 'shore', location: null, spotId: null };
  const p = computeProgress([c1], [trip], now);
  // catch 50 + photo 10 + measured 10 + located 5 + released 15 + new species 40 = 130
  // blank trip 25 + 10 = 35. Achievements: first_catch 25, first_release 25, first_trip 25, blank_trip 25, big_fish 75
  assert.equal(p.xp, 130 + 35 + 25 + 25 + 25 + 25 + 75);
  assert.equal(p.stats.catches, 1);
  assert.ok(p.achievements.find((a) => a.id === 'blank_trip').unlocked);
  // Remove the catch: its XP and achievements disappear.
  const p2 = computeProgress([], [trip], now);
  assert.equal(p2.xp, 35 + 25 + 25);
  // Lost fish do not count as landed.
  const p3 = computeProgress([mk({ outcome: 'lost' })], [], now);
  assert.equal(p3.stats.catches, 0);
  assert.equal(p3.xp, 10);
});

test('monthly challenges use the current month', () => {
  const now = new Date(2026, 11, 12);
  const list = ['barramundi', 'grouper', 'tilapia'].map((k) => mk({ speciesKey: k, species: k, date: '2026-12-05T10:00' }));
  const p = computeProgress(list, [], now);
  assert.ok(p.challenges.find((c) => c.id === 'm_species').done);
  assert.ok(!p.challenges.find((c) => c.id === 'm_catches').done);
  const old = computeProgress(list.map((c) => ({ ...c, date: '2025-01-05T10:00' })), [], now);
  assert.ok(!old.challenges.find((c) => c.id === 'm_species').done);
  assert.equal(old.completedChallenges, 1); // still earned in January 2025
});

test('service worker precaches every app file', () => {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/'([^']+\.(?:js|css|html|png|svg|webmanifest))'/g)].map((m) => m[1]));
  const files = [...jsFiles, join(root, 'css/app.css')].map((f) => f.slice(root.length));
  const missing = files.filter((f) => !listed.has(f));
  assert.deepEqual(missing, []);
  for (const f of listed) assert.ok(statSync(join(root, f)).isFile(), `${f} exists`);
});

test('app and service worker versions match', () => {
  const sw = readFileSync(join(root, 'sw.js'), 'utf8').match(/VERSION = '([^']+)'/)[1];
  const app = readFileSync(join(root, 'js/version.js'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
  assert.equal(sw, app);
});

test('old or partial records are upgraded without losing data', async () => {
  globalThis.self ??= globalThis;
  const { normalizeCatch, normalizeTrip } = await import('../js/store.js');
  const old = { id: 'abc', species: 'Siakap', date: '2025-03-01T06:10', weightKg: '2.5', customField: { keep: true }, conditions: { weather: 'rain', moonNote: 'x' } };
  const c = normalizeCatch(old);
  assert.equal(c.id, 'abc');
  assert.equal(c.weightKg, 2.5);
  assert.equal(c.outcome, 'kept');
  assert.deepEqual(c.customField, { keep: true });
  assert.equal(c.conditions.moonNote, 'x');
  assert.equal(c.conditions.weather, 'rain');
  assert.equal(c.lengthCm, null);
  assert.equal(c.v, 1);
  const tr = normalizeTrip({ id: 't', date: '2025-03-01' });
  assert.equal(tr.title, '');
  assert.equal(tr.location, null);
});

test('backup reminder shows only when there is something new to save', async () => {
  globalThis.self ??= globalThis;
  const { backupDue, REMIND_AFTER_DAYS, SNOOZE_DAYS } = await import('../js/backup.js');
  const day = 86400000;
  const now = Date.parse('2026-12-19T12:00:00Z');
  const iso = (msAgo) => new Date(now - msAgo).toISOString();
  const rec = (msAgo) => ({ id: String(msAgo), createdAt: iso(msAgo), updatedAt: iso(msAgo) });
  const none = { lastBackupAt: null, backupSnoozeUntil: null };
  // No data: nothing to back up.
  assert.equal(backupDue({ catches: [], trips: [], spots: [] }, none, now), false);
  // Brand new user: not yet.
  assert.equal(backupDue({ catches: [rec(day)] }, none, now), false);
  // Never backed up and the first catch is old enough.
  assert.equal(backupDue({ catches: [rec(REMIND_AFTER_DAYS * day)] }, none, now), true);
  // Trips and spots count too.
  assert.equal(backupDue({ trips: [rec(30 * day)] }, none, now), true);
  // Backed up recently: no.
  assert.equal(backupDue({ catches: [rec(day)] }, { ...none, lastBackupAt: iso(2 * day) }, now), false);
  // Old backup but nothing changed since: no.
  assert.equal(backupDue({ catches: [rec(40 * day)] }, { ...none, lastBackupAt: iso(30 * day) }, now), false);
  // Old backup and new data since: yes.
  assert.equal(backupDue({ catches: [rec(40 * day), rec(day)] }, { ...none, lastBackupAt: iso(30 * day) }, now), true);
  // "Later" hides it until the snooze ends.
  const due = { catches: [rec(30 * day)] };
  assert.equal(backupDue(due, { ...none, backupSnoozeUntil: new Date(now + day).toISOString() }, now), false);
  assert.equal(backupDue(due, { ...none, backupSnoozeUntil: iso(1) }, now), true);
  assert.ok(SNOOZE_DAYS > 0);
});
