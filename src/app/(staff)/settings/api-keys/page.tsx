import { notFound } from 'next/navigation';
import { Sure, Tap } from '@/components/hq/step-parts';
import { SubHead, Table } from '@/components/hq/Table';
import { btn, Chip, TWO } from '@/components/hq/ui';
import { clock, dayMonth } from '@/lib/due';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { retryDelivery, revokeApiKey, setAsideDelivery } from '../actions';
import { KeyForm } from './KeyForm';

type KeyRow = { id: string; name: string; key_prefix: string; scopes: string[]; centre_name: string | null; active: boolean; last_used_at: string | null; created_at: string };
type Waiting = { id: string; connector: string; received_at: string; status: string; attempts: number; last_error: string | null };
const SCOPE: Record<string, string> = { 'leads:write': 'Send enquiries in', 'leads:read': 'Read enquiries', 'events:read': 'Read what happened' }; const when = (iso: string) => <span data-keep-words>{dayMonth(iso)}, {clock(iso)}</span>;

/** Keys for other systems, and what they sent that could not be used. */
export default async function ApiKeysPage({ searchParams }: { searchParams?: { problem?: string; tried?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('masters.manage')) notFound(); const crm = createClient().schema('crm');
  const [keys, centres, waiting] = await Promise.all([crm.rpc('api_key_list'), crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('webhook_inbox').select('id, connector, received_at, status, attempts, last_error').in('status', ['failed', 'review', 'rejected']).is('deleted_at', null).order('received_at', { ascending: false }).limit(50)]);
  // Whoever runs one hospital makes and switches off the keys of that one.
  const all = (centres.data ?? []) as { id: string; name: string }[]; const own = role?.centre_id ? all.find((c) => c.id === role.centre_id) ?? null : null; const rows = (keys.data ?? []) as KeyRow[]; const stuck = (waiting.data ?? []) as Waiting[];
  return (
    <>
      <SubHead back="Settings" backTo="/settings" title="API keys" note="A key lets another system, such as the website, send enquiries in. One key for each system." />
      <div className={TWO}>
        <div className="min-w-0 space-y-4">
          <Table rows={rows} none="No keys yet." cols={[
            { key: 'name', label: 'System', cell: (k) => <span className="block"><span className="block font-semibold" data-keep-words>{k.name}</span><span className="block font-mono text-xs text-slate-600" data-keep-words>{k.key_prefix}…</span></span> },
            { key: 'may', label: 'May', w: 170, cell: (k) => <span>{k.scopes.map((s) => <span key={s} className="block">{SCOPE[s] ?? s}</span>)}</span> }, { key: 'at', label: 'Hospital', w: 130, cell: (k) => (k.centre_name ? <span data-keep-words>{place(k.centre_name)}</span> : <span>All</span>) },
            { key: 'used', label: 'Last used', w: 150, cell: (k) => (k.last_used_at ? when(k.last_used_at) : <span className="text-slate-500">Never</span>) },
            { key: 'do', label: '', w: 110, right: true, cell: (k) => (!k.active ? <Chip>Switched off</Chip> : !own || k.centre_name === own.name ? <Sure action={revokeApiKey} fields={{ id: k.id }} ask={`${k.name} can send nothing more. A key that is switched off cannot be used again.`} yes="Switch it off" className={`${btn()} max-lg:h-11`}>Switch off</Sure> : null) }]} />
          <section>
            <h2 className="text-head font-semibold">Sent in, but could not be used</h2>
            {searchParams?.problem ? <p role="alert" className="mt-2 rounded-md bg-red-50 px-3 py-2 text-grid text-red-800">{searchParams.problem}</p> : searchParams?.tried ? <p role="status" className="mt-2 rounded-md bg-teal-50 px-3 py-2 text-grid text-teal-900">Tried again. What worked has left this list.</p> : null}
            <div className="mt-2"><Table rows={stuck} none="Nothing is stuck." cols={[
              { key: 'from', label: 'From', cell: (w) => <span className="block"><span className="block font-semibold" data-keep-words>{w.connector.replace(/^api:/, '')}</span>{w.last_error ? <span className="block break-words text-xs text-slate-600" data-keep-words>{w.last_error}</span> : null}</span> }, { key: 'at', label: 'Came', w: 150, cell: (w) => when(w.received_at) },
              { key: 'st', label: 'State', w: 180, cell: (w) => (w.status === 'rejected' ? <Chip tone="bad">Cannot be used</Chip> : w.status === 'review' ? <Chip tone="bad">Gave up trying</Chip> : <Chip tone="warn">Is tried again</Chip>) },
              { key: 'do', label: '', w: 230, right: true, cell: (w) => <span className="flex flex-wrap justify-end gap-1.5"><form action={retryDelivery}><input type="hidden" hidden name="id" value={w.id} /><button type="submit" className={`${btn()} max-lg:h-11`}>Try again</button></form><Tap action={setAsideDelivery} fields={{ id: w.id }} className={`${btn('quiet')} max-lg:h-11`}>Looked at, take off</Tap></span> }]} /></div>
          </section>
        </div>
        <aside><KeyForm all={!own} centres={(own ? [own] : all).map((c) => ({ value: c.id, label: place(c.name) ?? c.name }))} /></aside>
      </div>
    </>
  );
}
