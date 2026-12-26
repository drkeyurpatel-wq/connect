import { ArrowLeft, Pencil } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { KbBody } from '@/components/staff/KbBody';
import { Failed } from '@/components/line/Slip';
import { formatDateIST } from '@/lib/format';
import { deskForRole, KB_DESK, KB_KIND, KB_KINDS } from '@/lib/knowledge';
import { addressOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { Find, ListHead } from './List';
import { Seg } from './Seg';
import { btn, Chip, cx, Panel } from './ui';

type Row = { id: string; kind: string; desk: string; title: string; situation: string | null; reviewed: boolean };
type Article = Row & { body: string; updated_at: string; task_codes: string[] };

/** What to say and how things are done: the list on the left, the open article on the right. On a phone the article has a page of its own. */
export async function Knowledge({ q: asked, kind: k, open }: { q?: string; kind?: string; open?: string }) {
  const { role, permissions } = await requireStaff(); const crm = createClient().schema('crm');
  const q = (asked ?? '').trim().slice(0, 60); const kind = k && KB_KIND[k] ? k : ''; const mine = deskForRole(role?.role_code);
  let list = crm.from('kb_article').select('id, kind, desk, title, situation, reviewed').eq('active', true).is('deleted_at', null).order('display_order').order('id').limit(1000);
  if (kind) list = list.eq('kind', kind);
  if (q.length >= 2) { const s = q.replace(/[%_,()]/g, ' '); list = list.or(`title.ilike.%${s}%,body.ilike.%${s}%,situation.ilike.%${s}%`); }
  if (role?.centre_id) list = list.or(`centre_id.is.null,centre_id.eq.${role.centre_id}`);
  const { data, error } = await list; if (error) return <><ListHead title="Call scripts and rules" /><Failed /></>;
  const rows = (data ?? []) as Row[]; const groups = mine ? [{ name: 'For your desk', rows: rows.filter((r) => r.desk === mine) }, { name: 'For everyone', rows: rows.filter((r) => r.desk === 'any') }, { name: 'Other desks', rows: rows.filter((r) => r.desk !== mine && r.desk !== 'any') }] : KB_KINDS.map(([key, name]) => ({ name, rows: rows.filter((r) => r.kind === key) }));
  // On a computer something is always open: what was asked for, or the first one of the list.
  const id = open ?? groups.find((g) => g.rows.length > 0)?.rows[0].id; let a: Article | null = null; let used: string[] = [];
  if (id) {
    const got = await crm.from('kb_article').select('id, kind, desk, title, situation, reviewed, body, updated_at, task_codes').eq('id', id).is('deleted_at', null).maybeSingle(); a = got.data as Article | null; if (!a && open) notFound();
    if (a && (a.task_codes ?? []).length > 0) used = (((await crm.from('task_type').select('name').in('code', a.task_codes)).data ?? []) as { name: string }[]).map((t) => t.name);
  }
  const keep = { q: q || null, kind: kind || null }; const at = (x: string) => addressOf(`/knowledge/${x}`, keep);
  return (
    <>
      <div className={cx(open && 'hidden lg:block')}><ListHead title="Call scripts and rules" note="What to say on a call, answers for patients, hospital rules and how things are done in the app.">{permissions.has('masters.manage') ? <Link href="/settings/knowledge" className={btn()}><Pencil className="h-3.5 w-3.5" aria-hidden /><span>Add or change</span></Link> : null}</ListHead></div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div className={cx('min-w-0 space-y-2', open && 'hidden lg:block')}>
          <Find path="/knowledge" q={q} label="Fasting, cashless, upset patient, visiting hours" keep={{ kind: kind || null }} />
          <Seg label="Kind" current={kind} items={[{ key: '', label: 'All', href: addressOf('/knowledge', { q: q || null }) }, ...KB_KINDS.map(([key]) => ({ key, label: KB_SHORT[key], href: addressOf('/knowledge', { q: q || null, kind: key }) }))]} />
          {rows.length === 0 ? <Panel className="px-4 py-8 text-center text-grid text-slate-600">Nothing found. Try another word.</Panel> : (
            <Panel className="overflow-hidden lg:max-h-[calc(100vh-13rem)] lg:overflow-y-auto">
              {groups.filter((g) => g.rows.length > 0).map((g) => (
                <section key={g.name}><h2 className="sticky top-0 z-10 border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">{g.name}</h2>
                  <ul>{g.rows.map((r) => <li key={r.id} className="border-b border-line last:border-0"><Link href={at(r.id)} aria-current={a?.id === r.id ? 'page' : undefined} className={cx('block px-3 py-2', a?.id === r.id ? 'lg:bg-teal-50 lg:shadow-[inset_3px_0_0_#0f766e]' : 'hover:bg-slate-50')}><span className="flex items-start gap-2"><span className="min-w-0 flex-1 text-head font-semibold">{r.title}</span>{r.reviewed ? null : <Chip>Draft</Chip>}</span>{r.situation ? <span className="block text-xs leading-snug text-slate-600">{r.situation}</span> : null}</Link></li>)}</ul></section>
              ))}
            </Panel>
          )}
        </div>
        {a ? (
          <Panel className={cx('min-w-0', !open && 'hidden lg:block')}>
            <article className="px-4 py-4 md:px-6 md:py-5">
              {open ? <Link href={addressOf('/knowledge', keep)} className="mb-2 inline-flex min-h-11 items-center gap-1 text-grid font-medium text-teal-800 hover:underline lg:hidden"><ArrowLeft className="h-3.5 w-3.5" aria-hidden /><span>All scripts and rules</span></Link> : null}
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600"><span>{KB_KIND[a.kind]}</span><Chip>{KB_DESK[a.desk]}</Chip></p>
              <h2 className="mt-1 text-xl font-semibold tracking-tight">{a.title}</h2>
              {a.situation ? <p className="mt-0.5 text-grid text-slate-700"><span>When:</span> <span>{a.situation}</span></p> : null}
              {a.reviewed ? null : <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-grid text-amber-950">Draft: not checked by the team lead yet.</p>}
              <div className="mt-4 max-w-[70ch]"><KbBody body={a.body} /></div>
              <footer className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-slate-600">
                {used.length > 0 ? <span><span>Shown in the panel for:</span> <span>{used.join(', ')}</span></span> : null}<span><span>Last changed</span> <span data-keep-words>{formatDateIST(a.updated_at)}</span></span>
                {permissions.has('masters.manage') ? <Link href={`/settings/knowledge/${a.id}`} className="ml-auto font-medium text-teal-800 hover:underline">Change this article</Link> : null}
              </footer>
            </article>
          </Panel>
        ) : null}
      </div>
    </>
  );
}
/** Short names for the row of filters. */
const KB_SHORT: Record<string, string> = { script: 'Calls', answer: 'Answers', rule: 'Rules', howto: 'How to' };
