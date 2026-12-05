import { describe, expect, it } from 'vitest';
import type { FinancialPeriod } from '../data/schemas';
import {
  aggregate,
  baseValue,
  buildInsights,
  changeVs,
  emptySnapshot,
  fySnapshot,
  seriesCagr,
  verdictOf,
  type CompanySeries,
  type Snapshot,
} from './compare';

const FY = (o: Partial<FinancialPeriod>): FinancialPeriod => ({
  period: 'FY2025',
  periodEnd: '2025-12-31',
  publishedAt: '2026-02-15',
  revenue: 1000,
  netIncome: 100,
  totalAssets: 3000,
  totalEquity: 500,
  totalDebt: 250,
  sharesOutstanding: 100,
  dps: 0.5,
  ...o,
});

describe('fySnapshot', () => {
  it('computes valuation and quality from year-end price and FY report', () => {
    const s = fySnapshot(FY({}), FY({ period: 'FY2024', netIncome: 80 }), 10);
    expect(s).toMatchObject({
      marketCap: 1000,
      netIncome: 100,
      pe: 10,
      pb: 2,
      roe: 0.2,
      dividendYield: 0.05,
      netMargin: 0.1,
      debtToEquity: 0.5,
    });
    expect(s.epsGrowth).toBeCloseTo(0.25);
  });
  it('nulls ratios that are meaningless', () => {
    const s = fySnapshot(FY({ netIncome: -10, totalEquity: -5 }), null, null);
    expect(s).toMatchObject({
      marketCap: null,
      pe: null,
      pb: null,
      roe: null,
      debtToEquity: null,
      dividendYield: null,
      epsGrowth: null,
    });
    expect(s.netIncome).toBe(-10);
  });
});

describe('aggregate / baseValue / changeVs', () => {
  const a: Snapshot = { ...emptySnapshot(), marketCap: 100, netIncome: 10, pe: 5, roe: 0.1 };
  const b: Snapshot = { ...emptySnapshot(), marketCap: 300, netIncome: null, pe: 9, roe: 0.3 };
  it('sums additive metrics and takes medians of ratios', () => {
    expect(aggregate([a, b])).toEqual({ marketCap: 400, netIncome: 10, pe: 7, roe: 0.2 });
    expect(aggregate([]).marketCap).toBeNull();
  });
  it('computes previous-period and 5-year average bases', () => {
    const s = [10, 20, null, 40, 50, 60];
    expect(baseValue(s, 5, 'prev')).toBe(50);
    expect(baseValue(s, 0, 'prev')).toBeNull();
    expect(baseValue(s, 5, 'avg5')).toBe(30);
    expect(baseValue([null, null], 1, 'avg5')).toBeNull();
  });
  it('returns percent or point changes', () => {
    expect(changeVs(120, 100, false)).toBeCloseTo(0.2);
    expect(changeVs(0.25, 0.2, true)).toBeCloseTo(0.05);
    expect(changeVs(-50, -100, false)).toBeCloseTo(0.5); // алдагдал багассан = сайжирсан
    expect(changeVs(5, 0, false)).toBeNull();
    expect(changeVs(null, 1, false)).toBeNull();
  });
});

describe('seriesCagr', () => {
  it('uses the first positive value to the last', () => {
    expect(seriesCagr([-5, 100, null, 121])).toBeCloseTo((121 / 100) ** 0.5 - 1);
    expect(seriesCagr([null, 50])).toBeNull();
    expect(seriesCagr([100, -10])).toBeNull();
  });
});

describe('buildInsights', () => {
  const series = (ticker: string, f: (i: number) => Partial<Snapshot>): CompanySeries => ({
    ticker,
    snapshots: Array.from({ length: 6 }, (_, i) => ({ ...emptySnapshot(), ...f(i) })),
  });
  const companies = [
    series('CHEAP', (i) => ({
      pe: i === 5 ? 3 : 8,
      roe: 0.1,
      dividendYield: 0.02,
      netIncome: 100,
    })),
    series('BETTER', (i) => ({
      pe: 10,
      roe: i === 5 ? 0.3 : 0.15,
      dividendYield: 0.12,
      netIncome: 100,
    })),
    series('GROW', (i) => ({ pe: 12, roe: 0.1, dividendYield: 0.01, netIncome: 100 * 2 ** i })),
  ];

  it('picks the company for each insight', () => {
    const ins = buildInsights(companies, 5);
    expect(ins.map((x) => [x.tag, x.ticker])).toEqual([
      ['Үнэлгээ', 'CHEAP'],
      ['Ашигт ажиллагаа', 'BETTER'],
      ['Ногдол ашиг', 'BETTER'],
      ['Өсөлт', 'GROW'],
    ]);
    expect(ins[0]!.body).toContain('63% доогуур');
    expect(ins[3]!.head).toContain('100.0%');
  });

  it('skips insights without data', () => {
    expect(buildInsights([series('X', () => ({}))], 5)).toEqual([]);
  });
});

describe('verdictOf', () => {
  it('summarizes direction-aware changes', () => {
    expect(
      verdictOf([
        { change: 0.1, higherIsBetter: true },
        { change: -0.2, higherIsBetter: false },
      ]),
    ).toBe('improved');
    expect(
      verdictOf([
        { change: -0.1, higherIsBetter: true },
        { change: 0.2, higherIsBetter: false },
      ]),
    ).toBe('worse');
    expect(
      verdictOf([
        { change: 0.1, higherIsBetter: true },
        { change: 0.2, higherIsBetter: false },
      ]),
    ).toBe('mixed');
    expect(
      verdictOf([
        { change: null, higherIsBetter: true },
        { change: 1, higherIsBetter: null },
      ]),
    ).toBe('n/a');
  });
});
