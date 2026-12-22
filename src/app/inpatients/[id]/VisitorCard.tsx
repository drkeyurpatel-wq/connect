import { createClient } from '@/lib/supabase/server';
import { formatDateTimeIST, maskMobile } from '@/lib/format';
import { IssuePassForm, StopPassButton } from '../../visitors/VisitorForms';

type Pass = { id: string; kind: string; name: string; mobile: string | null; relation: string | null; short_code: string; inside: boolean; last_in_at: string | null; created_at: string };

/** The stay's attendant and visitor passes: who has one, who is inside, and making a new one. */
export async function VisitorCard({ stayId, canIssue, inHospital }: { stayId: string; canIssue: boolean; inHospital: boolean }) {
  const { data } = await createClient().schema('crm').from('visitor_pass').select('id, kind, name, mobile, relation, short_code, inside, last_in_at, created_at')
    .eq('admission_id', stayId).is('stopped_at', null).is('deleted_at', null).gt('expires_at', new Date().toISOString()).order('kind').order('created_at', { ascending: false });
  const passes = (data ?? []) as Pass[];
  return (
    <section id="visitors" className="card scroll-mt-20 p-4">
      <h2 className="text-base font-semibold">Attendant and visitor passes</h2>
      {passes.length === 0 ? <p className="mt-1 text-sm text-slate-600">No pass given yet.</p> : (
        <ul className="mt-2 space-y-2">
          {passes.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${p.kind === 'attendant' ? 'bg-teal-100 text-teal-900' : 'bg-slate-100 text-slate-800'}`}>{p.kind === 'attendant' ? 'Attendant' : 'Visitor today'}</span>
              <span className="font-medium">{p.name}</span>
              <span className="text-slate-600">{[p.relation, p.mobile ? maskMobile(p.mobile) : null, `code ${p.short_code}`].filter(Boolean).join(' · ')}</span>
              <span className={p.inside ? 'font-medium text-emerald-700' : 'text-slate-600'}>{p.inside ? `inside since ${formatDateTimeIST(p.last_in_at!)}` : 'not inside'}</span>
              {canIssue ? <StopPassButton stayId={stayId} passId={p.id} /> : null}
            </li>
          ))}
        </ul>
      )}
      {canIssue && inHospital ? <details className="mt-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-medium text-brand">Give a pass</summary><div className="mt-2"><IssuePassForm stayId={stayId} hasAttendant={passes.some((p) => p.kind === 'attendant')} /></div></details> : null}
    </section>
  );
}
