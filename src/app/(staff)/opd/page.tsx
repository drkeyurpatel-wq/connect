import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { DoctorFilter } from '@/components/line/DoctorFilter';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { Panels, type Panel } from '@/components/line/Panels';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { clock, dayMonth, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { VISIT_STATUS } from '@/lib/opd';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CheckInButton, FinishButton, VisitButton } from './OpdForms';

type Here = { id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; token: number; doctor: string | null; status: string; since: string; walk_in: boolean; practice: boolean; tier: string | null; advised: boolean; old: boolean; day: string; to_plan: number };
type Coming = { id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; at: string; doctor: string | null; type: string | null; type_code: string | null; confirmed: boolean; practice: boolean };
type Gone = { id: string; person_id: string; name: string; h1: string; token: number; doctor: string | null; outcome: string | null; left_at: string | null };
type Board = { here: Here[]; expected: Coming[]; gone: Gone[]; doctors: { id: string; name: string; n: number }[] };
const HOW = ['When a patient comes, find them under "Coming" and tap "Check in". Give them the token number.', '"Send in" when the doctor calls. The waiting-room screen shows the token.', 'After the doctor, write what was advised and plan each test and visit with the patient. Only then can the patient go.'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** OPD today: who is here and the one next step for each, who is still to come, and who has left. */
export default async function OpdPage({ searchParams }: { searchParams: { doctor?: string; tab?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('opd.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null;
  const doctor = searchParams.doctor && uuid.test(searchParams.doctor) ? searchParams.doctor : null;
  const { data, error } = await createClient().schema('crm').rpc('opd_board', { p_centre: centre, p_consultant: doctor });
  const d = data as Board | null;
  const manage = permissions.has('opd.manage');
  const wall = centre ?? profile.home_centre_id;
  const now = Date.now();
  const waiting = d?.here.filter((v) => !v.old && (v.status === 'waiting' || v.status === 'vitals_done')).length ?? 0; const old = d?.here.filter((v) => v.old).length ?? 0;

  const panels: Panel[] = !d ? [] : [
    { key: 'here', label: 'Here now', n: d.here.length, late: d.here.some((v) => v.old), node: d.here.length === 0 ? <Empty title="Nobody is in OPD now">Check in a patient under &quot;Coming&quot;, or add one who came without an appointment.</Empty> : (
      <>
        {d.here.length > 8 ? <ListFilter list="opd-here" label="Name or token number" /> : null}
        <ul id="opd-here" className="mt-4 space-y-2.5">{d.here.map((v) => <HereRow key={v.id} v={v} manage={manage} now={now} />)}</ul>
      </>) },
    { key: 'coming', label: 'Coming', n: d.expected.length, node: d.expected.length === 0 ? <Empty title="Nobody else is booked today" /> : (
      <>
        {d.expected.length > 8 ? <ListFilter list="opd-coming" label="Name of the patient" /> : null}
        <ul id="opd-coming" className="mt-4 space-y-2.5">{d.expected.map((a) => {
          const over = now - Date.parse(a.at);
          return (
            <Slip key={a.id} stub={<Stub ticket={null} icon="appointments" time={clock(a.at)} tone={over > 60 * 60_000 ? 'soon' : undefined} />} side={over > 30 * 60_000 ? <span className="text-amber-800">{span(over)} <span>after the time</span></span> : <span className="text-slate-600">{a.confirmed ? 'Said they are coming' : null}</span>}
              action={a.type_code === 'TELECONSULT' ? <Go href={`/appointments/${a.id}`} kind="plain">Open</Go> : manage ? <CheckInButton appointmentId={a.id} /> : null}>
              <Who id={a.person_id} name={a.name} age={a.age} sex={a.sex} h1={a.h1} practice={a.practice} />
              <span className="block text-base text-slate-900" data-keep-words>{a.doctor}</span>{a.type ? <span className="block text-base text-slate-600">{a.type}</span> : null}
            </Slip>);
        })}</ul>
      </>) },
    { key: 'gone', label: 'Gone', n: d.gone.length, node: d.gone.length === 0 ? <Empty title="No visit is finished yet today" /> : (
      <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">{d.gone.map((v) => (
        <li key={v.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 py-2.5"><span className="w-20 shrink-0 text-base text-slate-600"><span>Token</span> <span className="font-semibold text-slate-900">{v.token}</span></span>
          <span className="min-w-0 flex-1"><Who id={v.person_id} name={v.name} h1={v.h1} /><span className="block text-base text-slate-600"><span data-keep-words>{v.doctor}</span>{v.outcome ? <>, <span>{v.outcome}</span></> : null}</span></span>
          {v.left_at ? <span className="text-base text-slate-600" data-keep-words>{clock(v.left_at)}</span> : null}<Link href={`/opd/${v.id}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">Open</Link></li>))}</ul>) },
  ];

  return (
    <div>
      <AutoRefresh seconds={20} />
      <PageHead title="OPD today" how={{ id: 'opd', steps: HOW }} sub={d ? <><span>{waiting} waiting</span>, <span>{d.expected.length} still to come</span>{old > 0 ? <>, <span className="font-semibold text-red-700">{old} not finished from before</span></> : null}</> : null} action={manage ? <Go href="/opd/walk-in">Patient without appointment</Go> : null} />
      {error || !d ? <Failed /> : (
        <>
          {d.doctors.length > 1 || doctor ? <DoctorFilter doctors={d.doctors} current={doctor ?? ''} /> : null}
          <Panels label="OPD today" panels={panels} first={searchParams.tab === 'coming' ? 'coming' : d.here.length === 0 && d.expected.length > 0 ? 'coming' : 'here'} />
          {wall ? <p className="mt-8"><Link href={`/opd/wall?centre=${wall}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">Open the waiting-room screen</Link></p> : null}
        </>
      )}
    </div>
  );
}

function HereRow({ v, manage, now }: { v: Here; manage: boolean; now: number }) {
  const waits = v.status === 'waiting' || v.status === 'vitals_done'; const ms = now - Date.parse(v.since);
  const slow = waits && ms > 45 * 60_000;
  const tone = v.old || slow ? 'late' : v.advised && v.to_plan > 0 ? 'soon' : undefined;
  return (
    <Slip stub={<Stub ticket={`Token ${v.token}`} icon="opd" tone={tone} />}
      side={v.old ? <span className="font-semibold text-red-700"><span>Not finished on</span> {dayMonth(v.day)}</span> : waits ? <span className={slow ? 'font-semibold text-red-700' : 'text-slate-600'}><span>Waiting</span> {span(ms)}</span> : <span className="text-slate-600">{span(ms)}</span>}
      action={!manage ? <Go href={`/opd/${v.id}`} kind="plain">Open</Go> : waits && !v.old ? <VisitButton visit={v.id} step="called_in">Send in</VisitButton> : !v.advised ? <Go href={`/opd/${v.id}`}>Write advice</Go> : v.to_plan > 0 ? <Go href={`/opd/${v.id}`}>Plan</Go> : <FinishButton visit={v.id} />}>
      <Who id={v.person_id} name={v.name} age={v.age} sex={v.sex} h1={v.h1} practice={v.practice} />
      <span className="block text-base text-slate-900"><Link href={`/opd/${v.id}`} className="underline-offset-4 hover:underline">{v.advised ? v.to_plan > 0 ? <>{v.to_plan} {v.to_plan === 1 ? 'thing to plan before leaving' : 'things to plan before leaving'}</> : 'Everything is planned' : VISIT_STATUS[v.status]}</Link></span>
      <span className="block text-base text-slate-600"><span data-keep-words>{v.doctor}</span>{v.tier ? <>, <span>{v.tier}</span> <span>card</span></> : null}</span>
    </Slip>
  );
}
