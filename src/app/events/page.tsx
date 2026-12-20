import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { EVENT_TYPE } from '@/lib/events';
import { StaffShell } from '@/components/staff/StaffShell';

type Ev = { id: string; name: string; programme_type: string; tagline: string | null; venue_name: string | null; venue_city: string | null; start_date: string | null; end_date: string | null; centre_name: string; registrations: number; registered: number; pending: number; attended: number; registration_open: boolean };

/** Every Health1 event: conferences, workshops, talks, camps. Open one to see and run everything inside it. */
export default async function EventsPage() {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('programme_summary')
    .select('id, name, programme_type, tagline, venue_name, venue_city, start_date, end_date, centre_name, registrations, registered, pending, attended, registration_open').order('start_date', { ascending: false }).limit(500);
  const rows = (data ?? []) as Ev[];
  const today = todayIST();
  const coming = rows.filter((e) => (e.end_date ?? e.start_date ?? '') >= today);
  const past = rows.filter((e) => (e.end_date ?? e.start_date ?? '') < today);
  const card = (e: Ev) => (
    <li key={e.id}>
      <Link href={`/events/${e.id}`} className="block rounded-xl border border-slate-200 bg-white p-4">
        <span className="block break-words text-lg font-semibold">{e.name}</span>
        <span className="block text-sm text-slate-700">{EVENT_TYPE[e.programme_type] ?? e.programme_type} · {e.start_date ? formatDateIST(e.start_date) : 'date not set'}{e.end_date && e.end_date !== e.start_date ? ` to ${formatDateIST(e.end_date)}` : ''}</span>
        <span className="block break-words text-sm text-slate-700">{[e.venue_name, e.venue_city].filter(Boolean).join(', ') || e.centre_name}</span>
        <span className="mt-2 grid grid-cols-3 gap-2 text-sm">
          <span><span className="block text-xl font-semibold">{e.registrations}</span><span className="text-slate-600">Delegates</span></span>
          <span><span className="block text-xl font-semibold">{e.registered}</span><span className="text-slate-600">Registered</span></span>
          <span><span className="block text-xl font-semibold">{e.attended}</span><span className="text-slate-600">Came</span></span>
        </span>
        {e.pending > 0 ? <span className="mt-1 block text-sm font-medium text-amber-900">{e.pending} waiting for approval</span> : null}
      </Link>
    </li>
  );
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Events</h1>
        {permissions.has('programme.manage') ? <Link href="/events/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Add event</Link> : null}
      </div>
      {rows.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No events yet at the centres you can see.</p> : (
        <>
          {coming.length > 0 ? <><h2 className="mt-5 text-base font-semibold">Coming up and running ({coming.length})</h2><ul className="mt-2 space-y-2">{coming.map(card)}</ul></> : null}
          {past.length > 0 ? <><h2 className="mt-6 text-base font-semibold">Past events ({past.length})</h2><ul className="mt-2 space-y-2">{past.map(card)}</ul></> : null}
        </>
      )}
    </StaffShell>
  );
}
