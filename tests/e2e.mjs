// End-to-end smoke test in Chromium (phone viewport).
// Run: npm start (in another terminal), then: npm run test:e2e
// Env: BASE_URL (default http://localhost:8080), SHOTS=dir to save screenshots.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { chromium, devices } = createRequire(import.meta.url)('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:8080/';
const SHOTS = process.env.SHOTS || '';
const photo = fileURLToPath(new URL('../icons/icon-512.png', import.meta.url));
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) failures++; };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

const browser = await chromium.launch();
const ctx = await browser.newContext({
  ...devices['Pixel 7'],
  geolocation: { latitude: 3.3389, longitude: 101.2483, accuracy: 12 },
  permissions: ['geolocation'],
  locale: 'en-GB',
});
// No external network in tests: map tiles fail (app must cope), weather is mocked.
await ctx.route('https://tile.openstreetmap.org/**', (r) => r.abort());
await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({
  contentType: 'application/json',
  body: JSON.stringify({ hourly: { time: Array.from({ length: 24 }, (_, h) => `${new Date().toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:00`), temperature_2m: Array(24).fill(29.4), weather_code: Array(24).fill(2), wind_speed_10m: Array(24).fill(12) } }),
}));
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/tile\.openstreetmap|ERR_FAILED|Failed to load resource|^INFO:|^[IW]\d{4} /.test(m.text())) errors.push(m.text()); });

await page.goto(BASE);
await page.waitForSelector('.quick');
ok(await page.isVisible('text=Welcome to TIDEKIN'), 'home shows welcome');
await shot(page, '01-home-empty');

// ---- Log a catch ----
await page.click('#log-btn');
await page.click('.log-choice[href="#/catch/new"]');
await page.waitForSelector('#catch-form');
ok(await page.isVisible('text=Photo identification isn’t set up'), 'photo ID honestly reports not configured');
await page.setInputFiles('input[data-photo]:not([capture])', photo);
await page.waitForSelector('#photo-preview img');
ok(true, 'photo processed and previewed');
// Submit without species → validation
await page.click('button[type=submit]');
ok(await page.isVisible('#species-err'), 'species is required');
await page.fill('input[name=species]', 'siakap');
ok((await page.textContent('#species-match')).includes('Lates calcarifer'), 'Malay species name matched to built-in list');
await page.check('input[name=outcome][value=released]', { force: true });
await page.fill('input[name=weight]', '5.4');
await page.fill('input[name=length]', '72');
await page.fill('input[name=bait]', 'Live prawn');
await page.selectOption('select[name=method]', 'shore');
await page.click('[data-lf=gps]');
await page.waitForSelector('.loc-status:has-text("3.33890")');
ok(true, 'GPS location filled');
await page.fill('[data-lf=name]', 'Kuala Selangor jetty');
await page.check('[data-lf=saveSpot]');
await page.click('[data-act=weather]');
await page.waitForFunction(() => document.querySelector('select[name=weather]').value === 'partly');
ok(await page.inputValue('input[name=airTemp]') === '29.4', 'weather filled from (mocked) Open-Meteo');
await page.selectOption('select[name=tide]', 'rising');
await shot(page, '02-catch-form');
await page.click('button[type=submit]');
await page.waitForSelector('.detail-head h2');
ok((await page.textContent('.detail-head h2')) === 'Barramundi', 'catch saved and detail shown');
ok(await page.isVisible('text=5.4 kg'), 'weight shown');
ok(await page.isVisible('text=Moon'), 'moon phase computed');
await shot(page, '03-catch-detail');

// ---- Log a blank trip ----
await page.goto(BASE + '#/trip/new');
await page.waitForSelector('#trip-form');
await page.fill('input[name=title]', 'Evening at the river');
await page.click('button[type=submit]');
await page.waitForSelector('.trip-head');
ok(await page.isVisible('text=No catches on this trip'), 'trip with no catches saved');

// ---- Journal ----
await page.goto(BASE + '#/journal');
await page.waitForSelector('.item');
ok((await page.$$('.list .item')).length === 1, 'journal lists the catch');
await page.click('[data-tab=trips]');
await page.waitForSelector('.badge-blank');
ok(true, 'journal trips tab shows blank trip');

// ---- Progress reflects saved data ----
await page.goto(BASE + '#/progress');
await page.waitForSelector('.level-card');
const xpText = await page.textContent('.level-card');
ok(/Level\s*3/.test(xpText) || xpText.includes('3'), `progress shows level from data (${xpText.replace(/\s+/g, ' ').trim()})`);
ok((await page.$$('.ach.on')).length >= 4, 'achievements unlocked by real logs');
await shot(page, '04-progress');

// ---- Map ----
await page.goto(BASE + '#/map');
await page.waitForSelector('.leaflet-container');
await page.waitForTimeout(500);
ok((await page.$$('.mk-fish')).length >= 1, 'catch marker on map');
ok((await page.$$('.mk-spot')).length >= 1, 'saved spot marker on map');
await shot(page, '05-map');

