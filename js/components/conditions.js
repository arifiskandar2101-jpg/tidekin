// Water & weather condition fields shared by catch and trip forms.
import { t } from '../i18n.js';
import { html, icon, selectOptions, tempToDisplay, tempFromInput, tempUnit, inputNum, toast } from '../ui.js';
import { lookupWeather, weatherEnabled } from '../weather.js';

export function conditionsFields(c = {}) {
  return html`
    <fieldset class="card fields">
      <legend>${icon('cloud')} ${t('cond.title')}</legend>
      <div class="grid2">
        <label class="field"><span>${t('cond.weather')}</span><select name="weather">${selectOptions('weather', c.weather)}</select></label>
        <label class="field"><span>${t('cond.airTemp')} (${tempUnit()})</span><input name="airTemp" inputmode="decimal" type="number" step="0.1" min="-40" max="60" value="${inputNum(tempToDisplay(c.airTempC), 1)}"></label>
        <label class="field"><span>${t('cond.wind')}</span><select name="wind">${selectOptions('wind', c.wind)}</select></label>
        <label class="field"><span>${t('cond.tide')}</span><select name="tide">${selectOptions('tide', c.tide)}</select></label>
        <label class="field"><span>${t('cond.waterType')}</span><select name="waterType">${selectOptions('waterType', c.waterType)}</select></label>
        <label class="field"><span>${t('cond.waterClarity')}</span><select name="waterClarity">${selectOptions('waterClarity', c.waterClarity)}</select></label>
        <label class="field"><span>${t('cond.waterTemp')} (${tempUnit()})</span><input name="waterTemp" inputmode="decimal" type="number" step="0.1" min="-5" max="45" value="${inputNum(tempToDisplay(c.waterTempC), 1)}"></label>
      </div>
      ${weatherEnabled() ? html`
        <button type="button" class="btn small ghost" data-act="weather">${icon('cloud')} ${t('cond.fillWeather')}</button>
        <p class="muted small">${t('cond.fillWeatherHint')}</p>` : ''}
    </fieldset>`;
}

export function readConditions(form, prev = {}) {
  const f = form.elements;
  return {
    ...prev,
    weather: f.weather.value,
    airTempC: tempFromInput(f.airTemp.value),
    wind: f.wind.value,
    tide: f.tide.value,
    waterType: f.waterType.value,
    waterClarity: f.waterClarity.value,
    waterTempC: tempFromInput(f.waterTemp.value),
  };
}

/** Wire the weather button. getCoords() → {lat,lng}|null, getDate() → 'YYYY-MM-DDTHH:mm' */
export function bindWeather(form, getCoords, getDate, onFilled) {
  form.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act=weather]');
    if (!btn) return;
    const c = getCoords();
    if (!c) { toast(t('err.wx-nolocation'), { ms: 5000 }); return; }
    btn.disabled = true;
    try {
      const w = await lookupWeather(c.lat, c.lng, getDate());
      const f = form.elements;
      if (w.weather) f.weather.value = w.weather;
      if (w.wind) f.wind.value = w.wind;
      if (w.airTempC !== null) f.airTemp.value = inputNum(tempToDisplay(w.airTempC), 1);
      toast(t('cond.weatherFilled'));
      onFilled && onFilled();
    } catch (err) {
      toast(t('err.' + err.message), { ms: 5000 });
    } finally {
      btn.disabled = false;
    }
  });
}
