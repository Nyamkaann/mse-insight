/**
 * Өгөгдлийн дотоод уялдааны шалгалт (сүлжээгүй). `pnpm verify:data`
 * ERROR: буруу байх нь тодорхой · WARN: гараар нягтлах шаардлагатай
 */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fiscalYear } from '../../src/lib/core/dividends';
import {
  depositRateFile,
  disclosuresFile,
  dividendsFile,
  financialsFile,
  fxFile,
  inflationFile,
  policyRateFile,
  priceHistoryFile,
  securitiesFile,
} from '../../src/lib/data/schemas';
import { readJson } from '../lib/json-store';
import { DATA_PATHS } from '../lib/paths';

type Level = 'ERROR' | 'WARN';
const issues: Array<{ level: Level; area: string; msg: string }> = [];
const add = (level: Level, area: string, msg: string) => issues.push({ level, area, msg });
const sortedAsc = (xs: string[]) => xs.every((x, i) => i === 0 || xs[i - 1]! < x);

// ---- Үнэт цаас ----
const sec = await readJson(DATA_PATHS.securities, securitiesFile);
const equities = sec?.securities.filter((s) => s.kind === 'equity') ?? [];
{
  const dupT = equities.map((s) => s.ticker).filter((t, i, a) => a.indexOf(t) !== i);
  if (dupT.length) add('ERROR', 'securities', `Давхардсан тикер: ${dupT.join(', ')}`);
  const aliasOwners = new Map<string, string[]>();
  for (const s of equities)
    for (const a of s.aliases) aliasOwners.set(a, [...(aliasOwners.get(a) ?? []), s.ticker]);
  for (const [a, owners] of aliasOwners)
    if (owners.length > 1)
      add('ERROR', 'securities', `Alias "${a}" олон тикерт: ${owners.join(', ')}`);
}

// ---- Ханш ----
const fx = await readJson(DATA_PATHS.fx, fxFile);
if (fx) {
  const dates = fx.series.map((p) => p.date);
  if (!sortedAsc(dates)) add('ERROR', 'fx', 'Огноо эрэмбэгүй эсвэл давхардсан');
  for (let i = 1; i < fx.series.length; i++) {
    const a = fx.series[i - 1]!;
    const b = fx.series[i]!;
    const gap = (Date.parse(b.date) - Date.parse(a.date)) / 86_400_000;
    if (gap > 5) add('WARN', 'fx', `${a.date} → ${b.date}: ${gap} хоногийн тасалдал`);
    for (const c of ['USD', 'CNY', 'EUR']) {
      const x = a.rates[c];
      const y = b.rates[c];
      if (x && y && Math.abs(y / x - 1) > 0.03)
        add(
          'WARN',
          'fx',
          `${c} ${a.date}→${b.date}: ${x} → ${y} (${((y / x - 1) * 100).toFixed(1)}%)`,
        );
    }
  }
  const usd = fx.series.map((p) => p.rates.USD).filter((v): v is number => !!v);
  if (Math.min(...usd) < 1500 || Math.max(...usd) > 6000)
    add('ERROR', 'fx', `USD муж бодит бус: ${Math.min(...usd)}–${Math.max(...usd)}`);
}

// ---- Бодлогын хүү ----
const pol = await readJson(DATA_PATHS.policyRate, policyRateFile);
if (pol) {
  if (!sortedAsc(pol.changes.map((c) => c.effectiveFrom)))
    add('ERROR', 'policy', 'Огноо эрэмбэгүй/давхардсан');
  for (const c of pol.changes) {
    if (c.policyRate < 0.03 || c.policyRate > 0.2)
      add('WARN', 'policy', `${c.effectiveFrom}: ${c.policyRate * 100}% (муж гадуур)`);
    if (
      c.overnightDeposit !== null &&
      c.overnightRepo !== null &&
      !(c.overnightDeposit < c.policyRate && c.policyRate < c.overnightRepo)
    )
      add(
        'WARN',
        'policy',
        `${c.effectiveFrom}: коридор зөрчигдсөн (${c.overnightDeposit} < ${c.policyRate} < ${c.overnightRepo})`,
      );
  }
  const noop = pol.changes.filter(
    (c, i) => i > 0 && c.policyRate === pol.changes[i - 1]!.policyRate,
  ).length;
  if (noop)
    add(
      'WARN',
      'policy',
      `${noop} мөрөнд бодлогын хүү өөрчлөгдөөгүй (зөвхөн коридор/репо өөрчлөгдсөн байж болно)`,
    );
}

