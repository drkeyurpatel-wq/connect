import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { DueText, Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { FilterBar } from '@/components/shared/FilterBar';
import { clock, dayMonth, dayWord, dueOf } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = {
  id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; practice: boolean; since: string; source: string; speciality: string | null; concern: string | null; centre: string | null; owner: string | null; mine: boolean; stage: string | null; stage_code: string | null; called: boolean;
  closed_at: string | null; reason: string | null; until: string | null; task_id: string | null; due_at: string | null; tried: number; appt_id: string | null; appt_at: string | null; doctor: string | null;
};
type Board = { counts: Record<'call' | 'booked' | 'nobody' | 'open', { n: number; late?: number }>; rows: Row[] };
const TABS = ['call', 'booked', 'nobody', 'open', 'closed'] as const;
const EMPTY: Record<string, [string, string]> = {
  call: ['Nobody is waiting for a call', 'New enquiries come here by themselves from the website, the landing pages and missed calls.'], booked: ['No enquiry has an appointment to come', ''], nobody: ['Every enquiry is with somebody', ''], open: ['No enquiry is open', ''], closed: ['Nothing was closed in the last 60 days', ''],
};
const HOW = ['Tap "Call" to open the enquiry with the number and what to say.', 'Pick what the person answered. The next step is made by itself.', 'An enquiry stays open until the person comes, or says no.'];

/** Enquiries: who has to be called, who is booked, and everyone still open. */
export default async function LeadsPage({ searchParams }: { searchParams: { tab?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('lead.view')) notFound();
  const tab = TABS.find((t) => t === searchParams.tab) ?? 'call'; const manages = permissions.has('lead.assign'); const f = manages ? getFilters() : {};
  const { data, error } = await createClient().schema('crm').rpc('leads_board', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_tab: tab, p_speciality: f.speciality ?? null, p_source: f.source ?? null, p_from: f.from ?? null, p_to: f.to ?? null });
  const d = data as Board | null;
  const filtered = Boolean(f.speciality || f.source || f.from || f.to);
  return (
    <div>
      <PageHead title="Enquiries" how={{ id: 'enquiries', steps: HOW }} action={permissions.has('lead.work') ? <Go href="/leads/new">New enquiry</Go> : null} sub={d ? <><span>{d.counts.open.n} open</span>, <span>{d.counts.call.n} to call</span></> : null} />
      {error || !d ? <Failed /> : (
        <>
          <Tabs label="Enquiries" current={tab} tabs={[
            { key: 'call', label: 'To call', href: '/leads', n: d.counts.call.n, late: d.counts.call.late }, { key: 'booked', label: 'Appointment booked', href: '/leads?tab=booked', n: d.counts.booked.n },
            ...(manages ? [{ key: 'nobody', label: 'With nobody', href: '/leads?tab=nobody', n: d.counts.nobody.n, late: d.counts.nobody.n }] : []), { key: 'open', label: 'All open', href: '/leads?tab=open', n: d.counts.open.n }, { key: 'closed', label: 'Closed', href: '/leads?tab=closed' },
          ]} />
          {manages ? (
            <details className="mt-3 text-base" open={filtered}><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">Pick a speciality, source or dates</summary><div className="mt-2"><FilterBar fields={['speciality', 'source', 'from', 'to']} path="/leads" /></div>
              <p className="mt-2 flex flex-wrap gap-x-6"><Link href="/leads/board" className="inline-flex min-h-11 items-center font-medium text-teal-800">Open the board</Link>{permissions.has('lead.import') ? <Link href="/leads/import" className="inline-flex min-h-11 items-center font-medium text-teal-800">Upload a list</Link> : null}</p></details>
          ) : null}
          {d.rows.length === 0 ? <Empty title={EMPTY[tab][0]}>{EMPTY[tab][1]}</Empty> : (
            <>
              {d.rows.length > 8 ? <ListFilter list="enquiries" label="Name, source or doctor" /> : null}
              <ul id="enquiries" className="mt-4 space-y-2.5">{d.rows.map((r) => {
                const due = tab === 'closed' ? null : dueOf(r.due_at);
                return (
                  <Slip key={r.id} stub={<Stub ticket={null} icon={r.appt_at ? 'appointments' : 'leads'} time={r.appt_at ? dayMonth(r.appt_at) : undefined} tone={due?.tone} />}
                    side={r.closed_at ? <span className="text-slate-600"><span>Closed</span> {dayWord(r.closed_at)}</span> : due ? <DueText due={due} /> : null}
                    action={r.task_id ? <Go href={`/do/${r.task_id}`}>Call</Go> : <Go href={`/leads/${r.id}`} kind="plain">Open</Go>}>
                    <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} practice={r.practice} />
                    <span className="block text-base text-slate-900"><Link href={`/leads/${r.id}`} className="underline-offset-4 hover:underline">{r.closed_at ? <><span>{r.reason ?? 'Came'}</span>{r.until ? <>, <span>call again on</span> {dayMonth(r.until)}</> : null}</>
                      : r.appt_at ? <><span>Booked for</span> <span data-keep-words>{dayWord(r.appt_at)}, {clock(r.appt_at)}, {r.doctor}</span></> : !r.called ? <span className="font-medium">Not called yet</span> : <><span>{r.stage}</span>{r.tried ? <>, <span>tried</span> {r.tried}</> : null}</>}</Link></span>
                    <span className="block text-base text-slate-600"><span>{r.source}</span>{r.concern || r.speciality ? <>, <span data-keep-words={r.concern ? true : undefined}>{r.concern ?? r.speciality}</span></> : null}, <span data-keep-words>{dayWord(r.since)}</span>{r.centre ? <span data-keep-words>, {r.centre}</span> : null}{tab !== 'closed' && !r.mine ? r.owner ? <>, <span>with</span> <span data-keep-words>{r.owner}</span></> : <>, <span className="font-medium text-amber-800">with nobody</span></> : null}</span>
                  </Slip>);
              })}</ul>
              {d.rows.length === 200 ? <p className="mt-4 text-base text-slate-600">Only the first 200 are shown. Use the search at the top to find a patient.</p> : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
