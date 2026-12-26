'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { assignChat, sendReply, setChatStatus } from '@/app/(staff)/inbox/actions';
import { clock, dayMonth, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { Polish } from './Polish';
import { Act, Field, field, Go } from './step-parts';
import { btn, cx } from './ui';

export type ChatMessage = { id: string; direction: 'in' | 'out' | 'note'; body: string; status: string; created_at: string; error: string | null; /** Who of us wrote it. */ by: string | null };
type Option = { value: string; label: string };
const SENT: Record<string, string> = { queued: 'Waiting to go out', sent: 'Sent', delivered: 'Delivered', read: 'Read', failed: 'Not delivered' };
const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
/** "today" is a word to translate, "24 Dec" is not. */
function DayMark({ iso }: { iso: string }) { const w = dayWord(dayOf(iso)); const word = /^(today|yesterday)$/.test(w); return <span data-keep-words={word ? undefined : ''}>{word ? w[0].toUpperCase() + w.slice(1) : dayMonth(iso)}</span>; }

/** The messages of one chat, oldest first. It opens at the newest one and stays there while new ones come in, unless the reader has gone up. */
export function Thread({ messages, more, children }: { messages: ChatMessage[]; /** Older ones are not shown yet. */ more?: React.ReactNode; children?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null); const low = useRef(true); const last = messages[messages.length - 1]?.id; const first = messages[0]?.id; const top = useRef<{ first?: string; high: number }>({ high: 0 });
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    if (top.current.first && top.current.first !== first && !low.current) el.scrollTop += el.scrollHeight - top.current.high; else if (low.current) el.scrollTop = el.scrollHeight;
    top.current = { first, high: el.scrollHeight };
  }, [first, last]);
  return (
    <div ref={box} onScroll={(e) => { const el = e.currentTarget; low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }} tabIndex={0} role="log" aria-label="Messages" className="max-h-[58dvh] min-h-[16rem] overflow-y-auto bg-slate-50 px-3 py-3">
      {more ? <p className="pb-2 text-center">{more}</p> : null}
      {messages.length === 0 ? <p className="py-10 text-center text-grid text-slate-600">No messages yet.</p> : null}
      <ol className="space-y-1.5">{messages.map((m, i) => {
        const day = i === 0 || dayOf(m.created_at) !== dayOf(messages[i - 1].created_at);
        return (
          <li key={m.id}>
            {day ? <p className="py-1.5 text-center text-xs font-medium text-slate-600"><DayMark iso={m.created_at} /></p> : null}
            <div className={cx('flex', m.direction === 'in' ? 'justify-start' : 'justify-end')}>
              <div className={cx('max-w-[85%] rounded-lg border px-2.5 py-1.5 xl:max-w-[70%]', m.direction === 'in' ? 'border-line bg-white' : m.direction === 'note' ? 'border-amber-200 bg-amber-50' : 'border-teal-200 bg-teal-50')}>
                {m.direction === 'note' ? <p className="text-xs font-semibold text-amber-900">Note for the team, not sent to the patient</p> : null}
                <p className="whitespace-pre-wrap break-words text-head leading-snug" data-keep-words>{m.body}</p>
                <p className="mt-0.5 flex flex-wrap justify-end gap-x-2 text-tiny text-slate-600">{m.by ? <span data-keep-words>{plain(m.by)}</span> : null}<span className="tabular-nums" data-keep-words>{clock(m.created_at)}</span>{m.direction === 'out' ? <span className={m.status === 'failed' ? 'font-semibold text-red-700' : ''}>{SENT[m.status] ?? m.status}</span> : null}{m.error ? <span className="text-red-700" data-keep-words>{m.error}</span> : null}</p>
              </div>
            </div>
          </li>);
      })}</ol>
      {children}
    </div>
  );
}

