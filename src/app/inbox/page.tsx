import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

const VIEWS = [
  { key: 'mine', label: 'Mine' }, { key: 'unassigned', label: 'Not taken by anyone' }, { key: 'open', label: 'All open' }, { key: 'closed', label: 'Closed' },
] as const;
type View = (typeof VIEWS)[number]['key'];
type Row = {
  id: string; full_name: string; health1_id: string; centre_name: string; assigned_name: string | null; last_message_at: string;
  last_preview: string | null; unread_count: number; is_training: boolean; can_free_text: boolean; opted_out: boolean;
};

/** WhatsApp chats: the ones waiting on a reply first. */
export default async function InboxPage({ searchParams }: { searchParams: { view?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('inbox.view');
  const view: View = VIEWS.find((v) => v.key === searchParams.view)?.key ?? 'mine';
  const filters = getFilters();
  let rows: Row[] = [];
  let failed = false;
  if (canView) {
    const crm = createClient().schema('crm');
    let query = crm.from('conversation_live')
      .select('id, full_name, health1_id, centre_name, assigned_name, last_message_at, last_preview, unread_count, is_training, can_free_text, opted_out')
      .eq('status', view === 'closed' ? 'closed' : 'open').order('unread_count', { ascending: false }).order('last_message_at', { ascending: false }).limit(200);
    if (view === 'mine') query = query.eq('assigned_staff_id', profile.staff_id);
    if (view === 'unassigned') query = query.is('assigned_staff_id', null);
    if (filters.centre) query = query.eq('centre_id', filters.centre);
    const { data, error } = await query;
    failed = Boolean(error);
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'conversation', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={15} />
      <h1 className="text-xl font-semibold">WhatsApp</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include WhatsApp chats.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {VIEWS.map((v) => (
              <Link key={v.key} href={`/inbox?view=${v.key}`}
                className={`flex h-11 items-center rounded-lg px-4 text-sm font-medium ${v.key === view ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>
                {v.label}
              </Link>
            ))}
          </div>
          <div className="mt-3"><FilterBar fields={['centre']} path="/inbox" /></div>
          {failed ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">The list could not be loaded. Try again.</p> : null}
          {rows.length === 0 && !failed ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
              {view === 'mine' ? 'You have no open chats. Look under "Not taken by anyone".' : 'No chats here.'}
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/inbox/${r.id}`} className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-medium">
                        {r.full_name} <span className="font-normal text-slate-600">{r.health1_id}</span>
                        {r.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
                      </span>
                      <span className="mt-0.5 block break-words text-sm text-slate-700">{r.last_preview ?? ''}</span>
                      <span className="mt-0.5 block text-xs text-slate-500">
                        {formatDateTimeIST(r.last_message_at)} · {r.centre_name} · {r.assigned_name ?? 'Not taken'}
                        {r.opted_out ? ' · No promotional messages' : ''}
                      </span>
                    </span>
                    {r.unread_count > 0 ? (
                      <span className="shrink-0 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white">{r.unread_count} new</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
