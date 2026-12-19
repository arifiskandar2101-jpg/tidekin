// Built-in species list (offline). Users can always type any other species.
// color: body tint used for fish drawn in the aquarium when there is no photo.
export const SPECIES = [
  { key: 'barramundi', en: 'Barramundi', ms: 'Siakap', zh: '尖吻鲈', sci: 'Lates calcarifer', water: 'brackish', color: '#9fb3b8' },
  { key: 'mangrove_jack', en: 'Mangrove jack', ms: 'Jenahak', zh: '紫红笛鲷', sci: 'Lutjanus argentimaculatus', water: 'brackish', color: '#c0674a' },
  { key: 'red_snapper', en: 'Red snapper', ms: 'Ikan merah', zh: '红笛鲷', sci: 'Lutjanus spp.', water: 'salt', color: '#d0584a' },
  { key: 'grouper', en: 'Grouper', ms: 'Kerapu', zh: '石斑鱼', sci: 'Epinephelus spp.', water: 'salt', color: '#8a6e4f' },
  { key: 'spanish_mackerel', en: 'Spanish mackerel', ms: 'Tenggiri', zh: '马鲛鱼', sci: 'Scomberomorus commerson', water: 'salt', color: '#8fa7bf' },
  { key: 'queenfish', en: 'Queenfish', ms: 'Talang', zh: '逆钩鲹', sci: 'Scomberoides spp.', water: 'salt', color: '#b8c6cf' },
  { key: 'barracuda', en: 'Barracuda', ms: 'Alu-alu', zh: '金梭鱼', sci: 'Sphyraena spp.', water: 'salt', color: '#7f97a3' },
  { key: 'pomfret', en: 'Pomfret', ms: 'Bawal', zh: '鲳鱼', sci: 'Pampus spp.', water: 'salt', color: '#c9ccc8' },
  { key: 'threadfin_bream', en: 'Threadfin bream', ms: 'Kerisi', zh: '金线鱼', sci: 'Nemipterus spp.', water: 'salt', color: '#e39a8a' },
  { key: 'threadfin', en: 'Threadfin', ms: 'Senangin', zh: '马鲅', sci: 'Eleutheronema tetradactylum', water: 'brackish', color: '#b9b08f' },
  { key: 'croaker', en: 'Croaker', ms: 'Gelama', zh: '石首鱼', sci: 'Sciaenidae', water: 'salt', color: '#c7ad7a' },
  { key: 'flathead', en: 'Flathead', ms: 'Baji-baji', zh: '鲬鱼', sci: 'Platycephalidae', water: 'salt', color: '#9b8a6d' },
  { key: 'mullet', en: 'Mullet', ms: 'Belanak', zh: '鲻鱼', sci: 'Mugilidae', water: 'brackish', color: '#a3aaa4' },
  { key: 'cobia', en: 'Cobia', ms: 'Aruan tasik', zh: '军曹鱼', sci: 'Rachycentron canadum', water: 'salt', color: '#6b5c4f' },
  { key: 'tuna', en: 'Tuna (longtail)', ms: 'Tongkol', zh: '金枪鱼', sci: 'Thunnus tonggol', water: 'salt', color: '#4f6d8f' },
  { key: 'sailfish', en: 'Sailfish', ms: 'Layaran', zh: '旗鱼', sci: 'Istiophorus platypterus', water: 'salt', color: '#3f5f8a' },
  { key: 'stingray', en: 'Stingray', ms: 'Pari', zh: '魟鱼', sci: 'Dasyatidae', water: 'salt', color: '#8c7b6b' },
  { key: 'squid', en: 'Squid', ms: 'Sotong', zh: '鱿鱼', sci: 'Teuthida', water: 'salt', color: '#e7c9c1' },
  { key: 'snakehead', en: 'Snakehead', ms: 'Haruan', zh: '斑鳢', sci: 'Channa striata', water: 'fresh', color: '#5d5a44' },
  { key: 'giant_snakehead', en: 'Giant snakehead', ms: 'Toman', zh: '小盾鳢', sci: 'Channa micropeltes', water: 'fresh', color: '#4c5547' },
  { key: 'tilapia', en: 'Tilapia', ms: 'Tilapia', zh: '罗非鱼', sci: 'Oreochromis spp.', water: 'fresh', color: '#8d9a86' },
  { key: 'peacock_bass', en: 'Peacock bass', ms: 'Peacock bass', zh: '孔雀鲈', sci: 'Cichla spp.', water: 'fresh', color: '#b6a043' },
  { key: 'walking_catfish', en: 'Walking catfish', ms: 'Keli', zh: '胡子鲶', sci: 'Clarias spp.', water: 'fresh', color: '#5b5048' },
  { key: 'patin', en: 'Shark catfish', ms: 'Patin', zh: '巴丁鱼', sci: 'Pangasius spp.', water: 'fresh', color: '#8e98a0' },
  { key: 'sebarau', en: 'Hampala barb', ms: 'Sebarau', zh: '水马骝', sci: 'Hampala macrolepidota', water: 'fresh', color: '#a9a27e' },
  { key: 'kelah', en: 'Malaysian mahseer', ms: 'Kelah', zh: '忘不了', sci: 'Tor spp.', water: 'fresh', color: '#8f8a5c' },
  { key: 'lampam', en: 'Tinfoil barb', ms: 'Lampam', zh: '施氏鲃', sci: 'Barbonymus schwanenfeldii', water: 'fresh', color: '#c9b98a' },
  { key: 'baung', en: 'Asian redtail catfish', ms: 'Baung', zh: '丝尾鳠', sci: 'Hemibagrus spp.', water: 'fresh', color: '#7a6f66' },
  { key: 'common_carp', en: 'Common carp', ms: 'Ikan kap', zh: '鲤鱼', sci: 'Cyprinus carpio', water: 'fresh', color: '#b08a4a' },
  { key: 'largemouth_bass', en: 'Largemouth bass', ms: 'Bass mulut besar', zh: '大口黑鲈', sci: 'Micropterus salmoides', water: 'fresh', color: '#6f7d4b' },
  { key: 'rainbow_trout', en: 'Rainbow trout', ms: 'Trout pelangi', zh: '虹鳟', sci: 'Oncorhynchus mykiss', water: 'fresh', color: '#a28f8c' },
  { key: 'salmon', en: 'Salmon', ms: 'Salmon', zh: '鲑鱼', sci: 'Salmo / Oncorhynchus', water: 'fresh', color: '#9aa1a8' },
  { key: 'pike', en: 'Pike', ms: 'Ikan pike', zh: '狗鱼', sci: 'Esox lucius', water: 'fresh', color: '#7d8a4f' },
];

export const speciesByKey = (key) => SPECIES.find((s) => s.key === key) || null;

export function speciesLabel(rec, lang) {
  const s = rec.speciesKey && speciesByKey(rec.speciesKey);
  if (s) return s[lang] || s.en;
  return rec.species || '';
}

/** Match typed text against any language's name or the scientific name. */
export function matchSpecies(text) {
  const q = String(text || '').trim().toLowerCase();
  if (!q) return null;
  return SPECIES.find((s) => [s.en, s.ms, s.zh, s.sci].some((n) => n.toLowerCase() === q)) || null;
}

/** Normalized key for grouping species (built-in key, or the lower-cased free text). */
export function speciesId(rec) {
  if (rec.speciesKey) return rec.speciesKey;
  const m = matchSpecies(rec.species);
  return m ? m.key : (rec.species || '').trim().toLowerCase();
}

export function speciesColor(rec) {
  const s = rec.speciesKey && speciesByKey(rec.speciesKey);
  if (s) return s.color;
  let h = 0;
  for (const ch of rec.species || '?') h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 30% 58%)`;
}
