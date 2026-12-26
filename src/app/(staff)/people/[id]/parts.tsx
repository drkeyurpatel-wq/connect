import Link from '@/components/shared/Link';
import { Tap } from '@/components/hq/step-parts';
import { btn, Chip, Panel, PanelHead, type Tone } from '@/components/hq/ui';
import type { AppointmentRow } from '@/components/staff/AppointmentList';
import { eventDetail, eventLabel } from '@/lib/event-labels';
import { REG_STATUS } from '@/lib/events';
import { clock, dayMonth } from '@/lib/due';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { plain } from '@/lib/line';
import { createClient } from '@/lib/supabase/server';
import { setConsent } from '../actions';
import { DaycareBox } from './DaycareBox';
import { DocumentsCard } from './documents/DocumentsCard';
import { EducationBox } from './EducationBox';
import { HealthCheckBox } from './HealthCheckBox';
import { HomeCareBox } from './HomeCareBox';
import { LoyaltyBox } from './LoyaltyBox';
import { MergeForm, StartJourneyForm } from './MergeForm';
import { UndoMergeForm } from './PersonForms';

/** What each part of the patient's page needs. A part is read from the database only when it is opened. */
export type PartProps = { id: string; centre: string; language: string | null; /** The patient's number, for desks that may see it. */ phone: string | null; practice: boolean; open: boolean; has: (p: string) => boolean };

const Two = ({ children }: { children: React.ReactNode }) => <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">{children}</div>;
function Card({ title, children, flush }: { title: string; children: React.ReactNode; /** For a list that brings its own lines and edges. */ flush?: boolean }) {
  return <Panel><PanelHead title={title} /><div className={flush ? '' : 'p-3'}>{children}</div></Panel>;
}

const VISIT: Record<string, [string, Tone]> = { booked: ['Booked', 'none'], arrived: ['Here', 'good'], completed: ['Visit done', 'good'], cancelled: ['Cancelled', 'none'], no_show: ['Did not come', 'bad'] };
function Visits({ rows }: { rows: AppointmentRow[] }) {
  if (rows.length === 0) return <p className="px-3 py-6 text-center text-grid text-slate-600">No appointment yet.</p>;
  return <ul className="divide-y divide-line text-grid">{rows.map((r) => { const [w, t] = VISIT[r.status] ?? [r.status, 'none' as Tone]; return <li key={r.id}><Link href={`/appointments/${r.id}`} className="flex items-center gap-3 px-3 py-1.5 hover:bg-slate-50"><span className="w-[118px] shrink-0 tabular-nums" data-keep-words>{dayMonth(r.slot_start)}, {clock(r.slot_start)}</span><span className="min-w-0 flex-1 truncate"><span className="font-medium" data-keep-words>{plain(r.consultant_name)}</span>{r.type_name ? <span className="text-slate-600">, <span>{r.type_name}</span></span> : null}</span><Chip tone={t}><span>{w}</span></Chip></Link></li>; })}</ul>;
}

/** Appointments, day-care, health checks and home care. */
export async function VisitsPart({ id, open, has }: PartProps) {
  const { data } = has('appointment.view') ? await createClient().schema('crm').from('appointment_live').select('id, slot_start, status, consultant_name, type_name').eq('person_id', id).order('slot_start', { ascending: false }).limit(20) : { data: null };
  return (
    <Two>
      {data ? <Card title="Appointments" flush><Visits rows={data as AppointmentRow[]} /></Card> : null}
      {has('daycare.view') ? <DaycareBox personId={id} canManage={has('daycare.manage')} open={open} /> : null}
      {has('appointment.view') ? <HealthCheckBox personId={id} canBook={has('appointment.manage') && open} /> : null}
      {has('followup.view') || has('discharge.work') || has('stay.plan') ? <HomeCareBox personId={id} canAdd={['discharge.work', 'followup.work', 'stay.plan', 'admission.manage'].some(has) && open} /> : null}
    </Two>
  );
}

/** Reports, summaries and bills, and the leaflets sent to the patient. */
export function PapersPart({ id, centre, language, phone, open, has }: PartProps) {
  return (
    <Two>
      {has('documents.view') ? <DocumentsCard personId={id} centreId={centre} canManage={has('documents.manage')} open={open} phone={phone} language={language} /> : null}
      <EducationBox personId={id} centreId={centre} language={language ?? 'gu'} phone={phone} canSend={open && ['person.edit', 'stay.service', 'opd.manage', 'case.work', 'followup.work', 'opd.outcome'].some(has)} />
    </Two>
  );
}

