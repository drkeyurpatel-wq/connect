import { notFound } from 'next/navigation';
import { PracticeMessageForm } from '@/app/(staff)/inbox/ChatForms';
import { SubHead, Table } from '@/components/hq/Table';
import { Chip, Panel, PanelHead, TWO } from '@/components/hq/ui';
import { claude } from '@/connectors/claude';
import { clock, dayMonth } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; connector: string; name: string; is_stub: boolean; last_success_at: string | null; last_failure_at: string | null; last_error: string | null; items_waiting: number };
const when = (iso: string | null) => (iso ? <span data-keep-words>{dayMonth(iso)}, {clock(iso)}</span> : <span className="text-slate-500">Never</span>);

/** Links to other Health1 software and outside services: whether each one works, and what waits in it. */
export default async function ConnectionsPage() {
  const { permissions } = await requireStaff(); if (!permissions.has('masters.manage')) notFound();
  const [{ data }, model] = await Promise.all([createClient().schema('crm').from('connector_status').select('*').is('deleted_at', null).order('name'), claude.healthCheck()]);
  const rows = (data ?? []) as Row[]; const live = (r: Row) => (r.connector === 'claude' ? model.ok : !r.is_stub);
  return (
    <>
      <SubHead back="Settings" backTo="/settings" title="Connections" note={<><span data-keep-words>{rows.filter(live).length}</span> <span>of</span> <span data-keep-words>{rows.length}</span> <span>connected</span></>} />
      <div className={TWO}>
        <Table rows={rows} none="No connections are set up yet." cols={[
          { key: 'name', label: 'With', cell: (r) => <span className="block"><span className="block font-semibold">{r.name}</span>{r.connector === 'claude' && model.detail ? <span className="block text-xs text-slate-600">{model.detail}</span> : null}{r.last_error ? <span className="block text-xs text-red-800" data-keep-words>{r.last_error}</span> : null}</span> },
          { key: 'state', label: 'State', w: 170, cell: (r) => (live(r) ? <Chip tone="good">Connected</Chip> : r.connector === 'claude' && !model.stub ? <Chip tone="bad">Does not work</Chip> : <Chip tone="warn">Not connected yet</Chip>) },
          { key: 'ok', label: 'Last worked', w: 150, cell: (r) => when(r.last_success_at) }, { key: 'bad', label: 'Last failed', w: 150, cell: (r) => when(r.last_failure_at) }, { key: 'n', label: 'Waiting', w: 90, right: true, cell: (r) => (r.items_waiting > 0 ? <b className="font-semibold text-amber-800" data-keep-words>{r.items_waiting}</b> : <span data-keep-words>0</span>) }]} />
        <aside className="space-y-3">
          <Panel><PanelHead title="Practise a WhatsApp chat" /><div className="p-3"><p className="mb-3 text-grid text-slate-700">Makes a pretend message from a patient, so staff can practise answering before WhatsApp is connected. It is marked as practice everywhere.</p><PracticeMessageForm /></div></Panel>
          <Panel><PanelHead title="How a service is connected" /><p className="p-3 text-grid text-slate-700">Its keys are entered in Vercel by whoever looks after the app, never here and never in a chat. Until then everything that would go through it is done by hand, and nothing is lost.</p></Panel>
        </aside>
      </div>
    </>
  );
}
