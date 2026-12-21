import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { AddLine, LineForm, StartVersion, UseVersion } from './CardForms';

type Card = { id: string; version: number; name: string; status: 'draft' | 'active' | 'retired'; activated_at: string | null };
type Item = { id: string; scorecard_id: string; kind: 'criterion' | 'critical'; label: string; weight: number; display_order: number };

/** The call quality scorecard. The version in use is never edited: a change is made on a new version, which then replaces it. */
export default async function ScorecardPage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('call.scorecard');
  const crm = createClient().schema('crm');
  const [{ data: cardRows }, { data: itemRows }] = can ? await Promise.all([
    crm.from('call_scorecard').select('id, version, name, status, activated_at').is('deleted_at', null).order('version', { ascending: false }),
    crm.from('call_scorecard_item').select('id, scorecard_id, kind, label, weight, display_order').is('deleted_at', null).order('display_order'),
  ]) : [{ data: [] }, { data: [] }];
  const cards = (cardRows ?? []) as Card[];
  const items = (itemRows ?? []) as Item[];
  const active = cards.find((c) => c.status === 'active') ?? null;
  const draft = cards.find((c) => c.status === 'draft') ?? null;
  const of = (id: string, kind: Item['kind']) => items.filter((i) => i.scorecard_id === id && i.kind === kind);
  const draftSum = draft ? of(draft.id, 'criterion').reduce((t, i) => t + i.weight, 0) : 0;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/settings" className="text-sm font-medium text-brand">← Settings</Link>
      <h1 className="mt-2 text-xl font-semibold">Call scorecard</h1>
      {!can ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change the scorecard.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-600">What each answered call is checked against. Every score remembers the version it was made with.</p>
          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-base font-semibold">In use now{active ? `: version ${active.version}` : ''}</h2>
            {active ? (
              <>
                <p className="text-xs text-slate-500">Since {formatDateIST(active.activated_at)}</p>
                <ul className="mt-2 divide-y divide-slate-100">
                  {of(active.id, 'criterion').map((i) => (
                    <li key={i.id} className="flex items-start justify-between gap-3 py-2 text-sm"><span>{i.label}</span><span className="shrink-0 font-semibold">{i.weight}</span></li>
                  ))}
                </ul>
                <h3 className="mt-3 text-sm font-semibold text-red-900">Critical fails (score becomes 0)</h3>
                <ul className="mt-1 list-disc pl-5 text-sm text-slate-800">{of(active.id, 'critical').map((i) => <li key={i.id}>{i.label}</li>)}</ul>
              </>
            ) : <p className="mt-2 text-sm text-slate-600">No version is in use. Calls cannot be scored until one is.</p>}
          </section>

          <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-base font-semibold">{draft ? `Next version: ${draft.version} (not in use yet)` : 'Change the scorecard'}</h2>
            {draft ? (
              <>
                <p className={`mt-1 text-sm ${draftSum === 100 ? 'text-emerald-700' : 'text-red-700'}`}>The weights add up to {draftSum}. They must add up to 100.</p>
                <div className="mt-3 space-y-2">
                  {of(draft.id, 'criterion').map((i) => <LineForm key={i.id} scorecardId={draft.id} line={i} />)}
                  <AddLine scorecardId={draft.id} kind="criterion" />
                </div>
                <h3 className="mt-4 text-sm font-semibold text-red-900">Critical fails</h3>
                <div className="mt-2 space-y-2">
                  {of(draft.id, 'critical').map((i) => <LineForm key={i.id} scorecardId={draft.id} line={i} />)}
                  <AddLine scorecardId={draft.id} kind="critical" />
                </div>
                <div className="mt-4"><UseVersion scorecardId={draft.id} /></div>
                <p className="mt-2 text-xs text-slate-500">Calls already scored keep their score and the version it was made with.</p>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-slate-600">This makes a copy of the version in use. You change the copy, then put it into use.</p>
                <div className="mt-3"><StartVersion /></div>
              </>
            )}
          </section>
          {cards.some((c) => c.status === 'retired') ? (
            <p className="mt-3 text-xs text-slate-500">Earlier versions kept: {cards.filter((c) => c.status === 'retired').map((c) => c.version).join(', ')}.</p>
          ) : null}
        </>
      )}
    </StaffShell>
  );
}
