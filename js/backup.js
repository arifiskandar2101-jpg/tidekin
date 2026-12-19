// Backup download and the gentle "time to back up" reminder.
// The reminder never runs on its own timer: it is a card on Home that shows only
// when there is something new since the last backup and enough time has passed.
import * as store from './store.js';
import * as settings from './settings.js';

export const REMIND_AFTER_DAYS = 14; // since the last backup (or since the first record, if never backed up)
export const SNOOZE_DAYS = 7; // "Later" hides the card for this long
const DAY = 86400000;

const time = (s) => { const n = Date.parse(s || ''); return Number.isFinite(n) ? n : null; };

/** Pure check, so it can be unit tested. data = { catches, trips, spots }, s = settings. */
export function backupDue(data, s, now = Date.now()) {
  const records = [...(data.catches || []), ...(data.trips || []), ...(data.spots || [])];
  if (!records.length) return false;
  const snoozed = time(s.backupSnoozeUntil);
  if (snoozed !== null && now < snoozed) return false;
  const last = time(s.lastBackupAt);
  const changed = records.map((r) => time(r.updatedAt) ?? time(r.createdAt)).filter((n) => n !== null);
  if (last !== null) {
    // Nothing added or edited since the last backup: no need to nag.
    if (!changed.some((n) => n > last)) return false;
    return now - last >= REMIND_AFTER_DAYS * DAY;
  }
  // Never backed up: wait until the oldest record is a couple of weeks old.
  const first = changed.length ? Math.min(...changed) : now;
  return now - first >= REMIND_AFTER_DAYS * DAY;
}

export const isBackupDue = () => backupDue(store.state, settings.get());

export function snoozeBackupReminder() {
  settings.update({ backupSnoozeUntil: new Date(Date.now() + SNOOZE_DAYS * DAY).toISOString() });
}

/** Build the backup file and start the download. Records the time so the reminder resets. */
export async function downloadBackup() {
  const data = await store.exportBackup(settings.get());
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tidekin-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  settings.update({ lastBackupAt: data.exportedAt, backupSnoozeUntil: null });
}
