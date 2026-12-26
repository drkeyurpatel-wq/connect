'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFormState, useFormStatus } from 'react-dom';
import { createClient } from '@/lib/supabase/browser';
import { DOCUMENT_KINDS, DOCUMENT_MAX_BYTES, DOCUMENT_TYPES } from '@/lib/documents';
import { addDocument, documentSlot, makeDocumentLink, type DocLinkState } from '../../document-actions';

/** Sends one file straight from this phone or computer to the private store, then puts it on the patient's record. */
export function DocumentUpload({ personId, centreId }: { personId: string; centreId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [kind, setKind] = useState('report');
  const [title, setTitle] = useState('');
  const [shared, setShared] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);

  function pick() {
    const file = input.current?.files?.[0];
    if (file && !title) setTitle(file.name.replace(/\.[A-Za-z0-9]+$/, '').replace(/[_-]+/g, ' ').slice(0, 160));
  }
  async function send() {
    const file = input.current?.files?.[0];
    if (!file) { setMessage({ bad: true, text: 'Choose the file: a PDF or a photo.' }); return; }
    if (!DOCUMENT_TYPES.includes(file.type)) { setMessage({ bad: true, text: 'Only PDF files and photos (JPG, PNG, WEBP) can be added.' }); return; }
    if (file.size > DOCUMENT_MAX_BYTES) { setMessage({ bad: true, text: 'The file is bigger than 20 MB.' }); return; }
    if (title.trim().length < 2) { setMessage({ bad: true, text: 'Give the document a name.' }); return; }
    setBusy(true); setMessage(null);
    const slot = await documentSlot(personId, centreId, file.name);
    if (!slot.ok) { setBusy(false); setMessage({ bad: true, text: slot.error }); return; }
    const { error } = await createClient().storage.from('patient-documents').uploadToSignedUrl(slot.path, slot.token, file, { contentType: file.type });
    if (error) { setBusy(false); setMessage({ bad: true, text: 'The file could not be sent. Check the network and try again.' }); return; }
    const done = await addDocument(personId, { path: slot.path, kind, title, shared });
    setBusy(false);
    if (done.error) { setMessage({ bad: true, text: done.error }); return; }
    setMessage({ bad: false, text: shared ? 'Added. The patient can see it on their link.' : 'Added for staff only.' });
    setTitle(''); if (input.current) input.current.value = '';
    router.refresh();
  }
  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">File (PDF or photo, up to 20 MB)
        <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pick} className="mt-1 block w-full text-sm" />
      </label>
      <label className="block text-sm font-medium">What is it
        <select value={kind} onChange={(e) => setKind(e.target.value)} className="mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base">
          {DOCUMENT_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Name the patient will see
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="For example: Blood test 12 Dec" className="mt-1 h-12 w-full rounded-lg border border-slate-300 px-3 text-base" />
      </label>
      <label className="flex min-h-11 items-center gap-3 text-base">
        <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="h-6 w-6" />
        Show it to the patient on their link
      </label>
      <button type="button" onClick={send} disabled={busy} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">
        {busy ? 'Sending…' : 'Add the document'}
      </button>
      {message ? <p role={message.bad ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${message.bad ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p> : null}
    </div>
  );
}

function Go({ label, name, value, tone }: { label: string; name?: string; value?: string; tone: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? '…' : label}</button>;
}

/** The patient's documents link: shown once with a QR code, or stopped. */
export function DocumentLinkForm({ personId, live }: { personId: string; live: { created_at: string; expires_at: string; uses: number } | null }) {
  const [state, action] = useFormState<DocLinkState, FormData>(makeDocumentLink, {});
  const hasLive = !state.stopped && (live || state.url);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person" value={personId} />
      <Go tone="main" label={hasLive ? 'Make a new link (the old one stops working)' : 'Make the patient’s documents link'} />
      {hasLive ? <Go tone="quiet" name="stop" value="yes" label="Stop the link" /> : null}
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.stopped ? <p role="status" className="rounded-lg bg-slate-100 px-3 py-2 text-sm">The link is stopped. The patient can no longer open it.</p> : null}
      {state.url && state.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Ready, for 30 days. This is shown only now: send it to the patient on WhatsApp or let them scan the code before leaving this page.</p>
          <div className="qr-box mx-auto mt-3 w-64 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{state.url}</p>
        </div>
      ) : null}
    </form>
  );
}
