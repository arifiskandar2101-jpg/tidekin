# TIDEKIN — fishing journal

TIDEKIN is an offline-first fishing journal that runs in the browser and installs as an app (PWA) on phones and desktops. Log catches and trips, see them on a map, watch your catches swim in your own aquarium, and level up from real fishing.

There is no account, no server and no cloud sync. **All data stays on the device** (IndexedDB), and you can export and import backups.

## Features

| Area | What works |
| --- | --- |
| **Catch log** | Species (built-in list of ~30 species named in English, Malay and Chinese, or any species you type), photo (camera or gallery, shrunk on the device), date and time, weight, length, bait or lure, fishing method, outcome (kept / released / got away), trip, location, water and weather conditions, notes. Validation, editing, deletion. An unsaved new catch is kept as a draft and restored if the app is closed or reloaded, for example when the phone's camera app takes over. |
| **Trips** | Title, date, start and end time, method, location, conditions, notes. Trips with no catches are first-class (and earn XP). Add catches from a trip. Deleting a trip keeps its catches. |
| **Journal** | Catches and trips tabs, search, filter by outcome and species, sort (newest, oldest, heaviest, longest), grouped by month. |
| **Map** | Leaflet + OpenStreetMap. Catch markers (grouped when at the same place, coloured by outcome) and saved-spot pins, layer toggles, "my location", tap-to-add spot, "log catch here". |
| **Locations** | GPS (with clear messages when it's denied, unavailable, too slow or needs HTTPS), pick on map, coordinates typed by hand (comma or dot decimals), place name, and saved spots. Deleting a spot keeps its location on the catches and trips that used it. |
| **Conditions** | Weather, air temperature, wind, tide, water type, clarity, water temperature, moon phase (computed on the device). Optional "Fill weather from internet" button (Open-Meteo, see below). |
| **Aquarium** | Each catch swims as a fish. **Fish cut-out:** TIDEKIN finds the fish in a catch photo by itself, on the phone. An image classifier (EfficientNet-Lite0, which knows many fish) works out where the fish is by hiding parts of the photo. A segmentation model (Magic Touch) then cuts out candidates there. Candidates that take in a face (found by a small face detector) are dropped. Things attached to the ends, such as a lip-gripper, a hand or a sleeve, are trimmed by colour. The cut-out is then turned level with the head facing right and the back up, judged from the tail's shape and the darker back. The first time, open *Cut out the fish* on a catch. You see what it picked and can save it, flip it, or *Trace it myself* (draw along the fish from head to tail). Once the tool is on the phone, new catch photos are cut out automatically. Your photo never leaves the phone. The tool (about 23 MB) downloads the first time it's used, then works offline. Photos that haven't been cut out yet form a fish-shaped body as before, with their average colour tinting the tail and fins. Without one, the fish gets a species tint. Fish size follows the length you logged. Tap a fish to open the catch, or tap the water to drop food the fish swim to. Filters: all, kept, released, with photos. A Calm mode slows everything down (it's on by default when the system asks for reduced motion). Fish you lost stay out of the tank: they got away. |
| **Photo identification** | Honest by design. No service is configured by default, and the form says so plainly and asks you to choose the species. If you connect a service (below), its suggestions appear as labelled chips with confidence and you pick or correct them. Catches record whether the species came from you or from a suggestion. |
| **Progress** | XP, 10 level titles, 16 achievements and 4 monthly challenges. Everything is **recalculated from saved catches and trips** every time, so edits and deletions are always reflected. Rules are shown in the app. |
| **Languages** | English, Bahasa Melayu and 中文 throughout, including species names, dates and numbers. Detected from the device on first run; change it in Settings. |
| **Settings** | Language, theme (auto/light/dark), units (kg/lb, cm/in, °C/°F; data is always stored in metric), install, offline status, saved map tiles, storage usage, persistent storage request, export and import backup, delete all data (asks twice). |
| **PWA / offline** | Installable (manifest, icons, maskable icon, shortcuts). A service worker stores the whole app for offline use. Map tiles you've viewed are kept for offline use (up to 2,000 tiles). Logging, browsing, the aquarium and progress all work with no connection. When a new version is ready, an "Update" prompt appears; the app never reloads on its own mid-entry. |

## Running it

No build step and no dependencies. Any static file server works.

```bash
npm start
```

Then open http://localhost:8080. `localhost` counts as a secure context, so GPS, the service worker and offline mode all work locally.

To try it on your phone over your local network, the phone needs **HTTPS** for GPS, install and offline mode. Use a tunnel such as `npx localtunnel --port 8080`, or deploy (below).

## Installing as an app

