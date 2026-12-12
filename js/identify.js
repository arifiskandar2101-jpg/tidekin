// Fish photo identification. Only active when CONFIG.identifyEndpoint is set.
// No results are ever invented: without a configured service the UI says so and
// the angler chooses the species.
import { CONFIG } from './config.js';

export const identifyConfigured = () => Boolean(CONFIG.identifyEndpoint);
export const identifyServiceName = () => CONFIG.identifyServiceName || new URL(CONFIG.identifyEndpoint, location.href).host;

/** Returns [{species, scientificName, confidence}] sorted by confidence. Throws Error('id-offline' | 'id-failed' | 'id-not-configured'). */
export async function identifyPhoto(blob) {
  if (!identifyConfigured()) throw new Error('id-not-configured');
  if (!navigator.onLine) throw new Error('id-offline');
  const body = new FormData();
  body.append('image', blob, 'catch.jpg');
  let res;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    res = await fetch(CONFIG.identifyEndpoint, { method: 'POST', body, signal: ctrl.signal });
    clearTimeout(timer);
  } catch {
    throw new Error('id-failed');
  }
  if (!res.ok) throw new Error('id-failed');
  const data = await res.json().catch(() => null);
  const list = data && Array.isArray(data.results) ? data.results : [];
  return list
    .filter((r) => r && typeof r.species === 'string' && r.species.trim())
    .map((r) => ({ species: r.species.trim(), scientificName: r.scientificName || '', confidence: Number.isFinite(+r.confidence) ? +r.confidence : null }))
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))
    .slice(0, 5);
}
