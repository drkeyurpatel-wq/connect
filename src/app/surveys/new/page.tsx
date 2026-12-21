import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { SurveyForm } from '../SurveyForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Take a patient's feedback at discharge (from the discharge steps) or on the day 30 call (from the follow-up). */
export default async function SurveyNewPage({ searchParams }: { searchParams: { admission?: string; followup?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const admission = searchParams.admission && uuid.test(searchParams.admission) ? searchParams.admission : '';
  const followup = searchParams.followup && uuid.test(searchParams.followup) ? searchParams.followup : '';
  if (!admission && !followup) redirect('/surveys'); // Feedback is taken from a discharge or a follow-up.
  const crm = createClient().schema('crm');
  let name = ''; let back = '/surveys';
  if (followup) {
    const { data } = await crm.from('followup_live').select('full_name, health1_id').eq('id', followup).maybeSingle();
    if (!data) notFound();
    name = `${(data as { full_name: string }).full_name} · ${(data as { health1_id: string }).health1_id}`; back = `/followups/${followup}`;
  } else {
    const { data } = await crm.from('admission_live').select('full_name, health1_id').eq('id', admission).maybeSingle();
    if (!data) notFound();
    name = `${(data as { full_name: string }).full_name} · ${(data as { health1_id: string }).health1_id}`;
  }
  const { data: tagRows } = await crm.from('survey_reason_tag').select('code, name').eq('active', true).is('deleted_at', null).order('display_order');
  const tags = ((tagRows ?? []) as { code: string; name: string }[]).map((t) => ({ value: t.code, label: t.name }));

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={back} className="text-sm font-medium text-brand">‹ Back</Link>
      <h1 className="mt-2 text-xl font-semibold">{followup ? 'Day 30 feedback' : 'Feedback at discharge'}</h1>
      <p className="break-words text-sm text-slate-700">{name}</p>
      {!permissions.has('survey.take') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot record feedback. Ask the patient coordinator.</p>
      ) : (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><SurveyForm admissionId={admission} followupId={followup} tags={tags} /></div>
      )}
    </StaffShell>
  );
}
