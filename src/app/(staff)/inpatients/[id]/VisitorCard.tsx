import { clock, dayWord } from '@/lib/due';
import { maskMobile } from '@/lib/format';
import { createClient } from '@/lib/supabase/server';
import { IssuePassForm, StopPassButton } from '../../visitors/VisitorForms';

type Pass = { id: string; kind: string; name: string; mobile: string | null; relation: string | null; short_code: string; inside: boolean; last_in_at: string | null };

/** Passes for the attendant and for visitors: who has one, who is inside, and a new one. */
export async function VisitorCard({ stayId, canIssue, inHospital }: { stayId: string; canIssue: boolean; inHospital: boolean }) {
  const { data } = await createClient().schema('crm').from('visitor_pass').select('id, kind, name, mobile, relation, short_code, inside, last_in_at')
    .eq('admission_id', stayId).is('stopped_at', null).is('deleted_at', null).gt('expires_at', new Date().toISOString()).order('kind').order('created_at', { ascending: false });
  const passes = (data ?? []) as Pass[];
  return (
    <section id="visitors" className="grid scroll-mt-20 gap-x-10 gap-y-4 lg:grid-cols-2">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">Passes for the gate</h2>
        {passes.length === 0 ? <p className="mt-1 text-base text-slate-600">No pass given yet.</p> : (
          <ul className="mt-1 divide-y divide-slate-200 border-b border-slate-200">{passes.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-base">
              <span className="min-w-0"><span className="block font-semibold"><span data-keep-words>{p.name}</span>, <span>{p.kind === 'attendant' ? 'attendant, any time' : 'visitor, today only'}</span></span>
                <span className="block text-slate-600"><span data-keep-words>{[p.relation, p.mobile ? maskMobile(p.mobile) : null].filter(Boolean).join(', ')}</span>{p.relation || p.mobile ? ', ' : ''}<span>code</span> <b className="font-mono" data-keep-words>{p.short_code}</b></span>
                {p.inside && p.last_in_at ? <span className="block font-medium text-teal-800"><span>Inside since</span> <span data-keep-words>{dayWord(p.last_in_at)}, {clock(p.last_in_at)}</span></span> : null}</span>
              {canIssue ? <StopPassButton stayId={stayId} passId={p.id} /> : null}</li>))}</ul>)}
      </div>
      {canIssue && inHospital ? <div className="min-w-0"><details className="rounded-lg border border-slate-300 bg-white p-4"><summary className="min-h-8 cursor-pointer text-lg font-semibold">Give a pass</summary><div className="mt-4"><IssuePassForm stayId={stayId} hasAttendant={passes.some((p) => p.kind === 'attendant')} /></div></details></div> : null}
    </section>
  );
}
