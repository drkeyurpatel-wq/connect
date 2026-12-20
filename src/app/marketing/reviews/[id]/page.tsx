import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { ReplyForm } from '../ReviewForms';
import { REVIEW_PLATFORM as PLATFORM } from '@/lib/marketing';

type Review = { id: string; centre_name: string; consultant_name: string | null; platform: string; rating: number; reviewer_name: string | null; review_text: string | null; reviewed_on: string; review_url: string | null; reply_text: string | null; replied_at: string | null; replied_by_name: string | null; needs_reply: boolean };

/** One review, with the reply that was posted. */
export default async function ReviewPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('review_live').select('id, centre_name, consultant_name, platform, rating, reviewer_name, review_text, reviewed_on, review_url, reply_text, replied_at, replied_by_name, needs_reply').eq('id', params.id).maybeSingle();
  const r = data as Review | null;
  if (!r) notFound();
  const can = permissions.has('review.reply') || permissions.has('marketing.manage');
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/marketing/reviews" className="text-sm font-medium text-brand">‹ Reviews</Link>
      <section className={`mt-2 rounded-xl border bg-white p-4 ${r.needs_reply ? 'border-red-300' : 'border-slate-200'}`}>
        <h1 className={`text-2xl font-semibold ${r.rating <= 3 ? 'text-red-700' : ''}`}>{r.rating} ★</h1>
        <p className="mt-1 text-sm text-slate-700">{PLATFORM[r.platform] ?? r.platform} · {formatDateIST(`${r.reviewed_on}T12:00:00+05:30`)} · {r.centre_name}{r.consultant_name ? ` · ${r.consultant_name}` : ''}</p>
        <p className="mt-1 text-sm text-slate-700">{r.reviewer_name ?? 'No name given'}</p>
        {r.review_text ? <p className="mt-3 whitespace-pre-line break-words text-base">{r.review_text}</p> : <p className="mt-3 text-sm text-slate-600">Stars only, nothing written.</p>}
        {r.review_url ? <a href={r.review_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Open the review</a> : null}
      </section>
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold">Reply</h2>
        {r.replied_at ? (
          <>
            <p className="mt-2 whitespace-pre-line break-words text-base">{r.reply_text}</p>
            <p className="mt-2 text-sm text-slate-600">Recorded {formatDateTimeIST(r.replied_at)}{r.replied_by_name ? ` by ${r.replied_by_name}` : ''}</p>
          </>
        ) : can ? (
          <>
            <p className="mt-1 text-sm text-slate-700">Post your reply on {PLATFORM[r.platform] ?? 'the site'} first, then paste it here. This app does not post it for you yet.</p>
            <div className="mt-3"><ReplyForm id={r.id} /></div>
          </>
        ) : <p className="mt-2 text-sm text-slate-600">No reply recorded yet.</p>}
      </section>
    </StaffShell>
  );
}