TIDEKIN has to be served over **HTTPS** to install. Free static hosts work well: GitHub Pages, Netlify, Cloudflare Pages or Vercel. Upload the repository as it is (there's no build).

- **Android (Chrome, Edge, Samsung Internet):** open the site, then tap **Install** on the TIDEKIN home screen or in Settings, or use the browser menu, "Install app".
- **iPhone / iPad (Safari):** Share → **Add to Home Screen**. The app shows these instructions itself on iOS.
- **Desktop (Chrome / Edge):** the install icon in the address bar, or **Install** in Settings.

## Things that need outside setup

None of these are required. The app is fully usable without them.

### Fish photo identification (off by default)

TIDEKIN doesn't ship an identification model and never shows invented results. To enable suggestions you need a service that can identify fish from a photo. The options all involve something outside this repository:

- a **vision-capable AI API** (for example Claude, or another provider's vision model). These are **paid and need an API key**;
- a **self-hosted image classifier** trained on fish species;
- another species-ID service you have access to.

**Never put an API key in this front-end code**, because anyone could read it. Put a small server or serverless function (Cloudflare Worker, Netlify/Vercel function and so on) in between to hold the key. Then set the endpoint in `js/config.js`:

```js
identifyEndpoint: 'https://your-worker.example.com/identify',
identifyServiceName: 'My fish ID',
```

Contract: TIDEKIN sends `POST` with `multipart/form-data` field **`image`** (a JPEG of at most 1600 px) and expects:

```json
{ "results": [ { "species": "Barramundi", "scientificName": "Lates calcarifer", "confidence": 0.82 } ] }
```

The endpoint must allow CORS from your TIDEKIN origin. Results are shown only as suggestions; the angler always confirms or corrects them. If the service is offline or fails, the app says so and manual entry keeps working. Bump the version in `sw.js` and `js/version.js` after changing the config so installed apps pick it up.

### Weather fill-in (on, uses a free service)

The "Fill weather from internet" button calls **[Open-Meteo](https://open-meteo.com/)** (free, **no account and no API key**) with the catch's coordinates and time. It runs only when the user taps the button and needs a connection. Open-Meteo's free tier is for non-commercial use; for commercial use, check their terms. Set `weatherLookup: false` in `js/config.js` to hide the button.

### Map tiles

Tiles come from the public **OpenStreetMap** tile servers (free, no key). They're fine for personal use under the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/). If TIDEKIN gets many users, switch the URL in `js/mapkit.js` to a tile provider with an appropriate plan.

### Cloud sync

**Not implemented.** Data lives on one device; use **Settings → Export backup / Import backup** to move or protect it. Import merges by record and keeps the most recently edited copy; it never deletes anything. Adding sync would need a backend and user accounts.

## Data safety and upgrades

- Data is stored in IndexedDB (`tidekin` database: `catches`, `trips`, `spots`, `photos`, `meta`) and settings in `localStorage` (`tidekin.settings`).
- **Schema changes are migrations, never resets.** `js/db.js` upgrades step by step in `onupgradeneeded` (`if (oldVersion < N) { … }`). Every record carries a version `v` and is *normalised when read* (`js/store.js`): missing fields get defaults and **unknown fields are kept**. Settings are merged over defaults and migrated by `version` (`js/settings.js`).
- Photos are shrunk on the device (1600 px full size, 480 px thumbnail) to save space. Photos picked for a catch that was never saved are cleaned up on the next start (an open draft's photo is kept).
- The app asks the browser for persistent storage. Installing the app makes that more likely to be granted. Exporting backups is still recommended.

## Project structure

```
index.html              App shell, icon sprite, dialogs
manifest.webmanifest    PWA manifest
sw.js                   Service worker (app shell + map tile cache)
css/app.css             All styles (light/dark, mobile first)
js/app.js               Startup, hash router, unsaved-changes guard
js/db.js                IndexedDB + migrations
js/store.js             State, record normalisation, CRUD, backup
js/settings.js          Settings + migration
js/i18n.js, locales/    Translations (en, ms, zh)
js/progress.js          XP, levels, achievements, challenges (derived from data)
js/species.js           Built-in species list (3 languages)
js/photos.js            Photo decode/resize
js/geo.js               GPS with error handling
js/identify.js          Optional photo-ID client (only if configured)
js/weather.js           Optional Open-Meteo lookup
js/moon.js              Moon phase
js/cutout.js            Fish cut-out (automatic fish finding, segmentation → level, transparent sprite)
js/config.js            Optional integrations
js/components/          Location field, conditions fields, cut-out editor, aquarium-fish panel
js/views/               Pages
vendor/leaflet/         Leaflet 1.9.4 (bundled for offline use)
vendor/mediapipe/       MediaPipe Tasks Vision 0.10.35 + Magic Touch, EfficientNet-Lite0 and BlazeFace models (Apache-2.0), loaded on demand
tests/                  Unit tests (node) and end-to-end test (Playwright)
```

## Tests

```bash
npm test
```

This runs the unit tests: every translation key exists in all three languages with matching placeholders, the level maths, progress following saved data (including deletions), monthly challenges, older records upgrading without data loss, the service worker caching every app file, and matching versions.

```bash
npm start
```

```bash
npm run test:e2e
```

Run `npm start` and `npm run test:e2e` in separate terminals. The end-to-end test needs Playwright with Chromium (`npm i -D playwright && npx playwright install chromium`). On a phone-sized screen it logs a catch with a photo, GPS and weather; logs a trip with no catches; and checks the journal, progress, map, aquarium, all three languages, offline loading and logging, draft restore, fish cut-out, backup export and import, spots, the unsaved-edit guard, trip deletion and denied GPS.

## Releasing an update

1. Make the changes.
2. Bump `VERSION` in `sw.js` **and** `APP_VERSION` in `js/version.js` (a unit test checks they match).
3. If you added a file under `js/` or `css/`, add it to `SHELL` in `sw.js` (a unit test checks this too).
4. Deploy. Installed apps show "A new version of TIDEKIN is ready → Update".

## Known limitations

- Photo identification needs your own service (see above).
- No cloud sync or multi-device sharing; use backups.
- Offline maps cover only areas you've already viewed while online.
- HEIC photos may not decode in non-Safari browsers; the app explains this and suggests JPEG or the in-app camera button.
- Tide values are entered by hand (no tide-prediction service is included).
- Automatic fish finding works best when the whole fish is clearly visible, as in a typical "holding up the catch" photo. It can miss a fish that hands split into pieces, keep a few fingers that cover the fish, or lose a fin. In a test on 15 angler photos it gave a clean fish for about half, a partial or messy one for about a quarter, and said it couldn't find the fish for the rest. When it can't, or gets it wrong, *Trace it myself* is always there. It decides which way the fish faces from the tail's shape and the darker back; the flip buttons fix a wrong guess.
