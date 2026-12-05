/**
 * Бодит (sample биш) data/financials/*.json-ийн FY үеийн DPS-ийг бодит ногдол ашгаас бөглөнө.
 * scripts/py/build_financials.py-ийн дараа ажиллана. Жишээ файлд хүрэхгүй.
 */
import { join } from 'node:path';
import { readdir } from 'node:fs/promises';
import { dividendsFile, financialsFile } from '../../src/lib/data/schemas';
import { withDividendDps } from '../../src/lib/financials-dps';
import { readJson, writeJsonIfChanged } from '../lib/json-store';
import { DATA_PATHS } from '../lib/paths';
import { main } from '../lib/run-job';

await main('compute', {
  'enrich-financials': async () => {
    const dividends = (await readJson(DATA_PATHS.dividends, dividendsFile))?.dividends ?? [];
    const files = (await readdir(DATA_PATHS.financialsDir)).filter((f) => f.endsWith('.json'));
    let changed = false;
    let records = 0;
    for (const f of files) {
      const path = join(DATA_PATHS.financialsDir, f);
      const fin = await readJson(path, financialsFile);
      if (!fin || fin.sample) continue;
      records++;
      const w = await writeJsonIfChanged(
        path,
        { ...fin, periods: withDividendDps(fin.periods, dividends, fin.ticker) },
        financialsFile,
      );
      changed ||= w.changed;
    }
    return { changed, records };
  },
});
