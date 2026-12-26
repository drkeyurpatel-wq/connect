import { notFound } from 'next/navigation';
import { DayWords, RoomBack, RoomFacts, RoomHead, Stat } from '@/components/hq/Room';
import { StepAside, WhyAside } from '@/components/hq/StepAside';
import { Table } from '@/components/hq/Table';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { beside } from '@/lib/beside';
import { clock, dayMonth } from '@/lib/due';
import { serviceText } from '@/lib/homecare';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { staffNames } from '@/lib/staff-names';
import { createClient } from '@/lib/supabase/server';

type R = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; admission_id: string | null; services: string[]; address: string; contact_mobile: string | null; start_on: string; visits_planned: number; every_days: number; note: string | null; status: string; owner_name: string | null; accepted_at: string | null; done_at: string | null; cancel_reason: string | null; created_at: string; visits_done: number; next_visit_on: string | null };
type V = { id: string; visit_no: number; visit_on: string; status: string; done_at: string | null; done_by: string | null; note: string | null; again_of: string | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const WORD: Record<string, string> = { planned: 'To come', done: 'Done', missed: 'Missed', cancelled: 'Cancelled' };

/** Care at home for one patient: every visit with what was found, and beside it the next step of the home-care desk. */
export default async function HomeCareRequestPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!ID.test(params.id)) notFound(); const crm = createClient().schema('crm');
  const { data } = await crm.from('home_care_live').select('id, centre_id, person_id, full_name, health1_id, admission_id, services, address, contact_mobile, start_on, visits_planned, every_days, note, status, owner_name, accepted_at, done_at, cancel_reason, created_at, visits_done, next_visit_on').eq('id', params.id).maybeSingle();
  const r = data as R | null; if (!r) notFound();
  const [found, side] = await Promise.all([crm.from('home_care_visit').select('id, visit_no, visit_on, status, done_at, done_by, note, again_of').eq('request_id', r.id).is('deleted_at', null).order('visit_on').order('visit_no').limit(200), beside('homecare', r.id), crm.rpc('log_read', { p_table: 'home_care_request', p_row_id: r.id, p_person_id: r.person_id, p_centre_id: r.centre_id })]);
  const visits = (found.data ?? []) as V[]; const names = await staffNames(visits.map((v) => v.done_by)); const today = todayIST(); const late = visits.filter((v) => v.status === 'planned' && v.visit_on < today).length; const made = new Set(visits.map((v) => v.again_of).filter(Boolean));
  return (
    <div>
      <RoomBack href="/home-care" label="Home care" />
      <RoomHead who={{ id: r.person_id, name: r.full_name, h1: r.health1_id, age: side.age, sex: side.sex, language: side.language, mobile: side.phone ?? r.contact_mobile }} chart={permissions.has('person.view')} here={side.here} what={<span data-keep-words>{serviceText(r.services)}</span>} under={[r.address]}
        chips={r.status === 'cancelled' ? <Chip tone="bad">Cancelled</Chip> : r.status === 'done' ? <Chip tone="good">All visits over</Chip> : r.status === 'requested' ? <Chip tone="warn">Waiting to be accepted</Chip> : late > 0 ? <Chip tone="bad"><span>Visits late</span>: <span data-keep-words>{late}</span></Chip> : <Chip tone="good">Going on</Chip>}
        stats={<><Stat label="Visits done" value={<span data-keep-words>{r.visits_done} / {r.visits_planned}</span>} /><Stat label="Next visit" value={r.next_visit_on ? <DayWords day={r.next_visit_on} /> : <span>None</span>} /><Stat label="How often" value={r.visits_planned === 1 ? <span>Once</span> : r.every_days === 1 ? <span>Every day</span> : <span><span>Every</span> <span data-keep-words>{r.every_days}</span> <span>days</span></span>} sub={<><span>from</span> <span data-keep-words>{dayMonth(r.start_on)}</span></>} /><Stat label="With" value={r.owner_name ? <span data-keep-words>{plain(r.owner_name)}</span> : <span>Nobody yet</span>} /></>} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div><h2 className="text-head font-semibold">Visits</h2>
          <Table rows={visits} none={r.status === 'requested' ? 'The visits are planned when the request is accepted.' : 'No visit was planned.'} cols={[
            { key: 'day', label: 'Day', w: 150, main: true, cell: (v) => <span className="font-semibold"><DayWords day={v.visit_on} /></span> },
            { key: 'state', label: 'State', w: 160, cell: (v) => <Chip tone={v.status === 'done' ? 'good' : v.status === 'missed' || (v.status === 'planned' && v.visit_on < today) ? 'bad' : 'none'}>{v.status === 'planned' && v.visit_on < today ? 'Not written down' : WORD[v.status] ?? v.status}</Chip> },
            { key: 'note', label: 'What was found, or why it was missed', cell: (v) => (v.note || v.again_of || made.has(v.id) ? <span className="block">{v.note ? <span data-keep-words>{v.note}</span> : null}{made.has(v.id) ? <span className="block text-xs text-slate-600">Made up for on another day</span> : v.again_of ? <span className="block text-xs text-slate-600">Makes up for a missed visit</span> : null}</span> : null) },
            { key: 'by', label: 'Written by', w: 170, cell: (v) => (v.done_by && v.done_at ? <span data-keep-words>{plain(names[v.done_by] ?? '')}<span className="block text-xs text-slate-500">{dayMonth(v.done_at)}, {clock(v.done_at)}</span></span> : null) }]} /></div>
        <div className="space-y-3">
          {r.status === 'cancelled' ? null : <StepAside id={`homecare:${r.id}`} />}
          <WhyAside risk={side.risk} reasons={side.reasons} steps={side.steps} person={r.full_name} phone={side.phone} />
          <Panel><PanelHead title="The request" /><RoomFacts rows={[['Asked for', <span key="a" data-keep-words>{dayMonth(r.created_at)}, {clock(r.created_at)}</span>], ['Accepted', r.accepted_at ? <span data-keep-words>{dayMonth(r.accepted_at)}, {clock(r.accepted_at)}</span> : null, r.accepted_at], ['Note', <span key="n" data-keep-words>{r.note}</span>, r.note], ['Why cancelled', <span key="c" data-keep-words>{r.cancel_reason}</span>, r.cancel_reason], ['Hospital stay', r.admission_id ? <Link href={`/inpatients/${r.admission_id}`} className="text-teal-800 hover:underline">Open the stay</Link> : null, r.admission_id]]} /></Panel>
        </div>
      </div>
    </div>
  );
}