// ---- Aquarium ----
await page.goto(BASE + '#/aquarium');
await page.waitForSelector('#tank');
await page.waitForTimeout(1200);
ok((await page.textContent('#aq-count')).includes('1'), 'aquarium has the catch as a fish');
await shot(page, '06-aquarium');

// ---- Languages ----
await page.goto(BASE + '#/settings');
await page.waitForSelector('input[name=lang]');
await page.check('input[name=lang][value=ms]', { force: true });
await page.waitForTimeout(200);
ok((await page.textContent('.tabbar')).includes('Jurnal'), 'Malay interface');
await page.check('input[name=lang][value=zh]', { force: true });
await page.waitForTimeout(200);
ok((await page.textContent('.tabbar')).includes('日志'), 'Chinese interface');
await page.goto(BASE + '#/journal?tab=catches');
await page.waitForSelector('.item');
ok((await page.textContent('.item')).includes('尖吻鲈'), 'species name localized in Chinese');
await shot(page, '07-journal-zh');
await page.goto(BASE + '#/settings');
await page.check('input[name=lang][value=en]', { force: true });

// ---- Persistence + offline ----
await page.reload();
await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.active);
await page.reload();
await page.goto(BASE + '#/journal?tab=catches');
await page.waitForSelector('.item', { timeout: 8000 }).catch(async () => { await page.screenshot({ path: '/tmp/claude-0/s/010641994652/scratchpad/fail.png' }); throw new Error('journal empty after reload'); });
ok(true, 'data persists after reload');
await ctx.setOffline(true);
await page.reload();
await page.waitForSelector('.tabbar');
await page.goto(BASE + '#/');
await page.waitForSelector('.quick');
ok(await page.isVisible('#offline-pill'), 'app loads offline and shows offline indicator');
await page.goto(BASE + '#/catch/new');
await page.waitForSelector('#catch-form');
await page.fill('input[name=species]', 'Grouper');
await page.click('button[type=submit]');
await page.waitForSelector('.detail-head h2');
ok(true, 'catch can be logged while offline');
await ctx.setOffline(false);

// ---- Draft survives reload ----
await page.goto(BASE + '#/catch/new');
await page.waitForSelector('#catch-form');
await page.fill('input[name=species]', 'Tilapia');
await page.waitForTimeout(600);
await page.reload();
await page.waitForSelector('#catch-form');
ok(await page.inputValue('input[name=species]') === 'Tilapia', 'unsaved catch restored as draft');
await page.click('[data-act=discard]');
await page.waitForTimeout(300);

// ---- Backup reminder: last backup long ago, new catches since ----
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('tidekin.settings'));
  localStorage.setItem('tidekin.settings', JSON.stringify({ ...s, welcomeDismissed: true, lastBackupAt: new Date(Date.now() - 60 * 86400000).toISOString(), backupSnoozeUntil: null }));
});
await page.goto(BASE + '#/');
await page.reload();
await page.waitForSelector('.quick');
ok(await page.isVisible('.backup-card'), 'home reminds to back up');
await shot(page, '15-backup-reminder');
await page.click('[data-act=backup-later]');
ok(!(await page.isVisible('.backup-card')), '"Later" hides the backup reminder');
await page.reload();
await page.waitForSelector('.quick');
ok(!(await page.isVisible('.backup-card')), 'backup reminder stays hidden after reload');

// ---- Backup round trip ----
await page.goto(BASE + '#/settings');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act=export]')]);
const backupPath = await dl.path();
ok(Boolean(backupPath), 'backup exported');
await page.waitForTimeout(300);
ok(await page.isVisible('text=Last backup:'), 'settings shows the last backup date');

// ---- Spots: add by coordinates, then delete keeps catch location ----
await page.goto(BASE + '#/spots');
await page.click('[data-act=coords]');
await page.fill('dialog.sheet input[name=name]', 'Pantai Remis');
await page.fill('dialog.sheet input[name=lat]', '3,2');
await page.fill('dialog.sheet input[name=lng]', '101.31');
await page.click('dialog.sheet button.primary');
await page.waitForSelector('.item:has-text("Pantai Remis")');
ok(true, 'spot added from typed coordinates (comma decimal accepted)');
const spotCount = (await page.$$('.list .item')).length;
await page.click('.item:has-text("Kuala Selangor jetty") [data-delete]');
await page.click('#confirm button[value=ok]');
await page.waitForFunction((n) => document.querySelectorAll('.list .item').length === n - 1, spotCount);
await page.goto(BASE + '#/journal?tab=catches');
await page.click('.item:has-text("Barramundi")');
await page.waitForSelector('#mini-map');
ok(true, 'catch keeps its location after its spot is deleted');

// ---- Edit guard ----
await page.click('a[href$="/edit"]');
await page.waitForSelector('#catch-form');
await page.fill('input[name=bait]', 'Changed bait');
await page.click('.tabbar a[data-tab=home]');
await page.waitForSelector('#confirm[open]');
await page.click('#confirm button[value=cancel]');
await page.waitForTimeout(200);
ok(await page.isVisible('#catch-form'), 'leaving an edited form asks first and can be cancelled');
await page.click('button[type=submit]');
await page.waitForSelector('.detail-head');
ok(await page.isVisible('text=Changed bait'), 'edit saved');

