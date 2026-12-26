import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { KB_DESK, KB_KIND, deskForRole } from '@/lib/knowledge';
import { StaffShell } from '@/components/staff/StaffShell';

type A = { id: string; kind: string; desk: string; title: string; situation: string | null; reviewed: boolean };

/** Knowledge base: call scripts, answers for patients, hospital rules and how-tos, with search. */
export default async function KnowledgePage({ searchParams }: { searchParams: { q?: string; kind?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  const kind = Object.keys(KB_KIND).includes(searchParams.kind ?? '') ? searchParams.kind! : '';
  let query = createClient().schema('crm').from('kb_article').select('id, kind, desk, title, situation, reviewed').eq('active', true).is('deleted_at', null).order('display_order').limit(1000);
  if (kind) query = query.eq('kind', kind);
  if (q.length >= 2) { const s = q.replace(/[%_,()]/g, ' '); query = query.or(`title.ilike.%${s}%,body.ilike.%${s}%,situation.ilike.%${s}%`); }
  if (role?.centre_id) query = query.or(`centre_id.is.null,centre_id.eq.${role.centre_id}`);
  const { data } = await query;
  const myDesk = deskForRole(role?.role_code);
  const rows = ((data ?? []) as A[]).sort((a, b) => Number(b.desk === myDesk) - Number(a.desk === myDesk));
  const href = (k: string) => `/knowledge?${new URLSearchParams({ ...(q ? { q } : {}), ...(k ? { kind: k } : {}) })}`;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Knowledge base</h1>
        {permissions.has('masters.manage') ? <Link href="/settings/knowledge" className="ml-auto text-sm font-medium text-brand">Add or change articles</Link> : null}
      </div>
      <form className="mt-3 flex gap-2">
        {kind ? <input type="hidden" hidden name="kind" value={kind} /> : null}
        <input name="q" defaultValue={q} placeholder="Search: fasting, cashless, upset, visiting…" className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base" />
        <button type="submit" className="h-12 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Search</button>
      </form>
      <nav className="mt-3 flex flex-wrap gap-2">
        {[['', 'All'], ...Object.entries(KB_KIND)].map(([k, l]) => <Link key={k || 'all'} href={href(k)} className={`inline-flex h-11 items-center rounded-lg px-3 text-sm font-medium ${kind === k ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{l}</Link>)}
      </nav>
      {rows.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">Nothing found{q ? ` for "${q}"` : ''}. Try another word.</p> : (
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {rows.map((a) => (
            <li key={a.id}><Link href={`/knowledge/${a.id}`} className="card block h-full p-4 hover:border-brand">
              <span className="text-xs font-medium text-slate-600">{KB_KIND[a.kind]} · {KB_DESK[a.desk]}{a.desk === myDesk ? ' (your desk)' : ''}{a.reviewed ? '' : ' · draft'}</span>
              <span className="mt-1 block text-base font-semibold text-brand">{a.title}</span>
              {a.situation ? <span className="mt-1 block text-sm text-slate-700">{a.situation}</span> : null}
            </Link></li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
