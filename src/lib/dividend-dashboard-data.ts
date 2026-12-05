/**
 * Ногдол ашгийн dashboard-ийн өгөгдөл (build үед). Бүгд mse.mn-ийн бодит мэдэгдлээс.
 */
import {
  annualDps,
  consecutiveYears,
  dedupeDividends,
  dpsCagr,
  fiscalYear,
  stabilityScore,
} from './core/dividends';
import type { Dividend } from './data/schemas';
import { sectorGroup } from './compare-data';

export interface DividendCompany {
  ticker: string;
  name: string;
  sector: string;
  /** years-ийн дарааллаар: тухайн тайлант жилийн нийт DPS (₮/хувьцаа), тараагаагүй бол null */
  dps: Array<number | null>;
  /** years-ийн дарааллаар: мэдэгдэлд дурдсан нийт дүн ₮ (дурдаагүй мэдэгдэлтэй бол null) */
  total: Array<number | null>;
  streak: number;
  cagr5: number | null;
  score: number;
  lastAnnounced: string;
  lastSourceUrl: string;
}

export interface DividendDataset {
  years: number[];
  companies: DividendCompany[];
}

/** Тайлант жил бүрийн нийт дүн: тухайн жилийн бүх мэдэгдэлд дүн байвал нийлбэр, эс бөгөөс null */
export function yearTotals(
  list: readonly Dividend[],
  years: readonly number[],
): Array<number | null> {
  const deduped = dedupeDividends(list);
  return years.map((y) => {
    const inYear = deduped.filter((d) => fiscalYear(d) === y);
    if (!inYear.length || inYear.some((d) => d.totalAmount === null)) return null;
    return inYear.reduce((s, d) => s + d.totalAmount!, 0);
  });
}

export function buildDividendDataset(opts: {
  dividends: readonly Dividend[];
  names: Record<string, string>;
  sectors: Record<string, string>;
  asOfYear: number;
  yearsBack?: number;
}): DividendDataset {
  const lastFy = opts.asOfYear - 1;
  const years = Array.from(
    { length: opts.yearsBack ?? 6 },
    (_, i) => lastFy - (opts.yearsBack ?? 6) + 1 + i,
  );
  const byTicker = new Map<string, Dividend[]>();
  for (const d of opts.dividends)
    if (d.ticker) byTicker.set(d.ticker, [...(byTicker.get(d.ticker) ?? []), d]);

  const companies: DividendCompany[] = [];
  for (const [ticker, list] of byTicker) {
    const annual = annualDps(list);
    const streak = consecutiveYears(annual.keys(), opts.asOfYear);
    const cagr5 = dpsCagr(annual, 5);
    const last = [...list].sort((a, b) => b.announcedAt.localeCompare(a.announcedAt))[0]!;
    companies.push({
      ticker,
      name: opts.names[ticker] ?? last.company,
      sector: sectorGroup(opts.sectors[ticker] ?? null),
      dps: years.map((y) => annual.get(y) ?? null),
      total: yearTotals(list, years),
      streak,
      cagr5,
      score: stabilityScore({ streak, cagr: cagr5, payoutCv: null }).score,
      lastAnnounced: last.announcedAt,
      lastSourceUrl: last.sourceUrl,
    });
  }
  companies.sort((a, b) => b.score - a.score || b.lastAnnounced.localeCompare(a.lastAnnounced));
  return { years, companies };
}
