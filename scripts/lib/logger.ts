/* Энгийн бүтэцтэй logger: GitHub Actions-д ::error:: annotation гаргана */
const isCI = process.env.GITHUB_ACTIONS === 'true';

function fmt(level: string, msg: string, meta?: Record<string, unknown>): string {
  const time = new Date().toISOString();
  return `${time} ${level.padEnd(5)} ${msg}${meta ? ` ${JSON.stringify(meta)}` : ''}`;
}

export const log = {
  info: (msg: string, meta?: Record<string, unknown>) => console.log(fmt('INFO', msg, meta)),
  warn: (msg: string, meta?: Record<string, unknown>) =>
    console.warn(isCI ? `::warning::${msg}` : fmt('WARN', msg, meta)),
  error: (msg: string, meta?: Record<string, unknown>) =>
    console.error(
      isCI ? `::error::${msg}${meta ? ` ${JSON.stringify(meta)}` : ''}` : fmt('ERROR', msg, meta),
    ),
};
