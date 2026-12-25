'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFormState, useFormStatus } from 'react-dom';
import { formatRupees } from '@/lib/format';
import { LOYALTY_AREAS } from '@/lib/loyalty';
import { changeCard, issueCard, makeCardLink, previewBill, recordBill, type CardLinkState, type LoyaltyState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
type Tier = { id: string; name: string; yearly_fee_paise: number; max_members: number; blurb: string };

function Submit({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' | 'danger' }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-700' : 'border border-slate-300 bg-white';
  return <button type="submit" disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? 'Saving…' : label}</button>;
}
function Message({ state }: { state: LoyaltyState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.saved}</p>;
  return null;
}
const rupees = (p: number) => formatRupees(p).replace('₹', '');

/** New card: pick the tier (its benefits are shown), confirm the fee and receipt, and whether family joins. */
export function IssueForm({ personId, tiers, household }: { personId: string; tiers: Tier[]; household: number }) {
  const [state, action] = useFormState<LoyaltyState, FormData>(issueCard, {});
  const [tierId, setTierId] = useState(tiers[0]?.id ?? '');
  const tier = tiers.find((t) => t.id === tierId);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="person_id" value={personId} />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Tier</legend>
        {tiers.map((t) => (
          <label key={t.id} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${tierId === t.id ? 'border-brand bg-teal-50' : 'border-slate-200 bg-white'}`}>
            <input type="radio" name="tier_id" value={t.id} checked={tierId === t.id} onChange={() => setTierId(t.id)} className="mt-1 h-5 w-5" />
            <span>
              <span className="block text-base font-semibold">{t.name} · {formatRupees(t.yearly_fee_paise)} a year</span>
              <span className="block text-sm text-slate-700">{t.blurb}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="block text-sm font-medium">Fee paid (₹)
        <input key={tierId} name="fee" inputMode="decimal" defaultValue={tier ? rupees(tier.yearly_fee_paise) : ''} className={field} />
      </label>
      <label className="block text-sm font-medium">Receipt number
        <input name="receipt" maxLength={60} className={field} placeholder="From the billing counter" />
      </label>
      {household > 1 ? (
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" name="add_family" defaultChecked className="h-6 w-6" />
          <span>{`Add the ${household - 1} family member${household - 1 === 1 ? '' : 's'} on this record (up to ${tier?.max_members ?? 0} people in all)`}</span>
        </label>
      ) : <p className="text-sm text-slate-600">No family is linked on this record yet. Family with the same mobile number join the record by themselves; they can be added to the card later.</p>}
      <Submit label="Issue the card" />
      <Message state={state} />
    </form>
  );
}

/** A bill at the desk: shows the discount, free visit and points before saving. */
export function BillForm({ cardId, members, freeConsultsLeft, freeChecksLeft, points }: {
  cardId: string; members: { id: string; name: string }[]; freeConsultsLeft: number; freeChecksLeft: number; points: number;
}) {
  const router = useRouter();
  const [person, setPerson] = useState(members[0]?.id ?? '');
  const [area, setArea] = useState('opd');
  const [amount, setAmount] = useState('');
  const [useFree, setUseFree] = useState('');
  const [redeem, setRedeem] = useState('');
  const [billRef, setBillRef] = useState('');
  const [preview, setPreview] = useState<Record<string, number | string | null> | null>(null);
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const input = { card: cardId, person, area, amount, useFree, points: redeem };
  const freeOption = area === 'opd' && freeConsultsLeft > 0 ? 'consult' : area === 'health_check' && freeChecksLeft > 0 ? 'health_check' : '';

  function reset() { setPreview(null); setMessage(null); }
  async function check() {
    setBusy(true); setMessage(null);
    const r = await previewBill(input);
    setBusy(false);
    if (r.error) { setPreview(null); setMessage({ bad: true, text: r.error }); return; }
    setPreview(r.result ?? null);
  }
  async function save() {
    setBusy(true); setMessage(null);
    const r = await recordBill({ ...input, billRef });
    setBusy(false);
    if (r.error) { setMessage({ bad: true, text: r.error }); return; }
    const res = r.result ?? {};
    setMessage({ bad: false, text: `Saved. The patient pays ${formatRupees(Number(res.payable_paise))} and earns ${res.points_earned} points.${res.moved_up_to ? ` The card has moved up to ${res.moved_up_to}.` : ''}` });
    setPreview(null); setAmount(''); setRedeem(''); setUseFree(''); setBillRef('');
    router.refresh();
  }
  return (
    <div className="space-y-3">
      {members.length > 1 ? (
        <label className="block text-sm font-medium">Patient
          <select value={person} onChange={(e) => { setPerson(e.target.value); reset(); }} className={field}>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
      ) : null}
      <label className="block text-sm font-medium">Bill for
        <select value={area} onChange={(e) => { setArea(e.target.value); setUseFree(''); reset(); }} className={field}>
          {LOYALTY_AREAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Bill amount before discount (₹)
        <input value={amount} onChange={(e) => { setAmount(e.target.value); reset(); }} inputMode="decimal" placeholder="For example 1,500" className={field} />
      </label>
      {freeOption ? (
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input type="checkbox" checked={useFree === freeOption} onChange={(e) => { setUseFree(e.target.checked ? freeOption : ''); reset(); }} className="h-6 w-6" />
          Use a free {freeOption === 'consult' ? `consult (${freeConsultsLeft} left)` : `health check (${freeChecksLeft} left)`}
        </label>
      ) : null}
      {points > 0 ? (
        <label className="block text-sm font-medium">Points to spend (card has {points})
          <input value={redeem} onChange={(e) => { setRedeem(e.target.value.replace(/[^0-9]/g, '')); reset(); }} inputMode="numeric" placeholder="0" className={field} />
        </label>
      ) : null}
      <label className="block text-sm font-medium">Bill number (optional)
        <input value={billRef} onChange={(e) => setBillRef(e.target.value)} maxLength={60} className={field} />
      </label>
      {!preview ? (
        <button type="button" onClick={check} disabled={busy} className="h-12 w-full rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold disabled:opacity-60">
          {busy ? 'Working out…' : 'Work out what they pay'}
        </button>
      ) : (
        <div className="rounded-xl border border-teal-200 bg-teal-50 p-4">
          <dl className="grid grid-cols-2 gap-y-1 text-base">
            <dt>Bill</dt><dd className="text-right">{formatRupees(Number(preview.amount_paise))}</dd>
            <dt>{useFree ? 'Free visit' : `Discount (${preview.discount_pct}%)`}</dt><dd className="text-right">− {formatRupees(Number(preview.discount_paise))}</dd>
            {Number(preview.points_redeemed) > 0 ? <><dt>{preview.points_redeemed} points</dt><dd className="text-right">− {formatRupees(Number(preview.points_value_paise))}</dd></> : null}
            <dt className="text-lg font-semibold">Patient pays</dt><dd className="text-right text-lg font-semibold">{formatRupees(Number(preview.payable_paise))}</dd>
            <dt className="text-slate-700">Points earned</dt><dd className="text-right text-slate-700">{preview.points_earned}</dd>
          </dl>
          <button type="button" onClick={save} disabled={busy} className="mt-3 h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">
            {busy ? 'Saving…' : 'Save the bill on the card'}
          </button>
        </div>
      )}
      {message ? <p role={message.bad ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-sm ${message.bad ? 'bg-red-50 text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p> : null}
    </div>
  );
}

/** One change to the card: renew, tier, cancel, member, points. Each is its own small form. */
export function ChangeForm({ cardId, step, tiers, defaultTierId, children, label, tone }: {
  cardId: string; step: 'renew' | 'tier' | 'cancel' | 'add' | 'remove' | 'points'; tiers?: Tier[]; defaultTierId?: string;
  children?: React.ReactNode; label: string; tone?: 'main' | 'quiet' | 'danger';
}) {
  const [state, action] = useFormState<LoyaltyState, FormData>(changeCard, {});
  const [tierId, setTierId] = useState(defaultTierId ?? tiers?.[0]?.id ?? '');
  const tier = tiers?.find((t) => t.id === tierId);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="card_id" value={cardId} />
      <input type="hidden" hidden name="step" value={step} />
      {tiers && (step === 'renew' || step === 'tier') ? (
        <label className="block text-sm font-medium">Tier
          <select name="tier_id" value={tierId} onChange={(e) => setTierId(e.target.value)} className={field}>
            {tiers.map((t) => <option key={t.id} value={t.id}>{t.name} · {formatRupees(t.yearly_fee_paise)} a year</option>)}
          </select>
        </label>
      ) : null}
      {step === 'renew' ? (
        <>
          <label className="block text-sm font-medium">Fee paid (₹)
            <input key={tierId} name="fee" inputMode="decimal" defaultValue={tier ? rupees(tier.yearly_fee_paise) : ''} className={field} />
          </label>
          <label className="block text-sm font-medium">Receipt number<input name="receipt" maxLength={60} className={field} /></label>
        </>
      ) : null}
      {step === 'tier' ? (
        <>
          <label className="block text-sm font-medium">Amount paid for the change (₹, leave empty if none)
            <input name="fee" inputMode="decimal" className={field} />
          </label>
          <label className="block text-sm font-medium">Receipt number<input name="receipt" maxLength={60} className={field} /></label>
        </>
      ) : null}
      {step === 'cancel' ? (
        <label className="block text-sm font-medium">Why is it cancelled
          <input name="reason" required minLength={3} maxLength={300} className={field} placeholder="For example: family asked, refund given" />
        </label>
      ) : null}
      {step === 'points' ? (
        <>
          <label className="block text-sm font-medium">Points (use a minus sign to take away)
            <input name="points" inputMode="numeric" required className={field} placeholder="For example 50 or -20" />
          </label>
          <label className="block text-sm font-medium">Why<input name="note" required minLength={3} maxLength={300} className={field} /></label>
        </>
      ) : null}
      {children}
      <Submit label={label} tone={tone} />
      <Message state={state} />
    </form>
  );
}

/** The patient's own card link, shown once with a QR code. */
export function CardLinkForm({ cardId, hasLink }: { cardId: string; hasLink: boolean }) {
  const [state, action] = useFormState<CardLinkState, FormData>(makeCardLink, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="card_id" value={cardId} />
      <Submit tone="quiet" label={hasLink || state.url ? 'Make a new card link (the old one stops working)' : 'Make the patient’s card link'} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.url && state.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Ready. This is shown only now: send it to the family on WhatsApp or let them scan the code. It works while the card is in use.</p>
          <div className="mx-auto mt-3 w-64 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{state.url}</p>
        </div>
      ) : null}
    </form>
  );
}
