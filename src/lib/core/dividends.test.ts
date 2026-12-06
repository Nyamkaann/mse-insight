import { describe, expect, it } from 'vitest';
import type { Dividend } from '../data/schemas';
import {
  annualDps,
  comparablePeriod,
  dividendSignals,
  calendarEvents,
  coefficientOfVariation,
  consecutiveYears,
  dedupeDividends,
  dpsCagr,
  fiscalYear,
  isInterim,
  marketTotalsByYear,
  realYield,
  stabilityScore,
} from './dividends';

const D = (o: Partial<Dividend>): Dividend => ({
  id: o.id ?? `${o.ticker}-${o.period}-${o.dps}`,
  ticker: 'APU',
  company: 'АПУ',
  period: 'FY2025',
  dps: 10,
  totalAmount: 1000,
  recordDate: null,
  payBy: null,
  announcedAt: '2026-03-01',
  sourceUrl: 'https://mse.mn/news/x',
  ...o,
});

describe('fiscal year helpers', () => {
  it('derives fiscal year from period or announcement', () => {
    expect(fiscalYear({ period: 'FY2025', announcedAt: '2026-03-01' })).toBe(2025);
    expect(fiscalYear({ period: '2026H1', announcedAt: '2026-08-19' })).toBe(2026);
    expect(fiscalYear({ period: null, announcedAt: '2026-03-01' })).toBe(2025);
    expect(isInterim('2026H1')).toBe(true);
    expect(isInterim('FY2025')).toBe(false);
    expect(isInterim(null)).toBe(false);
  });
});

describe('dedupe and annual DPS', () => {
  const list = [
    D({ period: 'FY2023', dps: 50, announcedAt: '2024-03-01' }),
    D({ period: 'FY2024', dps: 60, announcedAt: '2025-03-01' }),
    D({ period: 'FY2024', dps: 60, announcedAt: '2025-03-05', id: 'dup-en' }),
    D({ period: '2025H1', dps: 30, announcedAt: '2025-08-01' }),
    D({ period: 'FY2025', dps: 40, announcedAt: '2026-03-01' }),
  ];

  it('removes duplicate announcements keeping the earliest', () => {
    const d = dedupeDividends(list);
    expect(d).toHaveLength(4);
    expect(d.find((x) => x.period === 'FY2024')?.announcedAt).toBe('2025-03-01');
  });

  it('sums interim and final dividends per fiscal year', () => {
    expect([...annualDps(list)]).toEqual([
      [2023, 50],
      [2024, 60],
      [2025, 70],
    ]);
  });
});

describe('consecutiveYears', () => {
  it('counts the streak ending at the latest paid year', () => {
    expect(consecutiveYears([2021, 2022, 2023, 2024, 2025], 2026)).toBe(5);
    expect(consecutiveYears([2019, 2021, 2022, 2023], 2025)).toBe(3);
    expect(consecutiveYears([2018, 2019], 2026)).toBe(0); // тасарсан
    expect(consecutiveYears([], 2026)).toBe(0);
  });
});

describe('dpsCagr', () => {
  it('computes compound growth over the window', () => {
    const m = new Map([
      [2020, 100],
      [2021, 110],
      [2022, 121],
    ]);
    expect(dpsCagr(m)).toBeCloseTo(0.1);
    expect(dpsCagr(new Map([[2025, 10]]))).toBeNull();
    expect(
      dpsCagr(
        new Map([
          [2024, 0],
          [2025, 10],
        ]),
      ),
    ).toBeNull();
  });

  it('limits to the last maxYears+1 points', () => {
    const m = new Map([
      [2015, 1],
      [2023, 100],
      [2025, 121],
    ]);
    expect(dpsCagr(m, 2)).toBeCloseTo(0.1);
  });
});

describe('coefficientOfVariation', () => {
  it('measures dispersion relative to mean', () => {
    expect(coefficientOfVariation([0.5, 0.5, 0.5])).toBe(0);
    expect(coefficientOfVariation([0.4, 0.6])).toBeCloseTo(0.1414 / 0.5, 3);
    expect(coefficientOfVariation([0.5])).toBeNull();
    expect(coefficientOfVariation([-1, 1])).toBeNull();
  });
});

describe('stabilityScore', () => {
  it('scores a steady grower highly', () => {
    expect(stabilityScore({ streak: 5, cagr: 0.15, payoutCv: 0 }).score).toBe(100);
  });
  it('scores an irregular payer low', () => {
    expect(stabilityScore({ streak: 1, cagr: -0.2, payoutCv: 1.5 }).score).toBe(8);
  });
  it('reweights when parts are missing', () => {
    const s = stabilityScore({ streak: 5, cagr: null, payoutCv: null });
    expect(s.score).toBe(100);
    expect(s.parts.growth).toBeNull();
    expect(stabilityScore({ streak: 0, cagr: 0.025, payoutCv: null }).score).toBe(
      Math.round(((0.5 * 0.3) / 0.7) * 100),
    );
  });
});

