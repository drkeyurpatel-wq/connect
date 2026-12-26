import { FileText } from 'lucide-react';
import { Sure, Tap } from '@/components/hq/step-parts';
import { btn, Chip, Panel, PanelHead } from '@/components/hq/ui';
import { documentKind } from '@/lib/documents';
import { dayMonth } from '@/lib/due';
import { createClient } from '@/lib/supabase/server';
import { changeDocument } from '../../document-actions';
import { DocumentLinkForm, DocumentUpload } from './DocumentForms';

type Doc = { id: string; kind: string; title: string; shared: boolean; size_bytes: number | null; created_at: string }; type Live = { created_at: string; expires_at: string; uses: number };
const size = (b: number | null) => (b == null ? null : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`); const small = `${btn('quiet')} max-lg:h-11`;

/** Reports, summaries and bills on the chart: which of them the patient can see, how one is added, and the patient's own link. */
export async function DocumentsCard({ personId, centreId, canManage, open, phone, language }: { personId: string; centreId: string; canManage: boolean; open: boolean; phone: string | null; language: string | null }) {
  const crm = createClient().schema('crm');
  const [{ data: docRows, count }, { data: linkRows }] = await Promise.all([
    crm.from('patient_document').select('id, kind, title, shared, size_bytes, created_at', { count: 'exact' }).eq('person_id', personId).is('deleted_at', null).order('created_at', { ascending: false }).limit(100),
    canManage ? crm.from('document_link').select('created_at, expires_at, uses, revoked_at').eq('person_id', personId).is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1) : Promise.resolve({ data: [] })]);
  const docs = (docRows ?? []) as Doc[]; const live = ((linkRows ?? []) as Live[])[0] ?? null; const may = canManage && open;
  return (
    <div className="space-y-3">
      <div id="documents" className="scroll-mt-20"><Panel><PanelHead title="Documents" note={count ? <span data-keep-words>{count}</span> : undefined} />
        {docs.length === 0 ? <p className="px-3 py-5 text-center text-grid text-slate-600">No documents yet.</p> : (
          <ul className="divide-y divide-line text-grid">{docs.map((d) => <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5"><FileText className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="min-w-0 flex-1 basis-44"><a href={`/people/${personId}/documents/${d.id}`} target="_blank" rel="noopener" className="block break-words font-semibold text-teal-800 underline-offset-4 hover:underline" data-keep-words>{d.title}</a><span className="block text-xs text-slate-600"><span>{documentKind(d.kind)}</span>, <span data-keep-words>{[dayMonth(d.created_at), size(d.size_bytes)].filter(Boolean).join(', ')}</span></span></span>
            <Chip tone={d.shared ? 'good' : 'none'}>{d.shared ? 'Patient can see it' : 'Only staff'}</Chip>{may ? <span className="flex flex-wrap gap-1"><Tap action={changeDocument} fields={{ document: d.id, person: personId, step: d.shared ? 'unshare' : 'share' }} className={small}>{d.shared ? 'Hide it' : 'Show it'}</Tap><Sure action={changeDocument} fields={{ document: d.id, person: personId, step: 'remove' }} ask="The document leaves the record, for staff and for the patient." yes="Take it off" className={`${small} text-red-800`}>Take off</Sure></span> : null}</li>)}</ul>)}
        {may ? <div className="border-t border-line p-3"><DocumentUpload personId={personId} centreId={centreId} /></div> : null}</Panel></div>
      {may ? <Panel><PanelHead title="On the patient’s phone" /><div className="space-y-3 p-3"><p className="text-grid text-slate-700">{live ? <><span>A link works until</span> <span data-keep-words>{dayMonth(live.expires_at)}</span>. {live.uses > 0 ? <><span>The patient opened it</span> <span data-keep-words>{live.uses}</span> <span>{live.uses === 1 ? 'time.' : 'times.'}</span></> : <span>The patient has not opened it yet.</span>}</> : 'The patient opens the documents they may see from a link, without signing in.'}</p><DocumentLinkForm personId={personId} live={Boolean(live)} phone={phone} language={language} /></div></Panel> : null}
    </div>
  );
}
