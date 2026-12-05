import { describe, expect, it } from 'vitest';
import type { Dividend } from './data/schemas';
import { buildDividendDataset, yearTotals } from './dividend-dashboard-data';

const D = (o: Partial<Dividend>): Dividend => ({
  id: `${o.ticker}-${o.period}-${o.announcedAt}-${o.dps}`,
  ticker: 'APU',
  company: 'АПУ',
  period: 'FY2025',
  dps: 10,
  totalAmount: 1000,
  recordDate: null,
  payBy: null,
  announcedAt: '2026-02-20',
  sourceUrl: 'https://mse.mn/news/x',
  ...o,
});

describe('yearTotals', () => {
  it('sums known totals per fiscal year and nulls partially known years', () => {
    const list = [
      D({ period: '2025H1', totalAmount: 400, announcedAt: '2025-08-01' }),
      D({ period: 'FY2025', totalAmount: 600, dps: 12 }),
      D({ period: 'FY2024', totalAmount: null, dps: 9, announcedAt: '2025-02-20' }),
    ];
    expect(yearTotals(list, [2023, 2024, 2025])).toEqual([null, null, 1000]);
  });
});

describe('buildDividendDataset', () => {
  it('builds per-company year series, stats and ordering', () => {
    const ds = buildDividendDataset({
      dividends: [
        D({ ticker: 'APU', period: 'FY2023', dps: 50, announcedAt: '2024-02-20' }),
        D({ ticker: 'APU', period: 'FY2024', dps: 60, announcedAt: '2025-02-20' }),
        D({ ticker: 'APU', period: '2025H1', dps: 30, announcedAt: '2025-08-01' }),
        D({ ticker: 'APU', period: 'FY2025', dps: 40 }),
        D({ ticker: 'SUU', period: 'FY2020', dps: 5, announcedAt: '2021-02-20' }),
        D({ ticker: null, company: 'Тодорхойгүй' }),
      ],
      names: { APU: 'АПУ ХК' },
      sectors: { APU: 'Хүнс, ундаа' },
      asOfYear: 2026,
      yearsBack: 3,
    });
    expect(ds.years).toEqual([2023, 2024, 2025]);
    expect(ds.companies.map((c) => c.ticker)).toEqual(['APU', 'SUU']);
    const apu = ds.companies[0]!;
    expect(apu).toMatchObject({
      name: 'АПУ ХК',
      sector: 'Хүнс, худалдаа',
      dps: [50, 60, 70],
      streak: 3,
    });
    expect(apu.cagr5).toBeCloseTo((70 / 50) ** 0.5 - 1);
    expect(ds.companies[1]).toMatchObject({ dps: [null, null, null], streak: 0, sector: 'Бусад' });
  });
});
