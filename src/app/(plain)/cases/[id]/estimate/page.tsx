import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatRupees } from '@/lib/format';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Other scheme' };

/** The latest estimate on one clean page, to print or to show the family. */
export default async function EstimatePrintPage({ params }: { params: { id: string } }) {
  await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data: c } = await crm.from('admission_case_live').select('id, centre_id, person_id, full_name, health1_id, centre_name, consultant_name, procedure_name, expected_stay_days, discount_approved_paise').eq('id', params.id).maybeSingle();
  if (!c) notFound();
  const k = c as { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; centre_name: string; consultant_name: string; procedure_name: string | null; expected_stay_days: number | null; discount_approved_paise: number };
  const { data: v } = await crm.from('estimate_version').select('version_no, room_type, payer_type, lines, total_paise, shared_at, estimate:estimate_id!inner(admission_case_id)')
    .eq('estimate.admission_case_id', k.id).order('version_no', { ascending: false }).limit(1).maybeSingle();
  if (!v) notFound();
  const e = v as unknown as { version_no: number; room_type: string | null; payer_type: string | null; lines: { label: string; amount_paise: string | number }[]; total_paise: number; shared_at: string };
  await crm.rpc('log_read', { p_table: 'estimate_version', p_row_id: null, p_person_id: k.person_id, p_centre_id: k.centre_id });

  return (
    <main className="mx-auto max-w-2xl bg-white p-6 text-slate-900">
      <h1 className="text-2xl font-semibold">{k.centre_name}</h1>
      <p className="text-base">Estimate of expenses · {formatDateIST(e.shared_at)} · estimate {e.version_no}</p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <div><dt className="text-slate-500">Patient</dt><dd className="font-medium">{k.full_name} ({k.health1_id})</dd></div>
        <div><dt className="text-slate-500">Doctor</dt><dd className="font-medium">{k.consultant_name}</dd></div>
        <div><dt className="text-slate-500">Advised</dt><dd className="font-medium">{k.procedure_name ?? '—'}</dd></div>
        <div><dt className="text-slate-500">Expected stay</dt><dd className="font-medium">{k.expected_stay_days !== null ? `${k.expected_stay_days} ${k.expected_stay_days === 1 ? 'day' : 'days'}` : '—'}</dd></div>
        <div><dt className="text-slate-500">Room type</dt><dd className="font-medium">{e.room_type ?? '—'}</dd></div>
        <div><dt className="text-slate-500">Who pays</dt><dd className="font-medium">{e.payer_type ? PAYER[e.payer_type] : '—'}</dd></div>
      </dl>
      <table className="mt-5 w-full border-collapse text-base">
        <tbody>
          {e.lines.map((l, i) => (
            <tr key={i} className="border-b border-slate-200"><td className="py-2">{l.label}</td><td className="py-2 text-right">{formatRupees(Number(l.amount_paise))}</td></tr>
          ))}
          <tr className="border-b border-slate-300 font-semibold"><td className="py-2">Total estimate</td><td className="py-2 text-right">{formatRupees(e.total_paise)}</td></tr>
          {k.discount_approved_paise > 0 ? (
            <>
              <tr className="border-b border-slate-200"><td className="py-2">Discount approved</td><td className="py-2 text-right">− {formatRupees(k.discount_approved_paise)}</td></tr>
              <tr className="font-semibold"><td className="py-2">Estimated amount to pay</td><td className="py-2 text-right">{formatRupees(e.total_paise - k.discount_approved_paise)}</td></tr>
            </>
          ) : null}
        </tbody>
      </table>
      <p className="mt-5 text-sm text-slate-700">This is an estimate, not a bill. The final bill depends on the actual stay, medicines, tests and any change in treatment. If the estimate changes by more than 10%, our counsellor will explain it to you first.</p>
    </main>
  );
}
