import { t } from '../i18n.js';
import { html, icon, toast, confirmDialog, selectOptions, fmtDate } from '../ui.js';
import * as store from '../store.js';
import { locationField } from '../components/location-field.js';
import { conditionsFields, readConditions, bindWeather } from '../components/conditions.js';
import { navigate, setLeaveGuard } from '../app.js';

export default {
  id: 'trip-form',
  tab: null,
  back: true,
  title: 'trip.formTitle',
  async render(root, [id]) {
    const editing = id ? store.findTrip(id) : null;
    if (id && !editing) { root.innerHTML = html`<div class="empty"><h3>${t('trip.notFound')}</h3><a class="btn" href="#/journal?tab=trips">${t('nav.journal')}</a></div>`.s; return; }
    document.getElementById('page-title').textContent = t(editing ? 'trip.editTitle' : 'trip.newTitle');
    const now = store.localDateTime(new Date());
    const v = editing || { date: now.slice(0, 10), startTime: now.slice(11, 16), endTime: '', conditions: {} };
    let dirty = false, saving = false;

    root.innerHTML = html`
      <form class="form" id="trip-form" novalidate>
        <p class="muted small">${t('trip.blankOk')}</p>
        <fieldset class="card fields">
          <legend>${icon('boat')} ${t('trip.basics')}</legend>
          <label class="field"><span>${t('trip.title')}</span><input name="title" maxlength="80" value="${v.title || ''}" placeholder="${t('trip.titleHint')}"></label>
          <label class="field"><span>${t('trip.date')} *</span><input type="date" name="date" required value="${v.date}"></label>
          <div class="grid2">
            <label class="field"><span>${t('trip.start')}</span><input type="time" name="startTime" value="${v.startTime || ''}"></label>
            <label class="field"><span>${t('trip.end')}</span><input type="time" name="endTime" value="${v.endTime || ''}"></label>
          </div>
          <label class="field"><span>${t('catch.method')}</span><select name="method">${selectOptions('method', v.method)}</select></label>
        </fieldset>
        <fieldset class="card fields">
          <legend>${icon('pin')} ${t('catch.location')}</legend>
          <div id="loc-field"></div>
        </fieldset>
        ${conditionsFields(v.conditions)}
        <fieldset class="card fields">
          <legend>${t('catch.notes')}</legend>
          <label class="field"><textarea name="notes" rows="3" maxlength="2000" placeholder="${t('trip.notesHint')}">${v.notes || ''}</textarea></label>
        </fieldset>
        <div class="form-actions">
          <a class="btn ghost" href="${editing ? '#/trip/' + editing.id : '#/journal?tab=trips'}">${t('common.cancel')}</a>
          <button class="btn primary" type="submit">${icon('check')} ${t('common.save')}</button>
        </div>
      </form>`.s;

    const form = root.querySelector('#trip-form');
    const f = form.elements;
    const markDirty = () => { dirty = true; };
    const loc = locationField(root.querySelector('#loc-field'), { location: v.location, spotId: v.spotId }, markDirty);
    form.addEventListener('input', markDirty);
    form.addEventListener('change', markDirty);
    bindWeather(form, () => loc.coords(), () => `${f.date.value}T${f.startTime.value || '12:00'}`, markDirty);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (saving) return;
      if (!f.date.value) { f.date.focus(); return; }
      saving = true;
      try {
        const l = loc.get();
        let spotId = l.spotId;
        if (!spotId && l.saveAsSpot && l.location && l.location.lat !== null) {
          spotId = (await store.saveSpot({ name: l.location.name || t('spot.defaultName', { date: fmtDate(f.date.value) }), lat: l.location.lat, lng: l.location.lng })).id;
        }
        const rec = await store.saveTrip({
          id: editing ? editing.id : undefined,
          title: f.title.value.trim(),
          date: f.date.value,
          startTime: f.startTime.value,
          endTime: f.endTime.value,
          method: f.method.value,
          location: l.location,
          spotId,
          conditions: readConditions(form, editing ? editing.conditions : {}),
          notes: f.notes.value.trim(),
        });
        dirty = false;
        setLeaveGuard(null);
        toast(t(editing ? 'trip.updated' : 'trip.saved'));
        navigate('/trip/' + rec.id, { replace: !editing });
      } catch (err) {
        console.error(err);
        toast(t('err.saveFailed'), { ms: 6000 });
      } finally {
        saving = false;
      }
    });

    setLeaveGuard(async () => !dirty || confirmDialog(t('common.discardChanges'), { okText: t('common.discard'), danger: true }));
  },
};
