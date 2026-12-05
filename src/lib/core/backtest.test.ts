import { describe, expect, it } from 'vitest';
import {
  equityCurve,
  firstTradingDayOfMonths,
  maxDrawdown,
  performanceStats,
  runBacktest,
} from './backtest';

describe('performance stats', () => {
  it('builds equity curve and drawdown', () => {
    const c = equityCurve([0.1, -0.5], 100);
    expect(c[0]).toBe(100);
    expect(c[1]).toBeCloseTo(110);
    expect(c[2]).toBeCloseTo(55);
    expect(maxDrawdown([100, 120, 60, 130])).toBeCloseTo(-0.5);
    expect(maxDrawdown([100, 101])).toBe(0);
  });

  it('computes CAGR and annualized volatility', () => {
    const r = Array.from({ length: 24 }, () => 0.01);
    const s = performanceStats(r);
    expect(s.months).toBe(24);
    expect(s.cagr).toBeCloseTo(1.01 ** 12 - 1);
    expect(s.volatility).toBeCloseTo(0);
    expect(s.totalReturn).toBeCloseTo(1.01 ** 24 - 1);
    expect(performanceStats([0.05]).cagr).toBeNull();
    expect(performanceStats([0.05]).volatility).toBeNull();
  });
});

describe('runBacktest', () => {
  const prices: Record<string, Record<string, number>> = {
    A: { '2026-01-02': 100, '2026-02-02': 110, '2026-03-02': 121 },
    B: { '2026-01-02': 100, '2026-02-02': 90, '2026-03-02': 90 },
  };
  const priceAt = (t: string, d: string) => prices[t]?.[d] ?? null;
  const dates = ['2026-01-02', '2026-02-02', '2026-03-02'];

  it('computes weighted returns and costs on turnover', () => {
    const p = runBacktest({
      dates,
      select: () =>
        new Map([
          ['A', 0.5],
          ['B', 0.5],
        ]),
      priceAt,
      costPerTrade: 0,
    });
    expect(p).toHaveLength(2);
    expect(p[0]!.ret).toBeCloseTo(0);
    expect(p[0]!.turnover).toBeCloseTo(0.5); // бэлэн мөнгөнөөс 100% → хоёр тал
    expect(p[1]!.ret).toBeCloseTo(0.05);
    expect(p[1]!.turnover).toBeGreaterThan(0); // drift-ийг буцааж тэнцвэржүүлсэн
  });

  it('deducts transaction costs', () => {
    const p = runBacktest({
      dates,
      select: () => new Map([['A', 1]]),
      priceAt,
      costPerTrade: 0.01,
    });
    expect(p[0]!.ret).toBeCloseTo(0.1 - 0.5 * 2 * 0.01);
    expect(p[1]!.turnover).toBeCloseTo(0);
  });

  it('treats missing prices as zero return and keeps unallocated weight as cash', () => {
    const p = runBacktest({
      dates: ['2026-01-02', '2026-02-02'],
      select: () => new Map([['Z', 0.5]]),
      priceAt,
      costPerTrade: 0,
    });
    expect(p[0]!.ret).toBe(0);
  });
});

describe('firstTradingDayOfMonths', () => {
  it('picks the first date per month', () => {
    expect(
      firstTradingDayOfMonths(['2026-02-03', '2026-01-05', '2026-01-02', '2026-02-02']),
    ).toEqual(['2026-01-02', '2026-02-02']);
  });
});
