import { describe, expect, it } from 'vitest';
import { url } from './url';

describe('url', () => {
  it('adds a trailing slash to page paths', () => {
    expect(url('/')).toBe('/');
    expect(url('/compare')).toBe('/compare/');
    expect(url('stocks/APU')).toBe('/stocks/APU/');
    expect(url('/about/')).toBe('/about/');
  });

  it('keeps query and hash after the slash', () => {
    expect(url('/compare?t=APU')).toBe('/compare/?t=APU');
    expect(url('/methodology#scoring')).toBe('/methodology/#scoring');
  });

  it('leaves files with an extension alone', () => {
    expect(url('/favicon-32.png')).toBe('/favicon-32.png');
    expect(url('/data/live/quotes.json')).toBe('/data/live/quotes.json');
  });
});
