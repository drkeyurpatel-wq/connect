import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';

/** On a lead: the call scripts for the call centre (and for this lead's speciality), one tap to open. */
export async function CallScripts({ specialityId }: { specialityId: string | null }) {
  let q = createClient().schema('crm').from('kb_article').select('id, title').eq('kind', 'script').in('desk', ['call_centre', 'any']).eq('active', true).is('deleted_at', null).order('display_order').limit(8);
  q = specialityId ? q.or(`speciality_id.is.null,speciality_id.eq.${specialityId}`) : q.is('speciality_id', null);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; title: string }[];
  if (!rows.length) return null;
  return (
    <section className="flex flex-wrap items-center gap-2">
      <span className="text-sm font-medium text-slate-600">Call scripts:</span>
      {rows.map((r) => <Link key={r.id} href={`/knowledge/${r.id}`} className="inline-flex min-h-9 items-center rounded-full border border-teal-200 bg-teal-50 px-3 text-sm font-medium text-teal-800 hover:bg-teal-100">{r.title}</Link>)}
    </section>
  );
}
