import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractArticle, parseDividendNews, parseDividendNewsUrls, slugFromUrl } from './parse';

const read = (n: string) => readFileSync(`tests/fixtures/mse/${n}`, 'utf8');

describe('mse.mn sitemap', () => {
  it('extracts dividend news URLs only', () => {
    const urls = parseDividendNewsUrls(read('sitemap-sample.xml'));
    expect(urls.length).toBe(15);
    expect(urls.every((u) => /nogdol-ashig|dividend/.test(u))).toBe(true);
    expect(slugFromUrl('https://mse.mn/news/suu-khk-nogdol-ashig')).toBe('suu-khk-nogdol-ashig');
  });
});

describe('mse.mn dividend news (real fixtures)', () => {
  it('parses APU 2026 H1 (Mongolian)', () => {
    const r = parseDividendNews(read('news-dividend-apu-2026h1.html'));
    expect(r).toEqual({
      ok: true,
      value: {
        company: 'АПУ',
        title: expect.stringContaining('НОГДОЛ АШИГ') as string,
        announcedAt: '2026-08-19',
        period: '2026H1',
        dps: 80,
        totalAmount: 85_134_524_240,
        recordDate: '2026-09-03',
        payBy: '2026-12-31',
        additional: false,
      },
    });
  });

  it('parses SUU 2026 H1 with fractional DPS', () => {
    const r = parseDividendNews(read('news-dividend-suu-2026h1.html'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      company: 'СҮҮ',
      period: '2026H1',
      dps: 8.25,
      totalAmount: 2_830_840_295.3,
      recordDate: '2026-09-26',
      payBy: '2026-12-31',
      announcedAt: '2026-08-19',
    });
  });

  it('parses the English MSE JSC declaration', () => {
    const r = parseDividendNews(read('news-dividend-mse-en.html'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({
      company: 'MONGOLIAN STOCK EXCHANGE',
      period: 'FY2025',
      dps: 43.44,
      payBy: '2026-04-30',
      announcedAt: '2026-02-13',
    });
  });

  it('rejects non-dividend articles', () => {
    expect(parseDividendNews(read('news-trading-report-2026-04-27.html'))).toEqual({
      ok: false,
      reason: 'not-dividend',
    });
  });

  it('extracts article parts', () => {
    const a = extractArticle(read('news-trading-report-2026-04-27.html'));
    expect(a.title).toBe('APRIL 27, 2026 TRADING REPORT');
    expect(a.date).toBe('2026-04-27');
    expect(a.body).toContain('MSE Top 20 index');
    expect(a.body).not.toContain('© 2026');
  });
});

describe('mse.mn dividend news: data audit regressions (real fixtures)', () => {
  const parse = (n: string) => {
    const r = parseDividendNews(read(`news-dividend-${n}.html`));
    if (!r.ok) throw new Error(`not parsed: ${r.reason}`);
    return r.value;
  };

  it('adds мөнгө (1/100 ₮) to DPS: "37 төгрөг 73 мөнгө" → 37.73', () => {
    expect(parse('dss-2019-mongo')).toMatchObject({ dps: 37.73, period: 'FY2019' });
  });

  it('reads Mongolian decimal comma: "0,226 төгрөг" → 0.226', () => {
    expect(parse('neh-2025-decimal-comma')).toMatchObject({
      dps: 0.226,
      totalAmount: 250_000_000,
      period: 'FY2025',
    });
  });

  it('treats "жилийн эцсийн цэвэр ашгаас" as full year even if H1 is mentioned', () => {
    expect(parse('xac-2024-final')).toMatchObject({ period: 'FY2024', dps: 27 });
  });

  it('recognizes "татварын дараах цэвэр ашгаас" as full year', () => {
    expect(parse('ttl-2024-after-tax')).toMatchObject({ period: 'FY2024', dps: 6960 });
  });

  it('parses totals with units: "нийт 28,1 тэрбум төгрөг"', () => {
    expect(parse('ttl-2020-total-billion')).toMatchObject({
      dps: 535,
      totalAmount: 28_100_000_000,
      period: 'FY2020',
    });
  });

  it('takes the period from the DPS sentence ("2014 оны ... үр дүнгээс")', () => {
    expect(parse('ttl-2014-result')).toMatchObject({ period: 'FY2014', dps: 59 });
  });

  it('parses "нийт 252.6 сая төгрөг"', () => {
    expect(parse('btg-2017-total-million')).toMatchObject({
      dps: 100,
      totalAmount: 252_600_000,
      period: 'FY2017',
    });
  });

  it('flags additional ("нэмж") dividends', () => {
    expect(parse('btg-2026-additional')).toMatchObject({ dps: 3960, additional: true });
    expect(parse('ttl-2020-total-billion').additional).toBe(false);
  });
});
