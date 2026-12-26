'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Star } from 'lucide-react';
import { Foot, Group, Whole } from '@/components/hq/Office';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { btn, cx, field, TWO } from '@/components/hq/ui';
import { REVIEW_PLATFORM } from '@/lib/marketing';
import { addReview, recordReply, type ReviewState } from './actions';

type Option = { value: string; label: string };
const area = 'w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base xl:text-grid'; const STARS = ['', 'Very bad', 'Bad', 'In between', 'Good', 'Very good'];

/** A public review is written down by hand, until Google Business Profile is connected. */
export function ReviewForm({ centres, doctors, today, children }: { centres: Option[]; doctors: (Option & { centre: string | null })[]; today: string; children?: React.ReactNode }) {
  const [state, action] = useFormState<ReviewState, FormData>(addReview, {}); const v = state.values ?? {}; const [centre, setCentre] = useState(v.centre_id || (centres.length === 1 ? centres[0].value : '')); const [stars, setStars] = useState(Number(v.rating) || 0);
  return (
    <form action={action} className={TWO}>
      <div className="min-w-0 space-y-3">
        <Group title="The review">
          <Whole>
            <fieldset><legend className="mb-1 text-xs font-medium text-slate-600">Stars</legend><input type="hidden" hidden name="rating" value={stars || ''} />
              <div className="flex flex-wrap items-center gap-1.5">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={stars === n} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}`} onClick={() => setStars(n)} className={cx(btn('plain', 'md'), 'min-w-12 max-lg:h-11 lg:h-9', stars === n && '!border-brand !bg-brand !text-white')}><span className="tabular-nums">{n}</span><Star className="h-4 w-4 fill-current" aria-hidden /></button>)}<span className="ml-1 text-grid text-slate-700" aria-live="polite">{STARS[stars]}</span></div></fieldset>
          </Whole>
          <Whole><Field label="What they wrote (empty when there are only stars)"><textarea name="review_text" maxLength={2000} rows={4} defaultValue={v.review_text ?? ''} className={area} /></Field></Whole>
          <Field label="Name shown on the review"><input name="reviewer_name" maxLength={120} defaultValue={v.reviewer_name ?? ''} className={field} autoComplete="off" /></Field>
          <Field label="Where it was posted"><select name="platform" defaultValue={v.platform || 'google'} className={field}>{Object.entries(REVIEW_PLATFORM).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Day of the review"><input type="date" name="reviewed_on" required max={today} defaultValue={v.reviewed_on || today} className={field} /></Field>
          <Whole><Field label="Link to the review"><input name="review_url" type="url" maxLength={500} defaultValue={v.review_url ?? ''} placeholder="https://" className={field} /></Field></Whole>
        </Group>
        <Group title="What it is about" cols={2}>
          <Field label="Hospital"><select name="centre_id" required value={centre} onChange={(e) => setCentre(e.target.value)} className={field}>{centres.length === 1 ? null : <option value="" disabled>Pick a hospital</option>}{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
          <Field label="Doctor, when it is about one"><select key={centre} name="consultant_id" defaultValue={v.consultant_id ?? ''} className={field}><option value="">The hospital, not one doctor</option>{doctors.filter((d) => !centre || !d.centre || d.centre === centre).map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></Field>
        </Group>
        <Foot save="Add the review" error={state.error} off={!stars}>{!stars ? 'Pick the stars first.' : stars <= 3 ? 'The marketing head is asked to reply within a day.' : 'It counts in the numbers. A reply is welcome, but nobody is asked for one.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}

/** The reply is posted on the site itself and kept here. The text to start from can be changed freely. */
export function ReplyForm({ id, start, site }: { id: string; start: string; site: string }) {
  const [text, setText] = useState(start); const [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }); };
  return (
    <Act<ReviewState> action={recordReply} fields={{ id }} className="space-y-2.5">
      <Field label="1. Change this text until it fits, and copy it"><textarea name="reply_text" required minLength={10} maxLength={2000} rows={6} value={text} onChange={(e) => setText(e.target.value)} className={area} data-keep-words /></Field>
      <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={copy} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>{copied ? 'Copied' : 'Copy the text'}</button><span className="text-grid text-slate-700"><span>2. Post it on</span> <b className="font-semibold">{site}</b>. <span>3. Then tell the app:</span></span></div>
      <Go>I have posted this reply</Go>
    </Act>
  );
}
