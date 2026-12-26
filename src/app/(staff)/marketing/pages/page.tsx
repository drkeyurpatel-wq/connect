import { Plus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Find } from '@/components/hq/List';
import { SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn, Chip, cx } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import type { CampaignData } from '@/lib/campaigns';
import { place } from '@/lib/line';
import { LANGUAGES, TEMPLATES, type Lang } from '@/lib/pages';
import { textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; slug: string; title: string; template: string; language: Lang; status: string; campaign_id: string; programme: { name: string } | null; centre: { name: string } | null; campaign: { centre_id: string | null } | null; opened?: number; leads?: number };

/** Every landing page, live ones first, with what came through it in the last 30 days. */
export default async function PagesList({ searchParams: s }: { searchParams: { q?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('marketing.view') && !permissions.has('marketing.manage')) notFound();
  const crm = createClient().schema('crm'); const q = textOf(s.q); const like = q.replace(/[%_\\,()]/g, ' ').trim();
  let ask = crm.from('landing_page').select('id, slug, title, template, language, status, campaign_id, programme:programme_id(name), centre:centre_id(name), campaign:campaign_id(centre_id)').is('deleted_at', null).order('status', { ascending: false }).order('updated_at', { ascending: false }).limit(500);
  if (like) ask = ask.or(`title.ilike.%${like}%,slug.ilike.%${like}%`);
  const [got, numbers] = await Promise.all([ask, permissions.has('marketing.view') ? crm.rpc('campaigns', { p: {} }) : null]);
  const by = new Map(((numbers?.data as CampaignData | null)?.rows ?? []).map((r) => [r.key, r])); const rows = ((got.data ?? []) as unknown as Row[]).map((r) => ({ ...r, opened: by.get(`c:${r.campaign_id}`)?.opened ?? 0, leads: by.get(`c:${r.campaign_id}`)?.leads ?? 0 }));
  const cols: TCol<Row>[] = [
    { key: 'page', label: 'Page', main: true, cell: (r) => <><b className="font-semibold" data-keep-words>{r.title}</b><span className="block text-xs text-slate-500" data-keep-words>/p/{r.slug}</span></> },
    { key: 'state', label: 'State', w: 90, cell: (r) => <Chip tone={r.status === 'published' ? 'good' : undefined}>{r.status === 'published' ? 'Live' : 'Draft'}</Chip> }, { key: 'kind', label: 'Kind', w: 170, cell: (r) => <span>{TEMPLATES[r.template]?.label ?? 'Page'}</span> },
    { key: 'lang', label: 'Language', w: 110, cell: (r) => <span>{LANGUAGES[r.language] ?? r.language}</span> }, { key: 'for', label: 'For', w: 190, cell: (r) => (r.programme ? <span data-keep-words>{r.programme.name}</span> : r.campaign?.centre_id ? <span data-keep-words>{place(r.centre?.name)}</span> : <span>All hospitals</span>) },
    { key: 'opened', label: 'Opened, 30 days', w: 130, right: true, cell: (r) => <span className="tabular-nums" data-keep-words>{(r.opened ?? 0).toLocaleString('en-IN')}</span> }, { key: 'leads', label: 'Enquiries, 30 days', w: 140, right: true, cell: (r) => <span className="tabular-nums" data-keep-words>{(r.leads ?? 0).toLocaleString('en-IN')}</span> },
  ];
  return (
    <div>
      <SubHead back="Campaigns" backTo="/marketing" title="Landing pages" note="What patients see when they tap the ad">
        <Find path="/marketing/pages" q={q} label="Title or address" />
        {permissions.has('marketing.manage') ? <Link href="/marketing/pages/new" className={cx(btn('main'), 'h-11 md:h-8')}><Plus className="h-4 w-4" aria-hidden /><span>New page</span></Link> : null}
      </SubHead>
      {got.error ? <div className="mt-3"><Failed /></div> : <Table cols={cols} rows={rows} href={(r) => `/marketing/pages/${r.id}`} none={q ? 'No page fits this search.' : 'No page yet. Make the first one with New page.'} />}
    </div>
  );
}