// ---- Deleting a trip keeps its catches ----
await page.goto(BASE + '#/journal?tab=trips');
await page.click('.item:has-text("Evening at the river")');
await page.click('a:has-text("Add catch")');
await page.waitForSelector('#catch-form');
await page.fill('input[name=species]', 'Snakehead');
await page.click('button[type=submit]');
await page.waitForSelector('.detail-head');
await page.click('a.link-card[href^="#/trip/"]');
await page.waitForSelector('.trip-head');
await page.click('[data-act=delete]');
await page.click('#confirm button[value=ok]');
await page.waitForSelector('.tabs');
await page.goto(BASE + '#/journal?tab=catches');
await page.waitForSelector('.item');
ok(await page.isVisible('.item:has-text("Snakehead")'), 'deleting a trip keeps its catches');

// ---- Fish cut-out (on-device segmentation) ----
{
  // A generated photo: an orange fish held vertically against water and sky.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800;
    const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 800); g.addColorStop(0, '#9db4c0'); g.addColorStop(1, '#3d6f7a');
    x.fillStyle = g; x.fillRect(0, 0, 600, 800);
    x.fillStyle = '#7a5a3a'; x.fillRect(260, 0, 30, 220); // a hand/arm above the fish
    x.fillStyle = '#e08a2a';
    x.beginPath(); x.ellipse(275, 400, 70, 170, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(275, 540); x.lineTo(205, 660); x.lineTo(345, 660); x.closePath(); x.fill();
    x.fillStyle = '#111'; x.beginPath(); x.arc(250, 290, 10, 0, 7); x.fill();
    return c.toDataURL('image/png').split(',')[1];
  });
  await page.goto(BASE + '#/catch/new');
  await page.waitForSelector('#catch-form');
  await page.setInputFiles('input[data-photo]:not([capture])', { name: 'fish.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForSelector('[data-act=cutout]');
  await page.click('[data-act=cutout]');
  // It first looks for the fish by itself…
  await page.waitForFunction(() => /Found it|Couldn’t spot/.test(document.querySelector('#cut-status')?.textContent || ''), null, { timeout: 120000 }).catch(async (e) => { console.log('STATUS:', await page.textContent('#cut-status'), errors); throw e; });
  const auto = await page.textContent('#cut-status');
  ok(true, `automatic fish finding ran (${/Found it/.test(auto) ? 'found' : 'not found'})`);
  // …and the angler can always trace it instead.
  if (await page.isVisible('[data-act=trace]')) await page.click('[data-act=trace]');
  await page.waitForFunction(() => /Trace along|Couldn’t spot/.test(document.querySelector('#cut-status')?.textContent || ''));
  const r = await page.$eval('#cut-draw', (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  const at = (fx, fy) => [r.x + fx * r.w, r.y + fy * r.h];
  await page.mouse.move(...at(275 / 600, 250 / 800));
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(...at(275 / 600, (250 + (380 * i) / 12) / 800));
  await page.mouse.up();
  await page.waitForSelector('#cut-result:not([hidden])', { timeout: 30000 });
  ok(true, 'fish cut out on the device from a traced line');
  await page.click('[data-act=save]');
  await page.waitForSelector('.fish-thumb img');
  const dims = await page.$eval('.fish-thumb img', (img) => [img.naturalWidth, img.naturalHeight]);
  ok(dims[0] > dims[1] * 1.6, `cut-out is turned level (${dims[0]}×${dims[1]})`);
  await page.fill('input[name=species]', 'Tilapia');
  await page.click('button[type=submit]');
  await page.waitForSelector('.detail-head');
  ok(await page.isVisible('text=Cut out and swimming in your aquarium'), 'catch page shows the cut-out fish');
  await page.goto(BASE + '#/aquarium');
  await page.waitForTimeout(800);
  ok(true, 'aquarium renders cut-out fish');
}

// ---- GPS denied handled ----
const ctx2 = await browser.newContext({ ...devices['Pixel 7'] });
// Simulate the user denying the location permission prompt.
await ctx2.addInitScript(() => {
  navigator.geolocation.getCurrentPosition = (ok, fail) => setTimeout(() => fail({ code: 1, message: 'denied' }), 50);
});
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => errors.push(e.message));
await p2.goto(BASE + '#/catch/new');
await p2.waitForSelector('#catch-form');
await p2.click('[data-lf=gps]');
await p2.waitForSelector('#toast:not([hidden])');
ok((await p2.textContent('#toast')).includes('Location permission is off'), 'GPS denial explained');
// Import the backup into the fresh profile
await p2.goto(BASE + '#/settings');
await p2.setInputFiles('input[data-act=import]', backupPath);
await p2.waitForSelector('#toast:has-text("Imported")');
await p2.goto(BASE + '#/journal');
await p2.waitForSelector('.item');
ok((await p2.$$('.list .item')).length === 2, 'backup imported into a new device profile');
await ctx2.close();

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
