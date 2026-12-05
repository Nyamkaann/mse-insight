import { SOURCES } from '../../../config/sources';
import type { HttpClient } from '../../lib/http';
import { parseFx, parseInflation, parsePolicyRate } from './parse';

const base = SOURCES.mongolbank.baseUrl;

/** Параметрүүд query string-ээр дамждаг (сайтын axios `params`) */
function dataUrl(page: string, params: Record<string, string>): string {
  return `${base}/mn/${page}/data?${new URLSearchParams(params).toString()}`;
}

const post = { method: 'POST' as const, headers: { 'X-Requested-With': 'XMLHttpRequest' } };

export const MONGOLBANK_PAGES = {
  fx: `${base}/mn/currency-rates`,
  policy: `${base}/mn/policy-interest-rate`,
  inflation: `${base}/mn/inflation`,
};

export async function fetchFx(http: HttpClient, startDate: string, endDate: string) {
  return parseFx(await http.json(dataUrl('currency-rates', { startDate, endDate }), post));
}

export async function fetchPolicyRate(http: HttpClient, startDate: string, endDate: string) {
  return parsePolicyRate(
    await http.json(dataUrl('policy-interest-rate', { startDate, endDate }), post),
  );
}

/** startMonth/endMonth: YYYY-MM */
export async function fetchInflation(http: HttpClient, startMonth: string, endMonth: string) {
  return parseInflation(
    await http.json(dataUrl('inflation', { startDate: startMonth, endDate: endMonth }), post),
  );
}
