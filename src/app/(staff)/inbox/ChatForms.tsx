'use client';

import { useEffect, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Polish } from '@/components/hq/Polish';
import { assignChat, practiceMessage, sendReply, setChatStatus, type ChatState } from './actions';

type Option = { value: string; label: string };
const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, busy, name, value, tone = 'quiet' }: { label: string; busy?: string; name?: string; value?: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending}
      className={`h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? busy ?? '…' : label}
    </button>
  );
}

function Result({ state }: { state: ChatState }) {
  if (state.error) return <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.notice) return <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{state.notice}</p>;
  return null;
}

/** The reply box. Free text while the 24 hours last; after that, approved templates only. A note stays inside Health1. */
export function ReplyForm({ conversationId, personId, canFreeText, templates }: { conversationId: string; personId: string | null; canFreeText: boolean; templates: Option[] }) {
  const [state, action] = useFormState<ChatState, FormData>(sendReply, {}); const [text, setText] = useState('');
  useEffect(() => { if (state.stamp) setText(''); }, [state.stamp]);
  return (
    <form action={action} key={state.stamp ?? 0} className="space-y-3">
      <input type="hidden" hidden name="conversation_id" value={conversationId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{canFreeText ? 'Your reply, or a note for the team' : 'A note for the team'}</span>
        <textarea name="body" rows={3} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={`${field} py-2`} />
      </label>
      {canFreeText ? <Polish person={personId} text={text} onText={setText} big /> : null}
      <div className="flex flex-wrap gap-2">
        {canFreeText ? <Go name="kind" value="text" label="Send reply" busy="Sending…" tone="main" /> : null}
        <Go name="kind" value="note" label="Save as note" busy="Saving…" />
      </div>
      {!canFreeText ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          More than 24 hours have passed since the patient wrote. WhatsApp allows only an approved template now.
        </p>
      ) : null}
      {templates.length > 0 ? (
        <div className="flex flex-wrap items-end gap-2 border-t border-slate-200 pt-3">
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-sm font-medium">Approved template</span>
            <select name="template_code" defaultValue="" className={`${field} h-12`}>
              <option value="">Choose…</option>
              {templates.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <Go name="kind" value="template" label="Send template" busy="Sending…" />
        </div>
      ) : !canFreeText ? (
        <p className="text-sm text-slate-600">No template is approved yet. An admin marks templates as approved in Settings, under Message templates.</p>
      ) : null}
      <Result state={state} />
    </form>
  );
}

export function OwnerForm({ conversationId, me, isMine, hasOwner, staff }: { conversationId: string; me: string; isMine: boolean; hasOwner: boolean; staff: Option[] | null }) {
  const [state, action] = useFormState<ChatState, FormData>(assignChat, {});
  return (
    <div className="space-y-3">
      {!isMine ? (
        <form action={action}>
          <input type="hidden" hidden name="conversation_id" value={conversationId} />
          <input type="hidden" hidden name="staff_id" value={me} />
          <Go label="Take this chat" busy="Taking…" tone="main" />
        </form>
      ) : null}
      {staff ? (
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" hidden name="conversation_id" value={conversationId} />
          <label className="block min-w-0 flex-1">
            <span className="mb-1 block text-sm font-medium">Give to</span>
            <select name="staff_id" defaultValue="" required className={`${field} h-12`}>
              <option value="" disabled>Choose…</option>
              {staff.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <Go label="Give" busy="Giving…" />
        </form>
      ) : null}
      {hasOwner && (isMine || staff) ? (
        <form action={action}>
          <input type="hidden" hidden name="conversation_id" value={conversationId} />
          <input type="hidden" hidden name="staff_id" value="" />
          <Go label="Put back for anyone" busy="Saving…" />
        </form>
      ) : null}
      <Result state={state} />
    </div>
  );
}

export function StatusForm({ conversationId, open }: { conversationId: string; open: boolean }) {
  const [state, action] = useFormState<ChatState, FormData>(setChatStatus, {});
  return (
    <form action={action}>
      <input type="hidden" hidden name="conversation_id" value={conversationId} />
      <input type="hidden" hidden name="status" value={open ? 'closed' : 'open'} />
      <Go label={open ? 'Close chat' : 'Open chat again'} busy="Saving…" />
      <Result state={state} />
    </form>
  );
}

export function PracticeMessageForm() {
  const [state, action] = useFormState<ChatState, FormData>(practiceMessage, {});
  return (
    <form action={action} key={state.stamp ?? 0} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Name</span>
          <input name="name" required maxLength={80} autoComplete="off" className={`${field} h-12`} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Mobile number (not a real patient&apos;s)</span>
          <input name="mobile" required type="tel" inputMode="numeric" autoComplete="off" className={`${field} h-12`} />
        </label>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Message</span>
        <input name="text" required maxLength={1000} autoComplete="off" className={`${field} h-12`} />
      </label>
      <Go label="Send practice message in" busy="Sending…" />
      <Result state={state} />
    </form>
  );
}
