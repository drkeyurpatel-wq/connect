import { notFound, redirect } from 'next/navigation';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { DayWords, RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { Panel, PanelHead, TWO } from '@/components/hq/ui';
import { patientAside } from '@/lib/aside';
import { place, plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { SurveyForm } from '../SurveyForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The day in India of a moment. */
const dayOf = (iso: string) => new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10);
type Stay = { id: string; person_id: string; centre_id: string; centre_name: string | null; full_name: string; health1_id: string; consultant_name: string | null; speciality_name: string | null; admitted_at: string | null; ward_name: string | null; bed_code: string | null; day_of_stay: number | null };
type Call = { id: string; person_id: string; centre_id: string; full_name: string; health1_id: string; consultant_name: string | null; title: string | null; discharged_at: string | null };

/** A patient's feedback: when going home, or on the call 30 days later. */
export default async function SurveyNewPage({ searchParams }: { searchParams: { admission?: string; followup?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('survey.take')) notFound();
  const admission = searchParams.admission && uuid.test(searchParams.admission) ? searchParams.admission : ''; const followup = searchParams.followup && uuid.test(searchParams.followup) ? searchParams.followup : ''; if (!admission && !followup) redirect('/surveys');
  const crm = createClient().schema('crm');
  const [{ data }, { data: tagRows }] = await Promise.all([
    followup ? crm.from('followup_live').select('id, person_id, centre_id, full_name, health1_id, consultant_name, title, discharged_at').eq('id', followup).maybeSingle() : crm.from('admission_live').select('id, person_id, centre_id, centre_name, full_name, health1_id, consultant_name, speciality_name, admitted_at, ward_name, bed_code, day_of_stay').eq('id', admission).maybeSingle(),
    crm.from('survey_reason_tag').select('code, name').eq('active', true).is('deleted_at', null).order('display_order')]);
  const p = data as (Partial<Stay> & Partial<Call> & { person_id: string; centre_id: string; full_name: string; health1_id: string; consultant_name: string | null }) | null; if (!p) notFound(); const aside = await patientAside(p.person_id, p.centre_id); const who = aside?.person;
  return (
    <>
      <RoomBack label={followup ? 'Follow-ups' : 'Going home'} href={followup ? '/followups' : `/inpatients/${admission}?tab=home`} />
      <RoomHead who={{ id: p.person_id, name: plain(p.full_name), h1: p.health1_id, age: who?.age ?? null, sex: who?.sex ?? null, mobile: who?.phones[0] ?? null, language: who?.lang ?? null, practice: false }} what="What does the patient think of us?" under={[p.consultant_name ? plain(p.consultant_name) : null, p.speciality_name ?? null, p.centre_name ? place(p.centre_name) : null]} here={who?.here} chart={permissions.has('person.view')}
        stats={followup ? <><Stat label="Went home" value={p.discharged_at ? <DayWords day={dayOf(p.discharged_at)} /> : '–'} /><Stat label="Call" value={p.title ?? 'After 30 days'} /></> : <><Stat label="Bed" value={<span data-keep-words>{p.bed_code ?? '–'}</span>} sub={p.ward_name ?? undefined} /><Stat label="Day" value={<span data-keep-words>{p.day_of_stay ?? 1}</span>} /></>} />
      <div className={TWO}>
        <Panel><PanelHead title="The patient’s answer" /><div className="p-3"><SurveyForm admissionId={admission} followupId={followup} tags={((tagRows ?? []) as { code: string; name: string }[]).map((t) => ({ value: t.code, label: t.name }))} /></div></Panel>
        <aside className="space-y-3">
          <Panel><PanelHead title="How to ask" /><ul className="list-disc space-y-1.5 p-3 pl-7 text-grid text-slate-700"><li>Read the question as it is written, and wait for the number.</li><li>Do not explain or defend anything. Write down what the patient says.</li><li>6 or less goes to the unit head the same day, who calls the patient.</li></ul></Panel>
          {aside && aside.open.length > 0 ? <Panel><PanelHead title="Still open for this patient" /><div className="px-2 pb-2"><AlsoOpen rows={aside.open} person={p.person_id} /></div></Panel> : null}
        </aside>
      </div>
    </>
  );
}
