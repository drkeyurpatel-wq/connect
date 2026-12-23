import { createClient } from '@/lib/supabase/server';
import type { Breakdown, DayRow } from '@/lib/chart';
import { TrendChart } from './TrendChart';
import { BarList } from './BarList';
import { ShareBar } from './ShareBar';
import { Funnel } from './Funnel';

type Key = keyof Omit<DayRow, 'day'>;
type Extra = 'funnel' | 'source' | 'payer' | 'speciality' | 'doctor';

/** A trend chart, and optionally breakdowns, for the cockpit and the reports. Read with the signed-in person's rights. */
export async function ChartsBlock({ keys, title, days, extras = [], centreId = null }: { keys: Key[]; title: string; days: number; extras?: Extra[]; centreId?: string | null }) {
  const crm = createClient().schema('crm');
  const [s, b] = await Promise.all([
    crm.rpc('dash_series', { p_centre: centreId, p_days: days }),
    extras.length ? crm.rpc('dash_breakdown', { p_centre: centreId, p_days: days }) : Promise.resolve({ data: null }),
  ]);
  const rows = (s.data ?? []) as DayRow[];
  const br = b.data as Breakdown | null;
  const note = `Last ${days} days`;
  const parts: Record<Extra, React.ReactNode> = br ? {
    funnel: <Funnel key="f" f={br.funnel} note={`Enquiries in the last ${days} days`} />,
    source: <BarList key="s" title="Enquiries by source" parts={br.by_source} note={note} />,
    payer: <ShareBar key="p" title="Who pays for admissions" parts={br.by_payer} note={note} />,
    speciality: <BarList key="sp" title="Admissions by speciality" parts={br.adm_by_speciality} note={note} />,
    doctor: <BarList key="d" title="OPD visits by doctor" parts={br.opd_by_doctor} note={note} />,
  } : { funnel: null, source: null, payer: null, speciality: null, doctor: null };
  return (
    <div className="space-y-4">
      <TrendChart rows={rows} keys={keys} title={title} note={note} />
      {extras.length ? <div className="grid gap-4 md:grid-cols-2">{extras.map((e) => parts[e])}</div> : null}
    </div>
  );
}
