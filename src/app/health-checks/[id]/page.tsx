import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatRupees } from '@/lib/format';
import { HC_STATUS } from '@/lib/healthcheck';
import { StaffShell } from '@/components/staff/StaffShell';
import { CancelHcForm, HcStepButtons } from '../HcForms';

type H = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; plan_id: string; plan_name: string; price_paise: number; corporate_name: string | null;
  booked_for: string; arrive_at: string; status: string; confirmed_at: string | null; arrived_at: string | null; tests_done_at: string | null; reviewed_at: string | null; done_at: string | null; note: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One health check: the plan and its tests, the steps, confirm and cancel. */
export default async function HealthCheckPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('appointment.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('health_check_live').select('*').eq('id', params.id).maybeSingle();
  const h = data as H | null;
  if (!h) notFound();
  const [{ data: pl }] = await Promise.all([
    crm.from('health_plan').select('tests, includes, fasting, minutes').eq('id', h.plan_id).maybeSingle(),
    crm.rpc('log_read', { p_table: 'health_check', p_row_id: h.id, p_person_id: h.person_id, p_centre_id: h.centre_id }),
  ]);
  const plan = pl as { tests: string; includes: string | null; fasting: boolean; minutes: number } | null;
  const st = HC_STATUS[h.status] ?? { label: h.status, tone: '' };
  const manage = permissions.has('appointment.manage');
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/health-checks?day=${h.booked_for}`} className="text-sm font-medium text-brand">‹ Health checks, {formatDateIST(`${h.booked_for}T12:00:00+05:30`)}</Link>
      <section className="mt-2 card p-4">
        <h1 className="page-title"><Link href={`/people/${h.person_id}`} className="text-brand">{h.full_name}</Link></h1>
        <p className="text-sm text-slate-600">{h.health1_id}</p>
        <p className="mt-2 text-base">{h.plan_name} · {formatRupees(h.price_paise)}{h.corporate_name ? ` · paid by ${h.corporate_name}` : ''}</p>
        <p className="text-sm text-slate-700">{formatDateIST(`${h.booked_for}T12:00:00+05:30`)}, come at {h.arrive_at.slice(0, 5)}{plan ? ` · about ${Math.round(plan.minutes / 60 * 10) / 10} hours${plan.fasting ? ' · come fasting (nothing to eat for 10 hours)' : ''}` : ''}</p>
        <p className="mt-2"><span className={`rounded-full px-2 py-0.5 text-sm font-medium ${st.tone}`}>{st.label}</span>{h.status === 'booked' ? <span className="ml-2 text-sm text-slate-600">{h.confirmed_at ? `Confirmed ${formatDateTimeIST(h.confirmed_at)}` : 'Not confirmed yet'}</span> : null}</p>
        <p className="mt-1 text-xs text-slate-600">{[h.arrived_at ? `arrived ${formatDateTimeIST(h.arrived_at)}` : null, h.tests_done_at ? `tests done ${formatDateTimeIST(h.tests_done_at)}` : null, h.reviewed_at ? `reviewed ${formatDateTimeIST(h.reviewed_at)}` : null, h.done_at ? `done ${formatDateTimeIST(h.done_at)}` : null].filter(Boolean).join(' · ')}</p>
        {h.note ? <p className="mt-1 text-sm">Note: {h.note}</p> : null}
        {manage || permissions.has('lead.work') ? <div className="mt-3"><HcStepButtons id={h.id} status={h.status} canConfirm={manage || permissions.has('lead.work')} /></div> : null}
      </section>
      {plan ? (
        <section className="mt-4 card p-4">
          <h2 className="text-base font-semibold">What is included</h2>
          <ul className="mt-2 list-disc pl-5 text-sm">{plan.tests.split('\n').filter(Boolean).map((t) => <li key={t}>{t}</li>)}</ul>
          {plan.includes ? <p className="mt-2 text-sm text-slate-700">Also: {plan.includes}</p> : null}
        </section>
      ) : null}
      {manage && (h.status === 'booked' || h.status === 'arrived') ? <section className="mt-4 card p-4"><h2 className="mb-2 text-base font-semibold">Cancel</h2><CancelHcForm id={h.id} /></section> : null}
    </StaffShell>
  );
}
