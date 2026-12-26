import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { CameAfterAll } from '@/components/hq/CameAfterAll';
import { DayWords, RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { NothingNow, StepAside, StepLink, WhyAside } from '@/components/hq/StepAside';
import { Chip, Panel, PanelHead, type Tone } from '@/components/hq/ui';
import { beside } from '@/lib/beside';
import { clock, dayMonth, daysFrom, lasts } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { HC_STATUS } from '@/lib/healthcheck';
import type { LineStop } from '@/lib/patient-chart';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type H = {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; plan_id: string; plan_name: string; price_paise: number; booked_for: string; arrive_at: string; status: string;
  confirmed_at: string | null; arrived_at: string | null; tests_done_at: string | null; reviewed_at: string | null; done_at: string | null; note: string | null; created_at: string;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const LIVE = ['booked', 'arrived', 'tests_done', 'reviewed'];
const toneOf = (s: string): Tone => (s === 'no_show' ? 'bad' : s === 'tests_done' || s === 'reviewed' ? 'warn' : s === 'arrived' || s === 'done' ? 'good' : 'none'); const when = (iso: string | null) => (iso ? (daysFrom(iso) === 0 ? clock(iso) : dayMonth(iso)) : null);

/** One health check: how far it is, what is checked, its next step, and the checks of the years before. */
export default async function HealthCheckPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('appointment.view')) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: ts }, by] = await Promise.all([
    crm.from('health_check_live').select('*').eq('id', params.id).maybeSingle(),
    crm.from('task_live').select('id, due_at').eq('subject_type', 'health_check').eq('subject_id', params.id).eq('status', 'open').order('due_at').limit(1),
    beside('health_check', params.id),
    crm.rpc('log_read', { p_table: 'health_check', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const h = data as H | null;
  if (!h) notFound();
  const [{ data: pl }, { data: before }] = await Promise.all([
    crm.from('health_plan').select('tests, includes, fasting, minutes').eq('id', h.plan_id).maybeSingle(),
    crm.from('health_check_live').select('id, plan_name, booked_for, status').eq('person_id', h.person_id).neq('id', h.id).order('booked_for', { ascending: false }).limit(20),
  ]);
  const has = (p: string) => permissions.has(p); const plan = pl as { tests: string | null; includes: string | null; fasting: boolean; minutes: number } | null; const tests = (plan?.tests ?? '').split('\n').map((t) => t.trim()).filter(Boolean); const others = (before ?? []) as Pick<H, 'id' | 'plan_name' | 'booked_for' | 'status'>[];
  const live = LIVE.includes(h.status); const task = ((ts ?? []) as { id: string }[])[0]; const can = has('appointment.manage'); const comes = `${h.booked_for}T${h.arrive_at.slice(0, 5)}:00+05:30`; const missed = h.status === 'no_show'; const off = h.status === 'cancelled';
  const steps: [string, string, string | null][] = [['arrived', 'Here', h.arrived_at], ['tests', 'Tests done', h.tests_done_at], ['seen', 'Doctor has seen it', h.reviewed_at], ['done', 'Report given', h.done_at]]; const next = steps.findIndex(([, , t], i) => !t && !steps.slice(i + 1).some(([, , x]) => x));
  const line: LineStop[] = [{ key: 'booked', label: 'Booked', sub: dayMonth(h.created_at), state: 'done', gap: null }, ...(missed ? [{ key: 'missed', label: 'Did not come', sub: dayMonth(h.booked_for), state: 'late' as const, gap: null }] : []),
    ...steps.map(([key, label, t], i) => ({ key, label, sub: when(t) ?? (key === 'arrived' && live ? dayMonth(h.booked_for) : null), state: (t || (next >= 0 && i < next) ? (t ? 'done' : 'skip') : !live ? (missed || off ? 'next' : 'skip') : i === next ? 'here' : 'next') as LineStop['state'], gap: null }))];
  const inside = h.arrived_at && h.tests_done_at ? Math.round((Date.parse(h.tests_done_at) - Date.parse(h.arrived_at)) / 60_000) : null;

  return (
    <div>
      <RoomBack {...(mayOpen('/health-checks', has) ? { href: `/health-checks?date=${h.booked_for}`, label: 'Health checks' } : { href: '/', label: 'My work' })} />
      <RoomHead who={{ id: h.person_id, name: h.full_name, h1: h.health1_id, age: by.age, sex: by.sex, language: by.language, mobile: by.phone }} chart={mayOpen('/people/x', has)} here={by.here} line={line} lineLabel="How far the health check is"
        what={<span>{h.plan_name}</span>} under={[]} chips={<><Chip tone={toneOf(h.status)}><span>{HC_STATUS[h.status]?.label ?? 'Closed'}</span></Chip>{h.status === 'booked' ? <Chip tone={h.confirmed_at ? 'good' : 'none'}><span>{h.confirmed_at ? 'Confirmed' : 'Not confirmed'}</span></Chip> : null}</>}
        stats={<><Stat label="Day" value={<DayWords day={h.booked_for} />} sub={<span data-keep-words>{clock(comes)}</span>} /><Stat label="Price" value={<span data-keep-words>{formatRupees(h.price_paise)}</span>} sub={by.payer ? <span className="block max-w-[14rem] truncate" data-keep-words>{by.payer}</span> : <span>the patient pays</span>} />
          {inside ? <Stat label="In the hospital" value={<span>{lasts(inside)}</span>} /> : plan ? <Stat label="Takes about" value={<span>{lasts(plan.minutes)}</span>} /> : null}</>} />

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-3 max-xl:order-2">
          {h.note ? <Panel><PanelHead title="Note" /><p className="whitespace-pre-line break-words px-3 py-2.5 text-grid" data-keep-words>{h.note}</p></Panel> : null}
          <Panel><PanelHead title="What is checked" note={<><span data-keep-words>{tests.length}</span> <span>{tests.length === 1 ? 'test' : 'tests'}</span></>}>{plan?.fasting ? <Chip tone={h.status === 'booked' ? 'warn' : 'none'}><span>Needs an empty stomach</span></Chip> : null}</PanelHead>
            <ul className="columns-1 gap-x-8 px-3 py-2.5 text-grid sm:columns-2 lg:columns-3">{[...tests, ...(plan?.includes ? [plan.includes] : [])].map((t) => <li key={t} className="flex gap-2 break-inside-avoid py-1"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden /><span>{t}</span></li>)}</ul></Panel>
          <Panel className="overflow-hidden"><PanelHead title="Other health checks of this patient" note={<span data-keep-words>{others.length}</span>} />{others.length === 0 ? <p className="px-3 py-3 text-grid text-slate-600">No other health check with us.</p> : (
            <ul className="divide-y divide-line text-grid">{others.map((o) => <li key={o.id}><Link href={`/health-checks/${o.id}`} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50"><span className="w-24 shrink-0 tabular-nums text-slate-600" data-keep-words>{dayMonth(o.booked_for)}</span><span className="min-w-0 flex-1 truncate font-medium">{o.plan_name}</span><Chip tone={toneOf(o.status)}><span>{HC_STATUS[o.status]?.label ?? 'Closed'}</span></Chip></Link></li>)}</ul>)}</Panel>
        </div>
        <div className="min-w-0 space-y-3 max-xl:order-1">
          {live ? <StepAside id={`health_check:${h.id}`} /> : task ? <StepAside id={`task:${task.id}`} /> : (missed || off) && can ? <><NothingNow /><StepLink href={`/health-checks/new?person=${h.person_id}&again=${h.id}`} quiet>Book it again</StepLink></> : <NothingNow />}
          {missed && can && daysFrom(h.booked_for) === 0 ? <CameAfterAll what="check" id={h.id} /> : null}
          <WhyAside risk={by.risk} reasons={by.reasons} steps={by.steps} person={h.person_id} phone={by.phone} />
        </div>
      </div>
    </div>
  );
}
