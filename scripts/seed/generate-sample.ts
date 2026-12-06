/**
 * ЖИШЭЭ (бодит биш) ханш, санхүүгийн тайлан, индекс, live quotes үүсгэнэ.
 *
 * Зорилго: бодит эх сурвалж олдох хүртэл (docs/assumptions.md A10) сайтыг локал болон
 * GitHub Pages дээр бүрэн ажиллуулж, UI/тооцооллыг шалгах. Бүх файл `sample: true` бөгөөд
 * UI нь "Жишээ өгөгдөл" гэж тод харуулна. Seed тогтмол тул үр дүн давтагдана.
 * Бодит (sample биш) файл байвал ХЭЗЭЭ Ч дарж бичихгүй.
 *
 * Ажиллуулах: pnpm seed:sample
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HOLIDAYS } from '../../config/market';
import {
  financialsFile,
  indexFile,
  priceHistoryFile,
  quotesFile,
  sectorsFile,
  type FinancialPeriod,
  type PriceBar,
} from '../../src/lib/data/schemas';
import { readJson, writeJsonIfChanged } from '../lib/json-store';
import { log } from '../lib/logger';
import { DATA_PATHS, ROOT } from '../lib/paths';

const SAMPLE_META = {
  source: 'ЖИШЭЭ ӨГӨГДӨЛ (бодит биш)',
  sourceUrl: 'https://github.com/Nyamkaann/tbc-insight#sample-data',
  sample: true,
} as const;

/** Mulberry32: жижиг, тогтвортой PRNG */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s: string): number {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
function gauss(r: () => number): number {
  const u = Math.max(r(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}
const round = (n: number, step: number) => Math.max(step, Math.round(n / step) * step);
const tick = (p: number) => (p >= 1000 ? 1 : p >= 100 ? 0.5 : 0.01);

function tradingDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (
    let t = Date.parse(`${from}T00:00:00Z`);
    t <= Date.parse(`${to}T00:00:00Z`);
    t += 86_400_000
  ) {
    const d = new Date(t);
    const wd = d.getUTCDay();
    const iso = d.toISOString().slice(0, 10);
    if (wd !== 0 && wd !== 6 && !HOLIDAYS.includes(iso)) out.push(iso);
  }
  return out;
}

const SECTOR_PROFILE: Record<
  string,
  { drift: number; vol: number; margin: number; lev: number; payout: number }
> = {
  Банк: { drift: 0.12, vol: 0.28, margin: 0.22, lev: 6, payout: 0.3 },
  'Хүнс, ундаа': { drift: 0.08, vol: 0.25, margin: 0.12, lev: 0.6, payout: 0.5 },
  'Уул уурхай': { drift: 0.1, vol: 0.45, margin: 0.25, lev: 0.5, payout: 0.2 },
  default: { drift: 0.05, vol: 0.35, margin: 0.08, lev: 0.8, payout: 0.25 },
};

async function isRealFile(path: string): Promise<boolean> {
  try {
    const raw = JSON.parse(await readFile(path, 'utf8')) as { sample?: boolean };
    return raw.sample !== true;
  } catch {
    return false;
  }
}

const END = '2026-12-04';
const days = tradingDays('2021-01-04', END);
const sectors = (await readJson(join(ROOT, 'data', 'sectors.json'), sectorsFile))!.sectors;
const tickers = Object.keys(sectors);
const lastBars: Record<string, { bar: PriceBar; prev: PriceBar | null; shares: number }> = {};

for (const ticker of tickers) {
  const r = rng(hashStr(ticker));
  const sector = sectors[ticker]!;
  const prof = SECTOR_PROFILE[sector] ?? SECTOR_PROFILE.default!;
  // Хөрвөх чадвар: заримыг нь сул (арилжаа хийгдэх магадлал бага)
  const liquidity = 0.25 + r() * 0.75;
  let price = round(100 + r() ** 1.5 * 15_000, 1);
  // Зах зээлийн үнэлгээ ~5 тэрбум – 2 их наяд ₮ (MSE-ийн нийт үнэлгээ ≈13 их наяд)
  const targetCap = Math.exp(Math.log(5e9) + r() ** 1.3 * (Math.log(2e12) - Math.log(5e9)));
  const shares = Math.max(100_000, round(targetCap / price, 1000));
  const dt = 1 / 250;
  const bars: PriceBar[] = [];
  for (const d of days) {
    price *= Math.exp(
      (prof.drift - 0.5 * prof.vol ** 2) * dt + prof.vol * Math.sqrt(dt) * gauss(r),
    );
    if (r() > liquidity) continue; // арилжаа хийгдээгүй өдөр
    const c = round(price, tick(price));
    const o = round(c * (1 + gauss(r) * 0.006), tick(c));
    const h = Math.max(o, c, round(Math.max(o, c) * (1 + Math.abs(gauss(r)) * 0.008), tick(c)));
    const l = Math.min(o, c, round(Math.min(o, c) * (1 - Math.abs(gauss(r)) * 0.008), tick(c)));
    const v = Math.round(Math.exp(6 + liquidity * 4 + gauss(r) * 0.8));
    bars.push({ d, o, h, l, c, v, val: Math.round(v * c) });
  }
  const pricePath = join(ROOT, 'data', 'prices', 'daily', `${ticker}.json`);
  if (await isRealFile(pricePath)) {
    log.warn(`${ticker}: бодит ханш байгаа тул алгаслаа`);
  } else {
    await writeJsonIfChanged(
      pricePath,
      { ...SAMPLE_META, fetchedAt: `${END}T05:05:00.000Z`, ticker, bars },
      priceHistoryFile,
    );
  }
  lastBars[ticker] = { bar: bars.at(-1)!, prev: bars.at(-2) ?? null, shares };

  // Санхүүгийн тайлан: FY2020–FY2025, 2026H1
  const periods: FinancialPeriod[] = [];
  let revenue = bars[0]!.c * shares * (0.3 + r() * 1.2);
  let equity = revenue * (0.6 + r());
  for (let y = 2020; y <= 2025; y++) {
    revenue *= 1 + 0.08 + gauss(r) * 0.15;
    const margin = prof.margin + gauss(r) * 0.06 - (r() < 0.08 ? 0.3 : 0); // заримдаа алдагдал
    const netIncome = revenue * margin;
    equity = Math.max(equity * 0.3, equity + netIncome * (1 - prof.payout));
    const debt = equity * prof.lev * (0.6 + r() * 0.8);
    const dps = netIncome > 0 && r() < 0.8 ? round((netIncome * prof.payout) / shares, 0.01) : 0;
    periods.push({
      period: `FY${y}`,
      periodEnd: `${y}-12-31`,
      publishedAt: `${y + 1}-02-${String(10 + Math.floor(r() * 18)).padStart(2, '0')}`,
      revenue: Math.round(revenue),
      netIncome: Math.round(netIncome),
      totalAssets: Math.round(equity + debt + revenue * 0.2),
      totalEquity: Math.round(equity),
      totalDebt: Math.round(debt),
      sharesOutstanding: shares,
      dps,
    });
  }
  const h1Rev = revenue * 0.52 * (1 + gauss(r) * 0.08);
  const h1Ni = h1Rev * (prof.margin + gauss(r) * 0.05);
  periods.push({
    period: '2026H1',
    periodEnd: '2026-06-30',
    publishedAt: `2026-07-${String(15 + Math.floor(r() * 14)).padStart(2, '0')}`,
    revenue: Math.round(h1Rev),
    netIncome: Math.round(h1Ni),
    totalAssets: Math.round(equity * (1 + prof.lev) + h1Rev * 0.2),
    totalEquity: Math.round(equity + h1Ni * 0.5),
    totalDebt: Math.round(equity * prof.lev),
    sharesOutstanding: shares,
    dps: null,
  });
  const finPath = join(ROOT, 'data', 'financials', `${ticker}.json`);
  if (!(await isRealFile(finPath))) {
    await writeJsonIfChanged(
      finPath,
      {
        ...SAMPLE_META,
        fetchedAt: `${END}T05:05:00.000Z`,
        ticker,
        currency: 'MNT' as const,
        periods,
      },
      financialsFile,
    );
  }
}

// TOP-20 маягийн жишээ индекс: зах зээлийн үнэлгээгээр жигнэсэн, эхлэл 1000 → ~50,000 масштаб
{
  const series: Array<{ d: string; value: number }> = [];
  const lastClose: Record<string, number> = {};
  const histories = await Promise.all(
    tickers.map(
      async (t) =>
        (await readJson(join(ROOT, 'data', 'prices', 'daily', `${t}.json`), priceHistoryFile))!,
    ),
  );
  const byDay = new Map<string, Map<string, number>>();
  for (const h of histories)
    for (const b of h.bars)
      (byDay.get(b.d) ?? byDay.set(b.d, new Map()).get(b.d)!).set(h.ticker, b.c);
  let base: number | null = null;
  for (const d of days) {
    const m = byDay.get(d);
    if (m) for (const [t, c] of m) lastClose[t] = c;
    if (Object.keys(lastClose).length < tickers.length) continue;
    const cap = tickers.reduce((s, t) => s + lastClose[t]! * lastBars[t]!.shares, 0);
    base ??= cap;
    series.push({ d, value: Math.round((cap / base) * 30_000 * 100) / 100 });
  }
  await writeJsonIfChanged(
    join(ROOT, 'data', 'market', 'top20.json'),
    { ...SAMPLE_META, fetchedAt: `${END}T05:05:00.000Z`, name: 'MSE TOP-20 (жишээ)', series },
    indexFile,
  );
}

// Live quotes (жишээ)
if (!(await isRealFile(DATA_PATHS.quotes))) {
  const quotes = tickers.map((t) => {
    const { bar, prev } = lastBars[t]!;
    const prevClose = prev?.c ?? null;
    const change = prevClose ? Math.round((bar.c - prevClose) * 100) / 100 : null;
    return {
      ticker: t,
      price: bar.c,
      prevClose,
      change,
      changePct: prevClose ? (bar.c - prevClose) / prevClose : null,
      volume: bar.v,
      value: bar.val,
    };
  });
  await writeJsonIfChanged(
    DATA_PATHS.quotes,
    { ...SAMPLE_META, fetchedAt: `${END}T05:05:00.000Z`, asOf: `${END}T05:05:00.000Z`, quotes },
    quotesFile,
  );
}
log.info('sample data generated', { tickers: tickers.length, days: days.length });
