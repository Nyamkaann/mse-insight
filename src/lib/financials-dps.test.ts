import { describe, expect, it } from 'vitest';
import type { Dividend, FinancialPeriod } from './data/schemas';
import { withDividendDps } from './financials-dps';

const P = (period: string): FinancialPeriod => ({
  period,
  periodEnd: '2025-12-31',
  publishedAt: '2026-02-20',
  revenue: 1,
  netIncome: 1,
  totalAssets: 1,
  totalEquity: 1,
  totalDebt: null,
  sharesOutstanding: null,
  dps: null,
});
const D = (o: Partial<Dividend>): Dividend => ({
  id: String(Math.random()),
  ticker: 'APU',
  company: 'АПУ',
  period: 'FY2025',
  dps: 10,
  totalAmount: null,
  recordDate: null,
  payBy: null,
  announcedAt: '2026-02-20',
  sourceUrl: 'https://mse.mn/news/x',
  ...o,
});

describe('withDividendDps', () => {
  it('fills FY dps from interim + final dividends, 0 when none, null for H1', () => {
    const out = withDividendDps(
      [P('2025H1'), P('FY2024'), P('FY2025')],
      [
        D({ period: '2025H1', dps: 30, announcedAt: '2025-08-01' }),
        D({ period: 'FY2025', dps: 40 }),
        D({ ticker: 'TDB', period: 'FY2024', dps: 99 }),
      ],
      'APU',
    );
    expect(out.map((p) => p.dps)).toEqual([null, 0, 70]);
  });
});
