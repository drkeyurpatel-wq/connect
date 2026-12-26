import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { cx, Panel, PanelHead } from '@/components/hq/ui';
import { dayMonth } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { AddLine, LineForm, StartVersion, UseVersion } from './CardForms';

type Card = { id: string; version: number; name: string; status: 'draft' | 'active' | 'retired'; activated_at: string | null };
type Item = { id: string; scorecard_id: string; kind: 'criterion' | 'critical'; label: string; weight: number; display_order: number };
const sub = 'border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700';

/** The call quality scorecard. The version in use is never edited: a change is made on a new version, which then replaces it. */
export default async function ScorecardPage() {
  const { permissions } = await requireStaff(); if (!permissions.has('call.scorecard')) notFound(); const crm = createClient().schema('crm');
  const [{ data: cardRows }, { data: itemRows }] = await Promise.all([
    crm.from('call_scorecard').select('id, version, name, status, activated_at').is('deleted_at', null).order('version', { ascending: false }),
    crm.from('call_scorecard_item').select('id, scorecard_id, kind, label, weight, display_order').is('deleted_at', null).order('display_order').order('id'),
  ]);
  const cards = (cardRows ?? []) as Card[]; const items = (itemRows ?? []) as Item[]; const active = cards.find((c) => c.status === 'active') ?? null; const draft = cards.find((c) => c.status === 'draft') ?? null; const old = cards.filter((c) => c.status === 'retired');
  const of = (id: string, kind: Item['kind']) => items.filter((i) => i.scorecard_id === id && i.kind === kind); const sum = draft ? of(draft.id, 'criterion').reduce((t, i) => t + i.weight, 0) : 0;
  return (
    <>
      <SubHead back="Settings" backTo="/settings" title="Call scorecard" note="What each call is checked against. Every score remembers the version it was made with." />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <Panel><PanelHead title="In use now" note={active ? <><span>Version</span> <span data-keep-words>{active.version}</span>{active.activated_at ? <>, <span>since</span> <span data-keep-words>{dayMonth(active.activated_at)}</span></> : null}</> : undefined} />
          {active ? <><p className={cx(sub, 'flex justify-between')}><span>What is checked</span><span>Points</span></p><ul className="divide-y divide-line text-grid">{of(active.id, 'criterion').map((i) => <li key={i.id} className="flex items-baseline justify-between gap-3 px-3 py-1.5"><span>{i.label}</span><span className="shrink-0 font-semibold tabular-nums" data-keep-words>{i.weight}</span></li>)}</ul>
            <p className={cx(sub, 'border-t text-red-800')}>Critical mistakes: the score becomes 0</p><ul className="divide-y divide-line text-grid">{of(active.id, 'critical').map((i) => <li key={i.id} className="px-3 py-1.5">{i.label}</li>)}</ul></> : <p className="p-3 text-grid text-slate-600">No version is in use. Calls cannot be scored until one is.</p>}
        </Panel>
        <Panel><PanelHead title={draft ? 'Next version' : 'Change it'} note={draft ? <><span>Version</span> <span data-keep-words>{draft.version}</span>, <span>not in use yet</span></> : undefined}>{draft ? <span className={cx('text-grid font-semibold tabular-nums', sum === 100 ? 'text-emerald-800' : 'text-red-700')}><span data-keep-words>{sum}</span> <span>of 100 points</span></span> : null}</PanelHead>
          {draft ? <><p className={cx(sub, 'flex justify-between')}><span>What is checked</span><span>Points</span></p><div className="divide-y divide-line">{of(draft.id, 'criterion').map((i) => <LineForm key={`${i.id}${i.label}${i.weight}`} scorecardId={draft.id} line={i} />)}<AddLine scorecardId={draft.id} kind="criterion" /></div>
            <p className={cx(sub, 'border-t text-red-800')}>Critical mistakes</p><div className="divide-y divide-line">{of(draft.id, 'critical').map((i) => <LineForm key={`${i.id}${i.label}`} scorecardId={draft.id} line={i} />)}<AddLine scorecardId={draft.id} kind="critical" /></div>
            <div className="border-t border-line p-3">{sum === 100 ? <UseVersion scorecardId={draft.id} /> : <p className="text-grid font-medium text-red-800">The points must add up to 100 before this version can be used.</p>}<p className="mt-2 text-xs text-slate-600">Calls that were scored already keep their score.</p></div></>
            : <div className="space-y-3 p-3 text-grid"><p className="text-slate-700">A copy of the version in use is made. You change the copy and then put it in use; until then nothing changes for anybody.</p><StartVersion /></div>}
        </Panel>
      </div>
      {old.length > 0 ? <p className="mt-3 text-xs text-slate-600"><span>Earlier versions are kept:</span> <span data-keep-words>{old.map((c) => c.version).join(', ')}</span></p> : null}
    </>
  );
}
