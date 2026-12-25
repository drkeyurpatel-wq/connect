import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { eventDetail, eventLabel } from '@/lib/event-labels';
import { AppointmentList, type AppointmentRow } from '@/components/staff/AppointmentList';
import { StaffShell } from '@/components/staff/StaffShell';
import { MergeForm, StartJourneyForm } from './MergeForm';
import { UndoMergeForm } from './PersonForms';
import { setConsent } from '../actions';
import { DocumentsCard } from './documents/DocumentsCard';
import { LoyaltyBox } from './LoyaltyBox';
import { DaycareBox } from './DaycareBox';
import { EducationBox } from './EducationBox';
import { HealthCheckBox } from './HealthCheckBox';
import { HomeCareBox } from './HomeCareBox';

type Person = {
  id: string; health1_id: string; full_name: string; date_of_birth: string | null; gender: string | null;
  city: string | null; preferred_language: string; mobile_masked: string | null; household_id: string | null;
  centre_id: string; created_at: string; is_training: boolean; merged_into_id: string | null; deleted_at: string | null;
};
type EventRow = { id: string; name: string; occurred_at: string; payload: Record<string, unknown>; is_override: boolean; override_reason: string | null };
type Duplicate = { person_id: string; health1_id: string; full_name: string; date_of_birth: string | null; mobile_masked: string | null; score: number; strength: string };

