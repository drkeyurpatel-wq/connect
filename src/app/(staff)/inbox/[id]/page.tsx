import { CalendarPlus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { ChatOwner, OlderLink, Reply, Thread, type ChatMessage } from '@/components/hq/Chat';
import { RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { StepAside } from '@/components/hq/StepAside';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import Link from '@/components/shared/Link';
import { patientAside } from '@/lib/aside';
import { clock, dayMonth, dayWord, span } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { staffNames } from '@/lib/staff-names';
import { createClient } from '@/lib/supabase/server';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const STEP = 100; const MOST = 1000;
type Chat = { id: string; centre_id: string; centre_name: string; person_id: string; full_name: string; health1_id: string; status: string; assigned_staff_id: string | null; assigned_name: string | null; last_inbound_at: string | null; last_message_at: string; unread_count: number; is_training: boolean; can_free_text: boolean; opted_out: boolean };

/** One WhatsApp chat: the messages with the answer under them, who has it, and beside it what this patient is waiting for, so that the answer is right the first time. */
export default async function ChatPage({ params, searchParams }: { params: { id: string }; searchParams: { show?: string } }) {
  const { profile, permissions } = await requireStaff();
  if (!ID.test(params.id) || !permissions.has('inbox.view')) notFound();
  const crm = createClient().schema('crm'); const show = Math.min(MOST, Math.max(STEP, Math.floor(Number(searchParams.show) || STEP)));
  const { data } = await crm.from('conversation_live').select('id, centre_id, centre_name, person_id, full_name, health1_id, status, assigned_staff_id, assigned_name, last_inbound_at, last_message_at, unread_count, is_training, can_free_text, opted_out').eq('id', params.id).maybeSingle();
  if (!data) notFound(); const chat = data as Chat;
  const answer = permissions.has('inbox.reply'); const give = answer && permissions.has('lead.assign');
  const [found, templates, people, link, aside] = await Promise.all([
    crm.from('whatsapp_message').select('id, direction, body, status, created_at, error, sent_by', { count: 'exact' }).eq('conversation_id', chat.id).is('deleted_at', null).order('created_at', { ascending: false }).order('id').limit(show),
    answer ? crm.from('message_template').select('code, name, is_promotional').eq('channel', 'whatsapp').eq('approval_status', 'approved').eq('active', true).is('deleted_at', null).order('name') : Promise.resolve({ data: [] }),
    give ? crm.rpc('chat_people', { p_centre: chat.centre_id }) : Promise.resolve({ data: null }),
    crm.from('connector_status').select('is_stub').eq('connector', 'whatsapp').maybeSingle(), patientAside(chat.person_id, chat.centre_id),
    crm.rpc('log_read', { p_table: 'conversation', p_row_id: chat.id, p_person_id: chat.person_id, p_centre_id: chat.centre_id }),
    answer && chat.unread_count > 0 ? crm.rpc('conversation_mark_read', { p_conversation: chat.id }) : Promise.resolve(null)]);
  const raw = (found.data ?? []) as (Omit<ChatMessage, 'by'> & { sent_by: string | null })[]; const names = await staffNames(raw.map((m) => m.sent_by));
  const messages: ChatMessage[] = raw.map(({ sent_by, ...m }) => ({ ...m, by: sent_by ? names[sent_by] ?? null : null })).reverse(); const total = found.count ?? messages.length; const seen = new Set<string>();
  const options = ((templates.data ?? []) as { code: string; name: string; is_promotional: boolean }[]).filter((t) => !(t.is_promotional && chat.opted_out) && !seen.has(t.code) && seen.add(t.code)).map((t) => ({ value: t.code, label: t.name }));
  // The patient waits from the first message after our last answer.
  const answered = messages.map((m) => m.direction).lastIndexOf('out'); const asked = messages.slice(answered + 1).find((m) => m.direction === 'in'); const open = chat.status === 'open'; const wait = open && asked ? Date.now() - Date.parse(asked.created_at) : null;
  const until = chat.last_inbound_at ? new Date(Date.parse(chat.last_inbound_at) + 86_400_000).toISOString() : null; const pe = aside?.person ?? null;
  return (
    <div>
      <AutoRefresh seconds={10} />
      <RoomBack href="/inbox" label="WhatsApp" />
      <RoomHead who={{ id: chat.person_id, name: chat.full_name, h1: chat.health1_id, age: pe?.age ?? null, sex: pe?.sex ?? null, language: pe?.lang ?? null, mobile: pe?.phones[0] ?? null, practice: chat.is_training }} chart={permissions.has('person.view')} here={pe?.here}
        what={!open ? <span>This chat is closed</span> : wait !== null ? <span className={wait > 3_600_000 ? 'text-red-700' : 'text-amber-800'}><span>Waits for our answer</span> <span data-keep-words>{span(wait)}</span></span> : <span>Answered</span>} under={[pe?.city]}
        chips={<>{pe?.card ? <Chip tone="info"><span data-keep-words>{pe.card}</span></Chip> : null}{chat.opted_out ? <Chip tone="warn">No promotional messages: replied STOP</Chip> : null}{pe?.died_on ? <Chip tone="bad">The patient has died</Chip> : null}</>}
        stats={<><Stat label="With" value={chat.assigned_name ? <span data-keep-words>{plain(chat.assigned_name)}</span> : <span className="text-amber-800">Nobody yet</span>} sub={<span data-keep-words>{place(chat.centre_name)}</span>} />
          <Stat label="Free answer until" value={chat.can_free_text && until ? <span data-keep-words>{clock(until)}</span> : <span>Over</span>} sub={chat.can_free_text && until ? <span data-keep-words={/^(today|tomorrow)$/.test(dayWord(until)) ? undefined : ''}>{dayWord(until)}</span> : <span>only approved messages</span>} />
          <Stat label="Messages" value={<span data-keep-words>{total.toLocaleString('en-IN')}</span>} sub={messages[0] ? <><span>since</span> <span data-keep-words>{dayMonth(messages[0].created_at)}</span></> : undefined} /></>} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel className="overflow-hidden">
          <Thread messages={messages} more={total > messages.length && show < MOST ? <OlderLink href={`/inbox/${chat.id}?show=${show + STEP}`} /> : null} />
          {answer && open ? <Reply chat={chat.id} person={chat.person_id} free={chat.can_free_text} templates={options} connected={(link.data as { is_stub: boolean } | null)?.is_stub === false} /> : null}
        </Panel>
        <div className="space-y-3">
          {aside?.step ? <StepAside id={aside.step} /> : null}
          <Panel><PanelHead title="Open for this patient">{permissions.has('appointment.manage') && !pe?.died_on ? <Link href={`/appointments/new?person=${chat.person_id}`} className={btn(aside?.step ? 'plain' : 'main')}><CalendarPlus className="h-4 w-4" aria-hidden /><span>Book</span></Link> : null}</PanelHead>
            <div className="px-2 pb-2">{aside && aside.open.length > 0 ? <AlsoOpen rows={aside.open} person={chat.person_id} /> : <p className="px-1 py-3 text-grid text-slate-600">Nothing is open for this patient.</p>}</div></Panel>
          {answer ? <Panel><PanelHead title="This chat" /><ChatOwner chat={chat.id} me={profile.staff_id} owner={chat.assigned_staff_id ? { id: chat.assigned_staff_id, name: chat.assigned_name ?? 'Somebody' } : null} open={open} staff={give ? ((people.data ?? []) as { id: string; name: string; chats: number }[]).filter((x) => x.id !== chat.assigned_staff_id).map((x) => ({ value: x.id, label: `${plain(x.name)} (${x.chats})` })) : null} /></Panel> : null}
        </div>
      </div>
    </div>
  );
}
