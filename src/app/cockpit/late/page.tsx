import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Task = { id: string; title: string; due_at: string; escalation_level: number; person_id: string | null; owner_role: { name: string } | null; owner: { full_name: string } | null; person: { full_name: string; health1_id: string } | null; centre: { name: string } | null };

/** Work that is past its time, oldest first: what the "Late tasks" number on the cockpit counts. */
export default async function LateTasks() {
  const { profile, role, permissions } = await requireStaff();
  const filters = getFilters();
  let rows: Task[] = [];
  if (permissions.has('cockpit.view')) {
    let q = createClient().schema('crm').from('task')
      .select('id, title, due_at, escalation_level, person_id, owner_role:owner_role_id(name), owner:owner_staff_id(full_name), person:person_id(full_name, health1_id), centre:centre_id(name)')
      .eq('status', 'open').is('deleted_at', null).lt('due_at', new Date().toISOString()).order('due_at').limit(200);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    const { data } = await q;
    rows = (data ?? []) as unknown as Task[];
  }
  const now = Date.now();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/cockpit" className="text-sm font-medium text-brand">‹ Cockpit</Link>
      <h1 className="mt-2 text-xl font-semibold">Late tasks</h1>
      {!permissions.has('cockpit.view') ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the cockpit.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/cockpit/late" /></div>
          <p className="mt-3 text-sm">{rows.length} {rows.length === 1 ? 'task is' : 'tasks are'} past the time allowed. The oldest is first.</p>
          {rows.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nothing is late.</p> : (
            <ul className="mt-4 space-y-2">
              {rows.map((t) => {
                const body = (
                  <>
                    <span className="block break-words text-base font-semibold">{t.title}</span>
                    <span className="block text-sm text-red-700">Late by {formatDuration(Math.max(0, Math.round((now - new Date(t.due_at).getTime()) / 1000)))} · was due {formatDateTimeIST(t.due_at)}</span>
                    <span className="block text-sm text-slate-700">{t.person ? `${t.person.full_name} · ${t.person.health1_id} · ` : ''}With {t.owner?.full_name ?? t.owner_role?.name ?? 'nobody'}{t.centre ? ` · ${t.centre.name}` : ''}{t.escalation_level > 0 ? ` · sent up ${t.escalation_level} ${t.escalation_level === 1 ? 'level' : 'levels'}` : ''}</span>
                  </>
                );
                return <li key={t.id}>{t.person_id ? <Link href={`/people/${t.person_id}`} className="block rounded-xl border border-red-200 bg-white p-4">{body}</Link> : <div className="rounded-xl border border-red-200 bg-white p-4">{body}</div>}</li>;
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
