/**
 * Хадгалсан макро өгөгдлийг эх API-аас дахин татаж харьцуулна. `pnpm tsx scripts/jobs/crosscheck-sources.ts`
 */
import {
  depositRateFile,
  disclosuresFile,
  fxFile,
  inflationFile,
  policyRateFile,
} from '../../src/lib/data/schemas';
import { createHttpClient } from '../lib/http';
import { readJson } from '../lib/json-store';
import { DATA_PATHS } from '../lib/paths';
import { fetchFx, fetchInflation, fetchPolicyRate } from '../sources/mongolbank/fetch';
import { fetchDepositRate } from '../sources/statmongolbank/fetch';
import { disclosureUrl } from '../sources/openmse/fetch';
import { parseDisclosurePage } from '../sources/openmse/parse';

const http = createHttpClient();
const report = (name: string, compared: number, diffs: string[]) => {
  console.log(`\n[${name}] харьцуулсан ${compared}, зөрүү ${diffs.length}`);
  for (const d of diffs.slice(0, 15)) console.log(`  - ${d}`);
};

// FX: гажигтай өдрүүд + санамсаргүй 3 цонх
const fx = (await readJson(DATA_PATHS.fx, fxFile))!;
const windows: Array<[string, string]> = [
  ['2022-12-08', '2022-12-15'],
  ['2021-06-01', '2021-06-10'],
  ['2024-03-01', '2024-03-10'],
  ['2026-11-25', '2026-12-05'],
];
{
  const diffs: string[] = [];
  let n = 0;
  for (const [a, b] of windows) {
    for (const live of await fetchFx(http, a, b)) {
      const stored = fx.series.find((p) => p.date === live.date);
      for (const [c, v] of Object.entries(live.rates)) {
        n++;
        if (!stored || Math.abs((stored.rates[c] ?? 0) - v) > 1e-6)
          diffs.push(`${live.date} ${c}: хадгалсан ${stored?.rates[c]} ≠ эх ${v}`);
      }
    }
  }
  report('fx', n, diffs);
  console.log(
    '  EUR 2022-12-09..14 (эх):',
    (await fetchFx(http, '2022-12-09', '2022-12-14'))
      .map((p) => `${p.date}=${p.rates.EUR}`)
      .join(' '),
  );
}

// Бодлогын хүү
{
  const stored = (await readJson(DATA_PATHS.policyRate, policyRateFile))!.changes;
  const live = await fetchPolicyRate(http, '2010-01-01', new Date().toISOString().slice(0, 10));
  const diffs: string[] = [];
  for (const l of live) {
    const s = stored.find((x) => x.effectiveFrom === l.effectiveFrom);
    if (!s || s.policyRate !== l.policyRate)
      diffs.push(`${l.effectiveFrom}: ${s?.policyRate} ≠ ${l.policyRate}`);
  }
  if (live.length !== stored.length)
    diffs.push(`тоо: хадгалсан ${stored.length}, эх ${live.length}`);
  report('policy', live.length, diffs);
}

// Инфляци
{
  const stored = (await readJson(DATA_PATHS.inflation, inflationFile))!.monthly;
  const live = await fetchInflation(http, '2012-01', new Date().toISOString().slice(0, 7));
  const diffs: string[] = [];
  for (const l of live) {
    const s = stored.find((x) => x.month === l.month);
    if (!s || s.yoy !== l.yoy || s.mom !== l.mom)
      diffs.push(`${l.month}: yoy ${s?.yoy}/${l.yoy} mom ${s?.mom}/${l.mom}`);
  }
  report('cpi', live.length, diffs);
}

// Хадгаламжийн хүү
{
  const stored = (await readJson(DATA_PATHS.depositRate, depositRateFile))!.monthly;
  const live = await fetchDepositRate(http, { year: 2015, month: 1 }, { year: 2026, month: 12 });
  const diffs: string[] = [];
  for (const l of live) {
    const s = stored.find((x) => x.month === l.month);
    if (!s || s.rate !== l.rate) diffs.push(`${l.month}: ${s?.rate} ≠ ${l.rate}`);
  }
  report('deposit', live.length, diffs);
  console.log(
    '  2018-07..11 (эх):',
    live
      .filter((p) => p.month >= '2018-07' && p.month <= '2018-11')
      .map((p) => `${p.month}=${p.rate}`)
      .join(' '),
  );
}

// open.mse.mn: 2025 оны ногдол ашгийн мэдээллийн тоо
{
  const dis = (await readJson(DATA_PATHS.disclosures, disclosuresFile))!.items;
  for (const [cat, label] of [
    [14, 'ногдол ашиг'],
    [9, 'санхүүгийн тайлан'],
  ] as const) {
    const page = parseDisclosurePage(
      await http.text(disclosureUrl(cat, '2025-01-01', '2025-12-31', 1)),
    );
    const stored = dis.filter(
      (d) => d.categoryId === cat && d.date >= '2025-01-01' && d.date <= '2025-12-31',
    ).length;
    console.log(
      `\n[disclosures 2025 ${label}] эх сайтын "Нийт" = ${page.total}, хадгалсан = ${stored}`,
    );
  }
}
