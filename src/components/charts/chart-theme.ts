/** CSS token-уудаас chart-ийн өнгийг уншиж, theme солигдоход дахин хэрэглэнэ */
export function readChartTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    fg: v('--fg'),
    muted: v('--fg-muted'),
    grid: v('--border'),
    up: v('--up'),
    down: v('--down'),
    accent: v('--accent'),
    accentSoft: v('--accent-soft'),
    font: getComputedStyle(document.body).fontFamily,
  };
}

export function onThemeChange(cb: () => void): () => void {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => obs.disconnect();
}

/** Харьцуулалтын цуваануудын өнгө (dark/light хоёуланд ялгагдахуйц) */
export const SERIES_COLORS = ['#1f78d9', '#0f9d8a', '#d9822b', '#8a63d2', '#d6457a'] as const;

/** Тэнхлэгийн тэмдэглэгээ: он "2026", сар "3-р сар", өдөр "03.12" (lightweight-charts TickMarkType: 0 он, 1 сар, 2 өдөр) */
export function mnTickMark(time: unknown, tickType: number): string {
  const d = new Date(Number(time) * 1000);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  if (tickType === 0) return String(y);
  if (tickType === 1) return `${m}-р сар`;
  return `${String(m).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
}
