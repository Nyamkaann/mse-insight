import { describe, expect, it } from 'vitest';
import {
  compositeScore,
  computeScores,
  percentileRanks,
  strongFactors,
  winsorize,
  type ScoringInput,
} from './scoring';

const base = (o: Partial<ScoringInput>): ScoringInput => ({
  ticker: 'X',
  sector: 'A',
  earningsYield: 0.1,
  bookYield: 1,
  roe: 0.1,
  debtToEquity: 1,
  earningsCv: 0.2,
  dividendYield: 0.05,
  dividendStability: 50,
  avgValue30: 1e7,
  tradedDaysPct90: 0.8,
  return6m: 0,
  return12m: 0,
  ...o,
});

describe('winsorize', () => {
  it('clips extremes to quantiles and keeps nulls', () => {
    const v = winsorize([1, 2, 3, 4, 100, null], 0.25);
    expect(v[4]).toBe(4);
    expect(v[0]).toBe(2);
    expect(v[5]).toBeNull();
    expect(winsorize([1, 100])).toEqual([1, 100]);
  });
});

describe('percentileRanks', () => {
  it('ranks 0–100 with ties averaged and direction', () => {
    expect(percentileRanks([10, 20, 30])).toEqual([0, 50, 100]);
    expect(percentileRanks([10, 20, 30], false)).toEqual([100, 50, 0]);
    expect(percentileRanks([5, 5, 10])).toEqual([25, 25, 100]);
    expect(percentileRanks([7, null])).toEqual([50, null]);
  });
});

describe('computeScores', () => {
  const inputs = [
    base({ ticker: 'CHEAP', earningsYield: 0.25, bookYield: 2, return6m: -0.1, return12m: -0.2 }),
    base({ ticker: 'MID', earningsYield: 0.1, bookYield: 1 }),
    base({ ticker: 'LOSS', earningsYield: -0.05, bookYield: 0.5, roe: -0.1 }),
    base({ ticker: 'MOMO', earningsYield: 0.05, bookYield: 0.4, return6m: 0.4, return12m: 0.8 }),
  ];

  it('ranks factors within the sector', () => {
    const s = computeScores(inputs);
    const by = Object.fromEntries(s.map((x) => [x.ticker, x]));
    expect(by.CHEAP!.factors.value).toBe(100);
    expect(by.LOSS!.factors.value).toBeLessThan(by.MID!.factors.value); // сөрөг ашиг доор
    expect(by.MOMO!.factors.momentum).toBe(100);
    expect(by.LOSS!.factors.quality).toBeLessThan(by.MID!.factors.quality);
    expect(by.MID!.components.roe).toBeDefined();
  });

  it('falls back to the whole market for small sectors and flags missing factors', () => {
    const s = computeScores([
      base({ ticker: 'A1', sector: 'Small', return6m: 0.1, return12m: 0.1 }),
      base({ ticker: 'B1', sector: 'Other', return6m: 0.2, return12m: 0.2 }),
      base({ ticker: 'C1', sector: null, return6m: null, return12m: null }),
    ]);
    expect(s.find((x) => x.ticker === 'B1')!.factors.momentum).toBe(100);
    expect(s.find((x) => x.ticker === 'A1')!.factors.momentum).toBe(0);
    const c = s.find((x) => x.ticker === 'C1')!;
    expect(c.missing).toEqual(['momentum']);
    expect(c.factors.momentum).toBe(0);
  });
});

describe('compositeScore / strongFactors', () => {
  const f = { value: 80, quality: 60, dividend: 90, liquidity: 40, momentum: 20 };
  it('weights factors and normalizes weights', () => {
    expect(
      compositeScore(f, { value: 1, quality: 0, dividend: 0, liquidity: 0, momentum: 0 }),
    ).toBe(80);
    expect(
      compositeScore(f, { value: 2, quality: 2, dividend: 0, liquidity: 0, momentum: 0 }),
    ).toBe(70);
    expect(
      compositeScore(f, { value: 0, quality: 0, dividend: 0, liquidity: 0, momentum: 0 }),
    ).toBe(0);
  });
  it('lists strong factors sorted', () => {
    expect(strongFactors(f)).toEqual(['dividend', 'value']);
  });
});
