// New / edit catch.
import { t, getLang } from '../i18n.js';
import {
  html, raw, icon, toast, confirmDialog, selectOptions, inputNum,
  weightToDisplay, weightFromInput, lengthToDisplay, lengthFromInput, weightUnit, lengthUnit, fmtDate,
} from '../ui.js';
import * as store from '../store.js';
import { SPECIES, matchSpecies, speciesLabel } from '../species.js';
import { processPhoto } from '../photos.js';
import { identifyConfigured, identifyPhoto, identifyServiceName } from '../identify.js';
import { locationField } from '../components/location-field.js';
import { fishPanel } from '../components/fish-panel.js';
import { conditionsFields, readConditions, bindWeather } from '../components/conditions.js';
import { navigate, setLeaveGuard } from '../app.js';
import { OPTIONS } from '../options.js';

const DRAFT_KEY = 'tidekin.draft.catch';
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch { return null; } };
const writeDraft = (d) => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ } };
const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } };
export const draftPhotoId = () => (readDraft() || {}).photoId || null;

export default {
  id: 'catch-form',
  tab: null,
  back: true,
  title: 'catch.formTitle',
  async render(root, [id], query) {
    const editing = id ? store.findCatch(id) : null;
    if (id && !editing) { root.innerHTML = html`<div class="empty"><h3>${t('catch.notFound')}</h3><a class="btn" href="#/journal">${t('nav.journal')}</a></div>`.s; return; }
    document.getElementById('page-title').textContent = t(editing ? 'catch.editTitle' : 'catch.newTitle');

    const draft = !editing ? readDraft() : null;
    const lang = getLang();
    const base = editing || {
      date: store.localDateTime(new Date()),
      outcome: 'kept',
      tripId: query.get('trip') || null,
      spotId: store.findSpot(query.get('spot')) ? query.get('spot') : null,
      conditions: {},
    };
    // Default trip: one on the same day, if any.
    if (!editing && !base.tripId) {
      const today = base.date.slice(0, 10);
      const sameDay = store.state.trips.find((tr) => tr.date === today);
      if (sameDay) base.tripId = sameDay.id;
    }
    const v = draft ? { ...base, ...draft.values } : base;
    let photoId = draft ? draft.photoId : (editing ? editing.photoId : null);
    let idSource = draft ? draft.idSource || 'manual' : (editing ? editing.idSource : 'manual');
    let dirty = false;
    let saving = false;

    const customSpecies = [...new Set(store.state.catches.filter((c) => !c.speciesKey && c.species).map((c) => c.species))];
    const recent = [...new Map(store.state.catches.map((c) => [c.speciesKey || c.species, c])).values()].slice(0, 6);
    const baits = [...new Set(store.state.catches.map((c) => c.bait).filter(Boolean))].slice(0, 30);
    const speciesValue = v.speciesKey ? speciesLabel(v, lang) : (v.species || '');

    root.innerHTML = html`
      <form class="form" id="catch-form" novalidate>
        ${draft ? html`<div class="notice">${icon('info')}<span>${t('catch.draftRestored')}</span><button type="button" class="btn small ghost" data-act="discard">${t('catch.discardDraft')}</button></div>` : ''}

        <section class="card photo-card">
          <div class="photo-preview" id="photo-preview"></div>
          <div class="row wrap">
            <label class="btn">${icon('camera')} ${t('catch.takePhoto')}<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
            <label class="btn ghost">${icon('image')} ${t('catch.choosePhoto')}<input type="file" accept="image/*" data-photo hidden></label>
            <button type="button" class="btn ghost" data-act="remove-photo" hidden>${icon('trash')} ${t('catch.removePhoto')}</button>
          </div>
          <div id="fish-panel"></div>
          <div id="id-panel"></div>
        </section>

        <fieldset class="card fields">
          <legend>${icon('fish')} ${t('catch.basics')}</legend>
          <label class="field">
            <span>${t('catch.species')} *</span>
            <input name="species" list="species-list" required maxlength="80" value="${speciesValue}" placeholder="${t('catch.speciesHint')}" autocomplete="off">
            <small class="hint" id="species-match"></small>
          </label>
          <datalist id="species-list">
            ${SPECIES.map((s) => html`<option value="${s[lang]}">${s.sci}</option>`)}
            ${customSpecies.map((s) => html`<option value="${s}"></option>`)}
          </datalist>
          ${recent.length ? html`<div class="chips" aria-label="${t('catch.recentSpecies')}">${recent.map((c) => html`<button type="button" class="chip" data-species="${speciesLabel(c, lang)}">${speciesLabel(c, lang)}</button>`)}</div>` : ''}
          <p class="err" id="species-err" hidden>${t('catch.speciesRequired')}</p>

          <label class="field"><span>${t('catch.date')}</span><input type="datetime-local" name="date" required value="${v.date}"></label>

          <div class="field">
            <span>${t('catch.outcome')}</span>
            <div class="segmented" role="radiogroup">
              ${OPTIONS.outcome.map((o) => html`<label><input type="radio" name="outcome" value="${o}" ${v.outcome === o ? raw('checked') : ''}><span>${t('outcome.' + o)}</span></label>`)}
            </div>
          </div>

          <div class="grid2">
            <label class="field"><span>${icon('scale')} ${t('catch.weight')} (${weightUnit()})</span><input name="weight" type="number" inputmode="decimal" step="0.01" min="0" max="2000" value="${inputNum(weightToDisplay(v.weightKg))}"></label>
            <label class="field"><span>${icon('ruler')} ${t('catch.length')} (${lengthUnit()})</span><input name="length" type="number" inputmode="decimal" step="0.1" min="0" max="2000" value="${inputNum(lengthToDisplay(v.lengthCm), 1)}"></label>
          </div>
          <p class="err" id="measure-err" hidden>${t('catch.badMeasure')}</p>
        </fieldset>

        <fieldset class="card fields">
          <legend>${icon('hook')} ${t('catch.tackle')}</legend>
          <label class="field"><span>${t('catch.bait')}</span><input name="bait" list="bait-list" maxlength="80" value="${v.bait || ''}" placeholder="${t('catch.baitHint')}" autocomplete="off"></label>
          <datalist id="bait-list">${baits.map((b) => html`<option value="${b}"></option>`)}</datalist>
          <label class="field"><span>${t('catch.method')}</span><select name="method">${selectOptions('method', v.method)}</select></label>
          <label class="field"><span>${t('catch.trip')}</span>
            <select name="tripId">
              <option value="">${t('catch.noTrip')}</option>
              ${store.state.trips.map((tr) => html`<option value="${tr.id}" ${tr.id === v.tripId ? raw('selected') : ''}>${tr.title || t('trip.untitled')} · ${fmtDate(tr.date)}</option>`)}
            </select>
          </label>
        </fieldset>

        <fieldset class="card fields">
          <legend>${icon('pin')} ${t('catch.location')}</legend>
          <div id="loc-field"></div>
        </fieldset>

        ${conditionsFields(v.conditions)}

        <fieldset class="card fields">
          <legend>${t('catch.notes')}</legend>
          <label class="field"><textarea name="notes" rows="3" maxlength="2000" placeholder="${t('catch.notesHint')}">${v.notes || ''}</textarea></label>
        </fieldset>

        <div class="form-actions">
          <a class="btn ghost" href="${editing ? '#/catch/' + editing.id : '#/'}" data-act="cancel">${t('common.cancel')}</a>
          <button class="btn primary" type="submit">${icon('check')} ${t('common.save')}</button>
        </div>
      </form>`.s;

    const form = root.querySelector('#catch-form');
    const f = form.elements;
    const loc = locationField(root.querySelector('#loc-field'), draft ? draft.loc || {} : { location: v.location, spotId: v.spotId }, () => markDirty());

    function snapshot() {
      return {
        values: {
          species: f.species.value, speciesKey: null, date: f.date.value, outcome: f.outcome.value,
          weightKg: weightFromInput(f.weight.value), lengthCm: lengthFromInput(f.length.value),
          bait: f.bait.value, method: f.method.value, tripId: f.tripId.value || null, notes: f.notes.value,
          conditions: readConditions(form, v.conditions),
        },
        loc: loc.get(),
        photoId,
        idSource,
        savedAt: new Date().toISOString(),
      };
    }
    let draftTimer;
    function markDirty() {
      dirty = true;
      if (!editing) { clearTimeout(draftTimer); draftTimer = setTimeout(() => writeDraft(snapshot()), 400); }
    }

    // ----- Species match hint -----
    function updateMatch() {
      const m = matchSpecies(f.species.value);
      root.querySelector('#species-match').textContent = m ? `✓ ${m[lang]} · ${m.sci}` : (f.species.value.trim() ? t('catch.customSpecies') : '');
    }
    updateMatch();

    // ----- Photo -----
    async function renderPhoto() {
      const box = root.querySelector('#photo-preview');
      const url = photoId ? await store.photoURL(photoId, 'full') : null;
      box.innerHTML = url
        ? html`<img src="${url}" alt="${t('catch.photoAlt')}">`.s
        : html`<div class="photo-empty">${icon('camera')}<span>${t('catch.noPhoto')}</span></div>`.s;
      root.querySelector('[data-act=remove-photo]').hidden = !photoId;
      fishPanel(root.querySelector('#fish-panel'), photoId);
      renderIdPanel();
    }

    function renderIdPanel(results, state = 'idle') {
      const panel = root.querySelector('#id-panel');
      if (!identifyConfigured()) {
        panel.innerHTML = html`<div class="notice subtle">${icon('info')}<span>${t('id.notConfigured')}</span></div>`.s;
        return;
      }
      if (!photoId) { panel.innerHTML = ''; return; }
      panel.innerHTML = html`
        <div class="id-box">
          <button type="button" class="btn small" data-act="identify" ${state === 'busy' ? raw('disabled') : ''}>${icon('sparkle')} ${state === 'busy' ? t('id.working') : t('id.identify')}</button>
          ${results ? (results.length ? html`
            <p class="small">${t('id.suggestionsFrom', { name: identifyServiceName() })}</p>
            <div class="chips">${results.map((r) => html`<button type="button" class="chip" data-id-species="${r.species}">${r.species}${r.confidence !== null ? html` <small>${Math.round(r.confidence * 100)}%</small>` : ''}</button>`)}</div>
            <p class="muted small">${t('id.checkIt')}</p>` : html`<p class="small">${t('id.noResults')}</p>`) : ''}
        </div>`.s;
    }

    form.addEventListener('change', async (e) => {
      if (e.target.matches('[data-photo]')) {
        const file = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!file) return;
        const box = root.querySelector('#photo-preview');
        box.innerHTML = html`<div class="photo-empty"><div class="spinner"></div><span>${t('catch.processing')}</span></div>`.s;
        try {
          const { full, thumb } = await processPhoto(file);
          const old = photoId;
          photoId = await store.savePhoto(full, thumb);
          // A photo picked in this form session but replaced again is never referenced.
          if (old && (!editing || old !== editing.photoId)) await store.deletePhoto(old);
          idSource = 'manual';
          markDirty();
        } catch (err) {
          toast(t(err.message === 'photo-unreadable' ? 'err.photoUnreadable' : 'err.photoFailed'), { ms: 6000 });
        }
        renderPhoto();
        return;
      }
      markDirty();
    });
    form.addEventListener('input', (e) => {
      if (e.target.name === 'species') { idSource = 'manual'; updateMatch(); root.querySelector('#species-err').hidden = true; }
      markDirty();
    });

    form.addEventListener('click', async (e) => {
      const chip = e.target.closest('[data-species]');
      if (chip) { f.species.value = chip.dataset.species; idSource = 'manual'; updateMatch(); markDirty(); return; }
      const idChip = e.target.closest('[data-id-species]');
      if (idChip) {
        const m = matchSpecies(idChip.dataset.idSpecies);
        f.species.value = m ? m[lang] : idChip.dataset.idSpecies;
        idSource = 'service';
        updateMatch(); markDirty();
        toast(t('id.applied'));
        return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'remove-photo') {
        if (photoId && (!editing || photoId !== editing.photoId)) await store.deletePhoto(photoId);
        photoId = null;
        markDirty();
        renderPhoto();
      } else if (act === 'identify') {
        renderIdPanel(null, 'busy');
        try {
          const rec = await store.getPhoto(photoId);
          renderIdPanel(await identifyPhoto(rec.blob));
        } catch (err) {
          renderIdPanel();
          toast(t('err.' + err.message), { ms: 5000 });
        }
      } else if (act === 'discard') {
        const pid = (readDraft() || {}).photoId;
        clearDraft();
        if (pid) await store.deletePhoto(pid);
        dirty = false;
        setLeaveGuard(null);
        navigate('/catch/new', { replace: true });
      } else if (act === 'cancel' && !editing) {
        // Cancelling a new catch drops its draft.
        const pid = photoId;
        clearDraft();
        dirty = false;
        if (pid) await store.deletePhoto(pid);
      }
    });

    bindWeather(form, () => loc.coords(), () => f.date.value, markDirty);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saving) return;
      const species = f.species.value.trim();
      const weightKg = weightFromInput(f.weight.value), lengthCm = lengthFromInput(f.length.value);
      let ok = true;
      root.querySelector('#species-err').hidden = Boolean(species);
      if (!species) ok = false;
      const badMeasure = (f.weight.value && (weightKg === null || weightKg < 0 || weightKg > 1000)) || (f.length.value && (lengthCm === null || lengthCm < 0 || lengthCm > 1000));
      root.querySelector('#measure-err').hidden = !badMeasure;
      if (badMeasure) ok = false;
      if (!f.date.value) ok = false;
      if (!ok) { form.querySelector('.err:not([hidden])')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

      saving = true;
      try {
        const l = loc.get();
        let spotId = l.spotId;
        if (!spotId && l.saveAsSpot && l.location && l.location.lat !== null) {
          const spot = await store.saveSpot({ name: l.location.name || t('spot.defaultName', { date: fmtDate(f.date.value) }), lat: l.location.lat, lng: l.location.lng });
          spotId = spot.id;
        }
        const m = matchSpecies(species);
        const rec = await store.saveCatch({
          id: editing ? editing.id : undefined,
          species: m ? m.en : species,
          speciesKey: m ? m.key : null,
          photoId,
          date: f.date.value,
          weightKg, lengthCm,
          bait: f.bait.value.trim(),
          method: f.method.value,
          outcome: f.outcome.value,
          location: l.location,
          spotId,
          tripId: f.tripId.value || null,
          conditions: readConditions(form, editing ? editing.conditions : {}),
          notes: f.notes.value.trim(),
          idSource,
        });
        if (!editing) clearDraft();
        dirty = false;
        setLeaveGuard(null);
        toast(t(editing ? 'catch.updated' : 'catch.saved'));
        navigate('/catch/' + rec.id, { replace: !editing });
      } catch (err) {
        console.error(err);
        toast(t('err.saveFailed'), { ms: 6000 });
      } finally {
        saving = false;
      }
    });

    // Editing: confirm before throwing away changes. New catches keep a draft instead.
    setLeaveGuard(async () => {
      if (!dirty || !editing) return true;
      const leave = await confirmDialog(t('common.discardChanges'), { okText: t('common.discard'), danger: true });
      if (leave && photoId && photoId !== editing.photoId) await store.deletePhoto(photoId);
      return leave;
    });

    const flush = () => { if (dirty && !editing) { clearTimeout(draftTimer); writeDraft(snapshot()); } };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);

    renderPhoto();
    return () => {
      flush();
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
    };
  },
};
