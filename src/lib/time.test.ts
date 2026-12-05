import { describe, expect, it } from 'vitest';
import {
  formatDateTimeULAT,
  formatDateULAT,
  formatTimeULAT,
  isOlderThanMonths,
  isStale,
  minutesSince,
  relativeTimeMn,
} from './time';

const now = new Date('2026-12-05T03:00:00Z'); // 11:00 ULAT

describe('ULAT formatting', () => {
  it('converts UTC to UTC+8', () => {
    expect(formatTimeULAT('2026-12-05T02:35:00Z')).toBe('10:35');
    expect(formatDateULAT('2026-12-05T20:35:00Z')).toBe('2026-12-06');
    expect(formatDateTimeULAT('2026-12-05T02:35:00Z')).toBe('2026-12-05 10:35');
  });
});

describe('minutesSince / isStale', () => {
  it('computes elapsed minutes', () => {
    expect(minutesSince('2026-12-05T02:45:00Z', now)).toBe(15);
    expect(minutesSince('2026-12-05T04:00:00Z', now)).toBe(0);
  });
  it('flags data older than 30 minutes', () => {
    expect(isStale('2026-12-05T02:31:00Z', now)).toBe(false);
    expect(isStale('2026-12-05T02:29:00Z', now)).toBe(true);
    expect(isStale('2026-12-05T02:50:00Z', now, 5)).toBe(true);
  });
  it('treats missing or invalid timestamps as stale', () => {
    expect(isStale(null, now)).toBe(true);
    expect(isStale(undefined, now)).toBe(true);
    expect(isStale('not-a-date', now)).toBe(true);
  });
});

describe('relativeTimeMn', () => {
  it.each([
    ['2026-12-05T02:59:40Z', 'дөнгөж сая'],
    ['2026-12-05T02:48:00Z', '12 мин өмнө'],
    ['2026-12-05T00:00:00Z', '3 цаг өмнө'],
    ['2026-12-02T03:00:00Z', '3 өдөр өмнө'],
  ])('%s → %s', (asOf, expected) => {
    expect(relativeTimeMn(asOf, now)).toBe(expected);
  });
});

describe('isOlderThanMonths', () => {
  it('detects reports older than 12 months', () => {
    expect(isOlderThanMonths('2025-11-30', 12, now)).toBe(true);
    expect(isOlderThanMonths('2026-01-15', 12, now)).toBe(false);
  });
});
