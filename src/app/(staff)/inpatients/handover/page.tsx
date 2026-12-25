import { notFound } from 'next/navigation';
import { PrintButton } from '@/components/shared/PrintButton';
import Link from '@/components/shared/Link';
import { Back } from '@/components/line/HeadSlip';
import { Empty, Failed } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { dayMonth, daysFrom, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { shortTitle } from '@/lib/task-title';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; bed_code: string | null; ward_id: string | null; ward_name: string | null; day_of_stay: number; plan_text: string | null; plan_is_today: boolean; expected_discharge_on: string | null; manual_flags: string[] | null; procedure_text: string | null };
type Task = { person_id: string; title: string; colour: string | null };

/** Shift handover: every patient of a ward with the plan and what is still open, to read out or print when the shift changes. */
export default async function HandoverPage({ searchParams }: { searchParams: { ward?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm');
  let q = crm.from('inpatient_live').select('id, person_id, full_name, health1_id, consultant_name, bed_code, ward_id, ward_name, day_of_stay, plan_text, plan_is_today, expected_discharge_on, manual_flags, procedure_text').order('ward_order').order('ward_name').order('bed_code').limit(500);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }] = await Promise.all([q, crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const all = (data ?? []) as Row[]; const ward = all.some((r) => r.ward_id === searchParams.ward) ? searchParams.ward ?? 'all' : 'all'; const rows = ward === 'all' ? all : all.filter((r) => r.ward_id === ward);
  const [{ data: ts }, { data: os }] = rows.length > 0 ? await Promise.all([
    crm.from('task_live').select('person_id, title, colour').in('person_id', rows.map((r) => r.person_id)).eq('status', 'open').neq('task_type_code', 'CHECKLIST_ITEM').order('due_at', { nullsFirst: false }).limit(1000),
    crm.from('cross_consult').select('admission_id, speciality:to_speciality_id(name)').in('admission_id', rows.map((r) => r.id)).eq('status', 'open').is('deleted_at', null),
  ]) : [{ data: [] }, { data: [] }];
  const open = (p: string) => ((ts ?? []) as Task[]).filter((t) => t.person_id === p); const asked = (id: string) => ((os ?? []) as unknown as { admission_id: string; speciality: { name: string } | null }[]).filter((o) => o.admission_id === id).map((o) => o.speciality?.name).filter(Boolean);
  const wards = Array.from(new Map(all.filter((r) => r.ward_id).map((r) => [r.ward_id as string, r.ward_name ?? '-'])).entries());

  return (
    <div>
      <div className="print:hidden"><Back href="/inpatients">Patients in bed</Back></div>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="page-title">Shift handover</h1><p className="mt-1 text-base text-slate-600"><span>Read each patient out when the shift changes.</span></p></div>{rows.length > 0 ? <PrintButton label="Print" /> : null}</div>
      {error ? <Failed /> : null}
      {wards.length > 1 ? <div className="print:hidden"><Tabs label="Wards" current={ward} tabs={[{ key: 'all', label: 'All wards', href: '/inpatients/handover', n: all.length }, ...wards.map(([id, name]) => ({ key: id, label: name, href: `/inpatients/handover?ward=${id}`, n: all.filter((r) => r.ward_id === id).length }))]} /></div> : null}
      {rows.length === 0 && !error ? <Empty title="Nobody is in bed right now" /> : (
        <ul className="mt-5 divide-y divide-slate-300 border-y border-slate-300">{rows.map((r) => {
          const tasks = open(r.person_id); const late = tasks.filter((t) => t.colour === 'red').length; const more = asked(r.id); const goes = r.expected_discharge_on;
          return (
            <li key={r.id} className="grid break-inside-avoid gap-x-6 gap-y-1 py-4 text-base sm:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)]">
              <p className="font-mono text-xl font-bold" data-keep-words>{r.bed_code ?? '-'}</p>
              <div className="min-w-0"><Link href={`/inpatients/${r.id}`} className="text-lg font-semibold hover:underline" data-keep-words>{r.full_name}</Link>
                <p className="text-slate-600" data-keep-words>{[r.procedure_text, r.consultant_name].filter(Boolean).join(', ')}</p>
                <p><span>Day</span> {r.day_of_stay}, {goes ? <><span>{daysFrom(goes) < 0 ? 'was to go home on' : 'goes home'}</span> {daysFrom(goes) < 0 ? dayMonth(goes) : dayWord(goes)}</> : <span className="font-semibold text-red-700">no day for going home yet</span>}</p>
                {(r.manual_flags ?? []).length > 0 ? <p className="font-semibold text-red-700">{(r.manual_flags ?? []).join(', ')}</p> : null}</div>
              <div className="min-w-0">{r.plan_is_today && r.plan_text ? <p className="whitespace-pre-line break-words font-medium" data-keep-words>{r.plan_text}</p> : <p className="font-semibold text-red-700">No plan for today</p>}
                {more.length > 0 ? <p><span>Waiting for the opinion of</span> <span data-keep-words>{more.join(', ')}</span></p> : null}
                {tasks.length > 0 ? <ul className="mt-1 list-disc pl-5">{tasks.slice(0, 5).map((t, i) => <li key={i} className={t.colour === 'red' ? 'text-red-700' : ''}>{shortTitle(t.title)}</li>)}</ul> : null}
                {tasks.length > 5 ? <p className="text-slate-600"><span>and</span> {tasks.length - 5} <span>more</span>{late > 0 ? <>, {late} <span>late</span></> : null}</p> : null}</div>
            </li>);
        })}</ul>)}
    </div>
  );
}
