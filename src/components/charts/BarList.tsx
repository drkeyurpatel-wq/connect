import Link from '@/components/shared/Link';
import { pct, type Part } from '@/lib/chart';

/** A ranked list of horizontal bars, one colour, the value at each bar's end and its share in the row label. */
export function BarList({ title, parts, total, href, note, max = 7 }: { title: string; parts: Part[]; total?: number; href?: string; note?: string; max?: number }) {
  const rows = parts.length > max ? [...parts.slice(0, max - 1), { label: 'Other', n: parts.slice(max - 1).reduce((s, p) => s + p.n, 0) }] : parts;
  const sum = total ?? rows.reduce((s, p) => s + p.n, 0);
  const top = Math.max(1, ...rows.map((p) => p.n));
  return (
    <section className="card overflow-hidden">
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-5 py-4">
        <div><h3 className="text-sm font-semibold text-slate-900">{title}</h3>{note ? <p className="text-xs text-slate-500">{note}</p> : null}</div>
        {href ? <Link href={href} className="shrink-0 text-xs font-medium text-brand">Open list ›</Link> : null}
      </div>
      {rows.length === 0 ? <p className="px-5 py-6 text-center text-xs text-slate-500">Nothing in these days.</p> : (
        <ul className="space-y-2.5 px-5 py-4">
          {rows.map((p) => (
            <li key={p.label}>
              <div className="flex items-baseline justify-between gap-2 text-xs"><span className="truncate text-slate-700">{p.label}</span><span className="shrink-0 text-slate-500">{pct(p.n, sum)}%</span></div>
              <div className="mt-1 flex items-center gap-2">
                <span className="h-2.5 rounded-r-[4px] bg-teal-600" style={{ width: `${Math.max(2, (p.n / top) * 85)}%` }} aria-hidden />
                <span className="text-xs font-semibold tabular-nums text-slate-900">{p.n}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
