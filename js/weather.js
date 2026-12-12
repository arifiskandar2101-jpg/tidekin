// Optional weather fill-in from Open-Meteo (free, no key, no account).
// Requires internet and coordinates. Values are suggestions the user can edit.
import { CONFIG } from './config.js';
import { parseLocal } from './ui.js';

export const weatherEnabled = () => CONFIG.weatherLookup !== false;

function codeToWeather(code) {
  if (code === 0 || code === 1) return 'sunny';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'storm';
  if (code >= 51 && code <= 86) return 'rain';
  return '';
}
function windClass(kmh) {
  if (kmh === null || kmh === undefined) return '';
  if (kmh < 6) return 'calm';
  if (kmh < 20) return 'light';
  if (kmh < 39) return 'moderate';
  return 'strong';
}

/** dateStr: 'YYYY-MM-DDTHH:mm' local time. Resolves {weather, airTempC, wind}. Errors: wx-offline | wx-too-old | wx-future | wx-failed */
export async function lookupWeather(lat, lng, dateStr) {
  if (!navigator.onLine) throw new Error('wx-offline');
  const when = parseLocal(dateStr) || new Date();
  const ageDays = (Date.now() - when.getTime()) / 86400000;
  if (ageDays < -1) throw new Error('wx-future');
  const day = dateStr.slice(0, 10);
  const params = `latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&hourly=temperature_2m,weather_code,wind_speed_10m&timezone=auto&start_date=${day}&end_date=${day}`;
  const base = ageDays > 5 ? 'https://archive-api.open-meteo.com/v1/archive' : 'https://api.open-meteo.com/v1/forecast';
  if (ageDays > 365 * 70) throw new Error('wx-too-old');
  let data;
  try {
    const res = await fetch(`${base}?${params}`);
    if (!res.ok) throw new Error();
    data = await res.json();
  } catch {
    throw new Error('wx-failed');
  }
  const h = data && data.hourly;
  if (!h || !Array.isArray(h.time) || !h.time.length) throw new Error('wx-failed');
  const target = `${day}T${String(when.getHours()).padStart(2, '0')}:00`;
  let i = h.time.indexOf(target);
  if (i < 0) i = 0;
  const temp = h.temperature_2m?.[i];
  return {
    weather: codeToWeather(h.weather_code?.[i]),
    airTempC: Number.isFinite(temp) ? Math.round(temp * 10) / 10 : null,
    wind: windClass(h.wind_speed_10m?.[i]),
  };
}