const CONSENT_LABELS: [string, string][] = [
  ['care_communication', 'Messages about their care'], ['reminders', 'Appointment and follow-up reminders'], ['marketing', 'Offers, camps and health tips'],
  ['testimonial', 'Using their story or photo'], ['referrer_status', 'Telling their referring doctor how they are doing'],
];
type Duplicate = { person_id: string; health1_id: string; full_name: string; date_of_birth: string | null; mobile_masked: string | null; score: number; strength: string };

/** The family on the record, the loyalty card, what the patient agreed to, and records that may be the same person. */
export async function FamilyPart({ id, open, has }: PartProps) {
  const crm = createClient().schema('crm');
  const [{ data: me }, { data: consent }, { data: duplicates }, { data: mergeRows }, { data: registrations }] = await Promise.all([
    crm.from('person').select('household_id').eq('id', id).maybeSingle(),
    crm.from('consent_current').select('purpose, channel, granted, captured_at').eq('person_id', id),
    has('person.merge') && open ? crm.rpc('person_possible_duplicates', { p_person: id }) : Promise.resolve({ data: [] }),
    crm.from('person_merge_log').select('id, reason, merged_at, undone_at, other:merged_person_id(id, full_name, health1_id)').eq('kept_person_id', id).is('deleted_at', null).order('merged_at', { ascending: false }),
    crm.from('programme_registration').select('id, status, registered_at, needs_review, programme:programme_id(name)').eq('person_id', id).is('deleted_at', null),
  ]);
  const household = (me as { household_id: string | null } | null)?.household_id;
  const { data: family } = household ? await crm.from('person').select('id, full_name, health1_id, relationship').eq('household_id', household).neq('id', id).is('deleted_at', null) : { data: [] };
  const members = (family ?? []) as { id: string; full_name: string; health1_id: string; relationship: string | null }[];
  const consents = (consent ?? []) as { purpose: string; channel: string; granted: boolean; captured_at: string }[];
  const dupes = (duplicates ?? []) as Duplicate[];
  const merges = (mergeRows ?? []) as unknown as { id: string; reason: string; merged_at: string; undone_at: string | null; other: { id: string; full_name: string; health1_id: string } | null }[];
  const regs = (registrations ?? []) as unknown as { id: string; status: string; registered_at: string; needs_review: boolean; programme: { name: string } | null }[];
  return (
    <Two>
      {dupes.length > 0 ? (
        <section className="rounded-lg border border-amber-400 bg-amber-50 lg:col-span-2">
          <h2 className="px-3 pt-2.5 text-head font-semibold">The same person may be on record twice</h2>
          <p className="px-3 pb-2 text-grid text-slate-800">Joining moves everything from the other record into this one. It can be undone.</p>
          <ul className="divide-y divide-line border-t border-amber-300 bg-white">{dupes.map((d) => <MergeForm key={d.person_id} keepId={id} other={d} />)}</ul>
        </section>
      ) : null}
      <Card title="Family on this record">
        {members.length === 0 ? <p className="text-grid text-slate-600">No family members linked.</p> : (
          <ul className="space-y-1.5">{members.map((m) => <li key={m.id} className="text-grid"><Link href={`/people/${m.id}`} className="font-semibold text-teal-800 underline-offset-4 hover:underline" data-keep-words>{m.full_name}</Link> <span className="text-slate-600"><span data-keep-words>{m.health1_id}</span>{m.relationship ? <>, <span>{m.relationship}</span></> : null}</span></li>)}</ul>
        )}
      </Card>
      {has('loyalty.view') ? <LoyaltyBox personId={id} canManage={has('loyalty.manage')} open={open} /> : null}
      <Card title="What the patient agreed to">
        <ul className="divide-y divide-slate-200">
          {CONSENT_LABELS.map(([purpose, label]) => {
            const now = consents.find((c) => c.purpose === purpose && c.channel === 'all');
            return (
              <li key={purpose} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1.5 text-grid">
                <span className="min-w-0 flex-1 basis-52"><span className="block font-medium">{label}</span><span className="block text-slate-600">{now ? <><span>{now.granted ? 'Yes' : 'No'}</span>, {formatDateIST(now.captured_at)}</> : 'Not asked yet'}</span></span>
                {has('person.edit') && open ? <span className="flex gap-2">{(['yes', 'no'] as const).map((answer) => (
                  <Tap key={answer} action={setConsent} fields={{ person: id, purpose, granted: answer }} disabled={now ? now.granted === (answer === 'yes') : false} className={`${btn('plain')} disabled:!border-brand disabled:!bg-brand disabled:!text-white disabled:!opacity-100`}>{answer === 'yes' ? 'Yes' : 'No'}</Tap>))}</span> : null}
              </li>
            );
          })}
        </ul>
      </Card>
      {merges.length > 0 ? (
        <Card title="Records merged into this one">
          <ul className="space-y-3">{merges.map((m) => <li key={m.id} className="text-grid"><span className="block font-medium" data-keep-words>{m.other ? `${m.other.full_name}, ${m.other.health1_id}` : <span data-words>Another record</span>}</span><span className="block text-slate-600">{formatDateIST(m.merged_at)}, {m.reason}</span>{m.undone_at ? <span className="block font-medium text-emerald-800"><span>Taken apart again on</span> <span data-keep-words>{formatDateIST(m.undone_at)}</span>{m.other ? <>. <Link href={`/people/${m.other.id}`} className="text-teal-800 underline underline-offset-2">Open the other record</Link></> : null}</span> : has('person.merge') ? <UndoMergeForm logId={m.id} personId={id} /> : null}</li>)}</ul>
        </Card>
      ) : null}
      {regs.length > 0 ? (
        <Card title="Events">
          <ul className="space-y-1.5">{regs.map((r) => <li key={r.id} className="text-grid"><span className="font-medium" data-keep-words>{r.programme?.name ?? 'Event'}</span><span className="text-slate-600">, <span>{REG_STATUS[r.status] ?? r.status.replace(/_/g, ' ')}</span>, <span data-keep-words>{dayMonth(r.registered_at)}</span></span></li>)}</ul>
        </Card>
      ) : null}
    </Two>
  );
}