// ---- Инфляци ----
const cpi = await readJson(DATA_PATHS.inflation, inflationFile);
if (cpi) {
  const months = cpi.monthly.map((p) => p.month);
  if (!sortedAsc(months)) add('ERROR', 'cpi', 'Сар эрэмбэгүй/давхардсан');
  for (let i = 1; i < months.length; i++) {
    const [y0, m0] = months[i - 1]!.split('-').map(Number) as [number, number];
    const [y1, m1] = months[i]!.split('-').map(Number) as [number, number];
    if ((y1 - y0) * 12 + (m1 - m0) !== 1)
      add('WARN', 'cpi', `Сар алгассан: ${months[i - 1]} → ${months[i]}`);
  }
  for (const p of cpi.monthly)
    if (p.yoy < -0.05 || p.yoy > 0.3)
      add('WARN', 'cpi', `${p.month}: жилийн инфляци ${(p.yoy * 100).toFixed(1)}%`);
  // YTD нь сар бүрийн өсөлтийн нийлбэртэй ойролцоо байх ёстой
  for (const p of cpi.monthly.filter((x) => x.month.endsWith('-12') && x.ytd !== null)) {
    if (Math.abs(p.ytd! - p.yoy) > 0.005)
      add('WARN', 'cpi', `${p.month}: 12-р сарын YTD (${p.ytd}) ≠ YoY (${p.yoy})`);
  }
}

// ---- Хадгаламжийн хүү ----
const dep = await readJson(DATA_PATHS.depositRate, depositRateFile);
if (dep) {
  if (!sortedAsc(dep.monthly.map((p) => p.month)))
    add('ERROR', 'deposit', 'Сар эрэмбэгүй/давхардсан');
  for (let i = 1; i < dep.monthly.length; i++) {
    const a = dep.monthly[i - 1]!;
    const b = dep.monthly[i]!;
    if (Math.abs(b.rate - a.rate) > 0.01)
      add('WARN', 'deposit', `${a.month}→${b.month}: ${a.rate} → ${b.rate}`);
  }
}

// ---- Ногдол ашиг ----
const div = await readJson(DATA_PATHS.dividends, dividendsFile);
if (div) {
  const byTicker = new Map<string, typeof div.dividends>();
  for (const d of div.dividends) {
    if (d.recordDate && d.recordDate < d.announcedAt)
      add(
        'WARN',
        'dividends',
        `${d.ticker ?? d.company} ${d.period}: бүртгэлийн өдөр (${d.recordDate}) зарласнаас (${d.announcedAt}) өмнө · ${d.sourceUrl}`,
      );
    if (d.payBy && d.payBy < d.announcedAt)
      add(
        'WARN',
        'dividends',
        `${d.ticker ?? d.company} ${d.period}: олгох хугацаа (${d.payBy}) зарласнаас өмнө · ${d.sourceUrl}`,
      );
    if (d.payBy && d.recordDate && d.payBy < d.recordDate)
      add(
        'WARN',
        'dividends',
        `${d.ticker ?? d.company}: олгох (${d.payBy}) < бүртгэл (${d.recordDate}) · ${d.sourceUrl}`,
      );
    const fy = fiscalYear(d);
    const ay = Number(d.announcedAt.slice(0, 4));
    if (d.period && (fy > ay || fy < ay - 2))
      add(
        'WARN',
        'dividends',
        `${d.ticker ?? d.company}: үе ${d.period} ба зарласан ${d.announcedAt} зөрүүтэй · ${d.sourceUrl}`,
      );
    if (d.totalAmount !== null && d.totalAmount < d.dps)
      add(
        'ERROR',
        'dividends',
        `${d.ticker ?? d.company}: нийт дүн (${d.totalAmount}) < DPS (${d.dps}) · ${d.sourceUrl}`,
      );
    if (d.ticker) byTicker.set(d.ticker, [...(byTicker.get(d.ticker) ?? []), d]);
  }
  // DPS нь компанийн бусад жилийн медианаас 10 дахин зөрвөл
  for (const [t, list] of byTicker) {
    if (list.length < 3) continue;
    const sorted = list.map((d) => d.dps).sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)]!;
    for (const d of list)
      if (d.dps > med * 10 || d.dps < med / 10)
        add(
          'WARN',
          'dividends',
          `${t} ${d.period ?? d.announcedAt}: DPS ${d.dps} (компанийн медиан ${med}) · ${d.sourceUrl}`,
        );
  }
  // Нэг компани, нэг үе, өөр DPS
  const seen = new Map<string, number[]>();
  for (const d of div.dividends)
    if (d.ticker && d.period)
      seen.set(`${d.ticker}|${d.period}`, [...(seen.get(`${d.ticker}|${d.period}`) ?? []), d.dps]);
  for (const [k, v] of seen)
    if (new Set(v).size > 1)
      add(
        'WARN',
        'dividends',
        `${k}: нэг үед өөр өөр DPS ${[...new Set(v)].join(' / ')} (залруулга эсвэл задлалтын алдаа)`,
      );
}