/** The answer: free words while WhatsApp allows it, an approved message after that. A note stays with the team. */
export function Reply({ chat, person, free, templates, connected }: { chat: string; person: string; free: boolean; templates: Option[]; connected: boolean }) {
  const [text, setText] = useState(''); const [form, setForm] = useState(0); const [said, setSaid] = useState<string | null>(null); const clear = (s: { notice?: string }) => { setText(''); setForm((n) => n + 1); setSaid(s.notice ?? null); };
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 6000); return () => clearTimeout(t); }, [said]);
  return (
    <div className="border-t border-line p-3">
      {connected ? null : <p className="mb-2 text-xs text-amber-900">WhatsApp is not connected yet: an answer is kept here as “Waiting to go out” and does not reach the patient. Please call as well.</p>}
      {free ? null : <p className="mb-2 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-900">The patient wrote more than 24 hours ago. WhatsApp now allows only an approved message.</p>}
      <Act action={sendReply} fields={{ conversation_id: chat }} onDone={clear}>
        <label className="block"><span className="sr-only">{free ? 'Your answer, or a note for the team' : 'A note for the team'}</span>
          <textarea name="body" rows={3} maxLength={4000} value={text} onChange={(e) => { setText(e.target.value); setSaid(null); }} placeholder={free ? 'Your answer, or a note for the team' : 'A note for the team'} className={cx(field, 'h-auto py-2 xl:h-auto')} /></label>
        {free ? <Polish person={person} text={text} onText={setText} big={false} /> : null}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {free ? <Go name="kind" value="text" wide={false}>Send the answer</Go> : null}<Go name="kind" value="note" kind="plain" wide={false}>Keep as a note for the team</Go>
          {said ? <span role="status" className="text-grid font-medium text-emerald-700">{said}</span> : null}
        </div>
      </Act>
      {templates.length > 0 ? (
        <Act key={form} action={sendReply} fields={{ conversation_id: chat }} onDone={clear} className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <div className="min-w-0 flex-1 basis-60"><Field label="Approved message"><select name="template_code" defaultValue="" required className={field}><option value="" disabled>Pick one</option>{templates.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></Field></div>
          <Go name="kind" value="template" kind={free ? 'plain' : 'main'} wide={false}>Send this message</Go>
        </Act>
      ) : free ? null : <p className="mt-2 text-xs text-slate-600">No message is approved yet. An admin marks messages as approved in Settings, under Message templates.</p>}
    </div>
  );
}

/** Who has the chat: take it, give it to somebody, put it back, close it. */
export function ChatOwner({ chat, me, owner, open, staff }: { chat: string; me: string; owner: { id: string; name: string } | null; open: boolean; staff: Option[] | null }) {
  const router = useRouter(); const mine = owner?.id === me; const again = () => { router.refresh(); window.dispatchEvent(new Event('h1:changed')); };
  if (!open) return <Act action={setChatStatus} fields={{ conversation_id: chat, status: 'open' }} onDone={again} className="p-3"><p className="mb-2 text-grid text-slate-600">This chat is closed.</p><Go kind="plain">Open the chat again</Go></Act>;
  return (
    <div className="space-y-2.5 p-3">
      <p className="text-grid"><span className="text-slate-600">With</span> {owner ? <b className="font-semibold" data-keep-words>{plain(owner.name)}</b> : <b className="font-semibold text-amber-800">Nobody yet</b>}</p>
      {mine ? null : <Act action={assignChat} fields={{ conversation_id: chat, staff_id: me }} onDone={again}><Go>Take this chat</Go></Act>}
      {staff ? <Act action={assignChat} fields={{ conversation_id: chat }} onDone={again} className="flex items-end gap-2"><div className="min-w-0 flex-1"><Field label="Give it to (open chats)"><select name="staff_id" required defaultValue="" className={field}><option value="" disabled>Pick a name</option>{staff.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Field></div><Go kind="plain" wide={false}>Give</Go></Act> : null}
      <div className="flex flex-wrap gap-2">
        {owner && (mine || staff) ? <Act action={assignChat} fields={{ conversation_id: chat, staff_id: '' }} onDone={again}><Go kind="plain" wide={false} small>Put it back for anyone</Go></Act> : null}
        <Act action={setChatStatus} fields={{ conversation_id: chat, status: 'closed' }} onDone={again}><Go kind="plain" wide={false} small>Close the chat</Go></Act>
      </div>
    </div>
  );
}
export const OlderLink = ({ href }: { href: string }) => <a href={href} className={cx(btn('quiet'))}>Show older messages</a>;
