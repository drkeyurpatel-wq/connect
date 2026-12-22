import { createClient } from '@/lib/supabase/server';
import { formatDateTimeIST, maskMobile } from '@/lib/format';
import { kindText } from '@/lib/family';
import { AddFamilyForm, FamilyLinkForm, PostUpdateForm, StopFamilyButton } from '../FamilyForms';

type Contact = { id: string; name: string; relation: string; mobile: string; language: string };
type Update = { id: string; kind: string; note: string | null; source: string; created_at: string };

/** The stay's family updates: who gets them, the family link, sending an update, and what was sent. */
export async function FamilyCard({ stayId, canSend, home }: { stayId: string; canSend: boolean; home: boolean }) {
  const crm = createClient().schema('crm');
  const [c, u, l] = await Promise.all([
    crm.from('family_contact').select('id, name, relation, mobile, language').eq('admission_id', stayId).eq('active', true).is('deleted_at', null).order('created_at'),
    crm.from('family_update').select('id, kind, note, source, created_at').eq('admission_id', stayId).is('deleted_at', null).order('created_at', { ascending: false }).limit(20),
    crm.from('family_link').select('id, uses').eq('admission_id', stayId).is('revoked_at', null).gt('expires_at', new Date().toISOString()).limit(1).maybeSingle(),
  ]);
  const contacts = (c.data ?? []) as Contact[]; const updates = (u.data ?? []) as Update[];
  const link = l.data as { id: string; uses: number } | null;
  return (
    <section id="family" className="card scroll-mt-20 p-4">
      <h2 className="text-base font-semibold">Family updates</h2>
      {contacts.length === 0 ? <p className="mt-1 text-sm text-slate-600">No family member added yet. Add one so they get updates.</p> : (
        <ul className="mt-2 space-y-2">
          {contacts.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="font-medium">{x.name}</span><span className="text-slate-600">{x.relation} · {maskMobile(x.mobile)} · {x.language === 'gu' ? 'Gujarati' : x.language === 'hi' ? 'Hindi' : 'English'}</span>
              {canSend && !home ? <StopFamilyButton stayId={stayId} contactId={x.id} /> : null}
            </li>
          ))}
        </ul>
      )}
      {link ? <p className="mt-2 text-xs text-slate-600">The family link has been opened {link.uses} time{link.uses === 1 ? '' : 's'}.</p> : null}
      {canSend && !home ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {contacts.length ? <div><h3 className="mb-2 text-sm font-semibold">Send an update</h3><PostUpdateForm stayId={stayId} /></div> : null}
          <div className="space-y-4">
            <div><h3 className="mb-2 text-sm font-semibold">Add a family member</h3><AddFamilyForm stayId={stayId} /></div>
            {contacts.length ? <div><h3 className="mb-2 text-sm font-semibold">The family&apos;s link</h3><FamilyLinkForm stayId={stayId} hasLink={!!link} /></div> : null}
          </div>
        </div>
      ) : null}
      {updates.length ? (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Sent so far</h3>
          <ol className="mt-2 space-y-2">
            {updates.map((x) => (
              <li key={x.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                <span className="font-medium">{kindText(x.kind)}</span>{x.source === 'auto' ? <span className="text-slate-500"> · sent by itself</span> : null}
                {x.note ? <span className="block text-slate-700">{x.note}</span> : null}
                <span className="block text-xs text-slate-500">{formatDateTimeIST(x.created_at)}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
