import { formatDateIST } from '@/lib/format';
import { notFound } from 'next/navigation';
import { Search } from 'lucide-react';
import { State } from '@/components/line/LineRows';
import { PageHead } from '@/components/line/PageHead';
import { buttonClass, Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { KIND } from '@/lib/work';

type Row = { person_id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; mobile_masked: string | null; practice: boolean; died_on?: string | null; ticket: string | null; now: { stop: string; kind: string; state: string; state_on: string | null; doctor: string | null; desk: string | null; late: boolean } | null };

/** One box to find anyone: by name, mobile number, its last four digits, or Health1 ID. Each row says where the patient is now. */
export default async function PeoplePage({ searchParams }: { searchParams: { q?: string } }) {
  const { role, permissions, consultantId } = await requireStaff();
  if (!permissions.has('person.view')) notFound();
  const q = (searchParams.q ?? '').trim().slice(0, 80);
  const { data, error } = await createClient().schema('crm').rpc('patient_find', { p_q: q || null, p_centre: role?.centre_id ?? getFilters().centre ?? null });
  const rows = ((data as { rows: Row[] } | null)?.rows ?? []);
  const add = permissions.has('person.edit') && permissions.has('contact.view');
  const start = q ? `?${new URLSearchParams({ q })}` : '';
  return (
    <div>
      <PageHead title={add ? 'Find or add a patient' : 'Find a patient'} action={add ? <Go href={`/people/new${start}`} kind="plain">Add a patient</Go> : null} />
      <form method="get" role="search" className="mt-4 flex gap-2">
        <span className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden />
          <input name="q" type="search" key={q} defaultValue={q} autoFocus={!q} placeholder="Name, mobile number or Health1 ID" aria-label="Name, mobile number or Health1 ID" autoComplete="off" className="min-h-14 w-full rounded-lg border border-slate-300 bg-white pl-11 pr-3 text-lg" /></span>
        <button type="submit" className={`${buttonClass('main')} min-h-14`}>Find</button>
      </form>
      <p className="mt-1.5 text-base text-slate-600">The last 4 digits of the mobile number are enough.</p>
      {error ? <Failed /> : rows.length === 0 ? (
        q ? (
          <Empty title="Nobody found"><span>Check the spelling, or try the mobile number.</span>
            {consultantId ? <span className="mt-2 block">You can find your own patients here.</span> : <span className="mt-4 flex flex-wrap justify-center gap-2">
              {permissions.has('opd.manage') ? <Go href={`/opd/walk-in${start}`}>Check in as a new patient</Go> : permissions.has('lead.work') ? <Go href={`/leads/new${start}`}>Add an enquiry</Go> : null}
              {add ? <Go href={`/people/new${start}`} kind="plain">Add a patient</Go> : null}</span>}</Empty>
        ) : <Empty title="Type a name or a number to begin" />
      ) : (
        <>
          <h2 className="mt-6 text-lg font-semibold">{q ? rows.length >= 30 ? 'The 30 closest' : rows.length === 1 ? '1 patient' : `${rows.length} patients` : 'Opened lately'}</h2>
          <ul className="mt-3 space-y-2.5">{rows.map((r) => (
            <Slip key={r.person_id} stub={<Stub ticket={r.ticket} icon="find" initials={r.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')} tone={r.now?.late ? 'late' : undefined} />} action={<Go href={`/people/${r.person_id}`} kind={rows.length === 1 ? 'main' : 'plain'}>Open</Go>}
              side={r.now?.late ? <span className="font-semibold text-red-700">Something is late</span> : r.now?.desk ? <span className="text-slate-600"><span>With</span> <span>{r.now.desk}</span></span> : null}>
              <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} practice={r.practice} />
              {r.died_on ? <span className="block text-base font-medium text-slate-900"><span>Died on</span> <span data-keep-words>{formatDateIST(r.died_on)}</span></span> : r.now ? <span className="block text-base text-slate-900"><span>{KIND[r.now.kind] ?? r.now.kind}</span>: <State state={r.now.state} on={r.now.state_on} /></span> : <span className="block text-base text-slate-600">Nothing is open</span>}
              <span className="block text-base text-slate-600" data-keep-words>{[r.mobile_masked, r.city].filter(Boolean).join(', ')}</span>
            </Slip>))}</ul>
        </>
      )}
    </div>
  );
}
