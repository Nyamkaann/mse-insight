import { SOURCES } from '../../../config/sources';
import type { HttpClient } from '../../lib/http';
import { parseDisclosurePage, parseSecurityOptions, type ParsedDisclosure } from './parse';

const base = SOURCES.openMse.baseUrl;
export const OPEN_MSE_HOME = `${base}/`;
const PAGE_SIZE = 20;

export const DISCLOSURE_CATEGORIES = { financialReport: 9, dividend: 14 } as const;

export async function fetchSecurities(http: HttpClient) {
  return parseSecurityOptions(await http.text(OPEN_MSE_HOME));
}

export function disclosureUrl(
  categoryId: number,
  startDate: string,
  endDate: string,
  page: number,
): string {
  const q = new URLSearchParams({
    range: 'custom',
    category: String(categoryId),
    startdate: startDate,
    enddate: endDate,
    page: String(page),
  });
  return `${base}/?${q.toString()}`;
}

/** Ангиллын бүх хуудсыг (maxPages хүртэл) уншина */
export async function fetchDisclosures(
  http: HttpClient,
  categoryId: number,
  startDate: string,
  endDate: string,
  maxPages = 30,
): Promise<ParsedDisclosure[]> {
  const all: ParsedDisclosure[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const { items, total } = await http
      .text(disclosureUrl(categoryId, startDate, endDate, page))
      .then(parseDisclosurePage);
    all.push(...items.map((i) => ({ ...i, categoryId: i.categoryId || categoryId })));
    const pages = total !== null ? Math.ceil(total / PAGE_SIZE) : page;
    if (items.length === 0 || page >= pages) break;
  }
  return all;
}
