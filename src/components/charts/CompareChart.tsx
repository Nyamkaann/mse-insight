import { useEffect, useRef } from 'react';
import { ColorType, createChart, LineSeries, type UTCTimestamp } from 'lightweight-charts';
import { mnTickMark, onThemeChange, readChartTheme, SERIES_COLORS } from './chart-theme';

export interface CompareSeries {
  ticker: string;
  points: Array<{ d: string; value: number }>;
}

const ts = (d: string) => (Date.parse(`${d}T00:00:00Z`) / 1000) as UTCTimestamp;

/** Эхлэх цэг = 100 болгож normalize хийсэн цуваанууд */
export default function CompareChart({ series }: { series: CompareSeries[] }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!el.current) return;
    const t = readChartTheme();
    const chart = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: t.muted,
        fontFamily: t.font,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: t.grid } },
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: mnTickMark,
      },
      localization: { locale: 'mn-MN', priceFormatter: (p: number) => p.toFixed(0) },
    });
    series.forEach((s, i) => {
      const line = chart.addSeries(LineSeries, {
        color: SERIES_COLORS[i % SERIES_COLORS.length],
        lineWidth: 2,
        title: s.ticker,
        priceLineVisible: false,
      });
      line.setData(s.points.map((p) => ({ time: ts(p.d), value: p.value })));
    });
    chart.timeScale().fitContent();
    const stop = onThemeChange(() => {
      const n = readChartTheme();
      chart.applyOptions({
        layout: { textColor: n.muted },
        grid: { horzLines: { color: n.grid } },
      });
    });
    return () => {
      stop();
      chart.remove();
    };
  }, [series]);

  return (
    <div
      ref={el}
      className="h-72 w-full sm:h-80"
      role="group"
      aria-label={`Харьцуулсан ханшийн график (эхлэл = 100): ${series.map((s) => `${s.ticker} ${s.points.at(-1)?.value.toFixed(0) ?? '—'}`).join(', ')}`}
    />
  );
}
