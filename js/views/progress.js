import { t } from '../i18n.js';
import { html, icon, fmtNum, fmtDate } from '../ui.js';
import * as store from '../store.js';
import { computeProgress, XP } from '../progress.js';

export function levelCard(p, { compact = false } = {}) {
  const span = p.levelEnd - p.levelStart;
  const pct = Math.round(((p.xp - p.levelStart) / span) * 100);
  return html`
    <a class="card level-card" href="#/progress">
      <div class="level-badge"><small>${t('progress.level')}</small><strong>${p.level}</strong></div>
      <div class="level-main">
        <strong>${t('level.title.' + p.titleIndex)}</strong>
        <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
        <small class="muted">${t('progress.xpToNext', { xp: fmtNum(p.xp), next: fmtNum(p.levelEnd), left: fmtNum(p.levelEnd - p.xp) })}</small>
      </div>
      ${compact ? icon('chevron') : ''}
    </a>`;
}

export function challengeList(p) {
  return html`<div class="challenges">${p.challenges.map((c) => html`
    <div class="challenge ${c.done ? 'done' : ''}">
      <span class="ch-ico">${c.done ? icon('check') : icon('wave')}</span>
      <span class="ch-main">
        <strong>${t('challenge.' + c.id, { n: c.target })}</strong>
        <span class="bar small"><span style="width:${Math.round((c.value / c.target) * 100)}%"></span></span>
      </span>
      <small class="ch-xp">${c.value}/${c.target} · +${c.xp} XP</small>
    </div>`)}</div>`;
}

function describe(e) {
  if (e.key === 'xp.achievement') return t('xp.achievement', { name: t('ach.' + e.params.id + '.name') });
  if (e.key === 'xp.challenge') return t('xp.challenge', { name: t('challenge.' + e.params.id + '.short'), month: fmtDate(e.params.month + '-01', { month: 'short', year: 'numeric' }) });
  return t(e.key);
}

export default {
  id: 'progress',
  tab: null,
  back: true,
  title: 'nav.progress',
  async render(root) {
    const p = computeProgress(store.state.catches, store.state.trips);
    const unlocked = p.achievements.filter((a) => a.unlocked).length;
    const recent = p.events.filter((e) => e.date).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 12);
    root.innerHTML = html`
      ${levelCard(p)}
      <section class="card">
        <div class="row between"><h3>${icon('wave')} ${t('progress.challenges')}</h3><small class="muted">${fmtDate(p.month + '-01', { month: 'long', year: 'numeric' })}</small></div>
        <p class="muted small">${t('progress.challengesHint', { n: p.completedChallenges })}</p>
        ${challengeList(p)}
      </section>
      <section class="card">
        <div class="row between"><h3>${icon('trophy')} ${t('progress.achievements')}</h3><small class="muted">${unlocked}/${p.achievements.length}</small></div>
        <div class="ach-grid">${p.achievements.map((a) => html`
          <div class="ach ${a.unlocked ? 'on' : ''}">
            <span class="ach-ico">${a.unlocked ? icon('trophy') : icon('lock')}</span>
            <strong>${t('ach.' + a.id + '.name')}</strong>
            <small>${t('ach.' + a.id + '.desc', { n: a.target })}</small>
            ${a.unlocked ? html`<small class="ach-xp">+${a.xp} XP</small>` : html`<span class="bar small"><span style="width:${Math.round((a.value / a.target) * 100)}%"></span></span><small>${a.value}/${a.target}</small>`}
          </div>`)}</div>
      </section>
      <section class="card">
        <h3>${icon('sparkle')} ${t('progress.howXp')}</h3>
        <ul class="xp-rules">
          <li>${t('xp.rule.catch', { xp: XP.catch })}</li>
          <li>${t('xp.rule.bonus', { photo: XP.photo, measured: XP.measured, located: XP.located })}</li>
          <li>${t('xp.rule.release', { xp: XP.released })}</li>
          <li>${t('xp.rule.species', { xp: XP.newSpecies })}</li>
          <li>${t('xp.rule.trip', { xp: XP.trip, blank: XP.blankTrip })}</li>
          <li>${t('xp.rule.lost', { xp: XP.lost })}</li>
        </ul>
        <p class="muted small">${t('progress.derived')}</p>
      </section>
      ${recent.length ? html`<section class="card"><h3>${t('progress.recentXp')}</h3>
        <ul class="xp-log">${recent.map((e) => html`<li><a href="#/${e.ref.type}/${e.ref.id}"><span>${describe(e)}</span><small class="muted">${fmtDate(e.date)}</small><strong>+${e.xp}</strong></a></li>`)}</ul></section>` : ''}
    `.s;
  },
};
