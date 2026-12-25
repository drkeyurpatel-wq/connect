import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Group, Quiet, quietLink } from '@/components/line/Group';
import { NeedRow, type Need } from '@/components/line/NeedRow';
import { OneTap } from '@/components/line/OneTap';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { todayIST } from '@/lib/appointments';
import { dayMonth, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { setBedStatus } from './actions';

type Bed = {
  id: string; ward_id: string; ward_name: string; floor: string | null; code: string; status: string; status_note: string | null; full_name: string | null; consultant_name: string | null; admission_id: string | null; expected_discharge_on: string | null; ward_accepted_at: string | null; reserved_for_name: string | null;
  reserved_for_date: string | null; cleaning_seconds: number | null;
};
const SHOW = { all: null, free: ['ready'], cleaning: ['cleaning'], taken: ['occupied'], kept: ['reserved'], out: ['blocked', 'maintenance'] } as const;
const HOW = ['Free beds are tinted green. Tap one to keep it for a patient.', 'When a bed is clean, tap "Ready" on it.', 'Tap a bed with a patient to move the patient or open the stay.'];

/** The beds, ward by ward, as they stand on the floor: free, taken, being cleaned, kept, or out of use. */
export default async function BedsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const canManage = permissions.has('bed.manage');
  const show = (Object.keys(SHOW) as (keyof typeof SHOW)[]).find((k) => k === searchParams.show) ?? 'all';
  const crm = createClient().schema('crm');
  let q = crm.from('bed_live').select('id, ward_id, ward_name, floor, code, status, status_note, full_name, consultant_name, admission_id, expected_discharge_on, ward_accepted_at, reserved_for_name, reserved_for_date, cleaning_seconds').order('ward_order').order('ward_name').order('display_order').order('code').limit(1000);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }, { data: wanted }, { data: jobs }] = await Promise.all([q, crm.rpc('surgery_needs', { p_what: 'bed', p_centre: centre }), crm.from('task_live').select('subject_id, due_at').eq('task_type_code', 'BED_CLEAN').eq('status', 'open').limit(500), crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const toKeep = (wanted ?? []) as Need[]; const cleanBy = new Map(((jobs ?? []) as { subject_id: string; due_at: string | null }[]).map((j) => [j.subject_id, j.due_at])); const now = Date.now();
  const beds = (data ?? []) as Bed[]; const today = todayIST();
  const n = (...s: string[]) => beds.filter((b) => s.includes(b.status)).length; const lateClean = (b: Bed) => { const by = cleanBy.get(b.id); return b.status === 'cleaning' && Boolean(by && Date.parse(by) < now); };
  const list = SHOW[show] as readonly string[] | null; const shown = list ? beds.filter((b) => list.includes(b.status)) : beds;
  const wards = Array.from(new Map(shown.map((b) => [b.ward_id, b])).values());
  const at = (k: string) => (k === 'all' ? '/beds' : `/beds?show=${k}`);

  return (
    <div>
      <AutoRefresh seconds={15} />
      <PageHead title="Beds" how={{ id: 'beds', steps: HOW }} action={<Go href="/admissions" kind="plain">Coming in</Go>} sub={<><span>{n('ready')} free</span>, <span>{n('occupied')} taken</span></>} />
      <Quiet><Link href="/beds/forecast" className={quietLink}>Next 7 days</Link>{centre ? <Link href={`/beds/wall?centre=${centre}`} className={quietLink}>Wall screen</Link> : null}</Quiet>
      {error ? <Failed /> : beds.length === 0 ? <Empty title="No beds are set up here yet">An admin adds wards and beds in Settings.</Empty> : (
        <>
          <Tabs label="Beds" current={show} tabs={[
            { key: 'all', label: 'All beds', href: at('all'), n: beds.length }, { key: 'free', label: 'Free', href: at('free'), n: n('ready') }, { key: 'cleaning', label: 'Being cleaned', href: at('cleaning'), n: n('cleaning'), late: beds.filter(lateClean).length },
            { key: 'taken', label: 'Taken', href: at('taken'), n: n('occupied') }, { key: 'kept', label: 'Kept', href: at('kept'), n: n('reserved') }, { key: 'out', label: 'Out of use', href: at('out'), n: n('blocked', 'maintenance') },
          ]} />
          {show === 'all' && toKeep.length > 0 ? <Group title="Coming in, no bed kept" n={toKeep.length}>{toKeep.map((x) => <NeedRow key={x.id} n={x} icon="arrivals" href={canManage ? `/beds/keep/${x.id}` : null} verb="Keep a bed" room />)}</Group> : null}
          {shown.length === 0 ? <Empty title="No bed is like this right now" /> : wards.map((w) => {
            const mine = shown.filter((b) => b.ward_id === w.ward_id);
            return (
              <section key={w.ward_id} className="mt-7">
                <h2 className="text-lg font-semibold"><span data-keep-words>{w.ward_name}</span> <span className="font-normal text-slate-600">{mine.filter((b) => b.status === 'ready').length} <span>free</span></span></h2>
                <ul className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{mine.map((b) => {
                  const late = lateClean(b); const home = b.expected_discharge_on;
                  return (
                    <li key={b.id} className={`flex min-h-20 flex-col rounded-lg border ${b.status === 'ready' ? 'border-teal-200 bg-teal-50' : late ? 'border-red-300 bg-red-50' : b.status === 'cleaning' ? 'border-amber-300 bg-amber-50' : b.status === 'occupied' || b.status === 'reserved' ? 'border-slate-300 bg-white' : 'border-slate-300 bg-slate-100'}`}>
                      <Link href={`/beds/${b.id}`} className="block flex-1 px-3 py-2.5">
                        <span className="block text-lg font-bold leading-tight" data-keep-words>{b.code}</span>
                        {b.status === 'occupied' ? (
                          <><span className="block break-words text-base font-medium leading-snug" data-keep-words>{b.full_name}</span>
                            {!b.ward_accepted_at ? <span className="block text-sm font-semibold text-amber-800">Ward has to receive</span> : home === today ? <span className="block text-sm font-semibold text-teal-800">Goes home today</span> : home && home < today ? <span className="block text-sm font-semibold text-red-700"><span>Was to go on</span> {dayMonth(home)}</span> : <span className="block text-sm text-slate-600" data-keep-words>{b.consultant_name}</span>}</>
                        ) : b.status === 'ready' ? <span className="block text-base text-teal-900">Free</span>
                          : b.status === 'cleaning' ? <span className={`block text-base ${late ? 'font-semibold text-red-700' : 'text-amber-950'}`}><span>Being cleaned</span>, {span((b.cleaning_seconds ?? 0) * 1000)}</span>
                          : b.status === 'reserved' ? <><span className="block text-base">Kept for</span><span className="block break-words text-base font-medium leading-snug" data-keep-words>{b.reserved_for_name ?? '-'}</span>{b.reserved_for_date ? <span className="block text-sm text-slate-600">{dayMonth(b.reserved_for_date)}</span> : null}</>
                          : <><span className="block text-base">{b.status === 'maintenance' ? 'Under repair' : 'Kept empty'}</span>{b.status_note ? <span className="block break-words text-sm text-slate-600" data-keep-words>{b.status_note}</span> : null}</>}
                      </Link>
                      {canManage && b.status === 'cleaning' ? <div className="px-2 pb-2"><OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }}>Ready</OneTap></div> : null}
                    </li>);
                })}</ul>
              </section>);
          })}
        </>
      )}
    </div>
  );
}
