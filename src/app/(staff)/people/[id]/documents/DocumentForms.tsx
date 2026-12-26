'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { DropBox } from '@/components/hq/SheetBox';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { btn, cx, field } from '@/components/hq/ui';
import { ShowOnce } from '@/components/line/ShowOnce';
import { DOCUMENT_KINDS, DOCUMENT_MAX_BYTES, DOCUMENT_TYPES } from '@/lib/documents';
import { linkAsk } from '@/lib/stay-links';
import { createClient } from '@/lib/supabase/browser';
import { addDocument, documentSlot, makeDocumentLink, type DocLinkState } from '../../document-actions';

const named = (n: string) => n.replace(/\.[A-Za-z0-9]+$/, '').replace(/[_-]+/g, ' ').slice(0, 160);
/** Sends one file straight from this phone or computer to the private store, then puts it on the patient's record. */
export function DocumentUpload({ personId, centreId }: { personId: string; centreId: string }) {
  const router = useRouter(); const [file, setFile] = useState<File | null>(null); const [kind, setKind] = useState('report'); const [title, setTitle] = useState(''); const [shared, setShared] = useState(true); const [busy, setBusy] = useState(false); const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null); const [round, setRound] = useState(0);
  async function send() {
    const bad = (text: string) => { setBusy(false); setSaid({ bad: true, text }); };
    if (!file) return bad('Choose the file: a PDF or a photo.'); if (!DOCUMENT_TYPES.includes(file.type)) return bad('Only PDF files and photos (JPG, PNG, WEBP) can be added.');
    if (file.size > DOCUMENT_MAX_BYTES) return bad('The file is bigger than 20 MB.'); if (title.trim().length < 2) return bad('Give the document a name.');
    setBusy(true); setSaid(null); const slot = await documentSlot(personId, centreId, file.name); if (!slot.ok) return bad(slot.error);
    const { error } = await createClient().storage.from('patient-documents').uploadToSignedUrl(slot.path, slot.token, file, { contentType: file.type }); if (error) return bad('The file could not be sent. Check the network and try again.');
    const done = await addDocument(personId, { path: slot.path, kind, title, shared }); if (done.error) return bad(done.error);
    setBusy(false); setSaid({ bad: false, text: shared ? 'Added. The patient can see it on their link.' : 'Added for staff only.' }); setTitle(''); setFile(null); setRound((n) => n + 1); router.refresh();
  }
  return (
    <div className="space-y-3">
      <DropBox key={round} accept="application/pdf,image/jpeg,image/png,image/webp" note="PDF or photo, up to 20 MB." onFiles={(f) => { const x = f[0] ?? null; setFile(x); setSaid(null); if (x && !title) setTitle(named(x.name)); }} chosen={file ? <span data-keep-words>{file.name}</span> : undefined} />
      {file ? <><div className="grid gap-3 sm:grid-cols-2"><Field label="What is it?"><select value={kind} onChange={(e) => setKind(e.target.value)} className={field}>{DOCUMENT_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Name the patient will see"><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="For example: Blood test 12 Dec" className={field} /></Field></div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-grid xl:min-h-8"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="h-5 w-5 accent-teal-700 xl:h-4 xl:w-4" /><span className="font-medium">Show it to the patient on their link</span></label>
        <button type="button" onClick={() => void send()} disabled={busy} className={cx(btn('main', 'md'), 'w-full max-lg:h-11')}>{busy ? 'Sending' : 'Add the document'}</button></> : null}
      {said ? <p role={said.bad ? 'alert' : 'status'} className={cx('text-grid font-medium', said.bad ? 'text-red-800' : 'text-emerald-800')}>{said.text}</p> : null}
    </div>
  );
}

/** The patient's documents link: shown once with a code, or stopped. */
export function DocumentLinkForm({ personId, live, phone, language }: { personId: string; live: boolean; phone: string | null; language: string | null }) {
  return (
    <Act<DocLinkState> action={makeDocumentLink} fields={{ person: personId }} className="space-y-2.5">{(s) => { const on = !s.stopped && (live || Boolean(s.url)); return (<>
      {s.stopped ? <p role="status" className="text-grid font-medium">The link is stopped. The patient cannot open it any more.</p> : null}
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr} send={{ phone, text: linkAsk(language, 'documents', s.url) }}>Ready for 30 days. It is shown only now: let the patient scan it, or send it.</ShowOnce> : null}
      <div className="flex flex-wrap gap-2"><Go kind={on ? 'plain' : 'main'} wide={false}>{on ? 'Make a new link' : 'Make the patient’s link'}</Go>{on ? <Go kind="plain" wide={false} name="stop" value="yes">Stop the link</Go> : null}</div>
      {on ? <p className="text-xs text-slate-600">With a new one, the link from before stops working.</p> : null}</>); }}
    </Act>
  );
}
