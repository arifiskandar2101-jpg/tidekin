// Install prompt + service worker registration/update handling.
let deferredPrompt = null;
const subs = new Set();
const notify = () => subs.forEach((fn) => fn());

export const onInstallChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };

export function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
export function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** 'installed' | 'available' (native prompt ready) | 'ios' (manual: Share → Add to Home Screen) | 'unavailable' */
export function installState() {
  if (isStandalone()) return 'installed';
  if (deferredPrompt) return 'available';
  if (isIOS()) return 'ios';
  return 'unavailable';
}

export async function promptInstall() {
  if (!deferredPrompt) return 'unavailable';
  deferredPrompt.prompt();
  const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: 'dismissed' }));
  deferredPrompt = null;
  notify();
  return choice.outcome;
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  notify();
});
window.addEventListener('appinstalled', () => { deferredPrompt = null; notify(); });

/** Registers sw.js. onUpdate(applyFn) is called when a new version is waiting. */
export async function registerSW(onUpdate) {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return null;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    // Reload only when the user accepted an update — never when a first-time
    // service worker takes control (that would interrupt someone mid-entry).
    let userAccepted = false;
    const offer = (worker) => onUpdate(() => { userAccepted = true; worker.postMessage({ type: 'SKIP_WAITING' }); });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
      });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading || !userAccepted) return;
      reloading = true;
      location.reload();
    });
    return reg;
  } catch (err) {
    console.warn('Service worker registration failed', err);
    return null;
  }
}

export async function swActive() {
  if (!('serviceWorker' in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return Boolean(reg && reg.active);
}
