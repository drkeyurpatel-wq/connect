import { notFound } from 'next/navigation';
import { Plus, Star } from 'lucide-react';
import { FilterBar } from '@/components/shared/FilterBar';
import Link from '@/components/shared/Link';
import { Bar, Find, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { SubHead, Table } from '@/components/hq/Table';
import { btn, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, plain } from '@/lib/line';
import { REVIEW_PLATFORM as PLATFORM } from '@/lib/marketing';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Review = { id: string; centre_name: string; consultant_name: string | null; platform: string; rating: number; reviewer_name: string | null; review_text: string | null; reviewed_on: string; replied_at: string | null; needs_reply: boolean };
type Summary = { centre_id: string; centre_name: string; reviews: number; average_rating: number; low: number; low_not_replied: number };

/** Public reviews of each hospital and doctor. Low ones without a reply come first. */
export default async function ReviewsPage({ searchParams }: { searchParams: { view?: string; q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff(); const add = permissions.has('review.reply') || permissions.has('marketing.manage');
  if (!permissions.has('review.reply') && !permissions.has('marketing.manage') && !permissions.has('marketing.view') && !permissions.has('survey.view')) notFound();
  const filters = getFilters(); const centre = role?.centre_id ?? filters.centre ?? null; const view = searchParams.view === 'all' || searchParams.view === 'low' ? searchParams.view : 'waiting'; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const crm = createClient().schema('crm');
  let list = crm.from('review_live').select('id, centre_name, consultant_name, platform, rating, reviewer_name, review_text, reviewed_on, replied_at, needs_reply', { count: 'exact' }).order('reviewed_on', { ascending: view === 'waiting' }).order('id').range(from, to);
  if (view === 'waiting') list = list.eq('needs_reply', true); if (view === 'low') list = list.lte('rating', 3);
  if (centre) list = list.eq('centre_id', centre); if (filters.consultant) list = list.eq('consultant_id', filters.consultant); if (q) list = list.or(anyHas(['reviewer_name', 'review_text', 'consultant_name'], q));
  let sums = crm.from('review_summary').select('centre_id, centre_name, reviews, average_rating, low, low_not_replied').order('centre_name'); if (centre) sums = sums.eq('centre_id', centre);
  const [found, sum] = await Promise.all([list, sums]); const each = (sum.data ?? []) as Summary[]; const all = (k: 'reviews' | 'low' | 'low_not_replied') => each.reduce((n, s) => n + s[k], 0);
  const at = (x: { view?: string; page?: number }) => addressOf('/marketing/reviews', { view: (x.view ?? view) === 'waiting' ? null : x.view ?? view, q, page: x.page });
  return (
    <div>
      <SubHead back="Campaigns" backTo="/marketing" title="Reviews" note={<span>Added by hand for now. A review of 3 stars or fewer needs a reply within 24 hours.</span>}>
        {add ? <Link href="/marketing/reviews/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Add a review</span></Link> : null}
      </SubHead>
      <div className="mt-3"><FilterBar fields={['consultant']} path="/marketing/reviews" /></div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <section className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 [&>form]:sm:ml-auto">
            <Seg label="Reviews" current={view} items={[{ key: 'waiting', label: 'Waiting for a reply', href: at({ view: 'waiting' }), n: all('low_not_replied'), late: true }, { key: 'low', label: '3 stars or fewer', href: at({ view: 'low' }), n: all('low') }, { key: 'all', label: 'All', href: at({ view: 'all' }), n: all('reviews') }]} />
            <Find path="/marketing/reviews" q={q} label="Name, doctor or words" keep={{ view: view === 'waiting' ? null : view }} />
          </div>
          {found.error && page === 0 ? <Failed /> : (
            <Table rows={(found.data ?? []) as Review[]} href={(r) => `/marketing/reviews/${r.id}`} none={q ? 'No review fits.' : view === 'waiting' ? 'No low review waits for a reply.' : 'No reviews yet.'} cols={[
              { key: 'r', label: 'Stars', cell: (r) => <span className={cx('inline-flex items-center gap-1 font-semibold tabular-nums', r.rating <= 3 && 'text-red-700')}>{r.rating}<Star className="h-3.5 w-3.5 fill-current" aria-hidden /><span className="sr-only">stars</span></span> },
              { key: 't', label: 'What was written', main: true, cell: (r) => <span className="block" data-keep-words><b className="font-semibold">{r.reviewer_name ?? '–'}</b><span className="line-clamp-2 break-words font-normal text-slate-700">{r.review_text ?? ''}</span></span> },
              { key: 'a', label: 'About', cell: (r) => <span data-keep-words>{plain(r.consultant_name) || place(r.centre_name)}{r.consultant_name && !centre ? <span className="block text-xs text-slate-500">{place(r.centre_name)}</span> : null}</span> },
              { key: 'w', label: 'Where', cell: (r) => <span><span data-keep-words>{PLATFORM[r.platform] ?? r.platform}</span><span className="block text-xs text-slate-500" data-keep-words>{dayMonth(r.reviewed_on)}</span></span> },
              { key: 's', label: 'Reply', right: true, cell: (r) => (r.replied_at ? <span className="text-emerald-700">Replied</span> : r.needs_reply ? <span className="font-semibold text-red-700">Waiting</span> : <span className="text-slate-500">None</span>) },
            ]} />)}
          <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
        </section>
        {each.length > 0 ? <Panel><PanelHead title="By hospital" /><ul className="divide-y divide-line text-grid">{each.map((s) => <li key={s.centre_id} className="flex items-baseline gap-2 px-3 py-2"><span className="min-w-0 flex-1"><b className="block truncate font-semibold" data-keep-words>{place(s.centre_name)}</b><span className="text-xs text-slate-600"><span data-keep-words>{s.reviews.toLocaleString('en-IN')}</span> <span>{s.reviews === 1 ? 'review' : 'reviews'}</span>{s.low_not_replied > 0 ? <span className="font-medium text-red-700">, <span data-keep-words>{s.low_not_replied}</span> <span>wait for a reply</span></span> : null}</span></span><span className="inline-flex items-center gap-1 text-num font-semibold tabular-nums">{Number(s.average_rating).toFixed(1)}<Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden /></span></li>)}</ul></Panel> : null}
      </div>
    </div>
  );
}
