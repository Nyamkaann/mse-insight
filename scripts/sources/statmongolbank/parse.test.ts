import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildIndicatorRequest, DEPOSIT_RATE, parseMonthlyIndicator } from './parse';

const raw = JSON.parse(
  readFileSync('tests/fixtures/statmongolbank/indicator-data-monthly.json', 'utf8'),
) as unknown;

describe('stat.mongolbank deposit rate (real fixture)', () => {
  it('extracts sorted monthly values as fractions', () => {
    const rows = parseMonthlyIndicator(raw, DEPOSIT_RATE.indicatorId);
    expect(rows[0]).toEqual({ month: '2025-01', rate: 0.1183 });
    expect(rows.find((r) => r.month === '2026-01')?.rate).toBeCloseTo(0.1202);
    expect(rows.map((r) => r.month)).toEqual([...rows.map((r) => r.month)].sort());
  });

  it('throws when the indicator is missing', () => {
    expect(() => parseMonthlyIndicator(raw, '1')).toThrow(/not in response/);
  });

  it('builds the monthly request body', () => {
    const body = buildIndicatorRequest({
      ...DEPOSIT_RATE,
      start: { year: 2020, month: 1 },
      end: { year: 2026, month: 12 },
    });
    expect(body.cycle_data).toMatchObject({ interval: '3', year_start: '2020', mq_end: '12' });
    expect(body.indicators).toEqual(['84982']);
  });
});
