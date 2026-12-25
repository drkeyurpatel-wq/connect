import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatRupees } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { InsurancePanel } from '@/components/staff/InsurancePanel';
import { PreopCallForm } from '@/app/appointments/CallForms';
import { AdviceForm, ContactForm, DateForm, DiscountDecideForm, DiscountRequestForm, EstimateForm, LostForm, TakeForm } from '../CaseForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Other scheme' };
const URGENCY: Record<string, string> = { emergency: 'Emergency', urgent: 'Urgent', planned: 'Planned' };
const DECISION: Record<string, string> = { date_given: 'Gave a date', thinking: 'Thinking about it', comparing: 'Comparing with another hospital', declined: 'Said no' };
const CONTACT: Record<string, string> = { counselling: 'Counselling', follow_up: 'Follow-up call', consultant_callback: 'Doctor called' };

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="card p-4"><h2 className="mb-3 text-base font-semibold">{title}</h2>{children}</section>;
}

/** One advised admission: the advice, the estimates, every contact, the decision and the date. */
export default async function CasePage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('admission_case_live').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const c = data as Record<string, string | number | boolean | null> & {
    id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; lead_id: string | null; opd_visit_id: string | null;
    stage_name: string; closed_at: string | null; estimate_amount_paise: number | null; discount_approved_paise: number; counsellor_staff_id: string | null;
    planned_admission_on: string | null; days_open: number; colour: string; next_task: string | null; is_training: boolean;
  };
  const open = !c.closed_at;
  const canWork = permissions.has('case.work') && open;
  const canApprove = permissions.has('discount.approve') && open;

  const [versions, contacts, discounts, reasons, procedures, checklist] = await Promise.all([
    crm.from('estimate_version').select('id, version_no, kind, room_type, payer_type, lines, total_paise, change_percent, note, shared_at, sharer:shared_by(full_name), estimate:estimate_id!inner(admission_case_id)')
      .eq('estimate.admission_case_id', c.id).order('version_no', { ascending: false }).limit(30),
    crm.from('case_contact').select('id, kind, note, decision, contacted_at, staff:staff_id(full_name)').eq('admission_case_id', c.id).is('deleted_at', null).order('contacted_at', { ascending: false }).limit(60),
    crm.from('discount_request').select('id, amount_paise, reason, status, approved_paise, decision_note, created_at, asker:requested_by(full_name)').eq('admission_case_id', c.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(10),
    canWork ? crm.from('lost_reason').select('code, name').eq('applies_to', 'admission_case').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    canWork ? crm.from('procedure').select('id, name').eq('active', true).is('deleted_at', null).order('name').limit(500) : Promise.resolve({ data: [] }),
    crm.from('checklist_summary').select('items_total, items_ok, items_blocked, items_late, readiness_percent').eq('admission_case_id', c.id).maybeSingle(),
    crm.rpc('log_read', { p_table: 'admission_case', p_row_id: c.id, p_person_id: c.person_id, p_centre_id: c.centre_id }),
  ]);
  type Version = { id: string; version_no: number; kind: string; room_type: string | null; payer_type: string | null; lines: { label: string; amount_paise: string | number }[]; total_paise: number; change_percent: number | null; note: string | null; shared_at: string; sharer: { full_name: string } | null };
  const versionRows = (versions.data ?? []) as unknown as Version[];
  const latest = versionRows[0];
  const contactRows = (contacts.data ?? []) as unknown as { id: string; kind: string; note: string | null; decision: string | null; contacted_at: string; staff: { full_name: string } | null }[];
  const discountRows = (discounts.data ?? []) as unknown as { id: string; amount_paise: number; reason: string; status: string; approved_paise: number | null; decision_note: string | null; created_at: string; asker: { full_name: string } | null }[];
  const pending = discountRows.find((d) => d.status === 'pending');
  const ready = checklist.data as { items_total: number; items_ok: number; items_blocked: number; items_late: number; readiness_percent: number } | null;
  const net = c.estimate_amount_paise !== null ? c.estimate_amount_paise - c.discount_approved_paise : null;
  const facts = [
    ['Advised', c.procedure_name], ['How urgent', URGENCY[String(c.urgency)]], ['Expected stay', c.expected_stay_days !== null ? `${c.expected_stay_days} days` : null],
    ['Room type', c.room_type], ['Who pays', c.payer_type ? PAYER[String(c.payer_type)] : null], ['Special items', c.special_items],
    ['Doctor', `${c.consultant_name}${c.speciality_name ? `, ${c.speciality_name}` : ''}`], ['Counsellor', c.counsellor_name ?? 'Nobody yet'],
    ['Where they stand', c.decision ? DECISION[String(c.decision)] : null],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '') as [string, string][];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/cases" className="text-sm font-medium text-brand">‹ Advised admissions</Link>
      <section className="mt-2 card p-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="break-words page-title">{c.full_name}</h1>
          <span className="text-base text-slate-600">{c.health1_id}</span>
          <span className="rounded-lg bg-slate-100 px-2 py-1 text-sm font-semibold">{c.stage_name}</span>
          {c.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
        </div>
        <p className="mt-1 text-lg font-medium">
          {c.estimate_amount_paise !== null ? formatRupees(c.estimate_amount_paise) : 'No estimate yet'}
          {c.discount_approved_paise > 0 && net !== null ? <span className="text-base font-normal text-slate-700"> · discount {formatRupees(c.discount_approved_paise)} approved · to pay {formatRupees(net)}</span> : null}
        </p>
        <p className="mt-1 text-sm text-slate-700">
          {open ? (c.days_open === 0 ? 'Advised today' : `${c.days_open} ${c.days_open === 1 ? 'day' : 'days'} since advice`) : c.lost_reason_name ? `Closed: ${String(c.lost_reason_name)}${c.lost_to ? `, went to ${String(c.lost_to)}` : ''}` : 'Admitted'}
          {c.planned_admission_on ? ` · admission on ${formatDateIST(`${c.planned_admission_on}T12:00:00+05:30`)}` : ''}
        </p>
        {open && c.next_task ? <p className={`mt-1 text-sm ${c.colour === 'red' ? 'font-semibold text-red-800' : c.colour === 'amber' ? 'font-semibold text-amber-800' : 'text-slate-700'}`}>{c.colour === 'red' ? 'Late: ' : 'Next: '}{c.next_task}</p> : null}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/people/${c.person_id}`} className="font-medium text-brand">Open patient screen</Link>
          {c.opd_visit_id ? <Link href={`/opd/${c.opd_visit_id}`} className="font-medium text-brand">Open OPD visit</Link> : null}
          {latest ? <Link href={`/cases/${c.id}/estimate`} className="font-medium text-brand">Estimate to print or show</Link> : null}
        </p>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {canApprove && pending ? (
            <Card title="Discount waiting for your decision">
              <p className="mb-3 text-sm text-slate-700">{pending.asker?.full_name ?? 'A counsellor'} asked for {formatRupees(pending.amount_paise)} off {latest ? formatRupees(latest.total_paise) : 'the estimate'}. Reason: {pending.reason}</p>
              <DiscountDecideForm caseId={c.id} requestId={pending.id} asked={formatRupees(pending.amount_paise)} />
            </Card>
          ) : null}
          <Card title="The advice">
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
              {facts.map(([k, v]) => <div key={k}><dt className="text-xs font-medium text-slate-500">{k}</dt><dd className="break-words text-sm">{v}</dd></div>)}
            </dl>
            {canWork ? (
              <details className="mt-3" open={!c.procedure_name}>
                <summary className="cursor-pointer text-sm font-medium text-brand">{c.procedure_name ? 'Change the advice' : 'Fill in the advice'}</summary>
                <div className="mt-3">
                  <AdviceForm caseId={c.id} procedures={((procedures.data ?? []) as { id: string; name: string }[]).map((p) => ({ value: p.id, label: p.name }))}
                    v={{ procedure_id: String(c.procedure_id ?? ''), procedure_text: String(c.procedure_text ?? ''), urgency: String(c.urgency), expected_stay_days: c.expected_stay_days === null ? '' : String(c.expected_stay_days), room_type: String(c.room_type ?? ''), special_items: String(c.special_items ?? ''), payer_type: String(c.payer_type ?? '') }} />
                </div>
              </details>
            ) : null}
          </Card>
          <Card title="Estimate">
            {versionRows.length === 0 ? <p className="mb-3 text-sm text-slate-600">No estimate has been shared yet.</p> : (
              <ul className="mb-3 space-y-2">
                {versionRows.map((v) => (
                  <li key={v.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">Estimate {v.version_no}: {formatRupees(v.total_paise)}</span>
                      {v.change_percent !== null ? <span className={Number(v.change_percent) > 10 ? 'font-semibold text-red-800' : 'text-slate-600'}>{Number(v.change_percent) > 0 ? '+' : ''}{Number(v.change_percent)}%</span> : null}
                      <span className="text-slate-600">· {formatDateTimeIST(v.shared_at)}{v.sharer ? ` · ${v.sharer.full_name}` : ''}</span>
                    </div>
                    <div className="mt-1 text-slate-700">{v.lines.map((l) => `${l.label} ${formatRupees(Number(l.amount_paise))}`).join(' · ')}</div>
                    {v.note ? <div className="mt-1 text-slate-700">Note: {v.note}</div> : null}
                  </li>
                ))}
              </ul>
            )}
            {canWork ? (
              <EstimateForm caseId={c.id} hasEarlier={versionRows.length > 0} roomType={String(c.room_type ?? '')} payerType={String(c.payer_type ?? '')}
                start={latest ? latest.lines.map((l) => ({ label: l.label, amount: String(Number(l.amount_paise) / 100) })) : []} />
            ) : null}
          </Card>
          <Card title="Talks with the patient and family">
            {canWork ? <div className="mb-4"><ContactForm caseId={c.id} /></div> : null}
            {contactRows.length === 0 ? <p className="text-sm text-slate-600">Nothing logged yet.</p> : (
              <ol className="space-y-3">
                {contactRows.map((k) => (
                  <li key={k.id} className="border-l-2 border-slate-200 pl-3">
                    <div className="text-sm font-medium">{CONTACT[k.kind]}{k.decision ? <span className="font-normal text-slate-600"> · {DECISION[k.decision]}</span> : null}</div>
                    {k.note ? <div className="text-sm text-slate-700">{k.note}</div> : null}
                    <div className="text-xs text-slate-500">{formatDateTimeIST(k.contacted_at)}{k.staff ? ` · ${k.staff.full_name}` : ''}</div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {ready ? (
            <Card title="Before admission">
              <p className="text-base font-semibold">{ready.items_ok} of {ready.items_total} ready ({ready.readiness_percent}%)</p>
              {ready.items_late + ready.items_blocked > 0 ? <p className="mt-1 text-sm font-semibold text-red-800">{ready.items_late} late · {ready.items_blocked} stuck</p> : null}
              <Link href={`/cases/${c.id}/checklist`} className="mt-3 flex h-12 items-center justify-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Open checklist</Link>
            </Card>
          ) : null}
          {(canWork || permissions.has('admission.manage')) && open && c.planned_admission_on ? <Card title="Call the day before admission"><PreopCallForm caseId={c.id} /></Card> : null}
          {canWork ? <Card title="Admission date"><DateForm caseId={c.id} current={c.planned_admission_on ?? ''} min={todayIST()} /></Card> : null}
          {canWork && c.counsellor_staff_id !== profile.staff_id ? <Card title="Counsellor"><TakeForm caseId={c.id} me={profile.staff_id} /></Card> : null}
          {permissions.has('cashless.view') ? <InsurancePanel caseId={c.id} payerType={c.payer_type ? String(c.payer_type) : null} canManage={permissions.has('cashless.manage')} /> : null}
          <Card title="Discount">
            {discountRows.length === 0 ? <p className="mb-3 text-sm text-slate-600">No discount has been asked for.</p> : (
              <ul className="mb-3 space-y-2 text-sm">
                {discountRows.map((d) => (
                  <li key={d.id}>
                    <span className="font-medium">{formatRupees(d.amount_paise)} asked</span> · {d.status === 'pending' ? 'waiting for the unit head' : d.status === 'approved' ? `${formatRupees(d.approved_paise ?? 0)} approved` : 'refused'}
                    <div className="text-slate-600">{d.reason}{d.decision_note ? ` · ${d.decision_note}` : ''}</div>
                  </li>
                ))}
              </ul>
            )}
            {canWork && latest && !pending ? <DiscountRequestForm caseId={c.id} /> : null}
          </Card>
          {canWork ? <Card title="Patient is not coming"><LostForm caseId={c.id} reasons={((reasons.data ?? []) as { code: string; name: string }[]).map((r) => ({ value: r.code, label: r.name }))} /></Card> : null}
        </div>
      </div>
    </StaffShell>
  );
}
