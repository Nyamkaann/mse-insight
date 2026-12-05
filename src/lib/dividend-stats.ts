/**
 * Build үед компани бүрийн ногдол ашгийн статистикийг бэлтгэнэ.
 * DPS/огноо = бодит (mse.mn). Ханш, EPS жишээ бол өгөөж/payout-ийг "жишээ" гэж тэмдэглэнэ,
 * payout-ийн тогтвортой байдлыг онооноос хасна (бодит DPS-ийг жишээ EPS-тэй холихгүй).
 */
import { closeOnOrBefore, median } from './core/metrics';
import {
  annualDps,
  coefficientOfVariation,
  consecutiveYears,
  dedupeDividends,
  dpsCagr,
  fiscalYear,
  stabilityScore,
} from './core/dividends';
import type { Dividend, FinancialsFile, PriceHistoryFile } from './data/schemas';

export interface CompanyDividendStats {
  ticker: string;
  company: string;
  /** [тайлант жил, нийт DPS] сүүлийн 10 жил */
  history: Array<[number, number]>;
  latestYear: number;
  latestDps: number;
  streak: number;
  cagr5: number | null;
  payoutCv: number | null;
  score: number;
  scoreParts: { streak: number; growth: number | null; payout: number | null };
  yield: number | null;
  yieldIsSample: boolean;
  lastAnnounced: string;
  lastSourceUrl: string;
}

export function buildCompanyStats(
  dividends: readonly Dividend[],
  opts: {
    asOfYear: number;
    prices: (ticker: string) => PriceHistoryFile | null;
    financials: (ticker: string) => FinancialsFile | null;
    names: Record<string, string>;
  },
): CompanyDividendStats[] {
  const byTicker = new Map<string, Dividend[]>();
  for (const d of dedupeDividends(dividends)) {
    if (!d.ticker) continue;
    (byTicker.get(d.ticker) ?? byTicker.set(d.ticker, []).get(d.ticker)!).push(d);
  }
  const rows: CompanyDividendStats[] = [];
  for (const [ticker, list] of byTicker) {
    const annual = annualDps(list);
    const years = [...annual.keys()];
    const latestYear = Math.max(...years);
    const latestDps = annual.get(latestYear)!;
    const last = [...list].sort((a, b) => b.announcedAt.localeCompare(a.announcedAt))[0]!;

    // Payout: зөвхөн бодит санхүүгийн тайлан байвал
    const fin = opts.financials(ticker);
    let payoutCv: number | null = null;
    if (fin && fin.sample !== true) {
      const payouts = years
        .map((y) => {
          const p = fin.periods.find((x) => x.period === `FY${y}`);
          const eps = p?.netIncome != null ? p.netIncome / p.sharesOutstanding : null;
          return eps && eps > 0 ? annual.get(y)! / eps : null;
        })
        .filter((v): v is number => v !== null);
      payoutCv = coefficientOfVariation(payouts);
    }

    const streak = consecutiveYears(years, opts.asOfYear);
    const cagr5 = dpsCagr(annual, 5);
    const s = stabilityScore({ streak, cagr: cagr5, payoutCv });

    // Өгөөж: сүүлийн 12 сард зарласан DPS ÷ одоогийн ханш
    const px = opts.prices(ticker);
    const lastBar = px?.bars.at(-1) ?? null;
    let yld: number | null = null;
    if (lastBar) {
      const from = new Date(`${lastBar.d}T00:00:00Z`);
      from.setUTCFullYear(from.getUTCFullYear() - 1);
      const ttmDps = list
        .filter((d) => d.announcedAt > from.toISOString().slice(0, 10))
        .reduce((a, d) => a + d.dps, 0);
      yld = ttmDps > 0 ? ttmDps / lastBar.c : 0;
    }

    rows.push({
      ticker,
      company: opts.names[ticker] ?? last.company,
      history: [...annual.entries()].slice(-10),
      latestYear,
      latestDps,
      streak,
      cagr5,
      payoutCv,
      score: s.score,
      scoreParts: s.parts,
      yield: yld,
      yieldIsSample: px?.sample === true,
      lastAnnounced: last.announcedAt,
      lastSourceUrl: last.sourceUrl,
    });
  }
  return rows.sort((a, b) => b.score - a.score || b.latestDps - a.latestDps);
}

/**
 * Сар бүрийн зах зээлийн медиан ногдол ашгийн өгөөж:
 * сарын эцсийн ханшаар, сүүлийн 12 сард зарласан DPS-ээр.
 */
export function monthlyMedianYield(
  dividends: readonly Dividend[],
  prices: (ticker: string) => PriceHistoryFile | null,
  months: string[],
): Array<{ month: string; value: number }> {
  const byTicker = new Map<string, Dividend[]>();
  for (const d of dedupeDividends(dividends))
    if (d.ticker) (byTicker.get(d.ticker) ?? byTicker.set(d.ticker, []).get(d.ticker)!).push(d);
  const out: Array<{ month: string; value: number }> = [];
  for (const month of months) {
    const end = new Date(`${month}-01T00:00:00Z`);
    end.setUTCMonth(end.getUTCMonth() + 1);
    end.setUTCDate(0);
    const endIso = end.toISOString().slice(0, 10);
    const start = new Date(end);
    start.setUTCFullYear(start.getUTCFullYear() - 1);
    const startIso = start.toISOString().slice(0, 10);
    const ys: number[] = [];
    for (const [ticker, list] of byTicker) {
      const bar = closeOnOrBefore(prices(ticker)?.bars ?? [], endIso);
      if (!bar || bar.d < startIso) continue;
      const dps = list
        .filter((d) => d.announcedAt > startIso && d.announcedAt <= endIso)
        .reduce((a, d) => a + d.dps, 0);
      ys.push(dps / bar.c);
    }
    const m = median(ys);
    if (m !== null && ys.length >= 3) out.push({ month, value: m });
  }
  return out;
}

export { fiscalYear };
