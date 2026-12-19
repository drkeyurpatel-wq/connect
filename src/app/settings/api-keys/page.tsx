import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { retryDelivery, revokeApiKey, setAsideDelivery } from '../actions';
import { KeyForm } from './KeyForm';

type KeyRow = { id: string; name: string; key_prefix: string; scopes: string[]; centre_name: string | null; active: boolean; last_used_at: string | null; created_at: string };
type Waiting = { id: string; connector: string; received_at: string; status: string; attempts: number; last_error: string | null };
const SCOPE: Record<string, string> = { 'leads:write': 'send enquiries in', 'leads:read': 'read leads', 'events:read': 'read events' };

/** API keys for other systems, and deliveries that could not be processed. */
export default async function ApiKeysPage({ searchParams }: { searchParams?: { problem?: string; tried?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('masters.manage');
  const crm = createClient().schema('crm');
  const [keys, centres, waiting] = allowed
    ? await Promise.all([
        crm.rpc('api_key_list'),
        crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
        crm.from('webhook_inbox').select('id, connector, received_at, status, attempts, last_error').in('status', ['failed', 'review', 'rejected']).is('deleted_at', null).order('received_at', { ascending: false }).limit(50),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const rows = (keys.data ?? []) as KeyRow[];
  const stuck = (waiting.data ?? []) as Waiting[];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/settings" className="text-sm font-medium text-brand">‹ Settings</Link>
      <h1 className="mt-2 text-xl font-semibold">API keys</h1>
      <p className="mt-1 text-sm text-slate-600">A key lets another system, such as the website, send enquiries into Health1 Connect. Make one key per system.</p>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot manage API keys.</p>
      ) : (
        <>
          <KeyForm centres={((centres.data ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }))} />
          <h2 className="mt-6 text-base font-semibold">Keys</h2>
          {rows.length === 0 ? (
            <p className="mt-2 rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-700">No keys yet.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {rows.map((k) => (
                <li key={k.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-medium">{k.name} {k.active ? null : <span className="ml-1 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Switched off</span>}</div>
                    <div className="text-sm text-slate-600">
                      {[`Starts ${k.key_prefix}…`, `May ${k.scopes.map((s) => SCOPE[s] ?? s).join(', ')}`, k.centre_name ?? 'All centres',
                        k.last_used_at ? `Last used ${formatDateTimeIST(k.last_used_at)}` : 'Never used'].join(' · ')}
                    </div>
                  </div>
                  {k.active ? (
                    <form action={revokeApiKey}>
                      <input type="hidden" name="id" value={k.id} />
                      <button type="submit" className="h-11 rounded-lg border border-slate-400 px-4 text-sm font-medium">Switch off</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-6 text-base font-semibold">Deliveries that need a look</h2>
          {searchParams?.problem ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{searchParams.problem}</p> : null}
          {searchParams?.tried ? <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">Tried again. If it worked it has left this list.</p> : null}
          {stuck.length === 0 ? (
            <p className="mt-2 rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-700">Nothing is stuck.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {stuck.map((w) => (
                <li key={w.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                  <span className="font-medium">{w.connector.replace(/^api:/, '')}</span>
                  <span className="text-slate-600"> · {formatDateTimeIST(w.received_at)} · {w.status === 'rejected' ? 'refused, the data was not usable' : w.status === 'review' ? `gave up after ${w.attempts} tries` : `will try again (tried ${w.attempts})`}</span>
                  {w.last_error ? <div className="mt-1 text-slate-700">{w.last_error}</div> : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <form action={retryDelivery}>
                      <input type="hidden" name="id" value={w.id} />
                      <button type="submit" className="h-11 rounded-lg border border-slate-400 px-4 text-sm font-medium">Try again</button>
                    </form>
                    <form action={setAsideDelivery}>
                      <input type="hidden" name="id" value={w.id} />
                      <button type="submit" className="h-11 rounded-lg border border-slate-400 px-4 text-sm font-medium">Looked at, take off the list</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
