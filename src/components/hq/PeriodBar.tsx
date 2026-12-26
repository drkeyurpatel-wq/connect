import { CalendarRange } from 'lucide-react';
import { addressOf } from '@/lib/paged';
import { PERIOD_KEYS, type Period } from '@/lib/period';
import { Seg } from './Seg';
import { btn, cx } from './ui';

/** The usual periods side by side, and any other days behind one button. `keep` stays in the address. */
export function PeriodBar({ path, period, today, keep = {}, first }: { path: string; period: Period; today: string; keep?: Record<string, string | null | undefined>; /** One more period in front, that only this page knows. */ first?: [key: string, label: string] }) {
  const box = 'h-11 rounded-md border border-slate-300 bg-white px-2 text-base md:h-8 md:text-grid';
  return (
    <div className="contents">
      <Seg label="Days" current={period.key} items={[...(first ? [first] : []), ...PERIOD_KEYS].map(([key, label]) => ({ key, label, href: addressOf(path, { ...keep, days: key }) }))} />
      <details className="group relative open:basis-full md:open:basis-auto">
        <summary className={cx(btn(), 'h-11 cursor-pointer list-none md:h-8 [&::-webkit-details-marker]:hidden', period.key === 'own' && 'border-brand bg-teal-50 font-semibold text-teal-900')}><CalendarRange className="h-3.5 w-3.5" aria-hidden /><span>Other days</span></summary>
        <form action={path} className="mt-2 flex max-w-sm flex-col gap-2 rounded-lg border border-line bg-white p-3 md:absolute md:right-0 md:z-20 md:mt-1 md:w-64 md:shadow-lg">
          {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" hidden name={k} value={v} /> : null))}
          <label className="flex items-center justify-between gap-2 text-grid"><span>From</span><input type="date" name="from" defaultValue={period.from} max={today} required className={box} /></label>
          <label className="flex items-center justify-between gap-2 text-grid"><span>To</span><input type="date" name="to" defaultValue={period.to} max={today} required className={box} /></label>
          <button type="submit" className={cx(btn('main', 'md'), 'w-full')}>Show these days</button>
        </form>
      </details>
    </div>
  );
}
