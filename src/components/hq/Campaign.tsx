import Link from '@/components/shared/Link';
import { roadOf, type CampaignTotals } from '@/lib/campaigns';
import { DayChart } from './DayChart';
import { cx, Panel, PanelHead } from './ui';

const n = (v: number) => v.toLocaleString('en-IN');
/**
 * From the enquiry to the bed: how many patients got how far, and who stopped where. A number opens its patients; the largest loss stands out,
 * because that is where the next patient is won.
 */
export function PatientRoad({ now, days, list }: { now: CampaignTotals | null; days: [string, number, number][]; /** The address of the patients of a step, or nothing when the reader may not see names. */ list: (step: string) => string | null }) {
  const road = roadOf(now); const top = Math.max(1, road[0].n); const worst = Math.max(...road.map((s) => s.lost?.n ?? 0));
  return (
    <Panel className="flex flex-col overflow-hidden"><PanelHead title="From the enquiry to the bed" note="How many got how far" />
      <ul className="flex-1 py-1">{road.map((s) => {
        const to = s.n ? list(s.step) : null; const lost = s.lost && s.lost.n > 0 ? s.lost : null; const lostTo = lost ? list(lost.step) : null;
        return (
          <li key={s.step} className="grid grid-cols-[7.25rem_minmax(0,1fr)_3.25rem] items-center gap-x-2 px-3 py-1.5 text-grid sm:grid-cols-[7.25rem_minmax(0,1fr)_3.25rem_2.5rem_8.25rem]">
            <span className="truncate text-slate-700">{s.label}</span>
            <span className="h-3.5 overflow-hidden rounded-r bg-slate-100" aria-hidden><span className="block h-full rounded-r bg-teal-700" style={{ width: `${Math.max(s.n ? 1 : 0, (100 * s.n) / top)}%` }} /></span>
            {to ? <Link href={to} className="text-right font-semibold tabular-nums hover:underline" data-keep-words>{n(s.n)}</Link> : <span className="text-right font-semibold tabular-nums" data-keep-words>{n(s.n)}</span>}
            <span className="hidden text-right text-xs tabular-nums text-slate-600 sm:block" title="Of the step before" data-keep-words>{s.part === null ? '' : `${s.part}%`}</span>
            <span className={cx('col-span-3 text-xs sm:col-span-1', lost && lost.n === worst ? 'font-semibold text-amber-800' : 'text-slate-600')}>
              {lost ? (lostTo ? <Link href={lostTo} className="hover:underline"><span data-keep-words>{n(lost.n)}</span> <span>{lost.words}</span></Link> : <><span data-keep-words>{n(lost.n)}</span> <span>{lost.words}</span></>) : null}
              {s.more ? <span className="block font-normal text-slate-500">{s.more}</span> : null}</span>
          </li>);
      })}</ul>
      {days.length > 1 ? <div className="border-t border-line px-3 pb-3 pt-2"><p className="mb-1 text-xs text-slate-600">Enquiries by day</p><DayChart label="Enquiries" h={56} points={days.map((d) => [d[0], d[1]] as [string, number])} /></div> : null}
    </Panel>
  );
}
