interface Props {
  items: Array<{ id: string; label: string; color: string; value: number }>;
  format: (v: number) => string;
  title: string;
  label: string;
}

/** Эзлэх хувь (зөвхөн нийлбэрээр утгатай үзүүлэлтэд) */
export default function DonutChart({ items, format, title, label }: Props) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  const R = 110;
  const r = 70;
  const C = 140;
  const positive = items.filter((i) => i.value > 0);
  // Сегмент бүрийн эхлэх өнцгийг урьдчилан хуримтлуулна
  const starts = positive.map(
    (_, k) =>
      -Math.PI / 2 + positive.slice(0, k).reduce((a, x) => a + (x.value / total) * Math.PI * 2, 0),
  );
  const p = (rad: number, rr: number) => `${C + Math.cos(rad) * rr},${C + Math.sin(rad) * rr}`;
  const arcs = positive.map((it, k) => {
    const a = (it.value / total) * Math.PI * 2;
    const start = starts[k]!;
    const end = start + a;
    const large = a > Math.PI ? 1 : 0;
    const d = `M${p(start, R)} A${R},${R} 0 ${large} 1 ${p(end, R)} L${p(end, r)} A${r},${r} 0 ${large} 0 ${p(start, r)} Z`;
    return { ...it, d, share: it.value / total };
  });
  return (
    <div className="grid items-center gap-6 md:grid-cols-[280px_1fr]">
      <svg viewBox="0 0 280 280" className="mx-auto h-64 w-64" role="img" aria-label={label}>
        {arcs.map((a) => (
          <path key={a.id} d={a.d} fill={a.color} stroke="var(--surface-solid)" strokeWidth="2">
            <title>{`${a.label}: ${format(a.value)} (${(a.share * 100).toFixed(1)}%)`}</title>
          </path>
        ))}
        <text x={C} y={C - 6} textAnchor="middle" fontSize="12" fill="var(--fg-muted)">
          {title}
        </text>
        <text x={C} y={C + 18} textAnchor="middle" fontSize="20" fontWeight="700" fill="var(--fg)">
          {format(total)}
        </text>
      </svg>
      <ul className="space-y-2 text-sm">
        {arcs.map((a) => (
          <li key={a.id} className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="size-3 rounded-sm"
              style={{ background: a.color }}
            />
            <span className="w-16 font-semibold">{a.label}</span>
            <span className="num flex-1 text-fg-muted">{format(a.value)}</span>
            <span className="num font-semibold">{(a.share * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
