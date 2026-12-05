/**
 * Сар бүр: ДНБ. data.nso.mn-ийн endpoint тодорхойгүй тул (docs/data-sources.md §5)
 * одоогоор data/macro/gdp.json-ийг гараар хөтөлж, энэ job нь хуучирсан эсэхийг шалгана.
 */
import { gdpFile } from '../../src/lib/data/schemas';
import { readJson } from '../lib/json-store';
import { DATA_PATHS } from '../lib/paths';
import { main } from '../lib/run-job';

await main('monthly', {
  gdp: async () => {
    const gdp = await readJson(DATA_PATHS.gdp, gdpFile);
    if (!gdp) throw new Error('data/macro/gdp.json байхгүй байна (гараар нэмнэ)');
    const ageDays = (Date.now() - new Date(gdp.fetchedAt).getTime()) / 86_400_000;
    if (ageDays > 120)
      throw new Error(
        `ДНБ-ий өгөгдөл ${Math.round(ageDays)} хоногийн өмнө шинэчлэгдсэн. 1212.mn-ээс шинэчилнэ үү`,
      );
    return { changed: false, records: gdp.points.length };
  },
});
