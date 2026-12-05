import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalizeCompanyName } from '../../../src/lib/core/normalize';
import {
  buildAliasIndex,
  parseCategories,
  parseDisclosurePage,
  parseSecurityOptions,
} from './parse';

const read = (n: string) => readFileSync(`tests/fixtures/openmse/${n}`, 'utf8');

describe('open.mse.mn home (real fixture)', () => {
  const home = read('home.html');

  it('parses the security list from the search form', () => {
    const list = parseSecurityOptions(home);
    expect(list.length).toBeGreaterThan(200);
    expect(list).toContainEqual({ openMseId: 2, ticker: 'UYN', name: 'Монгол савхи ХК' });
    expect(list.find((s) => s.ticker === 'APU')?.openMseId).toBe(90);
    expect(new Set(list.map((s) => s.openMseId)).size).toBe(list.length);
  });

  it('parses disclosure categories', () => {
    const cats = parseCategories(home);
    expect(cats.get(9)).toBe('Санхүү тайлан');
    expect(cats.get(14)).toBe('Ногдол ашиг');
    expect(cats.has(0)).toBe(false);
  });
});

describe('open.mse.mn disclosure search (real fixtures)', () => {
  it('parses an all-company dividend page with total', () => {
    const page = parseDisclosurePage(read('disclosures-dividend.html'));
    expect(page.total).toBe(130);
    expect(page.items).toHaveLength(20);
    expect(page.items[0]).toEqual({
      openMseId: 568,
      company: 'Хас Банк',
      categoryId: 14,
      category: 'Ногдол ашиг',
      date: '2026-10-30',
    });
  });

  it('parses a single-company financial report page', () => {
    const page = parseDisclosurePage(read('disclosures-apu-financial.html'));
    expect(page.items.length).toBeGreaterThanOrEqual(10);
    expect(page.items.every((i) => i.openMseId === 90 && i.categoryId === 9)).toBe(true);
    expect(page.items[0]!.date).toBe('2026-07-28');
  });

  it('returns no items for unrelated HTML', () => {
    expect(parseDisclosurePage('<html><body><p>Хоосон</p></body></html>')).toEqual({
      items: [],
      total: null,
      hasNext: false,
    });
  });
});

describe('buildAliasIndex', () => {
  it('maps company names from other sources to tickers', () => {
    const find = buildAliasIndex([
      { ticker: 'APU', aliases: [normalizeCompanyName('АПУ ХК')] },
      { ticker: 'SUU', aliases: [normalizeCompanyName('Сүү ХК')] },
      { ticker: 'XAC', aliases: [normalizeCompanyName('Хас Банк')] },
      { ticker: 'ZGEB', aliases: [normalizeCompanyName('АПУ бонд')], kind: 'bond' },
    ]);
    expect(find('“АПУ” ХК')).toBe('APU');
    expect(find('СҮҮ')).toBe('SUU');
    expect(find('ХАСБАНК')).toBe('XAC');
    expect(find('АПУ')).toBe('APU');
    expect(find('Тодорхойгүй ХК')).toBeNull();
  });
});
