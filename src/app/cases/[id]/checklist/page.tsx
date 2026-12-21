import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { ChecklistSync, ItemActions } from '../../ChecklistForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GROUPS: [string, string][] = [
  ['identity', 'Identity and documents'], ['money', 'Money'], ['clinical', 'Clinical readiness'], ['consent', 'Consent and counselling'],
  ['theatre', 'Theatre readiness'], ['room', 'Room'], ['instructions', 'Instructions to the patient'],
];
type Item = { id: string; group_code: string; name: string; owner_role_id: string; owner_role_name: string; due_at: string; status: string; note: string | null; done_at: string | null; done_by_name: string | null; is_late: boolean };

/** Everything that must be ready before the patient arrives, grouped, with who owns each item and when it is due. */
export default async function ChecklistPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data: c } = await crm.from('admission_case_live').select('id, centre_id, person_id, full_name, health1_id, procedure_name, consultant_name, planned_admission_on, lost_reason_name').eq('id', params.id).maybeSingle();
  if (!c) notFound();
  const k = c as { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; procedure_name: string | null; consultant_name: string; planned_admission_on: string | null; lost_reason_name: string | null };
  const [summary, items] = await Promise.all([
    crm.from('checklist_summary').select('items_total, items_ok, items_blocked, items_late, readiness_percent, cleared_at').eq('admission_case_id', k.id).maybeSingle(),
    crm.from('checklist_item_live').select('id, group_code, name, owner_role_id, owner_role_name, due_at, status, note, done_at, done_by_name, is_late').eq('admission_case_id', k.id).order('display_order').limit(200),
    crm.rpc('log_read', { p_table: 'checklist_instance', p_row_id: null, p_person_id: k.person_id, p_centre_id: k.centre_id }),
  ]);
  const s = summary.data as { items_total: number; items_ok: number; items_blocked: number; items_late: number; readiness_percent: number } | null;
  const rows = (items.data ?? []) as Item[];
  const canWork = permissions.has('checklist.work') && !k.lost_reason_name;
  const mine = role?.role_id;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/cases/${k.id}`} className="text-sm font-medium text-brand">‹ {k.full_name}</Link>
      <h1 className="mt-2 page-title">Before admission</h1>
      <p className="mt-1 text-base">{k.full_name} <span className="text-slate-600">{k.health1_id}</span> · {k.procedure_name ?? 'Admission'} · {k.consultant_name}</p>
      {!s ? (
        <p className="mt-4 card p-5 text-sm text-slate-600">
          {k.planned_admission_on ? 'No checklist template fits this case. An admin sets templates in Settings, under Pre-admission checklists.' : 'The checklist starts when the admission date is booked on the case.'}
        </p>
      ) : (
        <>
          {canWork ? <ChecklistSync caseId={k.id} /> : null}
          <section className="mt-3 card p-4">
            <p className="text-lg font-semibold">{s.items_ok} of {s.items_total} ready ({s.readiness_percent}%)</p>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200" aria-hidden><div className="h-full bg-brand" style={{ width: `${s.readiness_percent}%` }} /></div>
            <p className="mt-2 text-sm text-slate-700">
              Admission on {k.planned_admission_on ? formatDateIST(`${k.planned_admission_on}T12:00:00+05:30`) : '—'}
              {s.items_late > 0 ? <span className="font-semibold text-red-800"> · {s.items_late} late</span> : null}
              {s.items_blocked > 0 ? <span className="font-semibold text-red-800"> · {s.items_blocked} stuck</span> : null}
              {s.items_ok === s.items_total ? <span className="font-semibold text-teal-800"> · everything is ready</span> : null}
            </p>
          </section>
          {GROUPS.map(([code, title]) => {
            const group = rows.filter((r) => r.group_code === code);
            if (group.length === 0) return null;
            return (
              <section key={code} className="mt-5">
                <h2 className="text-base font-semibold">{title} <span className="font-normal text-slate-600">· {group.filter((g) => g.status === 'done' || g.status === 'waived').length} of {group.length}</span></h2>
                <ul className="mt-2 space-y-2">
                  {group.map((it) => {
                    const ok = it.status === 'done' || it.status === 'waived';
                    return (
                      <li key={it.id} id={it.id} className={`rounded-xl border p-4 ${it.status === 'blocked' || it.is_late ? 'border-red-300 bg-red-50' : ok ? 'border-slate-200 bg-slate-50' : 'border-slate-200 bg-white'}`}>
                        <div className={`break-words text-base font-medium ${ok ? 'text-slate-600' : ''}`}>{ok ? '✓ ' : ''}{it.name}</div>
                        <div className="mt-0.5 text-sm text-slate-700">
                          {it.owner_role_name}{it.owner_role_id === mine && !ok ? ' (your role)' : ''} ·{' '}
                          {it.status === 'done' ? `done ${formatDateTimeIST(it.done_at)}${it.done_by_name ? ` by ${it.done_by_name}` : ''}`
                            : it.status === 'waived' ? `not needed${it.done_by_name ? `, ${it.done_by_name}` : ''}`
                            : it.status === 'blocked' ? 'stuck' : `${it.is_late ? 'late, was due' : 'due'} ${formatDateTimeIST(it.due_at)}`}
                        </div>
                        {it.note ? <div className="mt-0.5 text-sm text-slate-700">Reason: {it.note}</div> : null}
                        {canWork ? <ItemActions itemId={it.id} caseId={k.id} status={it.status} label={it.name} staffId={profile.staff_id} /> : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </StaffShell>
  );
}
