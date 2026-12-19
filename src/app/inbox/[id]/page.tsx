import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { OwnerForm, ReplyForm, StatusForm } from '../ChatForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUS: Record<string, string> = {
  queued: 'Waiting to go out', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Not delivered',
};

/** One WhatsApp chat: the thread, the reply box, who has it. */
export default async function ChatPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('conversation_live').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const chat = data as {
    id: string; centre_id: string; centre_name: string; person_id: string; full_name: string; health1_id: string; mobile_masked: string | null;
    lead_id: string | null; status: string; assigned_staff_id: string | null; assigned_name: string | null; unread_count: number;
    is_training: boolean; can_free_text: boolean; opted_out: boolean;
  };
  const canReply = permissions.has('inbox.reply');
  const canGive = canReply && permissions.has('lead.assign');

  const [messages, templates, staff, connector] = await Promise.all([
    crm.from('whatsapp_message').select('id, direction, body, status, template_code, created_at, error, sender:sent_by(full_name)')
      .eq('conversation_id', chat.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(200),
    canReply ? crm.from('message_template').select('code, name, is_promotional').eq('channel', 'whatsapp').eq('approval_status', 'approved').eq('active', true).is('deleted_at', null).order('name') : Promise.resolve({ data: [] }),
    canGive ? crm.from('staff').select('id, full_name').eq('active', true).is('deleted_at', null).order('full_name').limit(500) : Promise.resolve({ data: null }),
    crm.from('connector_status').select('is_stub').eq('connector', 'whatsapp').maybeSingle(),
    crm.rpc('log_read', { p_table: 'conversation', p_row_id: chat.id, p_person_id: chat.person_id, p_centre_id: chat.centre_id }),
    canReply && chat.unread_count > 0 ? crm.rpc('conversation_mark_read', { p_conversation: chat.id }) : Promise.resolve(null),
  ]);
  const thread = ((messages.data ?? []) as unknown as {
    id: string; direction: 'in' | 'out' | 'note'; body: string; status: string; template_code: string | null; created_at: string; error: string | null; sender: { full_name: string } | null;
  }[]).reverse();
  const seen = new Set<string>();
  const templateOptions = ((templates.data ?? []) as { code: string; name: string; is_promotional: boolean }[])
    .filter((t) => !(t.is_promotional && chat.opted_out) && !seen.has(t.code) && seen.add(t.code))
    .map((t) => ({ value: t.code, label: t.name }));
  const notConnected = (connector.data as { is_stub: boolean } | null)?.is_stub !== false;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={10} />
      <Link href="/inbox" className="text-sm font-medium text-brand">‹ WhatsApp</Link>
      <section className="mt-2 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="break-words text-xl font-semibold">{chat.full_name}</h1>
          <span className="text-base text-slate-600">{chat.health1_id}</span>
          {chat.status === 'closed' ? <span className="rounded-lg bg-slate-100 px-2 py-1 text-sm font-semibold">Closed</span> : null}
          {chat.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
        </div>
        <p className="mt-1 text-sm text-slate-700">
          Mobile {chat.mobile_masked ?? 'not on record'} · {chat.centre_name} · {chat.assigned_name ? `With ${chat.assigned_name}` : 'Not taken by anyone'}
        </p>
        {chat.opted_out ? <p className="mt-1 text-sm font-medium text-amber-800">This patient replied STOP. No promotional messages.</p> : null}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/people/${chat.person_id}`} className="font-medium text-brand">Open patient screen</Link>
          {chat.lead_id ? <Link href={`/leads/${chat.lead_id}`} className="font-medium text-brand">Open lead</Link> : null}
        </p>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="sr-only">Messages</h2>
            <ol className="space-y-3">
              {thread.map((m) => (
                <li key={m.id} className={`flex ${m.direction === 'in' ? 'justify-start' : 'justify-end'}`}>
                  <div className={`max-w-[85%] rounded-xl px-3 py-2 ${m.direction === 'in' ? 'bg-slate-100' : m.direction === 'note' ? 'border border-amber-300 bg-amber-50' : 'bg-teal-50'}`}>
                    {m.direction === 'note' ? <div className="text-xs font-semibold text-amber-900">Note for the team, not sent to the patient</div> : null}
                    <div className="whitespace-pre-wrap break-words text-base">{m.body}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {formatDateTimeIST(m.created_at)}{m.sender ? ` · ${m.sender.full_name}` : ''}
                      {m.direction === 'out' ? ` · ${STATUS[m.status] ?? m.status}` : ''}{m.error ? ` · ${m.error}` : ''}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          {canReply && chat.status === 'open' ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              {notConnected ? (
                <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  WhatsApp is not connected yet. Replies are kept here as &quot;Waiting to go out&quot; and are not delivered to the patient.
                </p>
              ) : null}
              <ReplyForm conversationId={chat.id} canFreeText={chat.can_free_text} templates={templateOptions} />
            </section>
          ) : null}
        </div>
        {canReply ? (
          <div className="space-y-4">
            {chat.status === 'open' ? (
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h2 className="mb-3 text-base font-semibold">Who has this chat</h2>
                <OwnerForm conversationId={chat.id} me={profile.staff_id} isMine={chat.assigned_staff_id === profile.staff_id} hasOwner={Boolean(chat.assigned_staff_id)}
                  staff={canGive ? ((staff.data ?? []) as { id: string; full_name: string }[]).map((s) => ({ value: s.id, label: s.full_name })) : null} />
              </section>
            ) : null}
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-base font-semibold">{chat.status === 'open' ? 'Nothing more to do?' : 'Closed chat'}</h2>
              <StatusForm conversationId={chat.id} open={chat.status === 'open'} />
            </section>
          </div>
        ) : null}
      </div>
    </StaffShell>
  );
}
