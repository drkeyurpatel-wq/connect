import { Plus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Bar, Facts, ListHead } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { Table } from '@/components/hq/Table';
import { btn, Chip, cx } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { dayMonth, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { since } from '@/lib/launch';
import { place, plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type L = { id: string; centre_id: string; consultant_name: string; speciality_name: string | null; joining_on: string; owner_name: string | null; status: string; steps_total: number; steps_done: number; steps_late: number };
type Step = { launch_id: string; label: string; due_on: string; role: { name: string } | null };

/** Every doctor who joins: how far the preparations are, what comes next and who does it. */
export default async function LaunchesPage({ searchParams }: { searchParams: { view?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('marketing.view') && !permissions.has('cockpit.view') && !permissions.has('network.view')) notFound();
  const start = permissions.has('marketing.manage') || permissions.has('cockpit.view'); const centre = role?.centre_id ?? getFilters().centre ?? null; const today = todayIST(); const crm = createClient().schema('crm');
  let q = crm.from('consultant_launch_live').select('id, centre_id, consultant_name, speciality_name, joining_on, owner_name, status, steps_total, steps_done, steps_late').order('joining_on', { ascending: false }).limit(1000);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }, { data: names }] = await Promise.all([q, crm.from('centre').select('id, name')]); if (error) return <><ListHead title="Doctor launches" /><Failed /></>;
  const all = (data ?? []) as L[]; const running = all.filter((r) => r.status === 'active'); const over = all.filter((r) => r.status !== 'active'); const view = searchParams.view === 'over' ? 'over' : 'running'; const rows = view === 'over' ? over : running;
  const at = new Map(((names ?? []) as { id: string; name: string }[]).map((c) => [c.id, place(c.name)])); const next = new Map<string, Step>();
  if (running.length > 0) for (const s of ((await crm.from('launch_step').select('launch_id, label, due_on, role:owner_role_id(name)').in('launch_id', running.map((r) => r.id)).is('done_at', null).is('deleted_at', null).order('due_on').order('display_order').limit(1000)).data ?? []) as unknown as Step[]) if (!next.has(s.launch_id)) next.set(s.launch_id, s);
  const ahead = running.filter((r) => r.joining_on >= today); const late = running.reduce((n, r) => n + Number(r.steps_late), 0);
  return (
    <>
      <ListHead title="Doctor launches" note="What has to be ready before a new doctor joins, and the first 90 days in numbers.">
        {permissions.has('masters.manage') ? <Link href="/settings/launch-steps" className={btn()}>Steps and their days</Link> : null}
        {start ? <Link href="/launches/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Start a launch</span></Link> : null}
      </ListHead>
      <Facts items={[
        { label: 'Running', value: running.length }, { label: 'Still to join', value: ahead.length, note: ahead.length > 0 ? <><span>next:</span> <span data-keep-words>{dayMonth(ahead[ahead.length - 1].joining_on)}</span></> : undefined },
        { label: 'In their first 90 days', value: running.length - ahead.length }, { label: 'Steps late', value: late, tone: late > 0 ? 'bad' : undefined }]} />
      <Bar><Seg label="Launches" current={view} items={[{ key: 'running', label: 'Running', href: '/launches', n: running.length }, { key: 'over', label: 'Finished or stopped', href: '/launches?view=over', n: over.length }]} /></Bar>
      <Table rows={rows} href={(r) => `/launches/${r.id}`} none={view === 'over' ? 'No launch is finished yet.' : 'No launch is running. Start one when a new doctor is about to join.'} cols={[
        { key: 'name', label: 'Doctor', cell: (r) => <span className="block"><span className="block font-semibold" data-keep-words>{plain(r.consultant_name)}</span><span className="block text-xs text-slate-600">{[r.speciality_name, centre ? null : at.get(r.centre_id)].filter(Boolean).join(', ') || 'Speciality not set'}</span></span> },
        { key: 'joins', label: 'Joins', w: 150, cell: (r) => <span className="block"><span className="block tabular-nums" data-keep-words>{dayMonth(r.joining_on)}</span><span className="block text-xs text-slate-600">{since(r.joining_on, today)}</span></span> },
        { key: 'steps', label: 'Steps done', w: 200, cell: (r) => <span className="flex items-center gap-2"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100" aria-hidden><span className={cx('block h-full rounded-full', Number(r.steps_late) > 0 ? 'bg-amber-500' : 'bg-teal-700')} style={{ width: `${r.steps_total ? (100 * r.steps_done) / r.steps_total : 0}%` }} /></span><span className="whitespace-nowrap tabular-nums" data-keep-words>{r.steps_done} / {r.steps_total}</span>{Number(r.steps_late) > 0 && r.status === 'active' ? <Chip tone="bad"><span data-keep-words>{r.steps_late}</span> <span>late</span></Chip> : null}</span> },
        view === 'over'
          ? { key: 'state', label: 'How it ended', w: 180, cell: (r) => <Chip tone={r.status === 'done' ? 'good' : 'none'}>{r.status === 'done' ? 'All steps done' : 'Stopped'}</Chip> }
          : { key: 'next', label: 'Next step', cell: (r) => { const s = next.get(r.id); return s ? <span className="block"><span className="block">{s.label}</span><span className={cx('block text-xs', s.due_on < today ? 'font-semibold text-red-700' : 'text-slate-600')}><span>{dayWord(s.due_on)}</span>{s.role ? <>, <span>{s.role.name}</span></> : null}</span></span> : null; } },
        { key: 'owner', label: 'Run by', w: 170, desk: true, cell: (r) => (r.owner_name ? <span data-keep-words>{plain(r.owner_name)}</span> : null) }]} />
    </>
  );
}
