import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { dueOf } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import type { StaffRole } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { actionFor, CALLS, iconFor, NUMBERS } from '@/lib/work';
import { PageHead } from './PageHead';
import { DueText, Empty, Failed, Go, Slip, Stub, Who } from './Slip';
import { Tabs } from './Tabs';
import { LateAnswer, TickButton } from './WorkButtons';

type Item = { task_id: string; code: string; type_name: string; subject_type: string | null; subject_id: string | null; detail: string | null; same: number; due_at: string | null };
type Row = Item & { key: string; person_id: string | null; name: string | null; h1: string | null; age: number | null; sex: string | null; ticket: string | null; colour: string; other_desk: string | null; attempts: number | null; more: Item[] };
type List = { counts: { now: number; later: number; up: number; late: number }; rows: Row[]; numbers: { key: string; n: number }[]; done_today?: number };
type TabKey = 'now' | 'later' | 'up';

const HOW = ['The patient at the top needs you first. Red means the time is over.', 'Tap the button, do the work, and pick what happened. The next step then goes to the right desk by itself.', 'Work that stays late is sent up to your senior.'];
const isCall = (code: string) => (CALLS as readonly string[]).includes(code);

/** Everything waiting for one desk: one row per patient, most urgent first, one button each. The home screen of every desk. */
export async function MyWork({ role, tab, base }: { role: StaffRole; tab: TabKey; base: '/' | '/work' }) {
  const centre = role.centre_id ?? getFilters().centre ?? null;
  const { data, error } = await createClient().schema('crm').rpc('my_list', { p_role: role.role_id, p_centre: centre, p_tab: tab });
  const list = data as List | null;
  const calling = role.role_code.startsWith('call_centre');
  const c = list?.counts ?? { now: 0, later: 0, up: 0, late: 0 };
  const firstCall = tab === 'now' ? list?.rows.find((r) => isCall(r.code)) : undefined;
  const calls = tab === 'now' ? list?.rows.filter((r) => isCall(r.code)).length ?? 0 : 0;

  return (
    <div>
      <AutoRefresh seconds={60} />
      <PageHead title={calling ? 'Calls to make' : 'My work'} how={{ id: 'work', steps: HOW }}
        sub={error || !list ? null : c.now === 0 ? 'Nothing is waiting for you.' : <>{c.now} {c.now === 1 ? 'patient needs you now' : 'patients need you now'}{c.late > 0 ? <>, <span className="font-semibold text-red-700">{c.late} late</span></> : null}</>}
        action={calling ? <><Go href="/leads/new" kind="plain">Add an enquiry</Go>{firstCall ? <Go href={`/do/${firstCall.task_id}`}>Start calling</Go> : null}</>
          : role.role_code === 'front_desk' ? <Go href="/opd/walk-in">Patient without appointment</Go>
          : calls > 1 && firstCall ? <Go href={`/do/${firstCall.task_id}`}>Start calling</Go> : null} />

      {list && list.numbers.some((x) => NUMBERS[x.key]) ? (
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
          {list.numbers.filter((x) => NUMBERS[x.key]).map((x) => (
            <li key={x.key}><Link href={NUMBERS[x.key].href} className="inline-flex min-h-11 items-center gap-1.5 text-base text-slate-700 underline-offset-4 hover:underline"><span className="text-xl font-bold text-slate-900">{x.n}</span><span>{NUMBERS[x.key].label}</span></Link></li>
          ))}
        </ul>
      ) : null}

      <Tabs label="My work" current={tab} tabs={[
        { key: 'now', label: 'Today', href: base, n: c.now, late: c.late }, { key: 'later', label: 'Later', href: `${base}?tab=later`, n: c.later },
        ...(c.up > 0 || tab === 'up' ? [{ key: 'up', label: 'Sent up to you', href: `${base}?tab=up`, n: c.up, late: c.up }] : []),
      ]} />

      {error || !list ? <Failed /> : list.rows.length === 0 ? (
        tab === 'now' ? <Empty title="All done for now">New work comes here by itself the moment another desk or a doctor needs you.</Empty>
          : tab === 'later' ? <Empty title="Nothing planned for later" /> : <Empty title="No late work was sent up to you" />
      ) : (
        <ul className="mt-4 space-y-2.5">{list.rows.map((r) => <WorkRow key={r.key} r={r} up={tab === 'up'} />)}</ul>
      )}
    </div>
  );
}

function What({ i }: { i: Item }) {
  return (
    <>
      <span className="block text-base text-slate-900">{i.type_name}{i.same > 1 ? <span className="text-slate-600"> ({i.same})</span> : null}</span>
      {i.detail && i.detail !== i.type_name ? <span className="block break-words text-base text-slate-600" data-keep-words>{i.same > 1 ? null : i.detail}</span> : null}
    </>
  );
}

function Button({ i, person, kind = 'main' }: { i: Item; person: string | null; kind?: 'main' | 'plain' }) {
  const a = actionFor({ ...i, person_id: person });
  return a.tick ? <TickButton taskId={i.task_id} askId={a.tick === 'seen' ? i.subject_id : null} verb={a.verb} /> : <Go href={a.href} kind={kind}>{a.verb}</Go>;
}

function WorkRow({ r, up }: { r: Row; up: boolean }) {
  const due = dueOf(r.due_at, r.colour);
  return (
    <Slip stub={<Stub ticket={r.ticket} icon={iconFor(r.code)} tone={due?.tone} />}
      side={<><DueText due={due} />{r.other_desk ? <span className="block text-sm text-slate-600">{r.other_desk}</span> : null}{r.attempts ? <span className="block text-sm text-slate-600">Tried {r.attempts} {r.attempts === 1 ? 'time' : 'times'}</span> : null}</>}
      action={up ? <LateAnswer taskId={r.task_id} person={r.person_id} /> : <Button i={r} person={r.person_id} />}
      below={r.more.length > 0 ? (
        <details className="mt-2 border-t border-slate-200">
          <summary className="flex min-h-11 cursor-pointer items-center text-base font-medium text-teal-800">{r.more.length} more for this patient</summary>
          <ul className="space-y-3 pb-1">{r.more.map((m) => <li key={m.task_id} className="flex flex-wrap items-center gap-x-4 gap-y-2"><div className="min-w-0 flex-1"><What i={m} /><DueText due={dueOf(m.due_at)} className="text-sm" /></div><Button i={m} person={r.person_id} kind="plain" /></li>)}</ul>
        </details>
      ) : null}>
      {r.name ? <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} /> : null}
      <What i={r} />
    </Slip>
  );
}
