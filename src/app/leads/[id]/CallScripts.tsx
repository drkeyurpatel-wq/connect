import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';

/** On a lead: the call scripts for the call centre (and for this lead's speciality), one tap to open. */
export async function CallScripts({ specialityId }: { specialityId: string | null }) {
  let q = createClient().schema('crm').from('kb_article').select('id, title').eq('kind', 'script').in('desk', ['call_centre', 'any']).eq('active', true).is('deleted_at', null).order('display_order').limit(8);
  q = specialityId ? q.or(`speciality_id.is.null,speciality_id.eq.${specialityId}`) : q.is('speciality_id', null);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; title: string }[];
  if (!rows.length) return null;
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">Call scripts</h2>
      <ul className="mt-2 space-y-1">{rows.map((r) => <li key={r.id}><Link href={`/knowledge/${r.id}`} className="inline-flex min-h-11 items-center text-sm font-medium text-brand">{r.title}</Link></li>)}</ul>
    </section>
  );
}
