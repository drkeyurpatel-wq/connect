import { clock, dayWord } from '@/lib/due';
import { kindText } from '@/lib/family';
import { maskMobile } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { AddFamilyForm, FamilyLinkForm, PostUpdateForm, StopFamilyButton } from '../FamilyForms';

type Contact = { id: string; name: string; relation: string; mobile: string; language: string };
type Update = { id: string; kind: string; note: string | null; source: string; created_at: string };
const box = 'rounded-lg border border-slate-300 bg-white p-4'; const summary = 'min-h-8 cursor-pointer text-lg font-semibold'; const LANGUAGE: Record<string, string> = { gu: 'Gujarati', hi: 'Hindi', en: 'English' };

/** What the family is told: who gets it, one box to send today's words, and what was sent before. */
export async function FamilyCard({ stayId, personId, canSend, home }: { stayId: string; personId: string; canSend: boolean; home: boolean }) {
  const crm = createClient().schema('crm');
  const [c, u, l] = await Promise.all([
    crm.from('family_contact').select('id, name, relation, mobile, language').eq('admission_id', stayId).eq('active', true).is('deleted_at', null).order('created_at'),
    crm.from('family_update').select('id, kind, note, source, created_at').eq('admission_id', stayId).is('deleted_at', null).order('created_at', { ascending: false }).limit(20),
    crm.from('family_link').select('id, uses').eq('admission_id', stayId).is('revoked_at', null).gt('expires_at', new Date().toISOString()).limit(1).maybeSingle(),
  ]);
  const contacts = (c.data ?? []) as Contact[]; const updates = (u.data ?? []) as Update[]; const link = l.data as { id: string; uses: number } | null; const can = canSend && !home;
  return (
    <section id="family" className="grid scroll-mt-20 gap-x-10 gap-y-6 lg:grid-cols-2">
      <div className="min-w-0 space-y-5">
        {can && contacts.length > 0 ? <div className="rounded-lg border-2 border-teal-700 p-4"><h2 className="mb-4 text-lg font-semibold">Tell the family how the patient is</h2><PostUpdateForm stayId={stayId} personId={personId} /></div> : null}
        <div>
          <h2 className="text-lg font-semibold">Who gets the news</h2>
          {contacts.length === 0 ? <p className="mt-1 text-base text-slate-600">Nobody yet. Add someone from the family, and they are told when the patient goes to theatre, comes out, moves or may go home.</p> : (
            <ul className="mt-1 divide-y divide-slate-200 border-b border-slate-200">{contacts.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-base"><span className="min-w-0"><span className="block font-semibold" data-keep-words>{x.name}, {x.relation}</span><span className="text-slate-600"><span data-keep-words>{maskMobile(x.mobile)}</span>, <span>{LANGUAGE[x.language] ?? x.language}</span></span></span>{can ? <StopFamilyButton stayId={stayId} contactId={x.id} /> : null}</li>))}</ul>)}
        </div>
        {can ? <details open={contacts.length === 0} className={box}><summary className={summary}>Add someone from the family</summary><div className="mt-4"><AddFamilyForm stayId={stayId} /></div></details> : null}
        {can && contacts.length > 0 ? <details className={box}><summary className={summary}>The family’s own page</summary><div className="mt-4 space-y-4">{link ? <p className="text-base text-slate-600"><span>Opened</span> {link.uses} <span>times</span></p> : null}<FamilyLinkForm stayId={stayId} hasLink={!!link} /></div></details> : null}
      </div>
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">What they were told</h2>
        {updates.length === 0 ? <p className="mt-1 text-base text-slate-600">Nothing yet.</p> : (
          <ol className="mt-1 divide-y divide-slate-200 border-b border-slate-200">{updates.map((x) => <li key={x.id} className="py-2.5 text-base"><span className="font-semibold">{kindText(x.kind)}</span>{x.note ? <span className="block break-words" data-keep-words>{x.note}</span> : null}<span className="block text-slate-600"><span data-keep-words>{dayWord(x.created_at)}, {clock(x.created_at)}</span>{x.source === 'auto' ? <>, <span>sent by itself</span></> : null}</span></li>)}</ol>)}
      </div>
    </section>
  );
}
