'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Act, Field, field, Go, Line, Rupees } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import { ShowOnce } from '@/components/line/ShowOnce';
import { formatRupees } from '@/lib/format';
import { LOYALTY_AREAS, TIER_GIVES, type TierRow } from '@/lib/loyalty';
import { linkAsk } from '@/lib/stay-links';
import { changeCard, issueCard, makeCardLink, previewBill, recordBill, type CardLinkState } from './actions';

export type Tier = TierRow & { id: string; name: string; yearly_fee_paise: number };

/** A new card: the tiers stand side by side with all they give, then the fee, the receipt and the family. */
export function IssueForm({ personId, tiers, household }: { personId: string; tiers: Tier[]; household: number }) {
  const [id, setId] = useState(tiers[0]?.id ?? ''); const tier = tiers.find((t) => t.id === id) ?? tiers[0]; const rest = household - 1;
  return (
    <Act action={issueCard} fields={{ person_id: personId, tier_id: id }} className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="overflow-hidden rounded-lg border border-line bg-white">
        <table className="w-full table-fixed text-grid">
          <caption className="sr-only">The cards side by side</caption>
          <thead><tr className="border-b border-line align-top">
            <th scope="col" className="w-[31%] px-3 py-2.5 text-left font-medium text-slate-600 sm:w-[34%]"><span>Which card?</span></th>
            {tiers.map((t) => <th key={t.id} scope="col" className={cx('p-0 text-left font-normal', id === t.id && 'bg-teal-50')}>
              <label className={cx('flex h-full min-h-16 cursor-pointer flex-col gap-0.5 border-t-4 px-2.5 py-2 sm:px-3', id === t.id ? 'border-brand' : 'border-transparent hover:bg-slate-50')}>
                <span className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-1.5"><input type="radio" name="pick" checked={id === t.id} onChange={() => setId(t.id)} className="h-4 w-4 shrink-0" /><b className="text-head font-semibold leading-tight" data-keep-words>{t.name}</b></span>
                <span className="text-xs text-slate-700"><b className="text-grid font-semibold" data-keep-words>{formatRupees(t.yearly_fee_paise)}</b> <span>a year</span></span></label></th>)}</tr></thead>
          <tbody>{TIER_GIVES.map(([label, of]) => { const v = tiers.map(of); return v.every((x) => x === null) ? null : (
            <tr key={label} className="border-b border-line last:border-0"><th scope="row" className="px-3 py-1.5 text-left font-normal text-slate-700">{label}</th>
              {tiers.map((t, i) => <td key={t.id} className={cx('px-2.5 py-1.5 tabular-nums sm:px-3', id === t.id ? 'bg-teal-50 font-semibold' : '')}>{v[i] === null ? <span className="text-slate-400">–</span> : v[i] === 'Yes' ? <span>Yes</span> : <span data-keep-words>{v[i]}</span>}</td>)}</tr>); })}</tbody>
        </table>
      </div>
      <div className="space-y-3 rounded-lg border border-line bg-white p-3">
        <Rupees key={id} label="Fee paid" value={tier?.yearly_fee_paise} name="fee" />
        <Field label="Receipt number from the billing counter"><input name="receipt" maxLength={60} autoComplete="off" className={field} /></Field>
        {rest > 0 ? <label className="flex min-h-11 items-center gap-2.5 text-grid"><input type="checkbox" name="add_family" defaultChecked className="h-5 w-5 shrink-0" /><span><span>Put the family on this record on the card too</span> <span className="text-slate-600" data-keep-words>({Math.min(rest, (tier?.max_members ?? 1) - 1)})</span></span></label>
          : <p className="text-xs text-slate-600">No family is on this record yet. Whoever shares the mobile number joins the record, and can be put on the card later.</p>}
        <Go>Issue the card</Go>
      </div>
    </Act>
  );
}

