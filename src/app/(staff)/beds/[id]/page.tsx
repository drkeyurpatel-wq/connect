import { notFound } from 'next/navigation';
import { ArrowRight, BedDouble } from 'lucide-react';
import Link from '@/components/shared/Link';
import { OneTap } from '@/components/line/OneTap';
import { DayWords, RoomBack, Stat } from '@/components/hq/Room';
import { btn, Chip, cx, Face, Panel, PanelHead } from '@/components/hq/ui';
import { PAYER_LABEL } from '@/lib/beds';
import { clock, dayMonth, daysFrom, dueOf, span } from '@/lib/due';
import { plain } from '@/lib/line';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { reserveBed, setBedStatus, wardAccept } from '../actions';
import { MoveBed, OutOfUse } from '../BedForms';

type Bed = {
  id: string; centre_id: string; ward_name: string; code: string; room_type: string; status: string; status_since: string; status_note: string | null; admission_id: string | null; full_name: string | null; health1_id: string | null; consultant_name: string | null; payer_type: string | null; day_of_stay: number | null; ward_accepted_at: string | null;
  reserved_case_id: string | null; reserved_for_name: string | null; reserved_for_date: string | null; cleaning_seconds: number | null;
};
type Coming = { id: string; name: string; h1: string; what: string | null; doctor: string | null; planned_on: string; room_type: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE: Record<string, string> = { ready: 'Free', reserved: 'Kept for a patient', occupied: 'Patient in bed', cleaning: 'Being cleaned', blocked: 'Kept empty', maintenance: 'Under repair' };
const TONE: Record<string, 'good' | 'warn' | 'none' | 'bad'> = { ready: 'good', reserved: 'warn', cleaning: 'warn', blocked: 'none', maintenance: 'bad' };

/** One bed: who is in it or for whom it is kept, what can be done with it now, and what happened with it before. */
export default async function BedPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('bed.view') || !uuid.test(params.id)) notFound();
  const has = (p: string) => permissions.has(p); const canManage = has('bed.manage'); const crm = createClient().schema('crm');
  const { data } = await crm.from('bed_live').select('id, centre_id, ward_name, code, room_type, status, status_since, status_note, admission_id, full_name, health1_id, consultant_name, payer_type, day_of_stay, ward_accepted_at, reserved_case_id, reserved_for_name, reserved_for_date, cleaning_seconds').eq('id', params.id).maybeSingle();
  const b = data as Bed | null;
  if (!b) notFound();
  const [stayRow, cases, free, log, clean] = await Promise.all([
    b.admission_id ? crm.from('admission_live').select('person_id, expected_discharge_on').eq('id', b.admission_id).maybeSingle() : Promise.resolve({ data: null }),
    // Who comes in and has no bed yet: the same list as on the bed board, so that a desk without the surgery list sees it too.
    canManage && b.status === 'ready' ? crm.rpc('surgery_needs', { p_what: 'bed', p_centre: b.centre_id }) : Promise.resolve({ data: [] }),
    canManage && b.status === 'occupied' ? crm.from('bed_live').select('id, code, ward_name').eq('centre_id', b.centre_id).eq('status', 'ready').order('ward_order').order('code').limit(500) : Promise.resolve({ data: [] }),
    crm.from('bed_status_log').select('id, to_status, note, changed_at').eq('bed_id', b.id).order('changed_at', { ascending: false }).limit(20),
    b.status === 'cleaning' ? crm.from('task').select('due_at').eq('subject_type', 'bed').eq('subject_id', b.id).eq('status', 'open').is('deleted_at', null).order('due_at').limit(1).maybeSingle() : Promise.resolve({ data: null }),
    b.admission_id ? crm.rpc('log_read', { p_table: 'admission', p_row_id: b.admission_id, p_person_id: null, p_centre_id: b.centre_id }) : Promise.resolve(null),
  ]);
  const stay = stayRow.data as { person_id: string; expected_discharge_on: string | null } | null;
  const fits = (c: Coming) => c.room_type?.toLowerCase() === b.room_type.toLowerCase(); const coming = ((cases.data ?? []) as Coming[]).sort((x, y) => Number(fits(y)) - Number(fits(x)) || x.planned_on.localeCompare(y.planned_on));
  const beds = ((free.data ?? []) as { id: string; code: string; ward_name: string }[]).map((x) => ({ id: x.id, code: x.code, ward: x.ward_name }));
  const history = (log.data ?? []) as { id: string; to_status: string; note: string | null; changed_at: string }[];
  // When a bed has to be clean is the target of that task, set in Settings.
  const due = dueOf((clean.data as { due_at: string | null } | null)?.due_at); const late = due?.tone === 'late'; const inBed = b.status === 'occupied' && b.admission_id;

  return (
    <div>
      <RoomBack href="/beds" label="Beds" />
      <Panel><div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-3">
        <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-lg', inBed ? 'bg-teal-100 text-teal-900' : late ? 'bg-red-100 text-red-800' : 'bg-slate-100 text-slate-700')} aria-hidden><BedDouble className="h-6 w-6" /></span>
        <div className="min-w-0 flex-1 basis-56"><h1 className="text-lg font-semibold leading-tight"><span>Bed</span> <span data-keep-words>{b.code}</span></h1><p className="text-grid text-slate-600"><span data-keep-words>{b.ward_name}</span>, <span>{b.room_type}</span></p>
          <p className="mt-1 flex flex-wrap gap-1.5"><Chip tone={inBed ? 'good' : late ? 'bad' : TONE[b.status] ?? 'none'}><span>{STATE[b.status] ?? b.status}</span></Chip>{b.status_note && !inBed ? <span className="text-grid" data-keep-words>{b.status_note}</span> : null}</p></div>
        <dl className="flex gap-x-0 divide-x divide-line [&>div]:px-4 [&>div:first-child]:pl-0 [&>div:last-child]:pr-0">
          <Stat label={b.status === 'cleaning' ? 'Cleaning since' : 'Since'} value={<span data-keep-words>{clock(b.status_since)}</span>} sub={b.status === 'cleaning' ? <span className={late ? 'font-semibold text-red-700' : ''}><span data-keep-words>{span((b.cleaning_seconds ?? 0) * 1000)}</span>{late ? <>, <span>late</span></> : null}</span> : <DayWords day={b.status_since} small />} />
          {inBed ? <Stat label="Day" value={<span data-keep-words>{b.day_of_stay ?? 1}</span>} /> : null}{inBed ? <Stat label={stay?.expected_discharge_on && daysFrom(stay.expected_discharge_on) < 0 ? 'Was to go home' : 'Goes home'} value={stay?.expected_discharge_on ? <DayWords day={stay.expected_discharge_on} /> : <span className="text-amber-800">No day fixed</span>} /> : null}</dl>
        {canManage && b.status === 'cleaning' ? <div className="dense"><OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }}>Clean and ready</OneTap></div> : null}
        {canManage && (b.status === 'blocked' || b.status === 'maintenance') ? <div className="dense"><OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }}>Use this bed again</OneTap></div> : null}</div></Panel>

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-3">
          {inBed ? (
            <>
              <Panel><PanelHead title="Who is in it" /><div className="flex flex-wrap items-center gap-3 p-3"><Face name={b.full_name ?? '?'} />
                <div className="min-w-0 flex-1 basis-56"><p className="text-head font-semibold">{stay && mayOpen('/people/x', has) ? <Link href={`/people/${stay.person_id}`} className="underline-offset-4 hover:underline" data-keep-words>{plain(b.full_name)}</Link> : <span data-keep-words>{plain(b.full_name)}</span>}</p><p className="text-grid text-slate-600"><span data-keep-words>{[b.health1_id, plain(b.consultant_name)].filter(Boolean).join(', ')}</span>{b.payer_type ? <>, <span>{PAYER_LABEL[b.payer_type] ?? b.payer_type}</span></> : null}</p></div>
                {!b.ward_accepted_at && has('admission.manage') ? <div className="dense"><OneTap action={wardAccept} fields={{ admission_id: b.admission_id as string }}>Received in the ward</OneTap></div> : null}
                <Link href={`/inpatients/${b.admission_id}`} className={btn(b.ward_accepted_at ? 'main' : 'plain', 'md')}><span>Open the stay</span><ArrowRight className="h-4 w-4" aria-hidden /></Link></div></Panel>
              {canManage ? <Panel><PanelHead title="Move to another bed" note={<><span data-keep-words>{beds.length}</span> <span>free</span></>} /><div className="dense p-3"><MoveBed admission={b.admission_id as string} beds={beds} /></div></Panel> : null}
            </>
          ) : b.status === 'reserved' ? (
            <Panel><PanelHead title="Kept for" /><div className="flex flex-wrap items-center gap-3 p-3"><Face name={b.reserved_for_name ?? '?'} /><div className="min-w-0 flex-1 basis-56"><p className="text-head font-semibold">{b.reserved_case_id && mayOpen('/cases/x', has) ? <Link href={`/cases/${b.reserved_case_id}`} className="underline-offset-4 hover:underline" data-keep-words>{plain(b.reserved_for_name)}</Link> : <span data-keep-words>{plain(b.reserved_for_name)}</span>}</p>{b.reserved_for_date ? <p className="text-grid text-slate-600"><span>Coming</span> <DayWords day={b.reserved_for_date} small /></p> : null}</div>
              {canManage ? <div className="dense"><OneTap action={setBedStatus} fields={{ bed_id: b.id, status: 'ready' }} kind="plain">Make it free again</OneTap></div> : null}</div></Panel>
          ) : canManage && b.status === 'ready' ? (
            <>
              <Panel><PanelHead title="Keep it for a patient who is coming" note={<><span data-keep-words>{coming.length}</span> <span>without a bed</span></>} />
                {coming.length === 0 ? <p className="px-3 py-4 text-grid text-slate-600">Every patient with an admission date has a bed.</p> : <ul className="divide-y divide-line">{coming.slice(0, 40).map((c) => <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-grid"><span className="min-w-0 flex-1 basis-56"><span className="font-semibold" data-keep-words>{plain(c.name)}</span> <span className="text-xs text-slate-600" data-keep-words>{c.h1}</span><span className="block truncate text-slate-600" data-keep-words>{[c.what, plain(c.doctor)].filter(Boolean).join(', ')}</span></span>
                  <span className="w-24 shrink-0"><DayWords day={c.planned_on} /></span><span className="w-28 shrink-0">{c.room_type ? <Chip tone={fits(c) ? 'good' : 'none'}><span>{c.room_type}</span></Chip> : null}</span><span className="dense"><OneTap action={reserveBed} fields={{ bed_id: b.id, case_id: c.id }} kind={fits(c) ? 'main' : 'plain'}>Keep this bed</OneTap></span></li>)}</ul>}</Panel>
              <Panel><PanelHead title="Take it out of use" /><div className="dense max-w-2xl p-3"><OutOfUse bed={b.id} /></div></Panel>
            </>
          ) : <Panel className="px-3 py-4 text-grid text-slate-600">{b.status === 'ready' ? 'Free for the next patient.' : 'Nobody is in this bed.'}</Panel>}
        </div>
        <Panel><PanelHead title="What happened with this bed" />
          {history.length === 0 ? <p className="px-3 py-4 text-grid text-slate-600">Nothing recorded yet.</p> : <ol className="divide-y divide-line text-grid">{history.map((h) => <li key={h.id} className="flex gap-3 px-3 py-1.5"><span className="min-w-0 flex-1"><span className="font-medium">{STATE[h.to_status] ?? h.to_status}</span>{h.note ? <span className="text-slate-600" data-keep-words>, {h.note}</span> : null}</span><span className="shrink-0 text-xs leading-5 text-slate-600" data-keep-words>{dayMonth(h.changed_at)}, {clock(h.changed_at)}</span></li>)}</ol>}</Panel>
      </div>
    </div>
  );
}
