import { createClient } from '@/lib/supabase/server';
import { formatDateIST } from '@/lib/format';
import { documentKind } from '@/lib/documents';
import { changeDocument } from '../../document-actions';
import { DocumentLinkForm, DocumentUpload } from './DocumentForms';

type Doc = { id: string; kind: string; title: string; shared: boolean; size_bytes: number | null; created_at: string };

const size = (b: number | null) => (b == null ? '' : b >= 1048576 ? ` · ${(b / 1048576).toFixed(1)} MB` : ` · ${Math.max(1, Math.round(b / 1024))} KB`);

/** Patient 360 card: the patient's reports, summaries and bills, which of them the patient can see, and their link. */
export async function DocumentsCard({ personId, centreId, canManage, open }: { personId: string; centreId: string; canManage: boolean; open: boolean }) {
  const crm = createClient().schema('crm');
  const [{ data: docRows }, { data: linkRows }] = await Promise.all([
    crm.from('patient_document').select('id, kind, title, shared, size_bytes, created_at').eq('person_id', personId).is('deleted_at', null).order('created_at', { ascending: false }),
    canManage
      ? crm.from('document_link').select('created_at, expires_at, uses, revoked_at').eq('person_id', personId).is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1)
      : Promise.resolve({ data: [] }),
  ]);
  const docs = (docRows ?? []) as Doc[];
  const live = ((linkRows ?? []) as { created_at: string; expires_at: string; uses: number }[])[0] ?? null;
  return (
    <section id="documents" className="card scroll-mt-20 p-4">
      <h2 className="mb-3 text-base font-semibold">Documents</h2>
      {docs.length === 0 ? <p className="text-sm text-slate-600">No documents yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {docs.map((d) => (
            <li key={d.id} className="py-2 text-sm">
              <a href={`/people/${personId}/documents/${d.id}`} target="_blank" rel="noopener" className="block font-medium text-brand">{d.title}</a>
              <span className="block text-slate-600">{documentKind(d.kind)} · {formatDateIST(d.created_at)}{size(d.size_bytes)} · {d.shared ? 'Patient can see it' : 'Staff only'}</span>
              {canManage && open ? (
                <span className="mt-1 flex flex-wrap gap-2">
                  <form action={changeDocument}>
                    <input type="hidden" hidden name="document" value={d.id} /><input type="hidden" hidden name="person" value={personId} />
                    <input type="hidden" hidden name="step" value={d.shared ? 'unshare' : 'share'} />
                    <button type="submit" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium">{d.shared ? 'Hide from patient' : 'Show to patient'}</button>
                  </form>
                  <form action={changeDocument}>
                    <input type="hidden" hidden name="document" value={d.id} /><input type="hidden" hidden name="person" value={personId} />
                    <input type="hidden" hidden name="step" value="remove" />
                    <button type="submit" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-red-700">Take off the record</button>
                  </form>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canManage && open ? (
        <>
          <details className="mt-4 rounded-lg border border-slate-200 p-3">
            <summary className="cursor-pointer text-base font-semibold">Add a document</summary>
            <div className="mt-3"><DocumentUpload personId={personId} centreId={centreId} /></div>
          </details>
          <div className="mt-4">
            <p className="mb-2 text-sm text-slate-700">
              {live ? `The patient has a link, made ${formatDateIST(live.created_at)}, working until ${formatDateIST(live.expires_at)}, opened ${live.uses} time${live.uses === 1 ? '' : 's'}.` : 'The patient opens their shared documents from a link on their phone. No sign-in is needed.'}
            </p>
            <DocumentLinkForm personId={personId} live={live} />
          </div>
        </>
      ) : null}
    </section>
  );
}
