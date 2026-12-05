import { SOURCES } from '../../../config/sources';
import type { HttpClient } from '../../lib/http';
import { buildIndicatorRequest, DEPOSIT_RATE, parseMonthlyIndicator } from './parse';

const base = SOURCES.statMongolbank.baseUrl;
export const DEPOSIT_RATE_PAGE = `${base}/`;

export async function fetchDepositRate(
  http: HttpClient,
  start: { year: number; month: number },
  end: { year: number; month: number },
) {
  const body = buildIndicatorRequest({ ...DEPOSIT_RATE, start, end });
  const raw = await http.json(`${base}/api/indicator/data?lang=mn`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify(body),
  });
  return parseMonthlyIndicator(raw, DEPOSIT_RATE.indicatorId);
}
