import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { REVIEW_PLATFORM as PLATFORM } from '@/lib/marketing';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Review = { id: string; centre_name: string; consultant_name: string | null; platform: string; rating: number; reviewer_name: string | null; review_text: string | null; reviewed_on: string; replied_at: string | null; needs_reply: boolean };
type Summary = { centre_id: string; centre_name: string; reviews: number; average_rating: number; low: number; low_not_replied: number };

/** Public reviews of each centre and doctor. Low ones that have no reply come first. */
export default async function ReviewsPage({ searchParams }: { searchParams: { view?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canAdd = permissions.has('review.reply') || permissions.has('marketing.manage');
  const canSee = canAdd || permissions.has('marketing.view') || permissions.has('survey.view');
  const filters = getFilters();
  const view = searchParams.view === 'all' ? 'all' : 'waiting';
  const crm = createClient().schema('crm');
  let rows: Review[] = []; let summary: Summary[] = [];
  if (canSee) {
    let q = crm.from('review_live').select('id, centre_name, consultant_name, platform, rating, reviewer_name, review_text, reviewed_on, replied_at, needs_reply').order('reviewed_on', { ascending: false }).limit(200);
    if (view === 'waiting') q = q.eq('needs_reply', true);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    let sq = crm.from('review_summary').select('centre_id, centre_name, reviews, average_rating, low, low_not_replied').order('centre_name');
    if (filters.centre) sq = sq.eq('centre_id', filters.centre);
    const [r, s] = await Promise.all([q, sq]);
    rows = (r.data ?? []) as Review[]; summary = (s.data ?? []) as Summary[];
  }
  const tab = (key: string, label: string) => <Link href={`/marketing/reviews?view=${key}`} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${view === key ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{label}</Link>;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing" className="text-sm font-medium text-brand">‹ Marketing</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Reviews</h1>
        {canAdd ? <Link href="/marketing/reviews/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Add review</Link> : null}
      </div>
      <p className="mt-1 text-sm text-slate-700">Reviews are added by hand for now. A review of 3 stars or fewer makes a task to reply within 24 hours.</p>
      {!canSee ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include reviews.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'consultant']} path="/marketing/reviews" /></div>
          {summary.length > 0 ? (
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {summary.map((s) => (
                <li key={s.centre_id} className="rounded-xl border border-slate-200 bg-white p-3">
                  <span className="block text-sm font-semibold">{s.centre_name}</span>
                  <span className="block text-2xl font-semibold">{Number(s.average_rating).toFixed(1)} ★</span>
                  <span className="block text-sm text-slate-700">{s.reviews} {s.reviews === 1 ? 'review' : 'reviews'} · {s.low} of 3 stars or fewer · {s.low_not_replied} waiting for a reply</span>
                </li>
              ))}
            </ul>
          ) : null}
          <nav className="mt-4 flex flex-wrap gap-2" aria-label="Which reviews">{tab('waiting', 'Waiting for a reply')}{tab('all', 'All reviews')}</nav>
          {rows.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{view === 'waiting' ? 'No low review is waiting for a reply.' : 'No reviews yet.'}</p> : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/marketing/reviews/${r.id}`} className={`block rounded-xl border bg-white p-4 ${r.needs_reply ? 'border-red-300' : 'border-slate-200'}`}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`text-lg font-semibold ${r.rating <= 3 ? 'text-red-700' : ''}`}>{r.rating} ★</span>
                      <span className="text-sm text-slate-700">{PLATFORM[r.platform] ?? r.platform} · {formatDateIST(`${r.reviewed_on}T12:00:00+05:30`)} · {r.centre_name}{r.consultant_name ? ` · ${r.consultant_name}` : ''}</span>
                    </span>
                    {r.review_text ? <span className="mt-1 block break-words text-base">{r.review_text.slice(0, 200)}</span> : null}
                    <span className="mt-1 block text-sm text-slate-600">{r.reviewer_name ?? 'No name'} · {r.replied_at ? 'Replied' : r.needs_reply ? 'Waiting for a reply' : 'No reply recorded'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
