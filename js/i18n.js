import en from './locales/en.js';
import ms from './locales/ms.js';
import zh from './locales/zh.js';

export const LOCALES = { en, ms, zh };
export const LANG_NAMES = { en: 'English', ms: 'Bahasa Melayu', zh: '中文' };
const INTL = { en: 'en-GB', ms: 'ms-MY', zh: 'zh-CN' };

let lang = 'en';
export function setLang(l) {
  lang = LOCALES[l] ? l : 'en';
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : lang;
}
export const getLang = () => lang;
export const intlLocale = () => INTL[lang];

/** t('key', {n: 2}) — uses key_one / key_other in English when n is given. */
export function t(key, params) {
  const dict = LOCALES[lang];
  let s;
  if (params && typeof params.n === 'number') {
    const form = new Intl.PluralRules(INTL[lang]).select(params.n);
    s = dict[key + '_' + form] ?? dict[key + '_other'] ?? en[key + '_' + form] ?? en[key + '_other'];
  }
  s = s ?? dict[key] ?? en[key];
  if (s === undefined) {
    console.warn('Missing translation', key);
    return key;
  }
  if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? params[k] : m));
  return s;
}

/** Apply translations to static markup: data-i18n="key" (text) and data-i18n-attr="attr:key;attr2:key2". */
export function translateDOM(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    for (const pair of el.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':');
      if (attr && key) el.setAttribute(attr.trim(), t(key.trim()));
    }
  });
}
