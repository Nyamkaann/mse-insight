import { describe, expect, it } from 'vitest';
import {
  normalizeCompanyName,
  normalizeText,
  parseMnDate,
  parseNumber,
  parsePercent,
} from './normalize';

describe('normalizeText', () => {
  it('applies NFC and collapses whitespace', () => {
    expect(normalizeText('  АПУ\u00a0\u00a0ХК \n ')).toBe('АПУ ХК');
    expect(normalizeText('a\u200bb')).toBe('ab');
    // decomposed "й" (и + combining breve) → precomposed
    expect(normalizeText('\u0438\u0306')).toBe('\u0439');
  });
});

describe('parseNumber', () => {
  it.each([
    ['1,234.5', 1234.5],
    ['3,613.08', 3613.08],
    ['1 234,5', 1234.5],
    ['1.234.567', 1234567],
    ['1.234,56', 1234.56],
    ['1234,5', 1234.5],
    ['0,226', 0.226],
    ['18,8', 18.8],
    ['1,234', 1234],
    ['12,345,678', 12345678],
    ['(1,234)', -1234],
    ['−12.3', -12.3],
    ['-0.87%', -0.87],
    ['₮ 1,234', 1234],
    ['MNT 14,119,403,207', 14119403207],
    ['12.00', 12],
    ['0.20', 0.2],
    ["1'000", 1000],
  ])('%s → %d', (input, expected) => {
    expect(parseNumber(input)).toBeCloseTo(expected, 6);
  });

  it('applies Mongolian units when asked', () => {
    expect(parseNumber('56.1 сая ₮', { units: true })).toBeCloseTo(56_100_000);
    expect(parseNumber('1.2 тэрбум ₮', { units: true })).toBeCloseTo(1_200_000_000);
    expect(parseNumber('94.0 их наяд ₮', { units: true })).toBeCloseTo(94e12);
    expect(parseNumber('350 мян.₮', { units: true })).toBe(350_000);
    expect(parseNumber('56.1 сая ₮')).toBeCloseTo(56.1);
  });

  it('returns null for empty or non-numeric input', () => {
    for (const v of [null, undefined, '', '-', '—', 'N/A', 'abc', Number.NaN]) {
      expect(parseNumber(v)).toBeNull();
    }
    expect(parseNumber(42)).toBe(42);
  });
});

describe('parsePercent', () => {
  it('converts to a fraction', () => {
    expect(parsePercent('12.5%')).toBeCloseTo(0.125);
    expect(parsePercent('-0.87%')).toBeCloseTo(-0.0087);
    expect(parsePercent(null)).toBeNull();
  });
});

describe('parseMnDate', () => {
  it.each([
    ['2026 оны 09 дүгээр сарын 03-ны өдөр', '2026-09-03'],
    ['2026 оны 9 дүгээр сарын 26-ны өдрөөр', '2026-09-26'],
    ['2026 оны 12 дугаар сарын 31-ний өдрийн дотор', '2026-12-31'],
    ['2026 оны 8-р сарын 12', '2026-08-12'],
    ['2026.12.31', '2026-12-31'],
    ['(as of 2026/04/26)', '2026-04-26'],
    ['2026-08-19', '2026-08-19'],
  ])('%s → %s', (input, expected) => {
    expect(parseMnDate(input)).toBe(expected);
  });

  it('rejects invalid dates and empty input', () => {
    expect(parseMnDate('2026 оны 02 дугаар сарын 30')).toBeNull();
    expect(parseMnDate('2026-13-01')).toBeNull();
    expect(parseMnDate('')).toBeNull();
    expect(parseMnDate(null)).toBeNull();
    expect(parseMnDate('огноогүй')).toBeNull();
  });
});

describe('normalizeCompanyName', () => {
  it.each([
    ['“АПУ” ХК', 'апу'],
    ['"СҮҮ" ХК', 'сүү'],
    ['АПУ ХК', 'апу'],
    ['Хүрд XK', 'хүрд'],
    ['Э-Транс ложистикс XК', 'э транс ложистикс'],
    ['БИДИСЕК ҮЦК', 'бидисек'],
    ['Тандэм инвэст ББСБ ХК', 'тандэм инвэст'],
    ['Өлзий- Дундговь ХК', 'өлзий дундговь'],
    ['"Mongolian stock exchange" JSC', 'mongolian stock exchange'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeCompanyName(input)).toBe(expected);
  });
});
