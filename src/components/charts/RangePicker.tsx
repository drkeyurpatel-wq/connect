import Link from '@/components/shared/Link';
import { RANGES } from '@/lib/chart';

/** 7, 30 or 90 days, kept in the address so the choice survives a reload. */
export function RangePicker({ days, base }: { days: number; base: string }) {
  return (
    <div className="inline-flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1" role="group" aria-label="Days shown">
      {RANGES.map(([n, label]) => (
        <Link key={n} href={`${base}${base.includes('?') ? '&' : '?'}range=${n}`} aria-current={days === n ? 'true' : undefined} scroll={false}
          className={`rounded-md px-3 py-1.5 text-xs font-medium ${days === n ? 'bg-white text-teal-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{label}</Link>
      ))}
    </div>
  );
}
