// User settings, stored in localStorage and migrated by version.
// Unknown keys are kept; missing keys get defaults.

const KEY = 'tidekin.settings';
export const SETTINGS_VERSION = 1;

function detectLang() {
  const langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map((l) => String(l).toLowerCase());
  for (const l of langs) {
    if (l.startsWith('ms') || l.startsWith('id')) return 'ms';
    if (l.startsWith('zh')) return 'zh';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}

export function defaults() {
  return {
    version: SETTINGS_VERSION,
    lang: detectLang(),
    theme: 'auto', // auto | light | dark
    units: { weight: 'kg', length: 'cm', temp: 'c' },
    aquarium: { filter: 'all', motion: 'normal' },
    welcomeDismissed: false,
    lastBackupAt: null, // ISO time of the last exported backup
    backupSnoozeUntil: null, // ISO time; the Home backup reminder stays hidden until then
  };
}

function migrate(s) {
  // Example for future versions:
  // if ((s.version || 0) < 2) { s.newThing = ...; }
  s.version = SETTINGS_VERSION;
  return s;
}

let current = null;
let storageOK = true;

export function load() {
  const d = defaults();
  let saved = {};
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw) || {};
  } catch {
    storageOK = false;
  }
  current = migrate({
    ...d,
    ...saved,
    units: { ...d.units, ...(saved.units || {}) },
    aquarium: { ...d.aquarium, ...(saved.aquarium || {}) },
  });
  if (!['en', 'ms', 'zh'].includes(current.lang)) current.lang = d.lang;
  return current;
}

export function get() { return current || load(); }

export function update(patch) {
  const s = get();
  current = {
    ...s,
    ...patch,
    units: { ...s.units, ...(patch.units || {}) },
    aquarium: { ...s.aquarium, ...(patch.aquarium || {}) },
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    storageOK = false;
  }
  return current;
}

export const isPersisted = () => storageOK;
