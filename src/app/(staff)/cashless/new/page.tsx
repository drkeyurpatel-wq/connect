import { notFound, redirect } from 'next/navigation';
import { Back } from '@/components/line/HeadSlip';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { NewRequestForm } from '../Forms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Starts an insurance request: from a surgery patient (pre-authorisation) or a patient in bed (more approval, final approval). */
export default async function NewCashlessPage({ searchParams }: { searchParams: { case?: string; stay?: string } }) {
  const { permissions } = await requireStaff();
  const caseId = searchParams.case && uuid.test(searchParams.case) ? searchParams.case : ''; const stayId = searchParams.stay && uuid.test(searchParams.stay) ? searchParams.stay : '';
  if (!caseId && !stayId) redirect('/cashless');
  if (!permissions.has('cashless.manage')) notFound();
  const crm = createClient().schema('crm');
  const [who, payers] = await Promise.all([
    stayId ? crm.from('inpatient_live').select('full_name, health1_id').eq('id', stayId).maybeSingle() : crm.from('admission_case_live').select('full_name, health1_id, payer_id, estimate_amount_paise, discount_approved_paise').eq('id', caseId).maybeSingle(),
    crm.from('payer').select('id, name, kind').eq('active', true).is('deleted_at', null).neq('payer_type', 'cash').order('display_order').order('name'),
  ]);
  const p = who.data as { full_name: string; health1_id: string; payer_id?: string | null; estimate_amount_paise?: number | null; discount_approved_paise?: number | null } | null; const list = (payers.data ?? []) as { id: string; name: string; kind: string }[];
  if (!p) notFound();
  // The amount that was told to the family is the amount to ask for, unless the desk writes another.
  const told = p.estimate_amount_paise ? (Number(p.estimate_amount_paise) - Number(p.discount_approved_paise ?? 0)) / 100 : null;
  const kinds = stayId ? [{ value: 'enhancement', label: 'More approval during the stay' }, { value: 'final', label: 'Final approval for going home' }, { value: 'preauth', label: 'Pre-authorisation' }] : [{ value: 'preauth', label: 'Pre-authorisation' }];
  return (
    <div>
      <Back href={stayId ? `/inpatients/${stayId}?tab=insurance` : `/cases/${caseId}?tab=insurance`}>Back to the patient</Back>
      <h1 className="page-title">{stayId ? 'Ask the insurer' : 'Ask for pre-authorisation'}</h1>
      <p className="mt-1 text-lg"><span className="font-semibold" data-keep-words>{p.full_name}</span> <span className="text-slate-600" data-keep-words>{p.health1_id}</span></p>
      {list.length === 0 ? <p className="mt-5 max-w-2xl rounded-lg bg-amber-50 p-4 text-base text-amber-950">No insurer or scheme is set up yet. An admin adds them in Settings, under Payers.</p> : <NewRequestForm caseId={caseId} stayId={stayId} payers={list} kinds={kinds} payer={list.some((x) => x.id === p.payer_id) ? p.payer_id ?? '' : ''} amount={told ? String(told) : ''} />}
    </div>
  );
}
