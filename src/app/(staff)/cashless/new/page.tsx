import Link from '@/components/shared/Link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { NewRequestForm } from '../Forms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Start an insurance request: from an admission case (pre-authorisation) or a stay (more approval, final approval). */
export default async function NewCashlessPage({ searchParams }: { searchParams: { case?: string; stay?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const caseId = searchParams.case && uuid.test(searchParams.case) ? searchParams.case : '';
  const stayId = searchParams.stay && uuid.test(searchParams.stay) ? searchParams.stay : '';
  if (!caseId && !stayId) redirect('/cashless');
  const crm = createClient().schema('crm');
  const [who, payers] = await Promise.all([
    stayId ? crm.from('inpatient_live').select('full_name, health1_id').eq('id', stayId).maybeSingle()
      : crm.from('admission_case_live').select('full_name, health1_id').eq('id', caseId).maybeSingle(),
    crm.from('payer').select('id, name, payer_type, kind').eq('active', true).is('deleted_at', null).neq('payer_type', 'cash').order('display_order').order('name'),
  ]);
  const person = who.data as { full_name: string; health1_id: string } | null;
  const list = (payers.data ?? []) as { id: string; name: string; kind: string }[];
  const kinds: [string, string][] = stayId ? [['enhancement', 'More approval during the stay'], ['final', 'Final approval at discharge'], ['preauth', 'Pre-authorisation']] : [['preauth', 'Pre-authorisation']];
  const back = stayId ? `/inpatients/${stayId}` : `/cases/${caseId}`;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={back} className="text-sm font-medium text-brand">‹ Back</Link>
      <h1 className="mt-2 page-title">Start an insurance request</h1>
      {person ? <p className="mt-1 text-base">{person.full_name} <span className="text-slate-600">{person.health1_id}</span></p> : null}
      {!permissions.has('cashless.manage') ? <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot record insurance approvals. Ask the cashless desk.</p>
        : !person ? <p className="mt-4 card p-4 text-sm text-slate-700">This patient could not be found. Open the request again from the admission case or the stay.</p>
        : list.length === 0 ? <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No insurer or scheme is set up yet. An admin adds them in Settings, under Payers.</p>
        : <div className="mt-4 max-w-xl card p-4"><NewRequestForm caseId={caseId} stayId={stayId} payers={list} kinds={kinds} /></div>}
    </StaffShell>
  );
}
