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
  /** "нэмж хуваарилна": өмнөх шийдвэр дээр нэмэгдэх ногдол ашиг */
  additional: boolean;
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

/** Тайлант үе. Эхлээд "жилийн эцсийн"/бүтэн жил, дараа нь хагас жил (өмнөх үеийн дурдлагаас болж андуурахгүйн тулд) */
export function extractPeriod(text: string): string | null {
  const t = text.toLowerCase();
  const fyFinal = /(\d{4})\s*оны\s+(?:жилийн\s+)?эцсийн/.exec(t);
  const h1 = /(\d{4})\s*оны\s*(?:эхний|1-р|нэгдүгээр)\s*хагас\s*жил/.exec(t);
  const h2 = /(\d{4})\s*оны\s*(?:хоёрдугаар|2-р|сүүлийн)\s*хагас\s*жил/.exec(t);
  // "2024 оны (татварын дараах | үйл ажиллагааны | цэвэр | санхүүгийн ...) ашиг/үр дүн", "хагас"-гүй
  const fy = /(\d{4})\s*оны\s+(?:(?!хагас)[^\s.,]+\s+){0,4}?(?:ашг|ашиг|үр\s*дүн)/.exec(t);
  const en =
    /(?:from the company['’]s|from)\s*(\d{4})\s*net profit|financial result of (\d{4})/.exec(t);
  // Текстэнд хамгийн түрүүнд гарсан тодорхой үеийг сонгоно
  const candidates: Array<[number, string]> = [];
  if (fyFinal) candidates.push([fyFinal.index, `FY${fyFinal[1]}`]);
  if (h1) candidates.push([h1.index, `${h1[1]}H1`]);
  if (h2) candidates.push([h2.index, `${h2[1]}H2`]);
  if (fy) candidates.push([fy.index, `FY${fy[1]}`]);
  if (en) candidates.push([en.index, `FY${en[1] ?? en[2]}`]);
  candidates.sort((a, b) => a[0] - b[0]);
  return candidates[0]?.[1] ?? null;
}

const NUM = String.raw`(\d[\d\s.,]*\d|\d)`;
const PAREN = String.raw`(?:\s*[(/][^)/]*[)/])?`;
const MONGO = String.raw`(?:\s*(\d{1,2})\s*мөнгө)?`;

/** DPS ба түүнийг агуулсан өгүүлбэр. "37 төгрөг 73 мөнгө" → 37.73 */
export function extractDps(text: string): { dps: number; sentence: string } | null {
  const patterns = [
    new RegExp(
      String.raw`нэгж\s*хувьцаа(?:нд|д)\s*(?:ногдох\s*)?${NUM}${PAREN}\s*(?:төгрөг|₮)\S*${MONGO}`,
      'i',
    ),
    new RegExp(String.raw`хувьцаа\s*тутамд\s*${NUM}${PAREN}\s*(?:төгрөг|₮)\S*${MONGO}`, 'i'),
    /MNT\s*([\d][\d.,]*)\s*per\s*share/i,
    /([\d][\d.,]*)\s*(?:MNT|төгрөг)\s*per\s*share/i,
  ];
  for (const re of patterns) {
    const m = re.exec(text);
    if (!m) continue;
    const n = parseNumber(m[1]!);
    if (n === null || n <= 0) continue;
    const mongo = m[2] ? Number(m[2]) / 100 : 0;
    const start = Math.max(text.lastIndexOf('.', m.index) + 1, 0);
    const endDot = text.indexOf('.', m.index + m[0].length);
    return {
      dps: Math.round((n + mongo) * 10000) / 10000,
      sentence: text.slice(start, endDot > 0 ? endDot : undefined),
    };
  }
  return null;
}

/** Нийт дүн: "нийт 85,134,524,240 төгрөг", "нийт 28,1 тэрбум төгрөг", "нийт 25,260,800 буюу" */
export function extractTotal(text: string): number | null {
  const unit = String.raw`(их\s*наяд|тэрбум|сая|мянга)?`;
  const m =
    new RegExp(String.raw`нийт\s*${NUM}\s*${unit}${PAREN}\s*(?:төгрөг|₮|буюу)`, 'i').exec(text) ??
    new RegExp(String.raw`ашгаас\s*${NUM}\s*${unit}${PAREN}\s*төгрөг`, 'i').exec(text);
  if (!m) return null;
  const n = parseNumber(`${m[1]} ${m[2] ?? ''}`, { units: true });
  return n !== null && n >= 1000 ? Math.round(n * 100) / 100 : null;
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
  const dps = extractDps(body) ?? extractDps(full);
  if (dps === null) return { ok: false, reason: 'no-dps' };
  return {
    ok: true,
    value: {
      company: extractCompany(title, body),
      title,
      announcedAt: date,
      // Үеийг DPS-ийн өгүүлбэр → гарчиг → их бие дарааллаар
      period: extractPeriod(dps.sentence) ?? extractPeriod(title) ?? extractPeriod(body),
      dps: dps.dps,
      totalAmount: extractTotal(body),
      recordDate: extractRecordDate(body),
      payBy: extractPayBy(body),
      additional: /нэмж|нэмэлт/i.test(title),
    },
  };
}
