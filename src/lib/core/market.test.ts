import { describe, expect, it } from 'vitest';
import {
  hhmmToMinutes,
  isTradingDay,
  isWithinWindow,
  marketPhase,
  previousTradingDay,
  toUlatParts,
} from './market';

const holidays = ['2026-12-29', '2026-11-26'];
const sessions = {
  auction: { start: '09:40', end: '10:00' },
  continuous: { start: '10:00', end: '13:00' },
  close: { start: '13:00', end: '13:05' },
};
// ULAT = UTC+8
const ulat = (iso: string) => new Date(`${iso}+08:00`);

describe('toUlatParts', () => {
  it('shifts to UTC+8 across midnight', () => {
    expect(toUlatParts(new Date('2026-12-04T20:30:00Z'))).toEqual({
      date: '2026-12-05',
      minutes: 270,
      weekday: 6,
    });
  });
});

describe('hhmmToMinutes', () => {
  it('parses and validates', () => {
    expect(hhmmToMinutes('09:40')).toBe(580);
    expect(() => hhmmToMinutes('25:00')).toThrow();
    expect(() => hhmmToMinutes('9h')).toThrow();
  });
});

describe('isTradingDay', () => {
  it('excludes weekends and holidays', () => {
    expect(isTradingDay(ulat('2026-12-04T11:00:00'), holidays)).toBe(true); // Fri
    expect(isTradingDay(ulat('2026-12-05T11:00:00'), holidays)).toBe(false); // Sat
    expect(isTradingDay(ulat('2026-12-06T11:00:00'), holidays)).toBe(false); // Sun
    expect(isTradingDay(ulat('2026-12-29T11:00:00'), holidays)).toBe(false); // holiday
  });
});

describe('isWithinWindow', () => {
  const w = { start: '09:40', end: '13:10' };
  it('respects window bounds [start, end)', () => {
    expect(isWithinWindow(ulat('2026-12-04T09:39:00'), w, holidays)).toBe(false);
    expect(isWithinWindow(ulat('2026-12-04T09:40:00'), w, holidays)).toBe(true);
    expect(isWithinWindow(ulat('2026-12-04T13:09:59'), w, holidays)).toBe(true);
    expect(isWithinWindow(ulat('2026-12-04T13:10:00'), w, holidays)).toBe(false);
    expect(isWithinWindow(ulat('2026-12-05T11:00:00'), w, holidays)).toBe(false);
  });
});

describe('marketPhase', () => {
  it.each([
    ['2026-12-04T09:00:00', 'closed'],
    ['2026-12-04T09:45:00', 'pre-open'],
    ['2026-12-04T11:00:00', 'open'],
    ['2026-12-04T13:02:00', 'closing'],
    ['2026-12-04T15:00:00', 'after-hours'],
    ['2026-12-05T11:00:00', 'closed'],
  ] as const)('%s → %s', (t, phase) => {
    expect(marketPhase(ulat(t), holidays, sessions)).toBe(phase);
  });
});

describe('previousTradingDay', () => {
  it('skips weekends and holidays', () => {
    expect(previousTradingDay(ulat('2026-12-07T11:00:00'), holidays)).toBe('2026-12-04'); // Mon → Fri
    expect(previousTradingDay(ulat('2026-11-27T11:00:00'), holidays)).toBe('2026-11-25'); // after holiday
  });
  it('throws when nothing is found', () => {
    expect(() => previousTradingDay(ulat('2026-12-07T11:00:00'), holidays, 1)).toThrow();
  });
});
