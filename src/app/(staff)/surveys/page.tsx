import { notFound } from 'next/navigation';
import { FilterBar } from '@/components/shared/FilterBar';
import { Bar, Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { addDays, todayIST } from '@/lib/appointments';
import { dayMonth, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { plain } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; full_name: string; health1_id: string; consultant_name: string | null; moment: string; score: number; tags: string[]; comment: string | null; taken_at: string; recovery_status: string | null; recovery_open_seconds: number | null };
type Numbers = { taken: number; average: number | null; low: number; happy: number; waiting: number; waiting_late: number };
const MOMENT: Record<string, string> = { discharge: 'When going home', day30: 'A month later' };

/** What patients said: the last 30 days, with the unhappy patients who still wait for a call in front. */
export default async function SurveysPage({ searchParams }: { searchParams: { show?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('survey.view')) notFound();
  const filters = getFilters(); const centre = role?.centre_id ?? filters.centre ?? null; const doctor = filters.consultant ?? null; const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page);
  const numbers = await crm.rpc('feedback_numbers', { p_centre: centre, p_consultant: doctor }); const n = (numbers.data ?? { taken: 0, average: null, low: 0, happy: 0, waiting: 0, waiting_late: 0 }) as Numbers;
  // The unhappy patients who wait for a call open first, as long as there are any.
  const show = ['waiting', 'low', 'happy', 'all'].includes(searchParams.show ?? '') ? searchParams.show! : n.waiting > 0 ? 'waiting' : 'all';
  let list = crm.from('survey_live').select('id, full_name, health1_id, consultant_name, moment, score, tags, comment, taken_at, recovery_status, recovery_open_seconds', { count: 'exact' }).eq('is_training', false).order('taken_at', { ascending: show === 'waiting' }).order('id').range(from, to);
  list = show === 'waiting' ? list.eq('recovery_status', 'open') : list.gte('taken_at', `${addDays(todayIST(), -30)}T00:00:00+05:30`);
  if (show === 'low') list = list.lte('score', 6); if (show === 'happy') list = list.gte('score', 9);
  if (centre) list = list.eq('centre_id', centre); if (doctor) list = list.eq('consultant_id', doctor);
  if (q) list = list.or(anyHas(['full_name', 'health1_id', 'comment'], q));
  const [found, tags] = await Promise.all([list, crm.from('survey_reason_tag').select('code, name'), crm.rpc('log_read', { p_table: 'survey_response', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const tagName = new Map(((tags.data ?? []) as { code: string; name: string }[]).map((t) => [t.code, t.name])); const at = (x: { show?: string; page?: number }) => addressOf('/surveys', { show: x.show ?? show, q, page: x.page });

  return (
    <div>
      <ListHead title="Feedback" note={<span>what patients said in the last 30 days</span>} />
      <Facts items={[
        { label: 'Waiting for a call', value: n.waiting.toLocaleString('en-IN'), note: n.waiting_late > 0 ? <span className="font-semibold text-red-700"><span data-keep-words>{n.waiting_late}</span> <span>longer than a day</span></span> : 'unhappy patients', tone: n.waiting > 0 ? 'bad' : undefined, href: at({ show: 'waiting' }), on: show === 'waiting' },
        { label: 'Average score', value: n.average === null ? '–' : Number(n.average).toFixed(1), note: 'out of 10', href: at({ show: 'all' }) },
        { label: 'Scored 6 or lower', value: n.low.toLocaleString('en-IN'), note: n.taken > 0 ? <span data-keep-words>{Math.round((100 * n.low) / n.taken)}%</span> : null, href: at({ show: 'low' }), on: show === 'low' },
        { label: 'Scored 9 or 10', value: n.happy.toLocaleString('en-IN'), note: n.taken > 0 ? <span data-keep-words>{Math.round((100 * n.happy) / n.taken)}%</span> : null, href: at({ show: 'happy' }), on: show === 'happy' },
        { label: 'Scores taken', value: n.taken.toLocaleString('en-IN'), note: 'in 30 days', href: at({ show: 'all' }), on: show === 'all' },
      ]} />
      <div className="mt-3"><FilterBar fields={['consultant']} path="/surveys" /></div>
      <Bar>
        <Seg label="Feedback" current={show} items={[{ key: 'waiting', label: 'Waiting for a call', href: at({ show: 'waiting' }), n: n.waiting, late: true }, { key: 'low', label: 'Unhappy', href: at({ show: 'low' }), n: n.low }, { key: 'happy', label: 'Happy', href: at({ show: 'happy' }), n: n.happy }, { key: 'all', label: 'All', href: at({ show: 'all' }), n: n.taken }]} />
        <Find path="/surveys" q={q} label="Patient or words" keep={{ show }} />
      </Bar>
      {found.error && page === 0 ? <Failed /> : (
        <Table rows={(found.data ?? []) as Row[]} href={(r) => `/surveys/${r.id}`} none={q ? 'No answer fits.' : show === 'waiting' ? 'Nobody waits for a call.' : 'No feedback in the last 30 days.'} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> },
          { key: 's', label: 'Score', right: true, cell: (r) => <Chip tone={r.score <= 6 ? 'bad' : r.score >= 9 ? 'good' : 'none'}><span className="tabular-nums">{r.score}</span></Chip> },
          { key: 'w', label: 'What they said', cell: (r) => <span>{r.tags.length > 0 ? <span className="block font-medium">{r.tags.map((t, i) => <span key={t}>{i > 0 ? ', ' : null}<span>{tagName.get(t) ?? t}</span></span>)}</span> : null}{r.comment ? <span className="line-clamp-2 break-words text-slate-700" data-keep-words>{r.comment}</span> : r.tags.length === 0 ? <span className="text-slate-500">–</span> : null}</span> },
          { key: 'd', label: 'Doctor', cell: (r) => <span data-keep-words>{plain(r.consultant_name) || '–'}</span> },
          { key: 'm', label: 'Asked', cell: (r) => <span><span data-keep-words>{dayMonth(r.taken_at)}</span><span className="block text-xs text-slate-500">{MOMENT[r.moment] ?? r.moment}</span></span> },
          { key: 'r', label: 'Call', right: true, cell: (r) => (r.recovery_status === 'open' ? <span className={(r.recovery_open_seconds ?? 0) > 86_400 ? 'font-semibold text-red-700' : 'font-medium text-amber-800'}><span>Waits for</span> <span data-keep-words>{span((r.recovery_open_seconds ?? 0) * 1000)}</span></span> : r.recovery_status === 'closed' ? <span className="text-emerald-700">Called</span> : '–') },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
