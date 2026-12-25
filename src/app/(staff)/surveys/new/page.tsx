import { notFound, redirect } from 'next/navigation';
import { Back } from '@/components/line/HeadSlip';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { SurveyForm } from '../SurveyForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A patient's feedback: when going home, or on the call 30 days later. */
export default async function SurveyNewPage({ searchParams }: { searchParams: { admission?: string; followup?: string } }) {
  const { permissions } = await requireStaff();
  const admission = searchParams.admission && uuid.test(searchParams.admission) ? searchParams.admission : ''; const followup = searchParams.followup && uuid.test(searchParams.followup) ? searchParams.followup : '';
  if (!admission && !followup) redirect('/surveys');
  if (!permissions.has('survey.take')) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: tagRows }] = await Promise.all([
    followup ? crm.from('followup_live').select('full_name, health1_id').eq('id', followup).maybeSingle() : crm.from('admission_live').select('full_name, health1_id').eq('id', admission).maybeSingle(),
    crm.from('survey_reason_tag').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
  ]);
  const p = data as { full_name: string; health1_id: string } | null;
  if (!p) notFound();
  return (
    <div className="max-w-3xl">
      <Back href={followup ? '/followups' : '/discharge'}>{followup ? 'Follow-ups' : 'Going home'}</Back>
      <h1 className="page-title">What does the patient think of us?</h1>
      <p className="mt-1 text-lg"><span className="font-semibold" data-keep-words>{p.full_name}</span> <span className="text-slate-600" data-keep-words>{p.health1_id}</span></p>
      <SurveyForm admissionId={admission} followupId={followup} tags={((tagRows ?? []) as { code: string; name: string }[]).map((t) => ({ value: t.code, label: t.name }))} />
    </div>
  );
}
