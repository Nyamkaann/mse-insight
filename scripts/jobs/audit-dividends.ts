/**
 * Ногдол ашгийн задлалтыг эх текстэй нь тулгаж гараар шалгах тайлан гаргана.
 * `pnpm tsx scripts/jobs/audit-dividends.ts [--sample N] [--ticker NEH,TTL] > report.txt`
 */
import { dividendsFile } from '../../src/lib/data/schemas';
import { createHttpClient } from '../lib/http';
import { readJson } from '../lib/json-store';
import { DATA_PATHS } from '../lib/paths';
import { extractArticle } from '../sources/mse/parse';

const args = process.argv.slice(2);
const n = Number(args[args.indexOf('--sample') + 1] || 0);
const tickers = args.includes('--ticker') ? args[args.indexOf('--ticker') + 1]!.split(',') : [];
const ids = args.includes('--id') ? args[args.indexOf('--id') + 1]!.split(',') : [];

const all = (await readJson(DATA_PATHS.dividends, dividendsFile))?.dividends ?? [];
let rng = 42;
const rand = () => (rng = (rng * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
const picked = new Map<string, (typeof all)[number]>();
for (const d of all)
  if (tickers.includes(d.ticker ?? '') || ids.includes(d.id)) picked.set(d.id, d);
const pool = [...all];
for (let i = 0; i < n && pool.length; i++) {
  const d = pool.splice(Math.floor(rand() * pool.length), 1)[0]!;
  picked.set(d.id, d);
}

const http = createHttpClient();
for (const d of [...picked.values()].sort(
  (a, b) =>
    (a.ticker ?? '').localeCompare(b.ticker ?? '') || a.announcedAt.localeCompare(b.announcedAt),
)) {
  const { title, date, body } = extractArticle(await http.text(d.sourceUrl));
  // DPS, нийт дүн, огноо агуулсан өгүүлбэрүүд
  const sentences = body
    .split(/(?<=[.!?])\s+/)
    .filter((s) => /хувьцаа|нийт|бүртгэл|олго|хуваарил|per share|MNT|төгрөг/i.test(s));
  console.log('='.repeat(100));
  console.log(`${d.ticker ?? '—'} | ${d.company} | ${d.id}`);
  console.log(
    `ЗАДАЛСАН: period=${d.period} dps=${d.dps} total=${d.totalAmount} record=${d.recordDate} payBy=${d.payBy} announced=${d.announcedAt}`,
  );
  console.log(`ГАРЧИГ (${date}): ${title}`);
  for (const s of sentences.slice(0, 6)) console.log(`  › ${s.slice(0, 400)}`);
}
