/**
 * Rate limit, retry (exponential backoff), timeout, robots guard бүхий HTTP client.
 * fetch болон sleep-ийг тестэд солих боломжтой.
 */
import { SOURCES, userAgent, type SourceConfig } from '../../config/sources';
import { log } from './logger';

export class DisallowedUrlError extends Error {
  constructor(url: string, reason: string) {
    super(`Refusing to fetch ${url}: ${reason}`);
    this.name = 'DisallowedUrlError';
  }
}

export class HttpError extends Error {
  constructor(
    public readonly url: string,
    public readonly status: number,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }
}

export interface HttpClientOptions {
  sources?: Record<string, SourceConfig>;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Нийт оролдлого = 1 + maxRetries */
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
}

export interface RequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createHttpClient(opts: HttpClientOptions = {}) {
  const sources = opts.sources ?? SOURCES;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? realSleep;
  const now = opts.now ?? Date.now;
  const maxRetries = opts.maxRetries ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const lastRequestAt = new Map<string, number>();

  function resolveSource(url: URL): SourceConfig {
    const src = Object.values(sources).find((s) => s.host === url.hostname);
    if (!src)
      throw new DisallowedUrlError(url.href, `host ${url.hostname} is not an allowed source`);
    const path = url.pathname.toLowerCase();
    // robots.txt-ийн утгаар prefix таарвал хориглоно ("/api" нь "/api/x", "/apix"-ийг хоёуланг нь хаана)
    const blocked = src.disallow.find((p) => path.startsWith(p.toLowerCase()));
    if (blocked)
      throw new DisallowedUrlError(url.href, `path matches disallowed prefix ${blocked}`);
    if (url.protocol !== 'https:') throw new DisallowedUrlError(url.href, 'only https is allowed');
    return src;
  }

  async function throttle(src: SourceConfig): Promise<void> {
    const last = lastRequestAt.get(src.host);
    if (last !== undefined) {
      const wait = last + src.minIntervalMs - now();
      if (wait > 0) await sleep(wait);
    }
    lastRequestAt.set(src.host, now());
  }

  function isRetryable(err: unknown): boolean {
    if (err instanceof HttpError) return err.status === 429 || err.status >= 500;
    return !(err instanceof DisallowedUrlError);
  }

  async function request(rawUrl: string, init: RequestOptions = {}): Promise<Response> {
    const url = new URL(rawUrl);
    const src = resolveSource(url);
    let attempt = 0;
    for (;;) {
      await throttle(src);
      try {
        const res = await fetchImpl(url, {
          method: init.method ?? 'GET',
          headers: { 'User-Agent': userAgent(), Accept: '*/*', ...init.headers },
          body: init.body,
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'follow',
        });
        if (!res.ok) throw new HttpError(url.href, res.status);
        // Redirect нь хориотой зам руу очсон эсэх
        if (res.url && res.url !== url.href) resolveSource(new URL(res.url));
        return res;
      } catch (err) {
        if (attempt >= maxRetries || !isRetryable(err)) throw err;
        const delay = baseDelayMs * 2 ** attempt * (0.8 + Math.random() * 0.4);
        attempt++;
        log.warn(`retry ${attempt}/${maxRetries} ${url.href}`, {
          error: String(err),
          delayMs: Math.round(delay),
        });
        await sleep(delay);
      }
    }
  }

  return {
    request,
    async text(url: string, init?: RequestOptions): Promise<string> {
      return (await request(url, init)).text();
    },
    async json<T = unknown>(url: string, init?: RequestOptions): Promise<T> {
      const res = await request(url, {
        ...init,
        headers: { Accept: 'application/json', ...init?.headers },
      });
      return (await res.json()) as T;
    },
  };
}

export type HttpClient = ReturnType<typeof createHttpClient>;
