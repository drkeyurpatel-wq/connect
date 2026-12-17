import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { TaskRow, type TaskRowData } from '@/components/staff/TaskRow';

type TaskLive = {
  id: string; title: string; colour: TaskRowData['colour']; seconds_left: number | null;
  person_id: string | null; centre_id: string;
};

/** Home: what is waiting on me, oldest first, for the role and centre I am working in. */
export default async function HomePage() {
  const profile = await getStaffProfile();
  if (!profile) redirect('/auth/sign-out');
  const role = getActiveRole(profile);

  let tasks: TaskLive[] = [];
  let people = new Map<string, { full_name: string; health1_id: string }>();
  let loadError = false;
  if (role) {
    const supabase = createClient();
    let query = supabase.schema('crm').from('task_live')
      .select('id, title, colour, seconds_left, person_id, centre_id')
      .eq('status', 'open').eq('owner_role_id', role.role_id)
      .order('due_at', { ascending: true, nullsFirst: false }).limit(100);
    if (role.centre_id) query = query.eq('centre_id', role.centre_id);
    const { data, error } = await query;
    loadError = Boolean(error);
    tasks = (data ?? []) as TaskLive[];

    const ids = Array.from(new Set(tasks.map((t) => t.person_id).filter((v): v is string => Boolean(v))));
    if (ids.length > 0) {
      const { data: rows } = await supabase.schema('crm').from('person').select('id, full_name, health1_id').in('id', ids);
      people = new Map((rows ?? []).map((p) => [p.id as string, { full_name: p.full_name as string, health1_id: p.health1_id as string }]));
      await Promise.all(ids.map((id) => supabase.schema('crm').rpc('log_read', {
        p_table: 'person', p_row_id: id, p_person_id: id, p_centre_id: role.centre_id ?? profile.home_centre_id,
      })));
    }
  }

  const rows: TaskRowData[] = tasks.map((t) => {
    const p = t.person_id ? people.get(t.person_id) : undefined;
    const left = t.seconds_left;
    return {
      id: t.id,
      title: t.title,
      colour: t.colour,
      timeText: left === null ? 'no time limit' : left >= 0 ? `${formatDuration(left)} left` : `${formatDuration(-left)} late`,
      personLine: p ? `${p.full_name} (${p.health1_id})` : null,
    };
  });

  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="text-xl font-semibold">My work</h1>
      <p className="mt-1 text-sm text-slate-600">What is waiting on you, oldest first.</p>

      {!role ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          You are signed in, but no role has been given to you yet. Ask your supervisor to add your role.
        </p>
      ) : loadError ? (
        <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          The work list could not be loaded. Refresh the page. If it keeps happening, tell your supervisor.
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-700">
          Nothing is waiting on you right now.
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {rows.map((t) => <TaskRow key={t.id} task={t} />)}
        </ul>
      )}
    </StaffShell>
  );
}
