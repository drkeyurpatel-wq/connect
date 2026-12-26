import { notFound } from 'next/navigation';
import { ExternalLink, Star, TriangleAlert } from 'lucide-react';
import { RoomFacts } from '@/components/hq/Room';
import { SubHead } from '@/components/hq/Table';
import { btn, Chip, cx, Panel, PanelHead, TWO } from '@/components/hq/ui';
import { clock, dayMonth } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { REVIEW_PLATFORM as PLATFORM } from '@/lib/marketing';
import { replyFor } from '@/lib/review-reply';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { topicNames } from '@/lib/topics';
import { ReplyForm } from '../ReviewForms';

type Review = { id: string; centre_name: string; consultant_name: string | null; platform: string; rating: number; reviewer_name: string | null; review_text: string | null; reviewed_on: string; review_url: string | null; reply_text: string | null; replied_at: string | null; replied_by_name: string | null; needs_reply: boolean; topics: string[] | null; serious: string[] | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One review, with the reply that was posted, or a reply to start from. */
export default async function ReviewPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); const can = permissions.has('review.reply') || permissions.has('marketing.manage'); if (!ID.test(params.id) || (!permissions.has('review.reply') && !permissions.has('marketing.manage') && !permissions.has('marketing.view') && !permissions.has('survey.view'))) notFound();
  const { data } = await createClient().schema('crm').from('review_live').select('id, centre_name, consultant_name, platform, rating, reviewer_name, review_text, reviewed_on, review_url, reply_text, replied_at, replied_by_name, needs_reply, topics, serious').eq('id', params.id).maybeSingle();
  const r = data as Review | null; if (!r) notFound(); const site = PLATFORM[r.platform] ?? 'the site'; const at = place(r.centre_name) ?? null; const start = replyFor(r.rating, at, r.review_text);
  return (
    <>
      <SubHead back="Reviews" backTo="/marketing/reviews" title={r.reviewer_name ?? 'No name given'} note={<><span data-keep-words>{r.rating}</span> <span>{r.rating === 1 ? 'star on' : 'stars on'}</span> <span>{site}</span></>}>{r.needs_reply ? <Chip tone="bad">Waiting for a reply</Chip> : r.replied_at ? <Chip tone="good">Replied</Chip> : null}</SubHead>
      <div className={TWO}>
        <div className="min-w-0 space-y-3">
          <Panel><div className="p-3"><p className={cx('flex items-center gap-0.5', r.rating <= 3 ? 'text-red-700' : 'text-amber-500')} role="img" aria-label={`${r.rating} of 5 stars`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={cx('h-5 w-5', n <= r.rating ? 'fill-current' : 'text-slate-300')} aria-hidden />)}</p>
            {r.review_text ? <p className="mt-2 max-w-prose whitespace-pre-line break-words text-head leading-relaxed" data-keep-words>{r.review_text}</p> : <p className="mt-2 text-grid text-slate-600">Only stars, nothing written.</p>}</div>
            {r.rating <= 3 && r.serious && r.serious.length > 0 ? <p className="flex items-start gap-2 border-t border-line bg-red-50 px-3 py-2 text-grid text-red-900"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span><b className="font-semibold" data-keep-words>“{r.serious[0]}”</b> <span>can mean harm, a danger, or trouble with the law. Write it into the grievance register and tell the unit head before you reply.</span></span></p> : null}</Panel>
          <Panel><PanelHead title="Our reply" note={r.replied_at ? <span data-keep-words>{[`${dayMonth(r.replied_at)}, ${clock(r.replied_at)}`, r.replied_by_name].filter(Boolean).join(', ')}</span> : undefined} />
            <div className="p-3">{r.replied_at ? <p className="max-w-prose whitespace-pre-line break-words text-head leading-relaxed" data-keep-words>{r.reply_text}</p> : can ? <ReplyForm id={r.id} start={start.text} site={site} /> : <p className="text-grid text-slate-600">No reply yet.</p>}</div></Panel>
        </div>
        <aside className="space-y-3">
          <Panel><PanelHead title="This review" /><RoomFacts rows={[['Posted', <span key="d" data-keep-words>{dayMonth(r.reviewed_on)}</span>], ['Hospital', at ? <span key="c" data-keep-words>{at}</span> : null], ['About', topicNames(r.topics).length > 0 ? topicNames(r.topics).join(', ') : null], ['Doctor', r.consultant_name ? <span key="k" data-keep-words>{plain(r.consultant_name)}</span> : null]]} />{r.review_url ? <div className="border-t border-line p-3"><a href={r.review_url} target="_blank" rel="noopener noreferrer" className={cx(btn('plain', 'md'), 'w-full max-lg:h-11')}><span>Open it on {site}</span><ExternalLink className="h-4 w-4" aria-hidden /></a></div> : null}</Panel>
          {can && !r.replied_at ? <Panel><PanelHead title="Before you post" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>Everybody can read it. Never write that somebody was a patient here, nor what for, even when they say so themselves.</li><li>Do not argue. Ask them to call, and put it right in person.</li><li>Is it a complaint? Write it into the grievance register too.</li></ul></Panel> : null}
        </aside>
      </div>
    </>
  );
}