describe('realYield', () => {
  it('subtracts inflation', () => {
    expect(realYield(0.12, 0.08)).toBeCloseTo(0.04);
    expect(realYield(null, 0.08)).toBeNull();
    expect(realYield(0.1, null)).toBeNull();
  });
});

describe('marketTotalsByYear', () => {
  it('splits interim and final totals and counts companies', () => {
    const rows = marketTotalsByYear([
      D({ ticker: 'APU', period: '2025H1', totalAmount: 100 }),
      D({ ticker: 'APU', period: 'FY2025', totalAmount: 300, dps: 20 }),
      D({ ticker: 'SUU', period: 'FY2025', totalAmount: 50 }),
      D({ ticker: 'TDB', period: 'FY2025', totalAmount: null, dps: 5 }),
      D({ ticker: 'APU', period: 'FY2024', totalAmount: 200, dps: 9 }),
    ]);
    expect(rows).toEqual([
      { year: 2024, interim: 0, final: 200, companies: 1, missingTotals: 0 },
      { year: 2025, interim: 100, final: 350, companies: 3, missingTotals: 1 },
    ]);
  });
});

describe('calendarEvents', () => {
  it('emits announced, record and pay-by events sorted by date', () => {
    const ev = calendarEvents([
      D({ announcedAt: '2026-08-19', recordDate: '2026-09-03', payBy: '2026-12-31' }),
    ]);
    expect(ev.map((e) => [e.date, e.type])).toEqual([
      ['2026-08-19', 'announced'],
      ['2026-09-03', 'record'],
      ['2026-12-31', 'payBy'],
    ]);
  });
});

describe('dedupeDividends: corrections and additional dividends', () => {
  it('keeps only the latest decision for the same period (correction)', () => {
    const d = dedupeDividends([
      D({ ticker: 'TTL', period: 'FY2020', dps: 357, announcedAt: '2021-03-09' }),
      D({ ticker: 'TTL', period: 'FY2020', dps: 535, announcedAt: '2021-05-04' }),
    ]);
    expect(d.map((x) => x.dps)).toEqual([535]);
    expect([...annualDps(d)]).toEqual([[2020, 535]]);
  });

  it('keeps additional dividends and interim + final separately', () => {
    const d = dedupeDividends([
      D({ ticker: 'BTG', period: 'FY2025', dps: 3960, announcedAt: '2026-02-24' }),
      {
        ...D({
          ticker: 'BTG',
          period: 'FY2025',
          dps: 3960,
          announcedAt: '2026-06-24',
          id: 'extra',
        }),
        additional: true,
      },
      D({ ticker: 'XAC', period: '2025H1', dps: 18, announcedAt: '2025-10-07' }),
      D({ ticker: 'XAC', period: 'FY2025', dps: 30, announcedAt: '2026-02-23' }),
    ]);
    expect(d).toHaveLength(4);
    expect([...annualDps(d.filter((x) => x.ticker === 'BTG'))]).toEqual([[2025, 7920]]);
  });
});

describe('dividendSignals', () => {
  const mk = (period: string, dps: number, announcedAt: string, extra = {}) => ({
    ticker: 'APU',
    period,
    dps,
    totalAmount: null,
    announcedAt,
    recordDate: null as string | null,
    payBy: null as string | null,
    ...extra,
  });
  const hist = [
    mk('FY2022', 40, '2023-04-01'),
    mk('FY2023', 50, '2024-04-01'),
    mk('2024H1', 30, '2024-08-01'),
    mk('FY2024', 60, '2025-04-01'),
    mk('2025H1', 24, '2025-08-01'),
  ];
  const kinds = (d: ReturnType<typeof mk>, h = hist, today = '2026-01-01') =>
    dividendSignals(d, h, today).map((s) => s.kind);

  it('анхны тараалт', () => {
    expect(kinds(hist[0]!)).toEqual(['first']);
  });
  it('өмнөх оны мөн үетэй харьцуулна', () => {
    const s = dividendSignals(hist[3]!, hist, '2026-01-01');
    expect(s[0]).toEqual({ kind: 'up', label: '+20% өмнөх оноос' });
    expect(s.at(-1)).toEqual({ kind: 'streak', label: '3 жил дараалан' });
    expect(kinds(hist[4]!)).toContain('down');
  });
  it('шинэ хагас жил, нэмэлт, ойртож буй огноо', () => {
    expect(kinds(hist[2]!)).toContain('new-period');
    const add = mk('FY2024', 10, '2025-05-01', { additional: true, recordDate: '2026-02-01' });
    expect(kinds(add, [...hist, add])).toEqual(['upcoming', 'additional', 'streak']);
  });
  it('comparablePeriod', () => {
    expect(comparablePeriod('FY2025')).toBe('FY2024');
    expect(comparablePeriod('2026H1')).toBe('2025H1');
    expect(comparablePeriod('x')).toBeNull();
  });
});
