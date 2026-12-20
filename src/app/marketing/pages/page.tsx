import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { LANGUAGES, TEMPLATES, type Lang } from '@/lib/pages';
import { StaffShell } from '@/components/staff/StaffShell';

type Row = { id: string; slug: string; title: string; template: string; language: Lang; status: string; campaign_id: string; programme: { name: string } | null; centre: { name: string } | null };

/** Every landing page, live ones first. */
export default async function PagesList() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('marketing.view') || permissions.has('marketing.manage');
  const { data } = can
    ? await createClient().schema('crm').from('landing_page').select('id, slug, title, template, language, status, campaign_id, programme:programme_id(name), centre:centre_id(name)').is('deleted_at', null).order('status', { ascending: false }).order('updated_at', { ascending: false })
    : { data: [] };
  const rows = (data ?? []) as unknown as Row[];
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing" className="text-sm font-medium text-brand">‹ Marketing</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Pages</h1>
        {permissions.has('marketing.manage') ? <Link href="/marketing/pages/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Make a page</Link> : null}
      </div>
      <p className="mt-1 text-sm text-slate-700">Pages the public can open, each with a form. Enquiries land in the lead inbox with the page as their campaign.</p>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include marketing pages.</p>
        : rows.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No pages yet.</p> : (
          <ul className="mt-4 space-y-2">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/marketing/pages/${r.id}`} className="block rounded-xl border border-slate-200 bg-white p-4">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="break-words text-base font-semibold">{r.title}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.status === 'published' ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-800'}`}>{r.status === 'published' ? 'Live' : 'Draft'}</span>
                  </span>
                  <span className="block text-sm text-slate-600">{TEMPLATES[r.template]?.label ?? 'Page'} · {LANGUAGES[r.language] ?? r.language} · {r.programme?.name ?? r.centre?.name ?? ''}</span>
                  <span className="block break-all text-sm text-slate-600">/p/{r.slug}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </StaffShell>
  );
}