type EventRow = { id: string; name: string; occurred_at: string; payload: Record<string, unknown>; is_override: boolean; override_reason: string | null };

/** What happened, newest first. Main steps only, with every small step one tap away. */
export async function HistoryPart({ id, practice, open, steps, has }: PartProps & { steps: boolean }) {
  const crm = createClient().schema('crm');
  const [{ data }, { data: journeyRows }, { data: practiceRows }] = await Promise.all([
    steps ? crm.rpc('timeline', { p_person: id, p_limit: 200 }) : crm.rpc('timeline_milestones', { p_person: id, p_limit: 100 }),
    practice ? crm.from('journey_instance').select('ended_at, journey:journey_definition_id(id)').eq('person_id', id).is('deleted_at', null) : Promise.resolve({ data: [] }),
    practice && open ? crm.from('journey_definition').select('id, name').eq('is_training', true).eq('active', true).eq('subject_type', 'person').is('deleted_at', null) : Promise.resolve({ data: [] }),
  ]);
  const rows = (data ?? []) as EventRow[];
  const running = new Set(((journeyRows ?? []) as unknown as { ended_at: string | null; journey: { id: string } | null }[]).filter((j) => !j.ended_at).map((j) => j.journey?.id));
  const canStart = ((practiceRows ?? []) as { id: string; name: string }[]).filter((j) => !running.has(j.id));
  return (
    <div className="mt-3">
      <Panel><PanelHead title={steps ? 'Every step, the small ones too' : 'The main steps, newest first'}>{has('audit.view') ? <Link href={`/settings/audit?patient=${id}&days=30`} className={btn('quiet')}>Who opened this record</Link> : null}<Link href={`/people/${id}?tab=history${steps ? '' : '&steps=all'}`} className={btn('quiet')}>{steps ? 'Show the main steps only' : 'Show every step'}</Link></PanelHead>
        {rows.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">Nothing has happened on this record yet.</p> : (
          <ol className="divide-y divide-line">
            {rows.map((e) => {
              const detail = eventDetail(e.name, e.payload ?? {});
              return <li key={e.id} className="flex flex-wrap gap-x-4 px-3 py-1.5 text-grid"><span className="w-[150px] shrink-0 tabular-nums text-slate-600" data-keep-words>{formatDateTimeIST(e.occurred_at)}</span>
                <span className="min-w-0 flex-1 basis-56"><span className="font-medium">{eventLabel(e.name)}</span>{detail ? <span className="text-slate-600">, <span>{detail}</span></span> : null}{e.is_override && e.override_reason ? <span className="text-slate-600">, <span data-keep-words>{e.override_reason}</span></span> : null}</span></li>;
            })}
          </ol>
        )}</Panel>
      {canStart.length > 0 ? <div className="mt-6 max-w-sm space-y-2">{canStart.map((j) => <StartJourneyForm key={j.id} personId={id} journey={j} />)}</div> : null}
    </div>
  );
}
