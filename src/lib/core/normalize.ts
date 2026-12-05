/**
 * Scrape хийсэн текстийг normalize хийх pure функцууд.
 * Scraper болон сайт хоёул ашиглана.
 */

/** Unicode NFC, NBSP/zero-width-ийг зай болгох, илүү зайг арилгах */
export function normalizeText(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const UNIT_MULTIPLIERS: ReadonlyArray<readonly [RegExp, number]> = [
  [/их\s*наяд/i, 1e12],
  [/тэрбум|тэр\.?(?=\s|₮|$)/i, 1e9],
  [/сая/i, 1e6],
  [/мянга|мян\.?/i, 1e3],
];

/**
 * Тоон текстийг задлах. Дэмжих хэлбэрүүд:
 *  "1,234.5" · "1 234,5" · "(1,234)" (сөрөг) · "−12.3" · "₮ 1,234" · "12.5%" · "56.1 сая ₮"
 * `units: true` бол "сая", "тэрбум", "мян." нэгжийг үржүүлнэ.
 * Задлах боломжгүй бол null.
 */
export function parseNumber(
  input: string | number | null | undefined,
  { units = false } = {},
): number | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;

  let s = normalizeText(input);
  if (s === '' || /^(-|—|–|n\/a|na|null)$/i.test(s)) return null;

  let multiplier = 1;
  if (units) {
    for (const [re, m] of UNIT_MULTIPLIERS) {
      if (re.test(s)) {
        multiplier = m;
        break;
      }
    }
  }

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[−–—]/g, '-');

  // Тоо, тусгаарлагч, тэмдгээс бусдыг хасна
  const m = s.match(/-?\s*\d[\d\s.,']*/);
  if (!m) return null;
  let num = m[0].replace(/\s|'/g, '');
  if (num.startsWith('-')) {
    negative = !negative;
    num = num.slice(1);
  }

  const lastDot = num.lastIndexOf('.');
  const lastComma = num.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) {
    // Аль нь сүүлд байна, тэр нь бутархайн тусгаарлагч
    if (lastComma > lastDot) num = num.replace(/\./g, '').replace(',', '.');
    else num = num.replace(/,/g, '');
  } else if (lastComma >= 0) {
    // Зөвхөн таслал: "1,234" (мянгат) эсвэл "1234,5" (бутархай)
    const parts = num.split(',');
    // "0,226" (тэгээр эхэлсэн) бол үргэлж бутархай
    const isThousands =
      parts.length > 2 ||
      (parts.length === 2 && parts[1]!.length === 3 && parts[0]!.length <= 3 && parts[0] !== '0');
    num = isThousands ? num.replace(/,/g, '') : num.replace(',', '.');
  } else if ((num.match(/\./g) ?? []).length > 1) {
    // "1.234.567" (мянгат цэг)
    num = num.replace(/\./g, '');
  }

  const value = Number.parseFloat(num);
  if (!Number.isFinite(value)) return null;
  return (negative ? -value : value) * multiplier;
}

/** Хувь: "12.5%" → 0.125, "-0.87%" → -0.0087 */
export function parsePercent(input: string | number | null | undefined): number | null {
  const n = parseNumber(input);
  return n === null ? null : n / 100;
}

const pad = (n: number) => String(n).padStart(2, '0');

function isValidYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Монгол огноог ISO (YYYY-MM-DD) болгох.
 *  "2026 оны 09 дүгээр сарын 03-ны өдөр" · "2026 оны 9 дүгээр сарын 26" · "2026.12.31" · "2026/04/26" · "2026-08-19"
 */
export function parseMnDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = normalizeText(input);

  const mn = s.match(
    /(\d{4})\s*оны\s*(\d{1,2})\s*(?:-?р|-?\s*дугаар|-?\s*дүгээр)?\s*сары?н?\s*(\d{1,2})/i,
  );
  const iso = s.match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  const m = mn ?? iso;
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  return isValidYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
}

/**
 * Компанийн нэрийг харьцуулахад зориулж: хашилт, ХК/ХХК/JSC, том жижиг, зай-г арилгана.
 * "“АПУ” ХК" → "апу", "Хүрд XK" → "хүрд"
 */
export function normalizeCompanyName(input: string): string {
  return normalizeText(input)
    .toLowerCase()
    .replace(/["“”„«»'`’]/g, '')
    .replace(/\b(jsc|llc)\b/g, '')
    .replace(/(^|\s)(ххк|[хx][кk]|ббсб|үцк)(?=\s|$)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