/** A bill at the desk: what the card takes off is shown before anything is saved. */
export function BillForm({ cardId, members, freeConsultsLeft, freeChecksLeft, points }: { cardId: string; members: { id: string; name: string }[]; freeConsultsLeft: number; freeChecksLeft: number; points: number }) {
  const router = useRouter(); const [person, setPerson] = useState(members[0]?.id ?? ''); const [area, setArea] = useState('opd'); const [amount, setAmount] = useState(''); const [free, setFree] = useState(''); const [redeem, setRedeem] = useState(''); const [ref, setRef] = useState('');
  const [sum, setSum] = useState<Record<string, number | string | null> | null>(null); const [said, setSaid] = useState<{ bad: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  const input = { card: cardId, person, area, amount, useFree: free, points: redeem }; const gift = area === 'opd' && freeConsultsLeft > 0 ? 'consult' : area === 'health_check' && freeChecksLeft > 0 ? 'health_check' : ''; const again = () => { setSum(null); setSaid(null); };
  const check = async () => { setBusy(true); setSaid(null); const r = await previewBill(input); setBusy(false); if (r.error) { setSum(null); setSaid({ bad: true, text: r.error }); } else setSum(r.result ?? null); };
  const save = async () => {
    setBusy(true); setSaid(null); const r = await recordBill({ ...input, billRef: ref }); setBusy(false); if (r.error) { setSaid({ bad: true, text: r.error }); return; }
    const x = r.result ?? {}; setSaid({ bad: false, text: `Saved. The patient pays ${formatRupees(Number(x.payable_paise))} and earns ${x.points_earned} ${Number(x.points_earned) === 1 ? 'point' : 'points'}.${x.moved_up_to ? ` The card has moved up to ${x.moved_up_to}.` : ''}` });
    setSum(null); setAmount(''); setRedeem(''); setFree(''); setRef(''); router.refresh();
  };
  return (
    <div className="p-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[1.2fr_1.2fr_1fr_1fr]">
        {members.length > 1 ? <Field label="Patient"><select value={person} onChange={(e) => { setPerson(e.target.value); again(); }} className={field}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field> : null}
        <Field label="Bill for"><select value={area} onChange={(e) => { setArea(e.target.value); setFree(''); again(); }} className={field}>{LOYALTY_AREAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="Bill before the discount (₹)"><input value={amount} onChange={(e) => { setAmount(e.target.value); again(); }} onKeyDown={(e) => { if (e.key === 'Enter') void check(); }} inputMode="decimal" className={cx(field, 'tabular-nums')} /></Field>
        <Field label="Bill number"><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} className={field} /></Field>
        {points > 0 ? <Field label="Points to spend"><input value={redeem} onChange={(e) => { setRedeem(e.target.value.replace(/[^0-9]/g, '')); again(); }} inputMode="numeric" placeholder={`${points} on the card`} className={cx(field, 'tabular-nums')} /></Field> : null}
        {gift ? <label className="flex min-h-11 items-center gap-2.5 self-end text-grid xl:min-h-9"><input type="checkbox" checked={free === gift} onChange={(e) => { setFree(e.target.checked ? gift : ''); again(); }} className="h-5 w-5" /><span><span>{gift === 'consult' ? 'Use a free consult' : 'Use a free health check'}</span> <span className="text-slate-600" data-keep-words>({gift === 'consult' ? freeConsultsLeft : freeChecksLeft})</span></span></label> : null}
      </div>
      {sum ? (
        <div className="mt-3 max-w-md space-y-1 rounded-md border border-teal-200 bg-teal-50 p-3">
          <Line label="Bill"><span data-keep-words>{formatRupees(Number(sum.amount_paise))}</span></Line>
          <Line label={free ? 'Free visit' : 'Discount'}><span data-keep-words>{free ? '' : `${sum.discount_pct}%, `}− {formatRupees(Number(sum.discount_paise))}</span></Line>
          {Number(sum.points_redeemed) > 0 ? <Line label="Points spent"><span data-keep-words>{sum.points_redeemed}, − {formatRupees(Number(sum.points_value_paise))}</span></Line> : null}
          <p className="flex justify-between gap-3 border-t border-teal-200 pt-1 text-name font-semibold"><span>The patient pays</span><span className="tabular-nums" data-keep-words>{formatRupees(Number(sum.payable_paise))}</span></p>
          <Line label="Points earned"><span data-keep-words>{sum.points_earned}</span></Line>
          <button type="button" onClick={() => void save()} disabled={busy} className={cx(btn('main', 'md'), 'mt-1.5 w-full')}>{busy ? 'Saving' : 'Save the bill on the card'}</button>
        </div>
      ) : <button type="button" onClick={() => void check()} disabled={busy || amount.trim() === ''} className={cx(btn('main', 'md'), 'mt-3')}>{busy ? 'Working it out' : 'What does the patient pay?'}</button>}
      {said ? <p role={said.bad ? 'alert' : 'status'} className={cx('mt-2 rounded-md px-2.5 py-2 text-grid', said.bad ? 'bg-red-50 text-red-800' : 'bg-emerald-50 font-medium text-emerald-800')}>{said.text}</p> : null}
    </div>
  );
}

type Step = 'renew' | 'tier' | 'cancel' | 'add' | 'remove' | 'points';
/** One change to the card, each its own small form. */
export function ChangeForm({ cardId, step, tiers, start, children, label, quiet }: { cardId: string; step: Step; tiers?: Tier[]; start?: string; children?: React.ReactNode; label: string; quiet?: boolean }) {
  const router = useRouter(); const [id, setId] = useState(start ?? tiers?.[0]?.id ?? ''); const tier = tiers?.find((t) => t.id === id);
  return (
    <Act action={changeCard} fields={{ card_id: cardId, step }} onDone={() => router.refresh()} className="space-y-2.5">{(s) => (<>
      {tiers && (step === 'renew' || step === 'tier') ? <Field label="Card"><select name="tier_id" value={id} onChange={(e) => setId(e.target.value)} className={field}>{tiers.map((t) => <option key={t.id} value={t.id}>{t.name}, {formatRupees(t.yearly_fee_paise)} a year</option>)}</select></Field> : null}
      {step === 'renew' ? <Rupees key={id} label="Fee paid" value={tier?.yearly_fee_paise} name="fee" /> : step === 'tier' ? <Rupees label="Paid for the change, if anything" name="fee" /> : null}
      {step === 'renew' || step === 'tier' ? <Field label="Receipt number"><input name="receipt" maxLength={60} className={field} /></Field> : null}
      {step === 'cancel' ? <Field label="Why?"><input name="reason" required minLength={3} maxLength={300} placeholder="For example: the family asked, money given back" className={field} /></Field> : null}
      {step === 'points' ? <><Field label="Points, with a minus to take away"><input name="points" inputMode="numeric" required placeholder="50 or -20" className={cx(field, 'tabular-nums')} /></Field><Field label="Why?"><input name="note" required minLength={3} maxLength={300} className={field} /></Field></> : null}
      {children}<Go kind={quiet ? 'plain' : 'main'}>{label}</Go>{s.saved ? <p role="status" className="text-grid font-medium text-emerald-700">{s.saved}</p> : null}</>)}
    </Act>
  );
}

/** The family's own page of the card, shown once with a code to scan. */
export function CardLinkForm({ cardId, hasLink, phone, language }: { cardId: string; hasLink: boolean; phone: string | null; language: string | null }) {
  return (
    <Act<CardLinkState> action={makeCardLink} fields={{ card_id: cardId }}>{(s) => (<>
      {hasLink && !s.url ? <p className="mb-2 text-xs text-slate-600">The family has a link. A new one stops the old one.</p> : null}
      <Go kind="plain">{hasLink || s.url ? 'Make a new link' : 'Make the link for the family'}</Go>
      {s.url && s.qr ? <div className="mt-2.5"><ShowOnce url={s.url} qr={s.qr} send={{ phone, text: linkAsk(language, 'card', s.url) }}>It is shown only now. Let the family scan the code, or send them the link.</ShowOnce></div> : null}</>)}
    </Act>
  );
}
