import { notFound } from 'next/navigation';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { DueText, Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { addDays, todayIST } from '@/lib/appointments';
import { clock, daysFrom, dayWord, dueOf } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { FOLLOWUP_SAID } from '@/lib/followups';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; title: string; kind: string; due_on: string; status: string; outcome: string | null; attempts: number; red_flag: boolean; is_training: boolean; done_at: string | null };
type Task = { id: string; subject_id: string; due_at: string | null; colour: string | null };
const HOW = ['Every patient who went home is called after 1, 3 and 30 days.', 'Tap "Call". The number, what to ask and the answers are on one page.', 'When a patient has a problem, the doctor’s team is told at once.'];

/** Patients who went home: whom to call today, who is next, and what was said today. */
export default async function FollowupsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('followup.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const today = todayIST(); const canWork = permissions.has('followup.work'); const crm = createClient().schema('crm');
  const show = searchParams.show === 'coming' || searchParams.show === 'closed' ? searchParams.show : 'due';
  let q = crm.from('followup_live').select('id, person_id, full_name, health1_id, consultant_name, title, kind, due_on, status, outcome, attempts, red_flag, is_training, done_at')
    .or(`and(status.eq.due,due_on.gte.${addDays(today, -60)},due_on.lte.${addDays(today, 7)}),done_at.gte.${today}T00:00:00+05:30`).order('due_on').limit(1000);
  let k = crm.from('task_live').select('id, subject_id, due_at, colour').eq('subject_type', 'followup').eq('status', 'open').order('due_at').limit(1000);
  if (centre) { q = q.eq('centre_id', centre); k = k.eq('centre_id', centre); }
  const [{ data, error }, { data: ts }] = await Promise.all([q, k, crm.rpc('log_read', { p_table: 'followup_task', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const rows = (data ?? []) as Row[]; const tasks = new Map(((ts ?? []) as Task[]).map((t) => [t.subject_id, t]));
  const due = rows.filter((r) => r.status === 'due' && (r.due_on <= today || tasks.has(r.id))); const coming = rows.filter((r) => r.status === 'due' && !due.includes(r)); const closed = rows.filter((r) => r.status !== 'due');
  const late = due.filter((r) => daysFrom(r.due_on) < 0 || dueOf(tasks.get(r.id)?.due_at)?.tone === 'late').length; const shown = show === 'due' ? due : show === 'coming' ? coming : closed;

  return (
    <div>
      <PageHead title="Follow-ups" how={{ id: 'followups', steps: HOW }} sub={<><span>{due.length} to do now</span>, <span>{closed.length} done today</span></>} />
      {error ? <Failed /> : (
        <>
          <Tabs label="Follow-ups" current={show} tabs={[{ key: 'due', label: 'To do now', href: '/followups', n: due.length, late }, { key: 'coming', label: 'Next 7 days', href: '/followups?show=coming', n: coming.length }, { key: 'closed', label: 'Done today', href: '/followups?show=closed', n: closed.length }]} />
          {shown.length === 0 ? <Empty title={show === 'due' ? 'No follow-up is waiting' : show === 'coming' ? 'Nothing in the next 7 days' : 'Nothing done today yet'}>{show === 'due' ? 'Calls to patients who went home come here on their day.' : null}</Empty> : (
            <>
              {shown.length > 8 ? <ListFilter list="followup-list" label="Name or doctor" /> : null}
              <ul id="followup-list" className="mt-4 space-y-2.5">{shown.map((r) => {
                const t = tasks.get(r.id); const behind = r.status === 'due' && daysFrom(r.due_on) < 0; const open = r.status === 'due';
                return (
                  <Slip key={r.id} stub={<Stub ticket={null} icon={r.kind === 'visit' ? 'appointments' : 'calls'} tone={behind ? 'late' : open && t ? dueOf(t.due_at, t.colour)?.tone : undefined} />}
                    side={!open ? <span className={r.red_flag || r.status === 'missed' ? 'font-semibold text-red-700' : 'font-semibold text-teal-800'}><span>{r.status === 'missed' ? 'Not reached' : FOLLOWUP_SAID[r.outcome ?? ''] ?? 'Closed'}</span>{r.done_at ? <span className="block font-normal text-slate-600">{clock(r.done_at)}</span> : null}</span>
                      : t ? <DueText due={dueOf(t.due_at, t.colour)} /> : <span className={behind ? 'font-semibold text-red-700' : 'text-slate-600'}>{behind ? <><span>Was due</span> {dayWord(r.due_on)}</> : dayWord(r.due_on)}</span>}
                    action={open && t && canWork ? <Go href={`/do/${t.id}`}>Call</Go> : <Go href={`/followups/${r.id}`} kind="plain">Open</Go>}>
                    <Who id={r.person_id} name={r.full_name} h1={r.health1_id} practice={r.is_training} />
                    <span className="block text-base font-medium" data-keep-words>{r.title}</span>
                    <span className="block text-base text-slate-600">{r.consultant_name ? <span data-keep-words>{r.consultant_name}</span> : null}{open && r.attempts > 0 ? <span className="font-medium text-amber-800">{r.consultant_name ? ', ' : ''}<span>no answer so far, tried</span> {r.attempts}</span> : null}</span>
                  </Slip>);
              })}</ul>
            </>)}
        </>)}
    </div>
  );
}
