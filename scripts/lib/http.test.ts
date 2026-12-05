import { describe, expect, it, vi } from 'vitest';
import { SOURCES } from '../../config/sources';
import { createHttpClient, DisallowedUrlError, HttpError } from './http';

function mockFetch(responses: Array<number | Error>, body = 'ok') {
  const calls: string[] = [];
  const fn = vi.fn(async (input: URL | RequestInfo) => {
    calls.push(String(input));
    const next = responses.shift() ?? 200;
    if (next instanceof Error) throw next;
    return new Response(body, { status: next });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

const fast = { sleep: async () => {}, baseDelayMs: 1 };

describe('http client guards', () => {
  it('refuses hosts that are not configured sources', async () => {
    const { fn } = mockFetch([200]);
    const http = createHttpClient({ fetchImpl: fn, ...fast });
    await expect(http.text('https://example.com/')).rejects.toBeInstanceOf(DisallowedUrlError);
  });

  it.each([
    'https://mse.mn/api/market',
    'https://mse.mn/_next/data/x.json',
    'https://open.mse.mn/securities/90',
    'https://open.mse.mn/securities',
    'https://open.mse.mn/api/auth/session-token',
  ])('refuses disallowed path %s', async (url) => {
    const { fn, calls } = mockFetch([200]);
    const http = createHttpClient({ fetchImpl: fn, ...fast });
    await expect(http.text(url)).rejects.toBeInstanceOf(DisallowedUrlError);
    expect(calls).toHaveLength(0);
  });

  it('allows permitted paths', async () => {
    const { fn } = mockFetch([200, 200, 200]);
    const http = createHttpClient({ fetchImpl: fn, ...fast });
    await expect(http.text('https://mse.mn/news/abc')).resolves.toBe('ok');
    await expect(http.text('https://open.mse.mn/?category=14&page=2')).resolves.toBe('ok');
    await expect(http.text('https://www.mongolbank.mn/mn/currency-rates/data')).resolves.toBe('ok');
  });

  it('refuses plain http', async () => {
    const { fn } = mockFetch([200]);
    const http = createHttpClient({ fetchImpl: fn, ...fast });
    await expect(http.text('http://mse.mn/news/x')).rejects.toBeInstanceOf(DisallowedUrlError);
  });
});

describe('http client retry', () => {
  it('retries 5xx/429/network errors with backoff, then succeeds', async () => {
    const { fn, calls } = mockFetch([503, 429, new TypeError('fetch failed'), 200]);
    const sleep = vi.fn(async () => {});
    const http = createHttpClient({ fetchImpl: fn, sleep, baseDelayMs: 100 });
    await expect(http.text('https://mse.mn/news/x')).resolves.toBe('ok');
    expect(calls).toHaveLength(4);
  });

  it('gives up after maxRetries', async () => {
    const { fn, calls } = mockFetch([500, 500, 500, 500, 500]);
    const http = createHttpClient({ fetchImpl: fn, ...fast, maxRetries: 3 });
    await expect(http.text('https://mse.mn/news/x')).rejects.toBeInstanceOf(HttpError);
    expect(calls).toHaveLength(4);
  });

  it('does not retry 404', async () => {
    const { fn, calls } = mockFetch([404]);
    const http = createHttpClient({ fetchImpl: fn, ...fast });
    await expect(http.text('https://mse.mn/news/x')).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(1);
  });
});

describe('http client throttle', () => {
  it('waits minIntervalMs between requests to the same host', async () => {
    let clock = 0;
    const waits: number[] = [];
    const { fn } = mockFetch([200, 200, 200]);
    const http = createHttpClient({
      fetchImpl: fn,
      now: () => clock,
      sleep: async (ms) => {
        waits.push(ms);
        clock += ms;
      },
    });
    await http.text('https://mse.mn/news/a');
    clock += 200;
    await http.text('https://mse.mn/news/b');
    await http.text('https://www.mongolbank.mn/mn/x'); // өөр host: хүлээхгүй
    expect(waits).toEqual([SOURCES.mse.minIntervalMs - 200]);
  });

  it('parses JSON responses', async () => {
    const fn = vi.fn(
      async () => new Response('{"a":1}', { status: 200 }),
    ) as unknown as typeof fetch;
    const http = createHttpClient({ fetchImpl: fn, ...fast });
    await expect(http.json('https://stat.mongolbank.mn/api/x')).resolves.toEqual({ a: 1 });
  });
});
