import { describe, expect, it } from 'vitest';
import type { FinancialsFile, PriceBar } from './data/schemas';
import { earningsCv, scoringInputFor } from './scoring-inputs';

const meta = { source: 's', sourceUrl: 'https://x.mn', fetchedAt: '2026-12-01T00:00:00Z' };
const fin = (ni: number[]): FinancialsFile => ({
  ...meta,
  ticker: 'AAA',
  currency: 'MNT',
  periods: ni.map((n, i) => ({
    period: `FY${2021 + i}`,
    periodEnd: `${2021 + i}-12-31`,
    publishedAt: `${2022 + i}-02-15`,
    revenue: 1000,
    netIncome: n,
    totalAssets: 2000,
    totalEquity: 1000,
    totalDebt: 500,
    sharesOutstanding: 100,
    dps: null,
  })),
});
const bars: PriceBar[] = ['2025-11-03', '2026-05-04', '2026-11-30'].map((d, i) => ({
  d,
  o: 10,
  h: 10,
  l: 10,
  c: 10 + i,
  v: 1,
  val: 10,
}));

describe('earningsCv', () => {
  it('uses only published FY results', () => {
    expect(earningsCv(fin([100, 100, 100]), '2026-12-01')).toBe(0);
    expect(earningsCv(fin([100, 100, 100]), '2023-03-01')).toBeNull(); // зөвхөн 2 нийтлэгдсэн
    expect(earningsCv(fin([100, -100, 0]), '2026-12-01')).toBeNull(); // дундаж 0
    expect(earningsCv(null, '2026-12-01')).toBeNull();
  });
});

describe('scoringInputFor', () => {
  it('builds look-ahead-safe inputs', () => {
    const input = scoringInputFor(
      {
        ticker: 'AAA',
        sector: 'X',
        prices: { ...meta, ticker: 'AAA', bars },
        financials: fin([80, 90, 100, 110, 120]),
        dividends: [
          {
            id: 'a',
            ticker: 'AAA',
            company: 'A',
            period: 'FY2025',
            dps: 0.6,
            totalAmount: null,
            recordDate: null,
            payBy: null,
            announcedAt: '2026-03-01',
            sourceUrl: 'https://mse.mn/n/a',
          },
          {
            id: 'b',
            ticker: 'AAA',
            company: 'A',
            period: 'FY2026',
            dps: 9,
            totalAmount: null,
            recordDate: null,
            payBy: null,
            announcedAt: '2027-03-01',
            sourceUrl: 'https://mse.mn/n/b',
          },
        ],
      },
      '2026-12-01',
      { minAvgValue30: 0, minTradedDaysPct90: 0 },
    )!;
    expect(input.price).toBe(12);
    expect(input.earningsYield).toBeCloseTo(1.2 / 12);
    expect(input.dividendYield).toBeCloseTo(0.6 / 12); // ирээдүйн мэдэгдлийг оруулаагүй
    expect(input.dividendStability).toBeGreaterThan(0);
    expect(input.earningsCv).not.toBeNull();
  });

  it('returns null before the first price', () => {
    expect(
      scoringInputFor(
        {
          ticker: 'A',
          sector: null,
          prices: { ...meta, ticker: 'AAA', bars },
          financials: null,
          dividends: [],
        },
        '2020-01-01',
        { minAvgValue30: 0, minTradedDaysPct90: 0 },
      ),
    ).toBeNull();
  });
});
