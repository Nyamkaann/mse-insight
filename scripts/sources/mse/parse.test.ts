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
