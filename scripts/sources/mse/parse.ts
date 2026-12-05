/**
 * mse.mn-ийн зөвшөөрөгдсөн (SSR) хуудсуудыг задлах: sitemap, ногдол ашгийн мэдээ.
 */
import * as cheerio from 'cheerio';
import { normalizeText, parseMnDate, parseNumber } from '../../../src/lib/core/normalize';

/** sitemap.xml → ногдол ашгийн мэдээний URL-ууд (sitemap-ийн дарааллаар) */
export function parseDividendNewsUrls(xml: string): string[] {
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim());
  return urls.filter((u) => /\/news\/[^/]*(nogdol-ashig|dividend)/i.test(u));
}

export function slugFromUrl(url: string): string {
  return new URL(url).pathname.replace(/^\/news\//, '').replace(/\/$/, '');
}

export interface ParsedDividendNews {
  company: string;
  title: string;
  announcedAt: string;
  period: string | null;
  dps: number;
  totalAmount: number | null;
  recordDate: string | null;
  payBy: string | null;
}

export type DividendNewsResult =
  | { ok: true; value: ParsedDividendNews }
  | { ok: false; reason: 'not-dividend' | 'no-dps' | 'no-date' };

/** Мэдээний гарчиг, огноо, их бие */
export function extractArticle(html: string): {
  title: string;
  date: string | null;
  category: string;
  body: string;
} {
  const $ = cheerio.load(html);
  $('script, style, noscript').remove();
  const title = normalizeText($('h1').first().text() || ($('title').text().split('·')[0] ?? ''));
  const text = normalizeText($('body').text());
  // "Бусад мэдээ <Ангилал> <ГАРЧИГ> <YYYY-MM-DD> <их бие> ... МОНГОЛЫН ХӨРӨНГИЙН БИРЖ"
  const start = text.indexOf(title);
  const after = start >= 0 ? text.slice(start + title.length) : text;
  const dateMatch = /^\s*(\d{4}-\d{2}-\d{2})/.exec(after);
  const before = start >= 0 ? text.slice(0, start) : '';
  const category = normalizeText(before.split('Бусад мэдээ').pop() ?? '');
  let body = dateMatch ? after.slice(dateMatch[0].length) : after;
  const end = body.search(/МОНГОЛЫН ХӨРӨНГИЙН БИРЖ|MONGOLIAN STOCK EXCHANGE ©|©\s*\d{4}/);
  if (end > 0) body = body.slice(0, end);
  return { title, date: dateMatch?.[1] ?? null, category, body: normalizeText(body) };
}

function extractCompany(title: string, body: string): string {
  const quoted =
    /["“”„«]([^"“”„«»]{2,60})["“”»]/.exec(title) ?? /["“”„«]([^"“”„«»]{2,60})["“”»]/.exec(body);
  if (quoted) return normalizeText(quoted[1]!);
  const hk = /^(.{2,60}?)\s+(ХК|JSC)\b/i.exec(title);
  return normalizeText(hk?.[1] ?? title);
}

function extractPeriod(text: string): string | null {
  const t = text.toLowerCase();
  let m = /(\d{4})\s*оны\s*(?:эхний|1-р|нэгдүгээр)\s*хагас\s*жил/.exec(t);
  if (m) return `${m[1]}H1`;
  m = /(\d{4})\s*оны\s*(?:хоёрдугаар|2-р|сүүлийн)\s*хагас\s*жил/.exec(t);
  if (m) return `${m[1]}H2`;
  m = /(\d{4})\s*оны\s*(?:жилийн\s*)?(?:эцсийн\s*)?(?:цэвэр\s*)?ашг/.exec(t);
  if (m) return `FY${m[1]}`;
  m = /(?:from the company['’]s|from)\s*(\d{4})\s*net profit/.exec(t);
  if (m) return `FY${m[1]}`;
  return null;
}

function extractDps(text: string): number | null {
  const patterns = [
    /нэгж\s*хувьцаа(?:нд|д)\s*(?:ногдох\s*)?([\d][\d\s.,]*)\s*(?:\([^)]*\)\s*)?(?:төгрөг|₮)/i,
    /хувьцаа\s*тутамд\s*([\d][\d\s.,]*)\s*(?:\([^)]*\)\s*)?(?:төгрөг|₮)/i,
    /MNT\s*([\d][\d.,]*)\s*per\s*share/i,
    /([\d][\d.,]*)\s*(?:MNT|төгрөг)\s*per\s*share/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    const n = m ? parseNumber(m[1]!) : null;
    if (n !== null && n > 0) return n;
  }
  return null;
}

function extractTotal(text: string): number | null {
  const m =
    /нийт\s*([\d][\d\s.,]{3,})\s*(?:\([^)]*\)\s*)?төгрөг/i.exec(text) ??
    /ашгаас\s*([\d][\d\s.,]{3,})\s*(?:\([^)]*\)\s*)?төгрөг/i.exec(text);
  const n = m ? parseNumber(m[1]!) : null;
  return n !== null && n > 0 ? n : null;
}

const MN_DATE = String.raw`\d{4}\s*оны\s*\d{1,2}\s*(?:-?р|дугаар|дүгээр)?\s*сары?н?\s*\d{1,2}`;

function extractRecordDate(text: string): string | null {
  const reg = new RegExp(String.raw`бүртгэлийн\s*өдр\S*\s*(${MN_DATE})`, 'i').exec(text);
  if (reg) return parseMnDate(reg[1]!);
  const fixed = new RegExp(
    String.raw`ногдол\s*ашгийг\s*(${MN_DATE})\S*\s*өдрөөр\s*тогто`,
    'i',
  ).exec(text);
  return fixed ? parseMnDate(fixed[1]!) : null;
}

function extractPayBy(text: string): string | null {
  const mn = new RegExp(String.raw`(${MN_DATE})\S*\s*өдрийн\s*дотор`, 'i').exec(text);
  if (mn) return parseMnDate(mn[1]!);
  const en = /(?:paid|payment)[^.]*?before\s+([A-Z][a-z]+\s+\d{1,2},\s*\d{4})/i.exec(text);
  if (en) {
    const d = new Date(`${en[1]} UTC`);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  return null;
}

export function parseDividendNews(html: string): DividendNewsResult {
  const { title, date, category, body } = extractArticle(html);
  const full = `${title}. ${body}`;
  if (!/ногдол\s*ашиг|dividend/i.test(`${category} ${full}`))
    return { ok: false, reason: 'not-dividend' };
  if (!date) return { ok: false, reason: 'no-date' };
  const dps = extractDps(full);
  if (dps === null) return { ok: false, reason: 'no-dps' };
  return {
    ok: true,
    value: {
      company: extractCompany(title, body),
      title,
      announcedAt: date,
      period: extractPeriod(full),
      dps,
      totalAmount: extractTotal(body),
      recordDate: extractRecordDate(body),
      payBy: extractPayBy(body),
    },
  };
}
