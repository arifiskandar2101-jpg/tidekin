// "Aquarium fish" panel shown under a catch photo: cut-out preview + button.
// Once the cut-out tool is on the device, a photo without a cut-out is cut out
// automatically (the angler can still redo or undo it).
import { t } from '../i18n.js';
import { html, icon, toast } from '../ui.js';
import * as store from '../store.js';
import { cutoutToolCached } from '../cutout.js';
import { openCutoutEditor, autoCutout } from './cutout-editor.js';

const tried = new Set(); // photos already tried automatically this session
let queue = Promise.resolve(); // one automatic cut-out at a time

/** Renders into `box` for `photoId` (or clears it when there is no photo). */
export async function fishPanel(box, photoId) {
  if (!box) return;
  box.dataset.photo = photoId || '';
  if (!photoId) { box.innerHTML = ''; return; }
  const has = await store.hasCutout(photoId);
  const url = has ? await store.photoURL(photoId, 'cutout') : null;
  if (box.dataset.photo !== photoId) return; // photo replaced meanwhile
  box.innerHTML = html`
    <div class="fish-panel">
      ${url ? html`<div class="fish-thumb"><img src="${url}" alt="${t('cut.previewAlt')}"></div>` : html`<div class="fish-thumb empty">${icon('fish')}</div>`}
      <div class="fish-panel-main">
        <strong>${t('cut.panelTitle')}</strong>
        <small class="muted" data-msg>${has ? t('cut.panelDone') : t('cut.panelTodo')}</small>
        <progress class="cut-progress" max="1" value="0" hidden></progress>
      </div>
      <button type="button" class="btn small ${has ? 'ghost' : 'primary'}" data-act="cutout">${icon('sparkle')} ${has ? t('cut.redo') : t('cut.start')}</button>
    </div>`.s;
  const btn = box.querySelector('[data-act=cutout]');
  btn.addEventListener('click', async () => {
    if (await openCutoutEditor(photoId)) fishPanel(box, photoId);
  });

  if (has || tried.has(photoId) || !(await cutoutToolCached())) return;
  tried.add(photoId);
  const msg = box.querySelector('[data-msg]'), bar = box.querySelector('progress');
  msg.textContent = t('cut.finding');
  bar.hidden = false;
  btn.disabled = true;
  queue = queue.then(async () => {
    const ok = await autoCutout(photoId, (f) => { bar.value = f; });
    if (!box.isConnected || box.dataset.photo !== photoId) return;
    if (ok) {
      toast(t('cut.autoSaved'));
      fishPanel(box, photoId);
    } else {
      bar.hidden = true;
      btn.disabled = false;
      msg.textContent = t('cut.panelTodo');
    }
  });
}
