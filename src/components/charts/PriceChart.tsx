import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  type IChartApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { formatPercent } from '@/lib/format';
import { mnTickMark, onThemeChange, readChartTheme } from './chart-theme';

/** [огноо, open, high, low, close, volume, value] */
export type CompactBar = [string, number, number, number, number, number, number];

/**
 * Astro island-ийн props нь утга бүрийг `[0, x]` гэж ороож, HTML-д escape хийдэг тул урт массив
 * хуудсыг 2–3 дахин томруулна. Түүний оронд "огноо,o,h,l,c,v,val;..." гэсэн нэг мөр дамжуулна.
 */
export function encodeBars(bars: readonly CompactBar[]): string {
  return bars.map((b) => b.join(',')).join(';');
}

export function decodeBars(csv: string): CompactBar[] {
  if (!csv) return [];
  return csv.split(';').map((row) => {
    const [d, ...n] = row.split(',');
    const [o, h, l, c, v, val] = n.map(Number);
    return [d ?? '', o ?? 0, h ?? 0, l ?? 0, c ?? 0, v ?? 0, val ?? 0];
  });
}

type Range = '1m' | '6m' | '1y' | '5y' | 'all';
const RANGES = [
  { value: '1m', label: '1с' },
  { value: '6m', label: '6с' },
  { value: '1y', label: '1ж' },
  { value: '5y', label: '5ж' },
  { value: 'all', label: 'Бүгд' },
] as const;
const MONTHS: Record<Range, number | null> = { '1m': 1, '6m': 6, '1y': 12, '5y': 60, all: null };
type Mode = 'line' | 'candle';
const MODES = [
  { value: 'line', label: 'Шугам' },
  { value: 'candle', label: 'Лаа' },
] as const;

const ts = (d: string) => (Date.parse(`${d}T00:00:00Z`) / 1000) as UTCTimestamp;

export default function PriceChart({ data, ticker }: { data: string; ticker: string }) {
  const bars = useMemo(() => decodeBars(data), [data]);
  const el = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [range, setRange] = useState<Range>('1y');
  const [mode, setMode] = useState<Mode>('line');

  const visible = useMemo(() => {
    const months = MONTHS[range];
    if (!months || bars.length === 0) return bars;
    const last = new Date(`${bars.at(-1)![0]}T00:00:00Z`);
    last.setUTCMonth(last.getUTCMonth() - months);
    const from = last.toISOString().slice(0, 10);
    return bars.filter((b) => b[0] >= from);
  }, [bars, range]);

  const change = visible.length > 1 ? visible.at(-1)![4] / visible[0]![4] - 1 : null;

  useEffect(() => {
    if (!el.current) return;
    const t = readChartTheme();
    const chart = createChart(el.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: t.muted,
        fontFamily: t.font,
        attributionLogo: true,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: t.grid } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.08, bottom: 0.25 } },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: mnTickMark,
      },
      crosshair: {
        horzLine: { labelBackgroundColor: t.accent },
        vertLine: { labelBackgroundColor: t.accent },
      },
      localization: {
        locale: 'mn-MN',
        priceFormatter: (p: number) =>
          new Intl.NumberFormat('mn-MN', { maximumFractionDigits: 2 }).format(p),
      },
    });
    chartRef.current = chart;

    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: 'vol',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
    volume.setData(
      visible.map((b) => ({
        time: ts(b[0]),
        value: b[6],
        color: b[4] >= b[1] ? `${t.up}66` : `${t.down}66`,
      })),
    );

    if (mode === 'candle') {
      const s = chart.addSeries(CandlestickSeries, {
        upColor: t.up,
        downColor: t.down,
        wickUpColor: t.up,
        wickDownColor: t.down,
        borderVisible: false,
      });
      s.setData(
        visible.map((b) => ({ time: ts(b[0]), open: b[1], high: b[2], low: b[3], close: b[4] })),
      );
    } else {
      const s = chart.addSeries(AreaSeries, {
        lineColor: t.accent,
        topColor: t.accentSoft,
        bottomColor: 'transparent',
        lineWidth: 2,
      });
      s.setData(visible.map((b) => ({ time: ts(b[0]), value: b[4] })));
    }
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
      chartRef.current = null;
    };
  }, [visible, mode]);

  if (bars.length === 0) {
    return <p className="py-16 text-center text-sm text-fg-muted">Ханшийн түүх алга</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          label="Хугацаа"
          options={RANGES}
          value={range}
          onChange={setRange}
          size="sm"
        />
        <div className="flex items-center gap-3">
          {change !== null && (
            <span className={`num text-sm font-medium ${change >= 0 ? 'text-up' : 'text-down'}`}>
              {change >= 0 ? '▲' : '▼'} {formatPercent(change, { signed: true })}
            </span>
          )}
          <SegmentedControl
            label="Харагдац"
            options={MODES}
            value={mode}
            onChange={setMode}
            size="sm"
          />
        </div>
      </div>
      <div
        ref={el}
        className="h-72 w-full sm:h-96"
        role="group"
        aria-label={`${ticker} ханшийн график, ${visible[0]?.[0] ?? ''}–${visible.at(-1)?.[0] ?? ''}${change !== null ? `, өөрчлөлт ${formatPercent(change, { signed: true })}` : ''}`}
      />
    </div>
  );
}
