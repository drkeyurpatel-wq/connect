import { ChevronRight, Plus } from 'lucide-react';
import { RoomFacts } from '@/components/hq/Room';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { dayMonth } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { tierStyle, type LoyaltySummary } from '@/lib/loyalty';
import { createClient } from '@/lib/supabase/server';

type ForPerson = LoyaltySummary & { card_id: string; card_no: string; ends_on: string; status: string; on_card: boolean };
/** The family's loyalty card at a glance, or the button that gives one. */
export async function LoyaltyBox({ personId, canManage, open }: { personId: string; canManage: boolean; open: boolean }) {
  const { data } = await createClient().schema('crm').rpc('loyalty_for_person', { p_person: personId }); const c = data as ForPerson | null;
  if (!c) return canManage && open ? <Panel><PanelHead title="Loyalty card"><Link href={`/loyalty/new?person=${personId}`} className={btn()}><Plus className="h-4 w-4" aria-hidden /><span>Give a card</span></Link></PanelHead><p className="px-3 py-5 text-center text-grid text-slate-600">No card in this family.</p></Panel> : null;
  const over = c.status !== 'active';
  return (
    <Panel><PanelHead title="Loyalty card">{over ? <Chip tone="warn">Has ended</Chip> : c.priority_opd ? <Chip tone="good">First in the OPD</Chip> : null}</PanelHead>
      <Link href={`/loyalty/${c.card_id}`} className={cx('flex items-center gap-3 px-3 py-2.5', over ? 'bg-slate-100 text-slate-800' : tierStyle(c.colour).card)}><span className="min-w-0 flex-1"><span className="block text-head font-semibold">{c.tier}</span><span className="block text-xs" data-keep-words>{c.card_no}</span></span><span className="shrink-0 text-right text-xs"><span className="block">{over ? 'Ended on' : 'Until'}</span><span className="block font-semibold" data-keep-words>{dayMonth(c.ends_on)}</span></span><ChevronRight className="h-4 w-4 shrink-0" aria-hidden /></Link>
      <div className="pb-1.5"><RoomFacts rows={[['Free consults left', over ? null : <span key="f" data-keep-words>{c.free_consults_left}</span>], ['Points', <span key="p" data-keep-words>{c.points.toLocaleString('en-IN')} ({formatRupees(c.points * c.point_value_paise)})</span>], ['This patient', c.on_card ? 'Is on the card' : 'Is not on the card yet']]} /></div>
    </Panel>
  );
}