// ---- Мэдээлэл ил тод болгол ----
const dis = await readJson(DATA_PATHS.disclosures, disclosuresFile);
if (dis) {
  const keys = dis.items.map((d) => `${d.date}|${d.categoryId}|${d.openMseId}`);
  if (new Set(keys).size !== keys.length) add('ERROR', 'disclosures', 'Давхардсан бичлэг');
  const unknown = dis.items.filter((d) => ![9, 14].includes(d.categoryId)).length;
  if (unknown) add('WARN', 'disclosures', `${unknown} бичлэгт ангилал 9/14 биш`);
}

// ---- Ханш/тайлан (жишээ эсэх) ----
const sampleFiles: string[] = [];
for (const f of (await readdir(DATA_PATHS.pricesDir).catch(() => [])).filter((x) =>
  x.endsWith('.json'),
)) {
  const p = await readJson(join(DATA_PATHS.pricesDir, f), priceHistoryFile);
  const fin = await readJson(join(DATA_PATHS.financialsDir, f), financialsFile);
  if (p?.sample || fin?.sample) sampleFiles.push(f.replace('.json', ''));
  if (p)
    for (const b of p.bars)
      if (b.l > Math.min(b.o, b.c) || b.h < Math.max(b.o, b.c))
        add('ERROR', 'prices', `${p.ticker} ${b.d}: OHLC зөрчилтэй`);
}
if (sampleFiles.length)
  add('WARN', 'prices', `${sampleFiles.length} хувьцааны ханш/тайлан ЖИШЭЭ өгөгдөл (бодит биш)`);

// ---- Тайлан ----
const summary = {
  securities: `${equities.length} хувьцаа`,
  fx: fx ? `${fx.series.length} өдөр (${fx.series[0]?.date} – ${fx.series.at(-1)?.date})` : 'алга',
  policy: pol ? `${pol.changes.length} өөрчлөлт` : 'алга',
  cpi: cpi
    ? `${cpi.monthly.length} сар (${cpi.monthly[0]?.month} – ${cpi.monthly.at(-1)?.month})`
    : 'алга',
  deposit: dep ? `${dep.monthly.length} сар` : 'алга',
  dividends: div ? `${div.dividends.length} мэдэгдэл` : 'алга',
  disclosures: dis ? `${dis.items.length} бичлэг` : 'алга',
};
console.log('Хамрах хүрээ:', summary);
for (const level of ['ERROR', 'WARN'] as const) {
  const list = issues.filter((i) => i.level === level);
  console.log(`\n${level}: ${list.length}`);
  const byArea = new Map<string, string[]>();
  for (const i of list) byArea.set(i.area, [...(byArea.get(i.area) ?? []), i.msg]);
  for (const [area, msgs] of byArea) {
    console.log(`  [${area}] ${msgs.length}`);
    for (const m of msgs.slice(0, 25)) console.log(`    - ${m}`);
    if (msgs.length > 25) console.log(`    … +${msgs.length - 25}`);
  }
}
process.exitCode = issues.some((i) => i.level === 'ERROR') ? 1 : 0;