const LANGUAGE: Record<string, string> = { en: 'English', gu: 'Gujarati', hi: 'Hindi' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function age(dob: string | null): string | null {
  if (!dob) return null;
  const d = new Date(dob); const now = new Date();
  let years = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) years -= 1;
  return years >= 0 ? `${years} years` : null;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** Patient 360: one screen per person, with the full timeline. Each desk sees the part its role allows. */
const CONSENT_LABELS: [string, string][] = [
  ['care_communication', 'Messages about their care'], ['reminders', 'Appointment and follow-up reminders'], ['marketing', 'Offers, camps and health tips'],
  ['testimonial', 'Using their story or photo'], ['referrer_status', 'Telling their referring doctor how they are doing'],
];

export default async function PersonPage({ params, searchParams }: { params: { id: string }; searchParams: { steps?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const supabase = createClient();
  const crm = supabase.schema('crm');

  const { data: personRow } = await crm.from('person')
    .select('id, health1_id, full_name, date_of_birth, gender, city, preferred_language, mobile_masked, household_id, centre_id, created_at, is_training, merged_into_id, deleted_at')
    .eq('id', params.id).maybeSingle();
  if (!personRow) notFound();
  const person = personRow as Person;

  const [events, family, consent, tasks, registrations, duplicates, appts] = await Promise.all([
    searchParams.steps === 'all' ? crm.rpc('timeline', { p_person: person.id, p_limit: 200 }) : crm.rpc('timeline_milestones', { p_person: person.id, p_limit: 100 }),
    person.household_id
      ? crm.from('person').select('id, full_name, health1_id, relationship').eq('household_id', person.household_id).neq('id', person.id).is('deleted_at', null)
      : Promise.resolve({ data: [] }),
    crm.from('consent_current').select('purpose, channel, granted, captured_at').eq('person_id', person.id),
    crm.from('task_live').select('id, title, colour, owner_role_name').eq('person_id', person.id).eq('status', 'open').order('due_at'),
    crm.from('programme_registration').select('id, status, registered_at, needs_review, programme:programme_id(name)').eq('person_id', person.id).is('deleted_at', null),
    permissions.has('person.merge') && !person.merged_into_id
      ? crm.rpc('person_possible_duplicates', { p_person: person.id })
      : Promise.resolve({ data: [] }),
    permissions.has('appointment.view')
      ? crm.from('appointment_live').select('id, slot_start, status, consultant_name, type_name').eq('person_id', person.id).order('slot_start', { ascending: false }).limit(20)
      : Promise.resolve({ data: null }),
    crm.rpc('log_read', { p_table: 'person', p_row_id: person.id, p_person_id: person.id, p_centre_id: person.centre_id }),
  ]);
  const [journeyRows, practiceRows] = await Promise.all([
    crm.from('journey_instance').select('id, started_at, ended_at, journey:journey_definition_id(id, name), stage:stage_id(name)')
      .eq('person_id', person.id).is('deleted_at', null).order('started_at', { ascending: false }),
    person.is_training && !person.deleted_at
      ? crm.from('journey_definition').select('id, name').eq('is_training', true).eq('active', true).eq('subject_type', 'person').is('deleted_at', null)
      : Promise.resolve({ data: [] }),
  ]);
  const journeys = (journeyRows.data ?? []) as unknown as { id: string; started_at: string; ended_at: string | null; journey: { id: string; name: string } | null; stage: { name: string } | null }[];
  const running = new Set(journeys.filter((j) => !j.ended_at).map((j) => j.journey?.id));
  const canStart = ((practiceRows.data ?? []) as { id: string; name: string }[]).filter((j) => !running.has(j.id));

  const timeline = (events.data ?? []) as EventRow[];
  const members = (family.data ?? []) as { id: string; full_name: string; health1_id: string; relationship: string | null }[];
  const consents = (consent.data ?? []) as { purpose: string; channel: string; granted: boolean; captured_at: string }[];
  const openTasks = (tasks.data ?? []) as { id: string; title: string; colour: string; owner_role_name: string }[];
  const regs = (registrations.data ?? []) as unknown as { id: string; status: string; registered_at: string; needs_review: boolean; programme: { name: string } | null }[];
  const dupes = (duplicates.data ?? []) as Duplicate[];
  const { data: mergeRows } = await crm.from('person_merge_log').select('id, reason, merged_at, other:merged_person_id(full_name, health1_id)').eq('kept_person_id', person.id).is('undone_at', null).is('deleted_at', null).order('merged_at', { ascending: false });
  const merges = (mergeRows ?? []) as unknown as { id: string; reason: string; merged_at: string; other: { full_name: string; health1_id: string } | null }[];
  const canEdit = permissions.has('person.edit') && !person.merged_into_id && !person.deleted_at;
  const consentNow = (purpose: string) => consents.find((c) => c.purpose === purpose && c.channel === 'all');
  const facts = [age(person.date_of_birth), person.gender ? person.gender[0].toUpperCase() + person.gender.slice(1) : null, person.city, `Speaks ${LANGUAGE[person.preferred_language] ?? person.preferred_language}`].filter(Boolean);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/people" className="text-sm font-medium text-brand">‹ Patients</Link>

      <section className="mt-2 card p-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="break-words page-title">{person.full_name}</h1>
          <span className="text-base text-slate-600">{person.health1_id}</span>
          {person.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice record</span> : null}
        </div>
        <p className="mt-1 text-sm text-slate-700">{facts.join(' · ')}</p>
        <Link href={`/people/${person.id}/journey`} className="mt-3 mr-2 inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">See the whole journey</Link>
        {permissions.has('admission.manage') && !person.merged_into_id && !person.deleted_at ? (
          <Link href={`/admissions/direct?person=${person.id}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Admit now (emergency or direct)</Link>
        ) : null}
        <p className="mt-1 text-sm text-slate-700">
          Mobile {person.mobile_masked ?? 'not on record'} · First contact {formatDateIST(person.created_at)}
        </p>
        {permissions.has('person.edit') && !person.merged_into_id && !person.deleted_at ? (
          <Link href={`/people/${person.id}/edit`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Change details</Link>
        ) : null}
        {person.merged_into_id ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            This record was merged into another one. <Link href={`/people/${person.merged_into_id}`} className="font-semibold underline">Open the record that was kept</Link>
          </p>
        ) : null}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Timeline">
            <p className="-mt-1 mb-3 text-sm">
              {searchParams.steps === 'all'
                ? <>Every step, tasks included. <Link href={`/people/${person.id}`} className="font-medium text-brand underline">Show main events only</Link></>
                : <>Main events. <Link href={`/people/${person.id}?steps=all`} className="font-medium text-brand underline">Show every step, tasks included</Link></>}
            </p>
            {timeline.length === 0 ? (
              <p className="text-sm text-slate-600">Nothing has happened on this record yet.</p>
            ) : (
              <ol className="space-y-3">
                {timeline.map((e) => {
                  const detail = eventDetail(e.name, e.payload ?? {});
                  return (
                    <li key={e.id} className="border-l-2 border-slate-200 pl-3">
                      <div className="text-sm font-medium">{eventLabel(e.name)}{detail ? <span className="font-normal text-slate-600"> · {detail}</span> : null}</div>
                      {e.is_override && e.override_reason ? <div className="text-sm text-slate-700">Reason: {e.override_reason}</div> : null}
                      <div className="text-xs text-slate-500">{formatDateTimeIST(e.occurred_at)}</div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          {permissions.has('loyalty.view') ? <LoyaltyBox personId={person.id} canManage={permissions.has('loyalty.manage')} open={!person.merged_into_id && !person.deleted_at} /> : null}
          {permissions.has('followup.view') || permissions.has('discharge.work') || permissions.has('stay.plan') ? <HomeCareBox personId={person.id} canAdd={(permissions.has('discharge.work') || permissions.has('followup.work') || permissions.has('stay.plan') || permissions.has('admission.manage')) && !person.merged_into_id && !person.deleted_at} /> : null}
          {permissions.has('appointment.view') ? <HealthCheckBox personId={person.id} canBook={permissions.has('appointment.manage') && !person.merged_into_id && !person.deleted_at} /> : null}
          <EducationBox personId={person.id} centreId={person.centre_id} language={person.preferred_language ?? 'gu'} canSend={!person.merged_into_id && !person.deleted_at && ['person.edit', 'stay.service', 'opd.manage', 'case.work', 'followup.work', 'opd.outcome'].some((x) => permissions.has(x))} />
          {permissions.has('daycare.view') ? <DaycareBox personId={person.id} canManage={permissions.has('daycare.manage')} open={!person.merged_into_id && !person.deleted_at} /> : null}

          {journeys.length > 0 || canStart.length > 0 ? (
            <Card title="Journey">
              {journeys.length > 0 ? (
                <ul className="space-y-1">
                  {journeys.map((j) => (
                    <li key={j.id} className="text-sm">
                      <span className="font-medium">{j.journey?.name ?? 'Journey'}</span>
                      <span className="text-slate-600"> · {j.ended_at ? `ended at ${j.stage?.name ?? 'the last stage'}` : `now at ${j.stage?.name ?? 'a stage'}`}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {canStart.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {canStart.map((j) => <StartJourneyForm key={j.id} personId={person.id} journey={j} />)}
                </div>
              ) : null}
            </Card>
          ) : null}

          {appts.data ? (
            <Card title="Appointments">
              <AppointmentList rows={appts.data as AppointmentRow[]}
                bookHref={permissions.has('appointment.manage') && !person.merged_into_id && !person.deleted_at ? `/appointments/new?person=${person.id}` : null} />
            </Card>
          ) : null}

          {permissions.has('documents.view') ? (
            <DocumentsCard personId={person.id} centreId={person.centre_id} canManage={permissions.has('documents.manage')} open={!person.merged_into_id && !person.deleted_at} />
          ) : null}

          <Card title="Waiting to be done">
            {openTasks.length === 0 ? <p className="text-sm text-slate-600">No open tasks.</p> : (
              <ul className="space-y-2">
                {openTasks.map((t) => (
                  <li key={t.id} className="text-sm">
                    <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${t.colour === 'red' ? 'bg-red-600' : t.colour === 'amber' ? 'bg-amber-500' : 'bg-emerald-500'}`} aria-hidden />
                    {t.title} <span className="text-slate-600">· {t.owner_role_name}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Family on this record">
            {members.length === 0 ? <p className="text-sm text-slate-600">No family members linked.</p> : (
              <ul className="space-y-1">
                {members.map((m) => (
                  <li key={m.id} className="text-sm">
                    <Link href={`/people/${m.id}`} className="font-medium text-brand">{m.full_name}</Link>
                    <span className="text-slate-600"> {m.health1_id}{m.relationship ? ` · ${m.relationship}` : ''}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Consent for messages">
            <ul className="space-y-3">
              {CONSENT_LABELS.map(([purpose, label]) => {
                const now = consentNow(purpose);
                return (
                  <li key={purpose} className="text-sm">
                    <span className="block font-medium">{label}</span>
                    <span className="block text-slate-700">{now ? `${now.granted ? 'Yes' : 'No'} · recorded ${formatDateIST(now.captured_at)}` : 'Not asked yet'}</span>
                    {canEdit ? (
                      <span className="mt-1 flex gap-2">
                        {(['yes', 'no'] as const).map((answer) => (
                          <form key={answer} action={setConsent}>
                            <input type="hidden" name="person" value={person.id} /><input type="hidden" name="purpose" value={purpose} /><input type="hidden" name="granted" value={answer} />
                            <button type="submit" disabled={now ? now.granted === (answer === 'yes') : false} className="h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium disabled:border-brand disabled:bg-brand disabled:text-brand-fg">{answer === 'yes' ? 'Yes' : 'No'}</button>
                          </form>
                        ))}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {consents.some((c) => c.channel !== 'all') ? (
              <p className="mt-3 text-sm text-slate-600">By channel: {consents.filter((c) => c.channel !== 'all').map((c) => `${c.purpose.replace(/_/g, ' ')} by ${c.channel} ${c.granted ? 'yes' : 'no'}`).join('; ')}</p>
            ) : null}
          </Card>

          {merges.length > 0 ? (
            <Card title="Records merged into this one">
              <ul className="space-y-3">
                {merges.map((m) => (
                  <li key={m.id} className="text-sm">
                    <span className="block font-medium">{m.other ? `${m.other.full_name} · ${m.other.health1_id}` : 'Another record'}</span>
                    <span className="block text-slate-700">Merged {formatDateIST(m.merged_at)} · {m.reason}</span>
                    {permissions.has('person.merge') ? <UndoMergeForm logId={m.id} personId={person.id} /> : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {regs.length > 0 ? (
            <Card title="Events">
              <ul className="space-y-1">
                {regs.map((r) => (
                  <li key={r.id} className="text-sm">
                    <span className="font-medium">{r.programme?.name ?? 'Event'}</span>
                    <span className="text-slate-600"> · {r.status.replace(/_/g, ' ')} · {formatDateIST(r.registered_at)}</span>
                    {r.needs_review ? <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">Check details</span> : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {dupes.length > 0 ? (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <h2 className="text-base font-semibold text-amber-900">Possible duplicate records</h2>
              <p className="mt-1 text-sm text-amber-900">Merging moves everything from the other record into this one. It can be undone.</p>
              <ul className="mt-3 space-y-2">
                {dupes.map((d) => <MergeForm key={d.person_id} keepId={person.id} other={d} />)}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </StaffShell>
  );
}
