export const BRANDS = [
  'All',
  'Samsung',
  'Apple',
  'Google',
  'Xiaomi',
  'OnePlus',
  'Nothing',
  'Motorola',
  'Oppo',
  'Vivo',
  'Realme',
  'Honor',
  'Huawei',
  'Sony',
  'Asus',
  'Infinix',
  'Tecno',
] as const;

export const BRAND_FAMILY_MAP: Readonly<Record<string, string>> = {
  samsung: 'samsung',
  nothing: 'nothing',
  cmf: 'nothing',
  xiaomi: 'xiaomi',
  redmi: 'xiaomi',
  poco: 'xiaomi',
  google: 'google',
  pixel: 'google',
  apple: 'apple',
  iphone: 'apple',
  ipad: 'apple',
  oneplus: 'oneplus',
  oppo: 'oppo',
  realme: 'realme',
  vivo: 'vivo',
  iqoo: 'vivo',
  motorola: 'motorola',
  moto: 'motorola',
  huawei: 'huawei',
  honor: 'honor',
  zte: 'zte',
  nubia: 'zte',
  redmagic: 'zte',
  sony: 'sony',
  asus: 'asus',
  rog: 'asus',
  nokia: 'nokia',
  hmd: 'nokia',
  infinix: 'infinix',
  tecno: 'tecno',
  itel: 'itel',
  meizu: 'meizu',
  lenovo: 'lenovo',
  sharp: 'sharp',
};

export const BRAND_STRIP_RE = new RegExp(
  `^(${Object.keys(BRAND_FAMILY_MAP).join('|')})\\s+`,
  'i',
);

const BRAND_PATTERN =
  /^(samsung|apple|google|xiaomi|redmi|poco|oneplus|nothing|cmf|motorola|oppo|vivo|iqoo|realme|honor|huawei|sony|asus|infinix|tecno|itel|nokia|hmd|lenovo|lg|zte|nubia|redmagic|meizu|sharp)\b/i;

const BRAND_NAME_MAP: Readonly<Record<string, string>> = {
  samsung: 'Samsung',
  apple: 'Apple',
  google: 'Google',
  xiaomi: 'Xiaomi',
  redmi: 'Redmi',
  poco: 'Poco',
  oneplus: 'OnePlus',
  nothing: 'Nothing',
  cmf: 'CMF',
  motorola: 'Motorola',
  oppo: 'Oppo',
  vivo: 'Vivo',
  iqoo: 'iQOO',
  realme: 'Realme',
  honor: 'Honor',
  huawei: 'Huawei',
  sony: 'Sony',
  asus: 'Asus',
  infinix: 'Infinix',
  tecno: 'Tecno',
  itel: 'Itel',
  nokia: 'Nokia',
  hmd: 'HMD',
  lenovo: 'Lenovo',
  lg: 'LG',
  zte: 'ZTE',
  nubia: 'Nubia',
  redmagic: 'RedMagic',
  meizu: 'Meizu',
  sharp: 'Sharp',
};

export function extractLeadingBrand(text: string): string | null {
  const match = text.trim().match(/^([a-z0-9]+)/i);
  if (!match) return null;
  return BRAND_FAMILY_MAP[match[1].toLowerCase()] ?? null;
}

// Sub-brands in the same family (Xiaomi/Redmi/Poco, Nothing/CMF, ZTE/Nubia/RedMagic, Vivo/iQOO, Motorola/Moto) never conflict.
export function brandContradictsQuery(query: string, matchedDevice: string): boolean {
  const qBrand = extractLeadingBrand(query);
  if (!qBrand) return false;
  const mBrand = extractLeadingBrand(matchedDevice);
  if (!mBrand) return false;
  return qBrand !== mBrand;
}

export function getBrand(deviceName: string): string {
  const m = deviceName.trim().match(BRAND_PATTERN);
  if (!m) return 'Other';
  const raw = m[1].toLowerCase();
  return BRAND_NAME_MAP[raw] ?? m[1];
}

export function brandMatchesFilter(brand: string, filter: string): boolean {
  const normalizedBrand = String(brand ?? '').trim().toLowerCase();
  const normalizedFilter = String(filter ?? '').trim().toLowerCase();
  if (normalizedFilter === 'xiaomi') {
    return (
      normalizedBrand === 'xiaomi' || normalizedBrand === 'redmi' || normalizedBrand === 'poco'
    );
  }
  return normalizedBrand === normalizedFilter;
}

export function normalizeBrandFilter(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') return null;
  const known = [...BRANDS, 'Redmi', 'Poco', 'Nokia', 'Lenovo', 'LG', 'ZTE', 'Other'].find(
    (b) => b.toLowerCase() === trimmed.toLowerCase(),
  );
  return known ?? trimmed;
}
