import { describe, expect, it } from 'vitest';
import type { Dividend, FinancialsFile, PriceHistoryFile } from './data/schemas';
import { buildCompanyStats, monthlyMedianYield } from './dividend-stats';

const meta = { source: 's', sourceUrl: 'https://x.mn', fetchedAt: '2026-12-01T00:00:00Z' };
const D = (o: Partial<Dividend>): Dividend => ({
  id: `${o.ticker}-${o.period}-${o.announcedAt}`,
  ticker: 'AAA',
  company: 'ААА',
  period: 'FY2025',
  dps: 10,
  totalAmount: null,
  recordDate: null,
  payBy: null,
  announcedAt: '2026-03-01',
  sourceUrl: 'https://mse.mn/news/a',
  ...o,
});
const prices = (ticker: string, sample: boolean, close = 100): PriceHistoryFile => ({
  ...meta,
  sample,
  ticker,
  bars: [
    { d: '2025-06-30', o: close, h: close, l: close, c: close, v: 1, val: close },
    { d: '2026-11-30', o: close, h: close, l: close, c: close, v: 1, val: close },
  ],
});
const fin = (sample: boolean): FinancialsFile => ({
  ...meta,
  sample,
  ticker: 'AAA',
  currency: 'MNT',
  periods: [2023, 2024, 2025].map((y) => ({
    period: `FY${y}`,
    periodEnd: `${y}-12-31`,
    publishedAt: `${y + 1}-02-01`,
    revenue: 1000,
    netIncome: 200,
    totalAssets: 1,
    totalEquity: 1,
    totalDebt: 0,
    sharesOutstanding: 10,
    dps: null,
  })),
});

const divs = [
  D({ period: 'FY2023', dps: 8, announcedAt: '2024-03-01' }),
  D({ period: 'FY2024', dps: 9, announcedAt: '2025-03-01' }),
  D({ period: 'FY2025', dps: 10, announcedAt: '2026-03-01' }),
  D({ ticker: null, company: 'Тодорхойгүй', period: 'FY2025' }),
];

describe('buildCompanyStats', () => {
  it('uses real financials for payout stability and flags sample prices', () => {
    const [row, ...rest] = buildCompanyStats(divs, {
      asOfYear: 2026,
      prices: (t) => prices(t, true),
      financials: () => fin(false),
      names: { AAA: 'ААА ХК' },
    });
    expect(rest).toHaveLength(0); // ticker-гүй мэдэгдлийг алгасна
    expect(row).toMatchObject({
      ticker: 'AAA',
      company: 'ААА ХК',
      latestYear: 2025,
      latestDps: 10,
      streak: 3,
      yieldIsSample: true,
    });
    expect(row!.cagr5).toBeCloseTo((10 / 8) ** 0.5 - 1);
    expect(row!.payoutCv).not.toBeNull(); // бодит EPS = 20 → payout 0.4, 0.45, 0.5
    expect(row!.yield).toBeCloseTo(10 / 100);
    expect(row!.history).toEqual([
      [2023, 8],
      [2024, 9],
      [2025, 10],
    ]);
  });

  it('excludes payout stability when financials are sample data', () => {
    const [row] = buildCompanyStats(divs, {
      asOfYear: 2026,
      prices: () => null,
      financials: () => fin(true),
      names: {},
    });
    expect(row!.payoutCv).toBeNull();
    expect(row!.scoreParts.payout).toBeNull();
    expect(row!.yield).toBeNull();
    expect(row!.company).toBe('ААА');
  });
});

describe('monthlyMedianYield', () => {
  it('needs at least three companies per month', () => {
    const list = ['A', 'B', 'C'].map((t, i) =>
      D({ ticker: t, dps: 10 + i, announcedAt: '2026-03-01' }),
    );
    const out = monthlyMedianYield(list, (t) => prices(t, true, 100), ['2026-11', '2025-01']);
    expect(out).toEqual([{ month: '2026-11', value: 0.11 }]);
    expect(monthlyMedianYield(list.slice(0, 2), (t) => prices(t, true), ['2026-11'])).toEqual([]);
  });
});
