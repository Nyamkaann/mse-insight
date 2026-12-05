import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFx, parseInflation, parsePolicyRate, SourceResponseError } from './parse';

const fx = (name: string) =>
  JSON.parse(readFileSync(`tests/fixtures/mongolbank/${name}`, 'utf8')) as unknown;

describe('mongolbank parsers (real fixtures)', () => {
  it('parses official FX rates', () => {
    const rows = parseFx(fx('currency-rates.json'));
    expect(rows).toHaveLength(16);
    expect(rows[0]!.date).toBe('2026-11-20');
    const latest = rows.find((r) => r.date === '2026-12-05');
    expect(latest?.rates.USD).toBeCloseTo(3613.08);
    expect(latest?.rates.CNY).toBeCloseTo(541.59);
    expect(latest?.rates.KRW).toBeCloseTo(2.73);
    expect(Object.keys(latest!.rates)).not.toContain('XAU');
  });

  it('parses policy rate history as fractions', () => {
    const rows = parsePolicyRate(fx('policy-interest-rate.json'));
    expect(rows[0]).toEqual({
      effectiveFrom: '2016-01-14',
      policyRate: 0.12,
      repo: 0.125,
      overnightDeposit: 0.1,
      overnightRepo: 0.14,
    });
    expect(rows.every((r) => r.policyRate > 0 && r.policyRate < 0.3)).toBe(true);
  });

  it('parses monthly inflation', () => {
    const rows = parseInflation(fx('inflation.json'));
    expect(rows[0]).toMatchObject({ month: '2024-01', yoy: 0.067, mom: 0.008, ytd: 0.008 });
    expect(rows[0]!.ulaanbaatarYoy).toBeCloseTo(0.072);
    expect(rows[0]!.coreYoy).toBeCloseTo(0.057);
  });

  it('throws a typed error on success:false responses', () => {
    expect(() => parsePolicyRate(fx('error-no-result.json'))).toThrow(SourceResponseError);
  });

  it('rejects malformed payloads', () => {
    expect(() => parseFx({ success: true, data: 'oops' })).toThrow();
    expect(() => parseFx({ foo: 1 })).toThrow();
  });
});
