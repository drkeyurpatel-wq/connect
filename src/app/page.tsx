import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { getLabels } from '@/lib/labels';
import { StaffShell } from '@/components/staff/StaffShell';
import { EscalationRow, TaskRow, type EscalationRowData, type TaskRowData } from '@/components/staff/TaskRow';

type TaskLive = {
  id: string; title: string; colour: TaskRowData['colour']; seconds_left: number | null;
  person_id: string | null; centre_id: string; subject_type: string | null; subject_id: string | null;
};

type Esc = { id: string; level: number; raised_at: string; task: { title: string; person_id: string | null } | null };

/** Home: what is waiting on me, oldest first, for the role and centre I am working in. */
export default async function HomePage() {
  const profile = await getStaffProfile();
  if (!profile) redirect('/auth/sign-out');
  const role = getActiveRole(profile);
  const t = await getLabels();
  const words = { done: t('task.done', 'Done'), open: t('task.open', 'Open'), green: t('task.on_time', 'On time'), amber: t('task.due_soon', 'Due soon'), red: t('task.late', 'Late') };

  let tasks: TaskLive[] = [];
  let escalations: Esc[] = [];
  let people = new Map<string, { full_name: string; health1_id: string }>();
  let loadError = false;
  if (role) {
    const supabase = createClient();
    // Tasks given to me by name always show. Tasks nobody owns show for the role and centre I am working in.
    const unowned = ['owner_staff_id.is.null', `owner_role_id.eq.${role.role_id}`, ...(role.centre_id ? [`centre_id.eq.${role.centre_id}`] : [])].join(',');
    const query = supabase.schema('crm').from('task_live')
      .select('id, title, colour, seconds_left, person_id, centre_id, subject_type, subject_id')
      .eq('status', 'open')
      .or(`owner_staff_id.eq.${profile.staff_id},and(${unowned})`)
      .order('due_at', { ascending: true, nullsFirst: false }).limit(100);
    const { data, error } = await query;
    loadError = Boolean(error);
    tasks = (data ?? []) as TaskLive[];

    let escQuery = supabase.schema('crm').from('escalation')
      .select('id, level, raised_at, centre_id, task:task_id(title, person_id)')
      .is('closed_at', null).eq('to_role_id', role.role_id).order('raised_at').limit(100);
    if (role.centre_id) escQuery = escQuery.eq('centre_id', role.centre_id);
    const { data: escRows } = await escQuery;
    escalations = (escRows ?? []) as unknown as Esc[];

    const ids = Array.from(new Set([...tasks.map((t) => t.person_id), ...escalations.map((e) => e.task?.person_id ?? null)]
      .filter((v): v is string => Boolean(v))));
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
      openOnly: t.subject_type === 'lead' || t.subject_type === 'conversation' || t.subject_type === 'admission_case' || t.subject_type === 'checklist_item' || t.subject_type === 'admission' || t.subject_type === 'bed' || t.subject_type === 'service_request' || t.subject_type === 'complaint' || t.subject_type === 'order' || t.subject_type === 'discharge_step' || t.subject_type === 'followup' || t.subject_type === 'service_recovery' || t.subject_type === 'review' || t.subject_type === 'cross_consult',
      href: t.subject_type === 'lead' && t.subject_id ? `/leads/${t.subject_id}`
        : t.subject_type === 'conversation' && t.subject_id ? `/inbox/${t.subject_id}`
        : t.subject_type === 'admission_case' && t.subject_id ? `/cases/${t.subject_id}`
        : t.subject_type === 'checklist_item' && t.subject_id ? `/cases/checklist/${t.subject_id}`
        : t.subject_type === 'opd_visit' && t.subject_id ? `/opd/${t.subject_id}`
        : t.subject_type === 'admission' ? '/admissions'
        : t.subject_type === 'bed' && t.subject_id ? `/beds/${t.subject_id}`
        : t.subject_type === 'service_request' && t.subject_id ? `/requests/${t.subject_id}`
        : t.subject_type === 'complaint' && t.subject_id ? `/complaints/${t.subject_id}`
        : t.subject_type === 'order' ? '/diagnostics'
        : t.subject_type === 'discharge_step' && t.subject_id ? `/discharge/step/${t.subject_id}`
        : (t.subject_type === 'followup' || t.subject_type === 'followup_concern') && t.subject_id ? `/followups/${t.subject_id}`
        : t.subject_type === 'service_recovery' && t.subject_id ? `/surveys/recovery/${t.subject_id}`
        : t.subject_type === 'review' && t.subject_id ? `/marketing/reviews/${t.subject_id}`
        : t.subject_type === 'cross_consult' && t.subject_id ? `/inpatients/consult/${t.subject_id}`
        : t.subject_type === 'readmission' && t.subject_id ? `/inpatients/${t.subject_id}`
        : t.subject_type === 'critical_result' && t.subject_id ? `/inpatients/${t.subject_id}#tests`
        : t.person_id ? `/people/${t.person_id}` : null,
    };
  });

  const sentUp: EscalationRowData[] = escalations.map((e) => {
    const p = e.task?.person_id ? people.get(e.task.person_id) : undefined;
    return {
      id: e.id, title: e.task?.title ?? 'Late task', level: e.level, since: formatDateTimeIST(e.raised_at),
      personLine: p ? `${p.full_name} (${p.health1_id})` : null,
    };
  });

  return (
    <StaffShell profile={profile} activeRole={role}>
      {sentUp.length > 0 ? (
        <section className="mb-6">
          <h2 className="text-xl font-semibold text-red-800">{t('home.late_title', 'Late work sent up to you')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('home.late_subtitle', 'Each one closes only with a note.')}</p>
          <ul className="mt-3 space-y-3">
            {sentUp.map((e) => <EscalationRow key={e.id} item={e} />)}
          </ul>
        </section>
      ) : null}
      <h1 className="text-xl font-semibold">{t('home.title', 'My work')}</h1>
      <p className="mt-1 text-sm text-slate-600">{t('home.subtitle', 'What is waiting on you, oldest first.')}</p>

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
          {t('home.empty', 'Nothing is waiting on you right now.')}
        </p>
      ) : (
        <ul className="mt-5 space-y-3">
          {rows.map((row) => <TaskRow key={row.id} task={row} words={words} />)}
        </ul>
      )}
    </StaffShell>
  );
}
