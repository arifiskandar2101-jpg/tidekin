// "Aquarium fish" panel shown under a catch photo: cut-out preview + button.
import { t } from '../i18n.js';
import { html, icon } from '../ui.js';
import * as store from '../store.js';
import { openCutoutEditor } from './cutout-editor.js';

/** Renders into `box` for `photoId` (or clears it when there is no photo). */
export async function fishPanel(box, photoId) {
  if (!box) return;
  if (!photoId) { box.innerHTML = ''; return; }
  const has = await store.hasCutout(photoId);
  const url = has ? await store.photoURL(photoId, 'cutout') : null;
  box.innerHTML = html`
    <div class="fish-panel">
      ${url ? html`<div class="fish-thumb"><img src="${url}" alt="${t('cut.previewAlt')}"></div>` : html`<div class="fish-thumb empty">${icon('fish')}</div>`}
      <div class="fish-panel-main">
        <strong>${t('cut.panelTitle')}</strong>
        <small class="muted">${has ? t('cut.panelDone') : t('cut.panelTodo')}</small>
      </div>
      <button type="button" class="btn small ${has ? 'ghost' : 'primary'}" data-act="cutout">${icon('sparkle')} ${has ? t('cut.redo') : t('cut.start')}</button>
    </div>`.s;
  box.querySelector('[data-act=cutout]').addEventListener('click', async () => {
    if (await openCutoutEditor(photoId)) fishPanel(box, photoId);
  });
}
