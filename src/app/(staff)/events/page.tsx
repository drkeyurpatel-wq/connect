import { Plus } from 'lucide-react';
import { Bar, Facts, ListHead } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { dayMonth } from '@/lib/due';
import { EVENT_TYPE } from '@/lib/events';
import { place } from '@/lib/line';
import { partOf } from '@/lib/num-table';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Ev = { id: string; name: string; programme_type: string; venue_name: string | null; venue_city: string | null; start_date: string | null; end_date: string | null; centre_name: string; registrations: number; registered: number; pending: number; attended: number; registration_open: boolean };
const some = (n: number) => <span data-keep-words>{Number(n).toLocaleString('en-IN')}</span>;

/** Every event of Health1: conferences, workshops, talks. Open one to run everything inside it. */
export default async function EventsPage({ searchParams }: { searchParams: { view?: string } }) {
  const { permissions } = await requireStaff();
  const { data, error } = await createClient().schema('crm').from('programme_summary').select('id, name, programme_type, venue_name, venue_city, start_date, end_date, centre_name, registrations, registered, pending, attended, registration_open').order('start_date', { ascending: false }).limit(1000);
  if (error) return <><ListHead title="Events" /><Failed /></>;
  const all = (data ?? []) as Ev[]; const today = todayIST(); const over = (e: Ev) => (e.end_date ?? e.start_date ?? '9999') < today; const past = all.filter(over); const coming = all.filter((e) => !over(e)).reverse();
  const view = searchParams.view === 'past' || (coming.length === 0 && searchParams.view !== 'coming') ? 'past' : 'coming'; const rows = view === 'past' ? past : coming; const sum = (k: 'registrations' | 'pending' | 'attended', r = all) => r.reduce((n, e) => n + Number(e[k]), 0);
  return (
    <>
      <ListHead title="Events" note="Conferences, workshops and talks: delegates, badges, attendance and certificates.">{permissions.has('programme.manage') ? <Link href="/events/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Add an event</span></Link> : null}</ListHead>
      <Facts items={[{ label: 'Coming up or running', value: coming.length }, { label: 'Waiting for approval', value: some(sum('pending')), tone: sum('pending') > 0 ? 'warn' : undefined }, { label: 'Delegates, all events', value: some(sum('registrations')) }, { label: 'Came, all events', value: some(sum('attended')) }]} />
      <Bar><Seg label="Events" current={view} items={[{ key: 'coming', label: 'Coming up', href: '/events?view=coming', n: coming.length }, { key: 'past', label: 'Past', href: '/events?view=past', n: past.length }]} /></Bar>
      <Table rows={rows} href={(e) => `/events/${e.id}`} none={view === 'past' ? 'No past events.' : 'No event is planned.'} cols={[
        { key: 'name', label: 'Event', cell: (e) => <span className="block"><span className="block font-semibold" data-keep-words>{e.name}</span><span className="block text-xs text-slate-600">{EVENT_TYPE[e.programme_type] ?? e.programme_type}</span></span> },
        { key: 'when', label: 'When', w: 150, cell: (e) => (e.start_date ? <span className="whitespace-nowrap tabular-nums" data-keep-words>{dayMonth(e.start_date)}{e.end_date && e.end_date !== e.start_date ? ` – ${dayMonth(e.end_date)}` : ''}</span> : null) },
        { key: 'where', label: 'Where', cell: (e) => <span data-keep-words>{[e.venue_name, e.venue_city].filter(Boolean).join(', ') || place(e.centre_name)}</span> },
        { key: 'n', label: 'Delegates', w: 100, right: true, cell: (e) => some(e.registrations) },
        { key: 'pending', label: 'To approve', w: 110, right: true, cell: (e) => (Number(e.pending) > 0 ? <Chip tone="warn">{some(e.pending)}</Chip> : null) },
        { key: 'came', label: 'Came', w: 120, right: true, cell: (e) => (Number(e.attended) > 0 ? <span className="whitespace-nowrap">{some(e.attended)} <span className="text-xs text-slate-500" data-keep-words>{partOf(Number(e.attended), Number(e.registered)) ?? 0}%</span></span> : null) }]} />
    </>
  );
}
