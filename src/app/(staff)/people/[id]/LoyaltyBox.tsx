import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { formatDateIST, formatRupees } from '@/lib/format';
import { tierStyle, type LoyaltySummary } from '@/lib/loyalty';

type ForPerson = LoyaltySummary & { card_id: string; card_no: string; ends_on: string; status: string; on_card: boolean };

/** Patient 360: the family's loyalty card at a glance, or a button to give one. */
export async function LoyaltyBox({ personId, canManage, open }: { personId: string; canManage: boolean; open: boolean }) {
  const { data } = await createClient().schema('crm').rpc('loyalty_for_person', { p_person: personId });
  const c = data as ForPerson | null;
  if (!c) {
    return canManage && open ? (
      <section className="card p-4">
        <h2 className="text-base font-semibold">Loyalty card</h2>
        <p className="mt-1 text-sm text-slate-600">No card in this family.</p>
        <Link href={`/loyalty/new?person=${personId}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Give a loyalty card</Link>
      </section>
    ) : null;
  }
  const style = tierStyle(c.colour);
  const ended = c.status !== 'active';
  return (
    <Link href={`/loyalty/${c.card_id}`} className={`block rounded-2xl p-4 shadow-sm ${ended ? 'bg-slate-200 text-slate-800' : style.card}`}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-lg font-semibold">{c.tier}</span>
        <span className="text-sm opacity-90">{c.card_no}</span>
      </span>
      <span className="mt-1 block text-sm opacity-90">
        {ended ? `Ended ${formatDateIST(`${c.ends_on}T12:00:00+05:30`)}. Renew to use it.` : `Valid till ${formatDateIST(`${c.ends_on}T12:00:00+05:30`)}`}
        {!c.on_card ? ' · this patient is not on the card yet' : ''}
      </span>
      {!ended ? (
        <span className="mt-2 block text-sm">
          <span>{`${c.free_consults_left} free consult${c.free_consults_left === 1 ? '' : 's'} left`}</span> · <span>{`${c.points} points`}</span> ({formatRupees(c.points * c.point_value_paise)}){c.priority_opd ? <> · <span>priority in OPD</span></> : null}
        </span>
      ) : null}
    </Link>
  );
}
