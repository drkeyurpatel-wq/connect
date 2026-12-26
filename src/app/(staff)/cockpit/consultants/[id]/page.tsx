import { notFound } from 'next/navigation';
import { Cells, Changes, Trends } from '@/components/hq/Cockpit';
import { Facts, ListHead } from '@/components/hq/List';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { SubHead } from '@/components/hq/Table';
import { Failed } from '@/components/line/Slip';
import { behind } from '@/lib/behind';
import type { CockpitData, GridRow } from '@/lib/cockpit';
import { dayMonth } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { place, plain } from '@/lib/line';
import { todayIST } from '@/lib/appointments';
import { addressOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** All numbers of one doctor. A doctor opens this page for their own. */
export default async function DoctorNumbers({ params, searchParams: s }: { params: { id: string }; searchParams: { days?: string; from?: string; to?: string } }) {
  const { permissions } = await requireStaff(); if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(params.id)) notFound();
  const today = todayIST(); const period = readPeriod(s, today); const crm = createClient().schema('crm');
  const [got, grid] = await Promise.all([crm.rpc('cockpit', { p: { from: period.from, to: period.to, doctor: params.id } }), crm.rpc('consultant_grid', { p_from: period.from, p_to: period.to, p_centre: null, p_speciality: null, p_consultant: params.id })]);
  const r = ((grid.data ?? []) as GridRow[])[0]; if (!r) notFound(); const d = got.data as CockpitData | null; const path = `/cockpit/consultants/${params.id}`; const boss = permissions.has('cockpit.view');
  const parts = periodParts(period); const at = { days: parts, doctor: r.consultant_id }; const to = (list: string, days: Record<string, string> = parts) => behind(list, { days, doctor: r.consultant_id }); const note = <span data-keep-words><span data-words>{r.speciality_name}</span>, {place(r.centre_name)}, {dayMonth(period.from)} – {dayMonth(period.to)}</span>; const bar = <PeriodBar path={path} period={period} today={today} />;
  return (
    <div>
      {boss ? <SubHead back="Doctors" backTo={addressOf('/cockpit/consultants', periodParts(period))} title={plain(r.consultant_name)} note={note}>{bar}</SubHead> : <ListHead title="My numbers" note={note}>{bar}</ListHead>}
      <Facts items={[
        { label: 'OPD today', value: <span data-keep-words>{r.opd_seen_today} / {r.opd_seen_today + r.opd_waiting_now}</span>, note: 'seen of those who came', href: to('opd', { from: today, to: today }) }, { label: 'In bed now', value: r.inpatients, note: r.long_stay > 0 ? <><span data-keep-words>{r.long_stay}</span> <span>longer than planned</span></> : undefined, href: to('inside') }, { label: 'Operations today', value: r.ot_today, href: '/ot' },
        { label: 'Still deciding', value: r.open_cases, note: r.open_estimate_paise ? <span data-keep-words>{formatRupeesShort(Number(r.open_estimate_paise))}</span> : undefined, href: to('open') }, { label: 'Advised over 7 days ago', value: r.open_over_7_days, tone: r.open_over_7_days > 0 ? 'bad' : undefined, href: to('old') }, { label: 'Could not be reached at home', value: r.followups_missed, tone: r.followups_missed > 0 ? 'warn' : undefined, href: to('unreached') },
      ]} />
      {got.error || !d ? <div className="mt-3"><Failed /></div> : <><Changes d={d} one {...at} /><Trends d={d} only={['opd', 'advised', 'admitted', 'operated', 'home']} {...at} /><Cells d={d} skip={['leads', 'first_call', 'beds', 'complaints', 'in_time']} {...at} /></>}
    </div>
  );
}
