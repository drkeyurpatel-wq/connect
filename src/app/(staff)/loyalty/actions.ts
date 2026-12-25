'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { rupeesToPaise } from '@/lib/loyalty';
import { clean } from '@/lib/plain-error';

const uuid = z.string().uuid();
function plain(code: string | undefined, message: string): string {
  if (code === '42501') return 'Your role cannot do this for that centre.';
  if (code === '23505') return message.includes('already') ? message : 'This family already has a loyalty card.';
  return clean(code, message);
}
const str = (f: FormData, k: string) => String(f.get(k) ?? '').trim();

export type LoyaltyState = { error?: string; saved?: string };

/** Issues a new card to a patient and their household. */
export async function issueCard(_prev: LoyaltyState, f: FormData): Promise<LoyaltyState> {
  const person = uuid.safeParse(str(f, 'person_id'));
  const tier = uuid.safeParse(str(f, 'tier_id'));
  if (!person.success) return { error: 'Pick the patient.' };
  if (!tier.success) return { error: 'Pick a tier.' };
  const feeText = str(f, 'fee');
  const fee = feeText === '' ? null : rupeesToPaise(feeText);
  if (feeText !== '' && fee === null) return { error: 'Enter the fee in rupees, for example 2,999.' };
  const { data, error } = await createClient().schema('crm').rpc('loyalty_card_issue', {
    p: { person_id: person.data, tier_id: tier.data, fee_paise: fee, receipt: str(f, 'receipt').slice(0, 60), add_family: f.get('add_family') === 'on' },
  });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'The card could not be made.') };
  revalidatePath('/loyalty'); revalidatePath(`/people/${person.data}`);
  redirect(`/loyalty/${data as string}?new=1`);
}

/** Works out a bill without saving it, so staff can tell the patient what they pay. */
export async function previewBill(input: { card: string; person: string; area: string; amount: string; useFree: string; points: string }):
  Promise<{ error?: string; result?: Record<string, number | string | null> }> {
  const amount = rupeesToPaise(input.amount);
  if (!uuid.safeParse(input.card).success) return { error: 'Card not found.' };
  if (amount === null || amount <= 0) return { error: 'Enter the bill amount in rupees.' };
  const points = input.points.trim() === '' ? 0 : Number(input.points);
  if (!Number.isInteger(points) || points < 0) return { error: 'Points must be a whole number.' };
  const { data, error } = await createClient().schema('crm').rpc('loyalty_bill', {
    p: { card_id: input.card, person_id: input.person || null, area: input.area, amount_paise: amount, use_free: input.useFree || null, redeem_points: points, preview: true },
  });
  if (error) return { error: plain(error.code, error.message) };
  return { result: data as Record<string, number | string | null> };
}

/** Saves a bill on the card: discount, free visit, points spent and earned. */
export async function recordBill(input: { card: string; person: string; area: string; amount: string; useFree: string; points: string; billRef: string }):
  Promise<{ error?: string; result?: Record<string, number | string | null> }> {
  const amount = rupeesToPaise(input.amount);
  if (!uuid.safeParse(input.card).success) return { error: 'Card not found.' };
  if (amount === null || amount <= 0) return { error: 'Enter the bill amount in rupees.' };
  const points = input.points.trim() === '' ? 0 : Number(input.points);
  if (!Number.isInteger(points) || points < 0) return { error: 'Points must be a whole number.' };
  const { data, error } = await createClient().schema('crm').rpc('loyalty_bill', {
    p: { card_id: input.card, person_id: input.person || null, area: input.area, amount_paise: amount, use_free: input.useFree || null,
      redeem_points: points, bill_ref: input.billRef.trim().slice(0, 60) },
  });
  if (error) return { error: plain(error.code, error.message) };
  revalidatePath(`/loyalty/${input.card}`); revalidatePath('/loyalty');
  return { result: data as Record<string, number | string | null> };
}

/** Renews, changes tier, cancels, adds or takes off a member, or corrects points. */
export async function changeCard(_prev: LoyaltyState, f: FormData): Promise<LoyaltyState> {
  const card = uuid.safeParse(str(f, 'card_id'));
  if (!card.success) return { error: 'Card not found.' };
  const crm = createClient().schema('crm');
  const step = str(f, 'step');
  const feeText = str(f, 'fee');
  const fee = feeText === '' ? null : rupeesToPaise(feeText);
  if (feeText !== '' && fee === null) return { error: 'Enter the amount in rupees, for example 2,999.' };
  let res: { error: { code?: string; message: string } | null };
  let saved = '';
  switch (step) {
    case 'renew':
      res = await crm.rpc('loyalty_card_renew', { p: { card_id: card.data, tier_id: str(f, 'tier_id') || null, fee_paise: fee, receipt: str(f, 'receipt').slice(0, 60) } });
      saved = 'Renewed for a year.'; break;
    case 'tier':
      res = await crm.rpc('loyalty_card_change_tier', { p: { card_id: card.data, tier_id: str(f, 'tier_id') || null, fee_paise: fee ?? 0, receipt: str(f, 'receipt').slice(0, 60) } });
      saved = 'Tier changed.'; break;
    case 'cancel':
      res = await crm.rpc('loyalty_card_cancel', { p_card: card.data, p_reason: str(f, 'reason').slice(0, 300) });
      saved = 'Card cancelled.'; break;
    case 'add':
    case 'remove': {
      const person = uuid.safeParse(str(f, 'person_id'));
      if (!person.success) return { error: 'Pick the family member.' };
      res = await crm.rpc('loyalty_member_change', { p_card: card.data, p_person: person.data, p_action: step });
      saved = step === 'add' ? 'Added to the card.' : 'Taken off the card.'; break;
    }
    case 'points': {
      const n = Number(str(f, 'points'));
      if (!Number.isInteger(n) || n === 0) return { error: 'Enter whole points, with a minus sign to take away.' };
      res = await crm.rpc('loyalty_points_adjust', { p_card: card.data, p_points: n, p_note: str(f, 'note').slice(0, 300) });
      saved = 'Points corrected.'; break;
    }
    default:
      return { error: 'Unknown step.' };
  }
  if (res.error) return { error: plain(res.error.code, res.error.message) };
  revalidatePath(`/loyalty/${card.data}`); revalidatePath('/loyalty');
  return { saved };
}

export type CardLinkState = { error?: string; url?: string; qr?: string };

/** Makes the patient's own card link (shown once, with a QR code). The old link stops working. */
export async function makeCardLink(_prev: CardLinkState, f: FormData): Promise<CardLinkState> {
  const card = uuid.safeParse(str(f, 'card_id'));
  if (!card.success) return { error: 'Card not found.' };
  const { data, error } = await createClient().schema('crm').rpc('loyalty_link_issue', { p_card: card.data });
  if (error || !data) return { error: plain(error?.code, error?.message ?? 'Could not make the link.') };
  const { headers } = await import('next/headers');
  const h = headers();
  const url = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host') ?? ''}/c/${data as string}`;
  const QRCode = (await import('qrcode')).default;
  const qr = await QRCode.toString(url, { type: 'svg', margin: 2, width: 260, errorCorrectionLevel: 'M' });
  revalidatePath(`/loyalty/${card.data}`);
  return { url, qr };
}
