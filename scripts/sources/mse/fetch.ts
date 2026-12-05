import { SOURCES } from '../../../config/sources';
import type { HttpClient } from '../../lib/http';
import { parseDividendNews, parseDividendNewsUrls } from './parse';

const base = SOURCES.mse.baseUrl;
export const MSE_SITEMAP = `${base}/sitemap.xml`;

export async function fetchDividendNewsUrls(http: HttpClient): Promise<string[]> {
  return parseDividendNewsUrls(await http.text(MSE_SITEMAP));
}

export async function fetchDividendNews(http: HttpClient, url: string) {
  return parseDividendNews(await http.text(url));
}
