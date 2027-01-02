// Deterministic popularity/relevance ranking for unfiltered catalog views.
// Newer flagship phones rank ahead of niche brands, accessories, and tablets.

const TIER1_BRANDS = new Set([
  'apple',
  'samsung',
  'google',
  'xiaomi',
  'oneplus',
  'nothing',
]);

const TIER2_BRANDS = new Set([
  'redmi',
  'poco',
  'oppo',
  'vivo',
  'iqoo',
  'realme',
  'honor',
  'huawei',
  'motorola',
  'sony',
  'asus',
]);

const TIER3_BRANDS = new Set([
  'infinix',
  'tecno',
  'nokia',
  'hmd',
  'zte',
  'nubia',
  'redmagic',
  'lenovo',
  'meizu',
  'sharp',
  'cmf',
]);

const FLAGSHIP_PATTERNS: ReadonlyArray<readonly [RegExp, number]> = [
  [/\biphone\s*1[5-9](?![0-9])/i, 520],
  [/\biphone\s*air\b/i, 480],
  [/\biphone\s*1[1-4](?![0-9])/i, 320],
  [/\bgalaxy\s*s2[4-9](?![0-9])/i, 520],
  [/\bgalaxy\s*s2[2-3](?![0-9])/i, 340],
  [/\bgalaxy\s*z\s*(fold|flip)\s*[5-9](?![0-9])/i, 460],
  [/\bpixel\s*(9|10|11)(?![0-9])/i, 500],
  [/\bpixel\s*[7-8](?![0-9])/i, 340],
  [/\boneplus\s*1[2-5](?![0-9])/i, 450],
  [/\bnothing\s*phone\s*\(?\s*(3|4)/i, 440],
  [/\bnothing\s*phone\s*\(?\s*2/i, 330],
  [/\bxiaomi\s*1[4-7](?![0-9])/i, 440],
  [/\bredmi\s*note\s*1[3-6](?![0-9])/i, 340],
  [/\bpoco\s*[fx][6-8](?![0-9])/i, 340],
  [/\bfind\s*x[7-9](?![0-9])/i, 400],
  [/\bvivo\s*x(100|200|300)(?![0-9])/i, 400],
  [/\bhonor\s*magic\s*[6-8](?![0-9])/i, 390],
  [/\brazr\s*(50|60)(?![0-9])/i, 370],
  [/\bedge\s*(50|60)(?![0-9])/i, 310],
  [/\bgalaxy\s*a(55|56|35|36|54)(?![0-9])/i, 290],
  [/\boneplus\s*nord\s*[4-5](?![0-9])/i, 290],
  [/\bcamon\s*(30|40)(?![0-9])/i, 210],
  [/\bnote\s*(40|50)(?![0-9])/i, 200],
];

const VARIANT_BOOSTS: ReadonlyArray<readonly [RegExp, number]> = [
  [/\bpro\s*max\b/i, 120],
  [/\bultra\b/i, 120],
  [/\bpro\+\b|\bpro\s*plus\b/i, 85],
  [/\bpro\b/i, 70],
  [/\bfold\b/i, 60],
  [/\bflip\b/i, 45],
  [/\b\+\b|\bplus\b/i, 35],
  [/\bfe\b/i, 25],
];

const DEMOTION_PATTERNS: ReadonlyArray<readonly [RegExp, number]> = [
  [/\bwatch\b/i, -700],
  [/\bband\b/i, -700],
  [/\b(tab|pad|ipad|tablet)\b/i, -260],
  [/\b(go|play|lite|mini|smart|pop|spark|youth)\b/i, -40],
];

function extractLeadingBrandLower(name: string): string {
  const m = name.trim().match(/^([a-z0-9]+)/i);
  return m ? m[1].toLowerCase() : '';
}

export function computePopularityScore(name: string, devId?: string | number | null): number {
  const cleanName = String(name ?? '').trim();
  const brand = extractLeadingBrandLower(cleanName);
  let score = 0;

  if (TIER1_BRANDS.has(brand)) score += 600;
  else if (TIER2_BRANDS.has(brand)) score += 360;
  else if (TIER3_BRANDS.has(brand)) score += 180;

  for (const [pattern, bonus] of FLAGSHIP_PATTERNS) {
    if (pattern.test(cleanName)) {
      score += bonus;
      break;
    }
  }
  for (const [pattern, bonus] of VARIANT_BOOSTS) {
    if (pattern.test(cleanName)) {
      score += bonus;
      break;
    }
  }
  for (const [pattern, penalty] of DEMOTION_PATTERNS) {
    if (pattern.test(cleanName)) score += penalty;
  }

  // Prefer newer releases within the same tier; capped so a brand-new niche phone stays below major flagships.
  const idNum = Number(devId);
  if (Number.isFinite(idNum) && idNum > 0) {
    const recency = Math.min(240, Math.max(0, Math.floor((idNum - 8000) / 30)));
    score += recency;
  }

  return score;
}

export function compareByPopularity(
  a: { name: string; devId?: string | number | null },
  b: { name: string; devId?: string | number | null },
): number {
  const diff = computePopularityScore(b.name, b.devId) - computePopularityScore(a.name, a.devId);
  if (diff !== 0) return diff;
  const aId = Number(a.devId) || 0;
  const bId = Number(b.devId) || 0;
  if (bId !== aId) return bId - aId;
  return a.name.localeCompare(b.name);
}
