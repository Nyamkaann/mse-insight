/**
 * Үнэт цаасны жагсаалтыг шинэчлээд, хадгалсан ногдол ашиг/мэдээллийн ticker-ийг дахин холбоно.
 * Alias дүрэм өөрчлөгдсөний дараа ажиллуулна: `pnpm tsx scripts/jobs/relink.ts`
 */
import { disclosuresFile, dividendsFile, securitiesFile } from '../../src/lib/data/schemas';
import { createHttpClient } from '../lib/http';
import { readJson, writeJsonIfChanged } from '../lib/json-store';
import { DATA_PATHS } from '../lib/paths';
import { main } from '../lib/run-job';
import { buildAliasIndex } from '../sources/openmse/parse';
import { taskSecurities } from './tasks';

const http = createHttpClient();
await main('relink', {
  securities: () => taskSecurities(http),
  relink: async () => {
    const sec = await readJson(DATA_PATHS.securities, securitiesFile);
    const find = buildAliasIndex(sec?.securities ?? []);
    let changed = false;
    const div = await readJson(DATA_PATHS.dividends, dividendsFile);
    if (div) {
      const w = await writeJsonIfChanged(
        DATA_PATHS.dividends,
        { ...div, dividends: div.dividends.map((d) => ({ ...d, ticker: find(d.company) })) },
        dividendsFile,
      );
      changed ||= w.changed;
    }
    const dis = await readJson(DATA_PATHS.disclosures, disclosuresFile);
    if (dis) {
      const w = await writeJsonIfChanged(
        DATA_PATHS.disclosures,
        { ...dis, items: dis.items.map((d) => ({ ...d, ticker: find(d.company) })) },
        disclosuresFile,
      );
      changed ||= w.changed;
    }
    return { changed };
  },
});
