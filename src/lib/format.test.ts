import { describe, expect, it } from 'vitest';
import {
  MINUS,
  abbreviate,
  abbreviateMNT,
  arrow,
  direction,
  formatChange,
  formatMNT,
  formatNumber,
  formatPercent,
} from './format';

describe('formatNumber', () => {
  it('formats with thousands separators', () => {
    expect(formatNumber(1234567.891)).toBe('1,234,567.89');
    expect(formatNumber(1234567.891, { max: 0 })).toBe('1,234,568');
    expect(formatNumber(5, { min: 2, max: 2 })).toBe('5.00');
  });
  it('uses a real minus sign', () => {
    expect(formatNumber(-1234)).toBe(`${MINUS}1,234`);
  });
  it('returns a dash for missing values', () => {
    expect(formatNumber(null)).toBe('—');
    expect(formatNumber(undefined)).toBe('—');
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

describe('formatMNT', () => {
  it('suffixes ₮', () => {
    expect(formatMNT(1234.5)).toBe('1,234.5 ₮');
    expect(formatMNT(null)).toBe('—');
  });
});

describe('abbreviate', () => {
  it.each([
    [1_234_000_000_000, '1.2 их наяд'],
    [1_234_000_000, '1.2 тэрбум'],
    [56_100_000, '56.1 сая'],
    [12_500, '12.5 мянга'],
    [999, '999'],
    [-2_500_000_000, `${MINUS}2.5 тэрбум`],
  ])('%d → %s', (n, expected) => {
    expect(abbreviate(n)).toBe(expected);
  });
  it('handles missing values and currency', () => {
    expect(abbreviate(null)).toBe('—');
    expect(abbreviateMNT(1_200_000_000)).toBe('1.2 тэрбум ₮');
    expect(abbreviateMNT(undefined)).toBe('—');
  });
});

describe('direction / arrow', () => {
  it('classifies', () => {
    expect(direction(0.5)).toBe('up');
    expect(direction(-0.5)).toBe('down');
    expect(direction(0)).toBe('flat');
    expect(direction(null)).toBe('flat');
    expect(arrow('up')).toBe('▲');
    expect(arrow('down')).toBe('▼');
    expect(arrow('flat')).toBe('●');
  });
});

describe('formatPercent', () => {
  it('formats fractions as percents', () => {
    expect(formatPercent(0.0123)).toBe('1.23%');
    expect(formatPercent(0.0123, { signed: true })).toBe('+1.23%');
    expect(formatPercent(-0.0087, { signed: true })).toBe(`${MINUS}0.87%`);
    expect(formatPercent(0.1, { digits: 1 })).toBe('10.0%');
  });
  it('does not print a sign for values that round to zero', () => {
    expect(formatPercent(-0.00001, { signed: true })).toBe('0.00%');
    expect(formatPercent(0, { signed: true })).toBe('0.00%');
  });
  it('returns a dash for missing values', () => {
    expect(formatPercent(null)).toBe('—');
  });
});

describe('formatChange', () => {
  it('signs absolute changes', () => {
    expect(formatChange(12.5)).toBe('+12.5');
    expect(formatChange(-3)).toBe(`${MINUS}3`);
    expect(formatChange(0)).toBe('0');
    expect(formatChange(null)).toBe('—');
  });
});
