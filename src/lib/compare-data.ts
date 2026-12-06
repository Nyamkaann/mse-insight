/**
 * Build үед харьцуулалтын dashboard-ийн өгөгдлийг бэлтгэнэ (props болж browser-т очно).
 */
import { emptySnapshot, fySnapshot, type Snapshot, SNAPSHOT_KEYS } from './core/compare';
import { closeOnOrBefore, median } from './core/metrics';
import type { FinancialsFile, PriceHistoryFile, StockMetricsRow } from './data/schemas';

export const FY_YEARS = [2021, 2022, 2023, 2024, 2025] as const;
export const PERIOD_LABELS = [...FY_YEARS.map(String), 'Одоо'] as const;

export interface CompareCompany {
  ticker: string;
  name: string;
  sector: string;
  sample: boolean;
  /** PERIOD_LABELS-ийн дарааллаар */
  snapshots: Snapshot[];
}

export interface CompareDataset {
  periods: string[];
  companies: CompareCompany[];
  /** Бүх компанийн медиан (зах зээлийн медиан мөр) */
  market: Snapshot[];
  asOf: string | null;
}

/** Салбарын нэрийг харьцуулалтын бүлэгт нэгтгэх (sidebar-ийн chip цөөн байх) */
export function sectorGroup(sector: string | null): string {
  if (!sector) return 'Бусад';
  if (sector === 'Банк') return 'Банк';
  if (/хүнс|ундаа|худалдаа/i.test(sector)) return 'Хүнс, худалдаа';
  if (sector === 'ББСБ') return 'ББСБ/Финтек';
  if (/уул|үйлдвэр/i.test(sector)) return 'Уул уурхай, үйлдвэр';
  if (/даатгал/i.test(sector)) return 'Даатгал';
  if (/санхүү/i.test(sector)) return 'Санхүү (бусад)';
  return 'Үйлчилгээ, бусад';
}

export function buildCompareDataset(opts: {
  rows: readonly StockMetricsRow[];
  prices: (t: string) => PriceHistoryFile | null;
  financials: (t: string) => FinancialsFile | null;
  asOf: string | null;
}): CompareDataset {
  const companies: CompareCompany[] = [];
  for (const row of opts.rows) {
    const px = opts.prices(row.ticker);
    const fin = opts.financials(row.ticker);
    const snaps: Snapshot[] = FY_YEARS.map((y) => {
      const fy = fin?.periods.find((p) => p.period === `FY${y}`);
      if (!fy) return emptySnapshot();
      const prev = fin?.periods.find((p) => p.period === `FY${y - 1}`) ?? null;
      const price = closeOnOrBefore(px?.bars ?? [], `${y}-12-31`)?.c ?? null;
      return fySnapshot(fy, prev, price);
    });
    // Сүүлийн тайлан (жил эсвэл хагас жил): өмч, хөрөнгө, NPL нь тухайн өдрийн үлдэгдэл
    const latest = [...(fin?.periods ?? [])]
      .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
      .at(-1);
    const shares = row.marketCap !== null && row.price ? row.marketCap / row.price : null;
    snaps.push({
      marketCap: row.marketCap,
      netIncome: row.eps !== null && shares !== null ? row.eps * shares : null,
      pe: row.pe,
      pb: row.pb,
      roe: row.roe,
      dividendYield: row.dividendYield,
      epsGrowth: row.epsGrowth,
      netMargin: row.netMargin,
      debtToEquity: row.debtToEquity,
      totalEquity: latest?.totalEquity ?? null,
      totalAssets: latest?.totalAssets ?? null,
      npl: latest?.npl ?? null,
    });
    companies.push({
      ticker: row.ticker,
      name: row.name,
      sector: sectorGroup(row.sector),
      sample: row.sample,
      snapshots: snaps,
    });
  }
  const market = PERIOD_LABELS.map((_, i) => {
    const s = emptySnapshot();
    for (const k of SNAPSHOT_KEYS) s[k] = median(companies.map((c) => c.snapshots[i]![k]));
    return s;
  });
  // Зах зээлийн үнэлгээгээр эрэмбэлсэн
  companies.sort(
    (a, b) => (b.snapshots.at(-1)!.marketCap ?? 0) - (a.snapshots.at(-1)!.marketCap ?? 0),
  );
  return { periods: [...PERIOD_LABELS], companies, market, asOf: opts.asOf };
}
