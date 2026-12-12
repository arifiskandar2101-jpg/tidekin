// Small UI helpers: safe HTML templates, formatting, toasts, dialogs.
import { t, intlLocale } from './i18n.js';
import * as settings from './settings.js';
import { OPTIONS } from './options.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Raw(s);

function part(v) {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(part).join('');
  return esc(v);
}

/** Tagged template: interpolated values are escaped unless wrapped in raw() or produced by html``. */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s + (i < vals.length ? part(vals[i]) : ''); });
  return new Raw(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- Formatting ----------
export function parseLocal(s) {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
}
export function fmtDate(s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const d = parseLocal(s);
  return d ? new Intl.DateTimeFormat(intlLocale(), opts).format(d) : '';
}
export function fmtDateTime(s) {
  const d = parseLocal(s);
  return d ? new Intl.DateTimeFormat(intlLocale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d) : '';
}
export const fmtNum = (n, max = 1) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: max }).format(n);

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;
export function weightToDisplay(kg) {
  if (kg === null || kg === undefined) return null;
  return settings.get().units.weight === 'lb' ? kg / KG_PER_LB : kg;
}
export function weightFromInput(v) {
  if (v === '' || v === null || v === undefined || !Number.isFinite(+v)) return null;
  return settings.get().units.weight === 'lb' ? +v * KG_PER_LB : +v;
}
export function lengthToDisplay(cm) {
  if (cm === null || cm === undefined) return null;
  return settings.get().units.length === 'in' ? cm / CM_PER_IN : cm;
}
export function lengthFromInput(v) {
  if (v === '' || v === null || v === undefined || !Number.isFinite(+v)) return null;
  return settings.get().units.length === 'in' ? +v * CM_PER_IN : +v;
}
export function tempToDisplay(c) {
  if (c === null || c === undefined) return null;
  return settings.get().units.temp === 'f' ? c * 9 / 5 + 32 : c;
}
export function tempFromInput(v) {
  if (v === '' || v === null || v === undefined || !Number.isFinite(+v)) return null;
  return settings.get().units.temp === 'f' ? (+v - 32) * 5 / 9 : +v;
}
export const weightUnit = () => t('unit.' + settings.get().units.weight);
export const lengthUnit = () => t('unit.' + settings.get().units.length);
export const tempUnit = () => (settings.get().units.temp === 'f' ? '°F' : '°C');
export const fmtWeight = (kg) => (kg === null || kg === undefined ? '' : `${fmtNum(weightToDisplay(kg), 2)} ${weightUnit()}`);
export const fmtLength = (cm) => (cm === null || cm === undefined ? '' : `${fmtNum(lengthToDisplay(cm), 1)} ${lengthUnit()}`);
export const fmtTemp = (c) => (c === null || c === undefined ? '' : `${fmtNum(tempToDisplay(c), 1)}${tempUnit()}`);
export const inputNum = (n, max = 2) => (n === null || n === undefined ? '' : String(Math.round(n * 10 ** max) / 10 ** max));
export const fmtCoords = (lat, lng) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

// ---------- Toast ----------
let toastTimer;
export function toast(msg, { action, onAction, ms = 3500 } = {}) {
  const el = document.getElementById('toast');
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = msg;
  el.appendChild(span);
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-action';
    b.textContent = action;
    b.onclick = () => { hide(); onAction && onAction(); };
    el.appendChild(b);
  }
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(toastTimer);
  const hide = () => { el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 250); };
  if (ms) toastTimer = setTimeout(hide, ms);
}

// ---------- Dialogs ----------
export function confirmDialog(message, { okText, danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = document.getElementById('confirm');
    dlg.querySelector('.confirm-msg').textContent = message;
    const ok = dlg.querySelector('[value=ok]');
    ok.textContent = okText || t('common.ok');
    ok.className = danger ? 'btn danger' : 'btn primary';
    dlg.querySelector('[value=cancel]').textContent = t('common.cancel');
    dlg.returnValue = '';
    dlg.onclose = () => resolve(dlg.returnValue === 'ok');
    dlg.showModal();
  });
}

/** Generic modal sheet. Returns {el, close}. content: Raw html. */
export function openSheet(content, { onClose, className = '' } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet ' + className;
  dlg.innerHTML = content.s;
  document.body.appendChild(dlg);
  const close = () => { if (dlg.open) dlg.close(); };
  dlg.addEventListener('close', () => { onClose && onClose(); dlg.remove(); });
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close();
    if (e.target.closest('[data-close]')) close();
  });
  dlg.showModal();
  return { el: dlg, close };
}

export function icon(name, cls = '') {
  return raw(`<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`);
}

export function emptyState(iconName, title, body, actionHtml) {
  return html`<div class="empty">${icon(iconName, 'empty-icon')}<h3>${title}</h3>${body ? html`<p>${body}</p>` : ''}${actionHtml || ''}</div>`;
}

export function selectOptions(group, value, { blank = true } = {}) {
  return html`${blank ? html`<option value="">${t('common.notSet')}</option>` : ''}${OPTIONS[group].map((v) => html`<option value="${v}" ${v === value ? raw('selected') : ''}>${t(group + '.' + v)}</option>`)}`;
}

/** Ask for a short text value in a sheet. Resolves the trimmed text, or null if cancelled. */
export function promptText(title, { label = '', value = '', okText } = {}) {
  return new Promise((resolve) => {
    let result = null;
    const sheet = openSheet(html`
      <form class="sheet-body" method="dialog">
        <div class="sheet-grip"></div>
        <h2>${title}</h2>
        <label class="field"><span>${label}</span><input name="v" maxlength="80" required value="${value}" autocomplete="off"></label>
        <div class="row end">
          <button type="button" class="btn ghost" data-close>${t('common.cancel')}</button>
          <button class="btn primary">${okText || t('common.save')}</button>
        </div>
      </form>`, { onClose: () => resolve(result) });
    const form = sheet.el.querySelector('form');
    const input = form.elements.v;
    setTimeout(() => input.focus(), 50);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      result = v;
      sheet.close();
    });
  });
}
