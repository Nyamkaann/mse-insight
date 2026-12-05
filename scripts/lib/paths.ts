import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const d = (...p: string[]) => join(ROOT, 'data', ...p);

export const DATA_PATHS = {
  securities: d('securities.json'),
  dividends: d('dividends.json'),
  disclosures: d('disclosures.json'),
  fx: d('macro', 'fx.json'),
  policyRate: d('macro', 'policy-rate.json'),
  inflation: d('macro', 'cpi.json'),
  depositRate: d('macro', 'deposit-rate.json'),
  gdp: d('macro', 'gdp.json'),
  status: d('meta', 'status.json'),
  quotes: join(ROOT, 'public', 'data', 'live', 'quotes.json'),
} as const;
