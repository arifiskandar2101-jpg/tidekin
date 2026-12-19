import { t, getLang } from '../i18n.js';
import { html, icon, fmtWeight, fmtDate, toast } from '../ui.js';
import * as store from '../store.js';
import * as settings from '../settings.js';
import { computeProgress } from '../progress.js';
import { levelCard, challengeList } from './progress.js';
import { catchCard, tripCard, hydratePhotos } from './journal.js';
import { installState, promptInstall, onInstallChange } from '../pwa.js';
import { speciesLabel } from '../species.js';
import { isBackupDue, downloadBackup, snoozeBackupReminder } from '../backup.js';

function greeting() {
  const h = new Date().getHours();
  return t(h < 5 ? 'home.night' : h < 12 ? 'home.morning' : h < 18 ? 'home.afternoon' : 'home.evening');
}

export default {
  id: 'home',
  tab: 'home',
  title: null,
  async render(root) {
    const s = store.state;
    const p = computeProgress(s.catches, s.trips);
    const lang = getLang();
    const biggest = s.catches.filter((c) => c.outcome !== 'lost' && c.weightKg !== null).sort((a, b) => b.weightKg - a.weightKg)[0];
    const lastTrip = s.trips[0];

    function render() {
      const inst = installState();
      const showWelcome = !settings.get().welcomeDismissed;
      root.innerHTML = html`
        <section class="hello">
          <h2>${greeting()}</h2>
          <p class="muted">${s.catches.length || s.trips.length ? t('home.summary', { catches: p.stats.catches, trips: p.stats.trips }) : t('home.firstTime')}</p>
        </section>

        ${showWelcome ? html`
          <section class="card welcome">
            <button class="icon-btn close" data-act="dismiss-welcome" aria-label="${t('common.close')}">${icon('x')}</button>
            <h3>${t('home.welcomeTitle')}</h3>
            <p>${t('home.welcomeBody')}</p>
          </section>` : ''}

        ${!showWelcome && isBackupDue() ? html`
          <section class="card backup-card">
            ${icon('download')}
            <span><strong>${t('home.backupTitle')}</strong><small>${t('home.backupBody')}</small></span>
            <div class="row">
              <button class="btn small ghost" data-act="backup-later">${t('home.backupLater')}</button>
              <button class="btn small primary" data-act="backup-now">${t('home.backupNow')}</button>
            </div>
          </section>` : ''}

        <div class="quick">
          <a class="quick-btn primary" href="#/catch/new">${icon('camera')}<span>${t('log.catch')}</span></a>
          <a class="quick-btn" href="#/trip/new">${icon('boat')}<span>${t('log.trip')}</span></a>
        </div>

        ${levelCard(p, { compact: true })}

        <section class="card stat-row">
          <div><strong>${p.stats.catches}</strong><small>${t('stats.catches')}</small></div>
          <div><strong>${p.stats.species}</strong><small>${t('stats.species')}</small></div>
          <div><strong>${p.stats.trips}</strong><small>${t('stats.trips')}</small></div>
          <div><strong>${p.stats.released}</strong><small>${t('stats.released')}</small></div>
        </section>

        ${biggest ? html`<a class="card link-card" href="#/catch/${biggest.id}">${icon('scale')}<span><small>${t('home.biggest')}</small><strong>${speciesLabel(biggest, lang)}</strong> · ${fmtWeight(biggest.weightKg)} · ${fmtDate(biggest.date)}</span>${icon('chevron')}</a>` : ''}

        <section class="card">
          <div class="row between"><h3>${icon('wave')} ${t('progress.challenges')}</h3><a class="small" href="#/progress">${t('common.seeAll')}</a></div>
          ${challengeList(p)}
        </section>

        <section class="card">
          <div class="row between"><h3>${icon('fish')} ${t('home.recent')}</h3>${s.catches.length ? html`<a class="small" href="#/journal">${t('common.seeAll')}</a>` : ''}</div>
          ${s.catches.length ? html`<div class="list">${s.catches.slice(0, 4).map(catchCard)}</div>` : html`<p class="muted">${t('home.noCatches')}</p>`}
        </section>

        ${lastTrip ? html`<section class="card"><h3>${icon('boat')} ${t('home.lastTrip')}</h3><div class="list">${tripCard(lastTrip)}</div></section>` : ''}

        ${inst === 'available' ? html`
          <section class="card install-card">${icon('install')}<span><strong>${t('install.title')}</strong><small>${t('install.body')}</small></span><button class="btn small primary" data-act="install">${t('install.button')}</button></section>`
        : inst === 'ios' ? html`<section class="card install-card">${icon('install')}<span><strong>${t('install.title')}</strong><small>${t('install.ios')}</small></span></section>` : ''}
      `.s;
      hydratePhotos(root);
    }
    render();

    root.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'dismiss-welcome') { settings.update({ welcomeDismissed: true }); render(); }
      if (act === 'install') { await promptInstall(); render(); }
      if (act === 'backup-later') { snoozeBackupReminder(); render(); }
      if (act === 'backup-now') {
        const btn = e.target.closest('button');
        btn.disabled = true;
        try {
          await downloadBackup();
          toast(t('settings.exported'));
          render();
        } catch (err) {
          console.error(err);
          toast(t('err.saveFailed'));
          btn.disabled = false;
        }
      }
    });
    return onInstallChange(render);
  },
};
