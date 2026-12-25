import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { KB_DESK, KB_KIND } from '@/lib/knowledge';
import { StaffShell } from '@/components/staff/StaffShell';
import { KbBody } from '@/components/staff/KbBody';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One knowledge-base article, in large type for reading on a call. */
export default async function KnowledgeArticlePage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').from('kb_article').select('id, kind, desk, title, situation, body, reviewed, updated_at').eq('id', params.id).is('deleted_at', null).maybeSingle();
  const a = data as { id: string; kind: string; desk: string; title: string; situation: string | null; body: string; reviewed: boolean; updated_at: string } | null;
  if (!a) notFound();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/knowledge" className="text-sm font-medium text-brand">‹ Knowledge base</Link>
      <article className="mt-2 card max-w-2xl p-5">
        <p className="text-xs font-medium text-slate-600">{KB_KIND[a.kind]} · {KB_DESK[a.desk]}</p>
        <h1 className="mt-1 page-title">{a.title}</h1>
        {a.situation ? <p className="mt-1 text-sm text-slate-700">When: {a.situation}</p> : null}
        {!a.reviewed ? <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Draft: not yet checked by the team lead.</p> : null}
        <div className="mt-4"><KbBody body={a.body} /></div>
        <p className="mt-4 text-xs text-slate-500">Last changed {formatDateIST(a.updated_at)}.{permissions.has('masters.manage') ? <> <Link href={`/settings/knowledge/${a.id}`} className="text-brand">Change this article</Link></> : null}</p>
      </article>
    </StaffShell>
  );
}
