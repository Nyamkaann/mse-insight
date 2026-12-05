/**
 * Тоо, мөнгө, хувийг mn-MN хэлбэрээр харуулах pure функцууд.
 * Сөрөг тэмдэгт нь U+2212 (−), өсөлтөд заавал "+" гарна (өнгө ялгах чадвар сул хүмүүст зориулсан).
 */

export const MINUS = '−';
const LOCALE = 'mn-MN';
const DASH = '—';

const nfCache = new Map<string, Intl.NumberFormat>();
function nf(min: number, max: number): Intl.NumberFormat {
  const key = `${min}:${max}`;
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: min, maximumFractionDigits: max });
    nfCache.set(key, f);
  }
  return f;
}

function isNum(n: number | null | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n);
}

/** 1234567.8 → "1,234,567.8" */
export function formatNumber(
  n: number | null | undefined,
  { min = 0, max = 2 }: { min?: number; max?: number } = {},
): string {
  if (!isNum(n)) return DASH;
  const s = nf(min, max).format(Math.abs(n));
  return n < 0 ? `${MINUS}${s}` : s;
}

/** 1234.5 → "1,234.5 ₮" */
export function formatMNT(
  n: number | null | undefined,
  opts?: { min?: number; max?: number },
): string {
  if (!isNum(n)) return DASH;
  return `${formatNumber(n, opts)} ₮`;
}

const SCALES: ReadonlyArray<readonly [number, string]> = [
  [1e12, 'их наяд'],
  [1e9, 'тэрбум'],
  [1e6, 'сая'],
  [1e3, 'мянга'],
];

/** 1_234_000_000 → "1.2 тэрбум" (мянгаас бага бол бүтнээр) */
export function abbreviate(n: number | null | undefined, digits = 1): string {
  if (!isNum(n)) return DASH;
  const abs = Math.abs(n);
  for (const [value, label] of SCALES) {
    if (abs >= value) {
      return `${formatNumber(n / value, { max: digits })} ${label}`;
    }
  }
  return formatNumber(n, { max: digits });
}

/** 1_234_000_000 → "1.2 тэрбум ₮" */
export function abbreviateMNT(n: number | null | undefined, digits = 1): string {
  if (!isNum(n)) return DASH;
  return `${abbreviate(n, digits)} ₮`;
}

export type Direction = 'up' | 'down' | 'flat';

/** Өөрчлөлтийн чиглэл. |n| < epsilon бол flat. */
export function direction(n: number | null | undefined, epsilon = 1e-9): Direction {
  if (!isNum(n) || Math.abs(n) < epsilon) return 'flat';
  return n > 0 ? 'up' : 'down';
}

/**
 * Хувь. `value` нь бутархай (0.0123 = 1.23%).
 * signed=true бол "+1.23%" / "−1.23%".
 */
export function formatPercent(
  value: number | null | undefined,
  { digits = 2, signed = false }: { digits?: number; signed?: boolean } = {},
): string {
  if (!isNum(value)) return DASH;
  const pct = value * 100;
  const body = nf(digits, digits).format(Math.abs(pct));
  // Тойруулсны дараа 0 болбол тэмдэггүй ("−0.00%" гаргахгүй)
  const dir = direction(Number(pct.toFixed(digits)));
  if (dir === 'down') return `${MINUS}${body}%`;
  if (dir === 'up' && signed) return `+${body}%`;
  return `${body}%`;
}

/** Ханшийн өөрчлөлт (абсолют): "+12.5" / "−3" */
export function formatChange(n: number | null | undefined, digits = 2): string {
  if (!isNum(n)) return DASH;
  const body = formatNumber(Math.abs(n), { max: digits });
  const dir = direction(n);
  if (dir === 'up') return `+${body}`;
  if (dir === 'down') return `${MINUS}${body}`;
  return body;
}

/** ▲ ▼ ● тэмдэгт */
export function arrow(dir: Direction): string {
  return dir === 'up' ? '▲' : dir === 'down' ? '▼' : '●';
}
