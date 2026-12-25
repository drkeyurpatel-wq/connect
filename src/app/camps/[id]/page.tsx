import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { flagText } from '@/lib/camp';
import { StaffShell } from '@/components/staff/StaffShell';
import { ScreenForm } from '../ScreenForm';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; bp_systolic: number | null; bp_diastolic: number | null; sugar_mg_dl: number | null;
  bmi: number | null; spo2: number | null; complaint: string | null; refer_speciality_name: string | null; flags: string[]; needs_doctor: boolean; screened_at: string;
  came_to_opd: boolean; admitted: boolean; lead_id: string | null };
type Summary = { screened: number; needs_doctor: number; high_bp: number; high_sugar: number; obesity: number; low_oxygen: number; referred: number; came_to_opd: number; admitted: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One camp: screen people, and see what the camp found and how many came to the hospital afterwards. */
export default async function CampPage({ params, searchParams }: { params: { id: string }; searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('camp.screen') || permissions.has('marketing.view');
  if (!uuid.test(params.id) || !can) notFound();
  const crm = createClient().schema('crm');
  const { data: c } = await crm.from('campaign').select('id, name, kind, centre_id, centre:centre_id(name)').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const camp = c as unknown as { id: string; name: string; kind: string; centre_id: string; centre: { name: string } | null } | null;
  if (!camp || camp.kind !== 'camp') notFound();
  const [sum, rows, specs] = await Promise.all([
    crm.rpc('camp_summary', { p_campaign: camp.id }),
    crm.from('camp_screening_live').select('id, person_id, full_name, health1_id, bp_systolic, bp_diastolic, sugar_mg_dl, bmi, spo2, complaint, refer_speciality_name, flags, needs_doctor, screened_at, came_to_opd, admitted, lead_id')
      .eq('campaign_id', camp.id).order('screened_at', { ascending: false }).limit(500),
    crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name'),
  ]);
  const s = (sum.data ?? {}) as Summary;
  let list = (rows.data ?? []) as Row[];
  if (searchParams.show === 'flagged') list = list.filter((r) => r.needs_doctor);
  if (searchParams.show === 'opd') list = list.filter((r) => r.came_to_opd);
  if (list.length) await crm.rpc('log_read', { p_table: 'camp_screening', p_row_id: null, p_person_id: null, p_centre_id: camp.centre_id });
  const tile = 'card block p-3 hover:border-brand';
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/camps" className="text-sm font-medium text-brand">‹ Health camps</Link>
      <h1 className="mt-2 page-title">{camp.name}</h1>
      <p className="text-sm text-slate-600">{camp.centre?.name}{permissions.has('marketing.view') ? <> · <Link href={`/marketing/${camp.id}`} className="font-medium text-brand">campaign, QR code and spend</Link></> : null}</p>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Link href={`/camps/${camp.id}`} className={tile}><span className="block text-2xl font-semibold">{s.screened ?? 0}</span><span className="text-xs text-slate-600">screened</span></Link>
        <Link href={`/camps/${camp.id}?show=flagged`} className={tile}><span className="block text-2xl font-semibold text-amber-700">{s.needs_doctor ?? 0}</span><span className="text-xs text-slate-600">to see a doctor</span></Link>
        <Link href={`/camps/${camp.id}?show=opd`} className={tile}><span className="block text-2xl font-semibold">{s.came_to_opd ?? 0}</span><span className="text-xs text-slate-600">came to OPD</span></Link>
        <div className="card p-3"><span className="block text-2xl font-semibold">{s.admitted ?? 0}</span><span className="text-xs text-slate-600">admitted</span></div>
        <div className="card p-3"><span className="block text-2xl font-semibold">{s.high_bp ?? 0}</span><span className="text-xs text-slate-600">high BP</span></div>
        <div className="card p-3"><span className="block text-2xl font-semibold">{s.high_sugar ?? 0}</span><span className="text-xs text-slate-600">high sugar</span></div>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {permissions.has('camp.screen') ? (
          <section className="card p-4">
            <h2 className="mb-3 text-base font-semibold">Screen a person</h2>
            <ScreenForm campaignId={camp.id} specialities={(specs.data ?? []) as { id: string; name: string }[]} />
          </section>
        ) : null}
        <section className="card p-4">
          <h2 className="mb-2 text-base font-semibold">{searchParams.show === 'flagged' ? 'To see a doctor' : searchParams.show === 'opd' ? 'Came to OPD after the camp' : 'Screened'} ({list.length})</h2>
          {list.length === 0 ? <p className="text-sm text-slate-600">Nobody yet.</p> : (
            <ul className="divide-y divide-slate-100">
              {list.map((r) => (
                <li key={r.id} className="py-2 text-sm">
                  <Link href={`/people/${r.person_id}`} className="font-medium text-brand">{r.full_name}</Link>
                  <span className="text-slate-600"> · {r.health1_id} · {formatDateTimeIST(r.screened_at)}</span>
                  <span className="block text-slate-700">
                    {[r.bp_systolic ? `BP ${r.bp_systolic}/${r.bp_diastolic}` : null, r.sugar_mg_dl ? `sugar ${r.sugar_mg_dl}` : null, r.bmi ? `BMI ${r.bmi}` : null, r.spo2 ? `oxygen ${r.spo2}%` : null].filter(Boolean).join(' · ')}
                  </span>
                  {r.flags.length || r.refer_speciality_name ? (
                    <span className="block text-amber-800">{[...r.flags.map(flagText), r.refer_speciality_name ? `see ${r.refer_speciality_name}` : null].filter(Boolean).join(' · ')}</span>
                  ) : null}
                  <span className="block text-slate-600">{r.admitted ? 'Admitted since' : r.came_to_opd ? 'Came to OPD since' : r.lead_id ? 'Enquiry with the call centre' : ''}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </StaffShell>
  );
}
