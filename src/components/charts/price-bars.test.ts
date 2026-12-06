import { describe, expect, it } from 'vitest';
import { decodeBars, encodeBars, type CompactBar } from './PriceChart';

describe('price bar encoding', () => {
  it('round-trips bars, including decimals', () => {
    const bars: CompactBar[] = [
      ['2021-01-04', 6738, 6798, 6690, 6708, 15899, 106650492],
      ['2021-01-05', 12.5, 13.25, 12, 13, 0, 0],
    ];
    expect(decodeBars(encodeBars(bars))).toEqual(bars);
  });

  it('handles an empty series', () => {
    expect(encodeBars([])).toBe('');
    expect(decodeBars('')).toEqual([]);
  });
});
