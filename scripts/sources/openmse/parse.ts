/**
 * open.mse.mn-ийн хамгаалалтгүй хайлтын хуудас (`/`)-ыг задлах.
 * `/securities/*` хуудсуудыг anti-scraping хамгаалалттай тул УНШИХГҮЙ. Зөвхөн линкнээс id-г авна.
 */
import * as cheerio from 'cheerio';
import { normalizeCompanyName, normalizeText, parseMnDate } from '../../../src/lib/core/normalize';

export interface ParsedSecurity {
  openMseId: number;
  ticker: string;
  name: string;
}

/** Хайлтын формын `<select name="security">` → үнэт цаасны жагсаалт */
export function parseSecurityOptions(html: string): ParsedSecurity[] {
  const $ = cheerio.load(html);
  const out: ParsedSecurity[] = [];
  const seen = new Set<number>();
  $('select[name="security"] option').each((_, el) => {
    const id = Number($(el).attr('value'));
    const text = normalizeText($(el).text());
    const m = /^([A-Z0-9]{2,6})\s*-\s*(.+)$/.exec(text);
    if (!Number.isInteger(id) || id <= 0 || !m || seen.has(id)) return;
    seen.add(id);
    out.push({ openMseId: id, ticker: m[1]!, name: m[2]! });
  });
  return out;
}

/** Мэдээллийн ангилал (select[name=category]) */
export function parseCategories(html: string): Map<number, string> {
  const $ = cheerio.load(html);
  const map = new Map<number, string>();
  $('select[name="category"] option').each((_, el) => {
    const id = Number($(el).attr('value'));
    if (Number.isInteger(id) && id > 0) map.set(id, normalizeText($(el).text()));
  });
  return map;
}

export interface ParsedDisclosure {
  openMseId: number;
  company: string;
  categoryId: number;
  category: string;
  date: string;
}

export interface DisclosurePage {
  items: ParsedDisclosure[];
  total: number | null;
  hasNext: boolean;
}

/** Хайлтын үр дүнгийн хүснэгт: № | Үнэт цаас "АПУ ХК (90)" | Мэдээллийн төрөл | Огноо */
export function parseDisclosurePage(html: string): DisclosurePage {
  const $ = cheerio.load(html);
  const items: ParsedDisclosure[] = [];
  $('table tr').each((_, tr) => {
    const tds = $(tr).find('td');
    if (tds.length < 4) return;
    const href = $(tr).find('a[href*="/securities/"]').attr('href') ?? '';
    const link = /\/securities\/(\d+)\?info=(\d+)/.exec(href);
    const secCell = normalizeText(tds.eq(1).text());
    const idInText = /\((\d+)\)\s*$/.exec(secCell);
    const openMseId = Number(link?.[1] ?? idInText?.[1]);
    const date = parseMnDate(normalizeText(tds.eq(3).text()));
    if (!Number.isInteger(openMseId) || !date) return;
    items.push({
      openMseId,
      company: secCell.replace(/\s*\(\d+\)\s*$/, ''),
      categoryId: Number(link?.[2] ?? 0),
      category: normalizeText(tds.eq(2).text()),
      date,
    });
  });
  const totalMatch = /Нийт:\s*([\d,\s]+)\s*бичлэг/.exec($('body').text());
  const total = totalMatch ? Number(totalMatch[1]!.replace(/[,\s]/g, '')) : null;
  const hasNext = $('a[href*="page="]')
    .toArray()
    .some((a) =>
      /next|›|»|дараах/i.test(
        $(a).text() + ($(a).attr('rel') ?? '') + ($(a).attr('aria-label') ?? ''),
      ),
    );
  return { items, total, hasNext };
}

/** Нэрээр ticker олох индекс (эх сурвалж хооронд alias) */
export function buildAliasIndex(
  securities: ReadonlyArray<{ ticker: string; aliases: readonly string[]; kind?: string }>,
) {
  const index = new Map<string, string>();
  const compact = (s: string) => s.replace(/\s+/g, '');
  for (const s of securities) {
    if (s.kind === 'bond') continue;
    for (const a of s.aliases) {
      index.set(a, s.ticker);
      // "Хас Банк" ↔ "ХАСБАНК": зайгүй хувилбараар бас тааруулна
      index.set(compact(a), s.ticker);
    }
  }
  return (name: string): string | null => {
    const n = normalizeCompanyName(name);
    return index.get(n) ?? index.get(compact(n)) ?? null;
  };
}
