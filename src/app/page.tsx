import { simpleKind } from '@/lib/simple-mode';
import { Suspense } from 'react';
import { DashboardLoading } from '@/components/charts/DashboardLoading';
import { RoleDashboard, dashKind } from '@/components/charts/RoleDashboard';
import { readRange } from '@/lib/chart';
import Link from '@/components/shared/Link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getActiveRole, getStaffProfile } from '@/lib/staff';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { getLabels } from '@/lib/labels';
import { StaffShell } from '@/components/staff/StaffShell';
import { JourneyRail, type RailStage } from '@/components/staff/JourneyRail';
import { DoctorDay, type DoctorWords } from '@/components/staff/DoctorDay';
import { getPermissions } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { minutes, openLink, percent, type CentreRow } from '@/lib/cockpit';
import { EscalationRow, TaskRow, type EscalationRowData, type TaskRowData } from '@/components/staff/TaskRow';
import { HomeWidgets, simpleTiles, tilesFor, type HomeNumbers } from '@/components/staff/HomeWidgets';

type TaskLive = {
  id: string; title: string; colour: TaskRowData['colour']; seconds_left: number | null;
  person_id: string | null; centre_id: string; subject_type: string | null; subject_id: string | null;
};

type Esc = { id: string; level: number; raised_at: string; task: { title: string; person_id: string | null } | null };

/** Home: what is waiting on me, oldest first, for the role and centre I am working in. */
/** The name to greet with: the first name, keeping a title such as Dr. */
function greetName(full: string): string {
  const w = full.trim().split(/\s+/);
  return /^(dr|mr|mrs|ms|prof)\.?$/i.test(w[0] ?? '') && w[1] ? `${w[0]} ${w[1]}` : w[0] ?? full;
}

export default async function HomePage({ searchParams }: { searchParams?: { range?: string } }) {
  const profile = await getStaffProfile();
  if (!profile) redirect('/auth/sign-out');
  const role = getActiveRole(profile);
  const simple = simpleKind(role?.role_code);
  const t = await getLabels();
  const words = { done: t('task.done', 'Done'), open: t('task.open', 'Open'), green: t('task.on_time', 'On time'), amber: t('task.due_soon', 'Due soon'), red: t('task.late', 'Late') };

  let tasks: TaskLive[] = [];
  let escalations: Esc[] = [];
  let people = new Map<string, { full_name: string; health1_id: string }>();
  let loadError = false;
  let stages: RailStage[] = [];
  let doctor: { id: string; full_name: string } | null = null;
  let widgetGroups: ReturnType<typeof tilesFor> = []; let homeNumbers: HomeNumbers = {};
  if (role) {
    const permissions = await getPermissions();
    const has = (p: string) => permissions.has(p);
    // A doctor's own day replaces the centre numbers on their home screen.
    const { data: me } = simple ? { data: null } : await createClient().schema('crm').from('consultant').select('id, full_name').eq('staff_id', profile.staff_id).is('deleted_at', null).eq('active', true).limit(1).maybeSingle();
    doctor = (me as { id: string; full_name: string } | null) ?? null;
    // Today's tiles for this role, each opening the list behind it.
    const crmHome = createClient().schema('crm');
    const [{ data: hn }, { data: hm }] = await Promise.all([
      crmHome.rpc('home_numbers', { p_centre: role.centre_id ?? null }), simple ? Promise.resolve({ data: null }) : crmHome.rpc('home_numbers_more', { p_centre: role.centre_id ?? null }),
    ]);
    homeNumbers = { ...((hn ?? {}) as HomeNumbers), ...((hm ?? {}) as HomeNumbers) };
    widgetGroups = simple ? simpleTiles(simple, homeNumbers, has) : tilesFor(role.role_code, has, homeNumbers, !!doctor);
    // The centre rail is only for a role with no tiles of its own, so its heavy query runs only then.
    if (widgetGroups.length === 0 && !simple && !doctor && ['lead.view', 'appointment.view', 'opd.view', 'case.view', 'bed.view', 'cockpit.view', 'survey.view'].some(has)) {
      const today = todayIST();
      const { data: cockpit } = await createClient().schema('crm').rpc('centre_cockpit', { p_from: today, p_to: today, p_centre: role.centre_id ?? null });
      const rows = (cockpit ?? []) as CentreRow[];
      if (rows.length > 0) {
        const sum = (k: keyof CentreRow) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
        const go = (path: string) => (role.centre_id ? openLink(path, { centre: role.centre_id }) : path);
        const fb = rows.filter((r) => r.feedback_count > 0);
        const fbCount = sum('feedback_count');
        const fbScore = fbCount > 0 ? fb.reduce((a, r) => a + Number(r.feedback_score) * r.feedback_count, 0) / fbCount : null;
        const beds = sum('beds');
        const raw: RailStage[] = [
          { label: t('home.rail.find', 'Enquiries'), stops: [
            ...(has('lead.view') ? [{ key: 'leads', label: t('home.rail.leads', 'New leads today'), value: String(sum('leads')), sub: sum('leads') > 0 ? `${percent(sum('leads_contacted'), sum('leads'))} ${t('home.rail.spoken', 'spoken to')}` : undefined, href: '/leads' }] : []),
            ...(has('appointment.view') ? [{ key: 'appts', label: t('home.rail.appts', 'Appointments today'), value: String(sum('appointments')), href: go('/appointments') }] : []),
          ] },
          { label: t('home.rail.opd', 'OPD'), stops: [
            ...(has('opd.view') ? [{ key: 'opd', label: t('home.rail.seen', 'Seen today'), value: String(sum('opd_visits')), href: go('/opd') }] : []),
            ...(has('case.view') ? [{ key: 'advised', label: t('home.rail.advised', 'Advised admission'), value: String(sum('advised')), href: go('/cases') }] : []),
          ] },
          { label: t('home.rail.stay', 'In hospital'), stops: has('bed.view') ? [
            { key: 'beds', label: t('home.rail.beds', 'Beds in use'), value: beds > 0 ? `${sum('beds_occupied')}/${beds}` : '0', sub: beds > 0 ? percent(sum('beds_occupied'), beds) : t('home.rail.no_beds', 'No beds set up yet'), href: go('/beds') },
            { key: 'ip', label: t('home.rail.inpatients', 'In-patients'), value: String(sum('inpatients')), sub: sum('long_stay') > 0 ? `${sum('long_stay')} ${t('home.rail.long', 'staying longer than expected')}` : undefined, tone: sum('long_stay') > 0 ? 'warn' as const : undefined, href: go('/inpatients') },
          ] : [] },
          { label: t('home.rail.home', 'Going home'), stops: has('bed.view') ? [
            { key: 'due', label: t('home.rail.due', 'Expected to go today'), value: String(sum('discharges_due_today')), href: go('/inpatients') },
            { key: 'dis', label: t('home.rail.discharging', 'Being discharged now'), value: String(sum('discharges_in_progress')), sub: rows[0]?.discharge_median_minutes ? `${t('home.rail.usual', 'usually')} ${minutes(rows[0].discharge_median_minutes)}` : undefined, href: go('/discharge') },
          ] : [] },
          { label: t('home.rail.after', 'After'), stops: [
            ...(has('survey.view') ? [{ key: 'fb', label: t('home.rail.feedback', 'Feedback today'), value: fbScore === null ? '—' : `${fbScore.toFixed(1)}/10`, sub: `${fbCount} ${t('home.rail.answers', 'answers')}`, href: fbCount > 0 ? go('/surveys') : undefined }] : []),
            ...(has('cockpit.view') ? [{ key: 'late', label: t('home.rail.late', 'Late tasks at the centre'), value: String(sum('late_tasks')), tone: sum('late_tasks') > 0 ? 'late' as const : undefined, href: go('/cockpit/late') }] : []),
          ] },
        ];
        stages = raw.filter((st) => st.stops.length > 0);
      }
    }


    const supabase = createClient();
    // Tasks given to me by name always show. Tasks nobody owns show for the role and centre I am working in.
    const unowned = ['owner_staff_id.is.null', `owner_role_id.eq.${role.role_id}`, ...(role.centre_id ? [`centre_id.eq.${role.centre_id}`] : [])].join(',');
    const query = supabase.schema('crm').from('task_live')
      .select('id, title, colour, seconds_left, person_id, centre_id, subject_type, subject_id')
      .eq('status', 'open')
      .or(`owner_staff_id.eq.${profile.staff_id},and(${unowned})`)
      .order('due_at', { ascending: true, nullsFirst: false }).limit(100);
    let escQuery = supabase.schema('crm').from('escalation')
      .select('id, level, raised_at, centre_id, task:task_id(title, person_id)')
      .is('closed_at', null).eq('to_role_id', role.role_id).order('raised_at').limit(100);
    if (role.centre_id) escQuery = escQuery.eq('centre_id', role.centre_id);
    const [{ data, error }, { data: escRows }] = await Promise.all([query, escQuery]);
    loadError = Boolean(error);
    tasks = (data ?? []) as TaskLive[];
    escalations = (escRows ?? []) as unknown as Esc[];

    const ids = Array.from(new Set([...tasks.map((t) => t.person_id), ...escalations.map((e) => e.task?.person_id ?? null)]
      .filter((v): v is string => Boolean(v))));
    if (ids.length > 0) {
      const { data: rows } = await supabase.schema('crm').from('person').select('id, full_name, health1_id').in('id', ids);
      people = new Map((rows ?? []).map((p) => [p.id as string, { full_name: p.full_name as string, health1_id: p.health1_id as string }]));
      await supabase.schema('crm').rpc('log_reads', { p_table: 'person', p_person_ids: ids, p_centre_id: role.centre_id ?? profile.home_centre_id });
    }
  }

  const doctorWords: DoctorWords = {
    title: t('doctor.title', 'My day'), numbers: t('doctor.numbers', 'My numbers'), opd: t('doctor.opd', 'OPD today'), withYou: t('doctor.with_you', 'With you'),
    waiting: t('doctor.waiting', 'Waiting'), notHere: t('doctor.not_here', 'Not here yet'), seen: t('doctor.seen', 'Seen'), noOpd: t('doctor.no_opd', 'No OPD patient for you today.'),
    needOutcome: t('doctor.need_outcome', 'Outcome needed'), inpatients: t('doctor.inpatients', 'My in-patients'), noInpatients: t('doctor.no_inpatients', 'None of your patients is admitted.'),
    day: t('doctor.day', 'Day'), of: t('doctor.of', 'of'), noPlan: t('doctor.no_plan', 'No plan today'), longStay: t('doctor.long_stay', 'Long stay'), noDate: t('doctor.no_date', 'No discharge date'),
    theatre: t('doctor.theatre', 'Theatre today'), noTheatre: t('doctor.no_theatre', 'No theatre case today.'), deciding: t('doctor.deciding', 'Still deciding about admission'),
    noDeciding: t('doctor.no_deciding', 'Nobody is waiting to decide.'), daysOpen: t('doctor.days_open', 'days'), token: t('doctor.token', 'Token'), waited: t('doctor.waited', 'waited'), late: t('doctor.late', 'Late'),
  };

  const rows: TaskRowData[] = tasks.map((t) => {
    const p = t.person_id ? people.get(t.person_id) : undefined;
    const left = t.seconds_left;
    return {
      id: t.id,
      title: t.title,
      colour: t.colour,
      timeText: left === null ? 'no time limit' : left >= 0 ? `${formatDuration(left)} left` : `${formatDuration(-left)} late`,
      personLine: p ? `${p.full_name} (${p.health1_id})` : null,
      openOnly: t.subject_type === 'lead' || t.subject_type === 'conversation' || t.subject_type === 'admission_case' || t.subject_type === 'checklist_item' || t.subject_type === 'admission' || t.subject_type === 'bed' || t.subject_type === 'service_request' || t.subject_type === 'complaint' || t.subject_type === 'order' || t.subject_type === 'discharge_step' || t.subject_type === 'followup' || t.subject_type === 'service_recovery' || t.subject_type === 'review' || t.subject_type === 'cross_consult' || t.subject_type === 'insurance_request' || t.subject_type === 'loyalty_card' || t.subject_type === 'grievance' || t.subject_type === 'corporate_account' || t.subject_type === 'daycare_session' || t.subject_type === 'second_opinion' || t.subject_type === 'appointment' || t.subject_type === 'family_update_due' || t.subject_type === 'health_check' || t.subject_type === 'home_care_request' || t.subject_type === 'home_care_visit' || t.subject_type === 'launch_step',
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
        : t.subject_type === 'insurance_request' && t.subject_id ? `/cashless/${t.subject_id}`
        : t.subject_type === 'loyalty_card' && t.subject_id ? `/loyalty/${t.subject_id}`
        : t.subject_type === 'grievance' && t.subject_id ? `/grievances/${t.subject_id}`
        : t.subject_type === 'daycare_session' && t.subject_id ? `/daycare/${t.subject_id}`
        : t.subject_type === 'second_opinion' && t.subject_id ? `/opinions/${t.subject_id}`
        : t.subject_type === 'appointment' && t.subject_id ? `/appointments/${t.subject_id}`
        : t.subject_type === 'family_update_due' && t.subject_id ? `/inpatients/${t.subject_id}#family`
        : t.subject_type === 'health_check' && t.subject_id ? `/health-checks/${t.subject_id}`
        : t.subject_type === 'home_care_request' && t.subject_id ? `/home-care/${t.subject_id}`
        : t.subject_type === 'home_care_visit' ? '/home-care'
        : t.subject_type === 'launch_step' && t.subject_id ? `/launches/step/${t.subject_id}`
        : t.subject_type === 'corporate_account' && t.subject_id ? `/network/accounts/${t.subject_id}`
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
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">{new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })}{role?.centre_name ? ` · ${role.centre_name}` : ''}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t('home.greeting', 'Good day')}, <span data-keep-words>{greetName(profile.full_name)}</span></h1>
          {simple ? null : <p className="mt-1 max-w-2xl text-sm text-slate-600">{t('home.greeting_sub', 'Today at a glance. Tap any number to see the patients behind it.')}</p>}
        </div>
        {simple === 'callcentre' ? <Link href="/leads/new" className="inline-flex h-11 items-center gap-1.5 rounded-md bg-brand px-5 text-base font-semibold text-brand-fg">{t('home.add_enquiry', 'Add an enquiry')}</Link>
          : simple === 'frontdesk' ? <Link href="/opd/walk-in" className="inline-flex h-11 items-center gap-1.5 rounded-md bg-brand px-5 text-base font-semibold text-brand-fg">{t('home.walk_in', 'Patient without appointment')}</Link>
          : <Link href="/people" className="inline-flex h-10 items-center gap-1.5 rounded-md bg-brand px-4 text-sm font-semibold text-brand-fg">{t('home.find_patient', 'Find a patient')}</Link>}
      </div>
      {sentUp.length > 0 ? (
        <section className="mb-6">
          <h2 className="text-xl font-semibold text-red-800">{t('home.late_title', 'Late work sent up to you')}</h2>
          <p className="mt-1 text-sm text-slate-600">{t('home.late_subtitle', 'Each one closes only with a note.')}</p>
          <ul className="mt-3 space-y-3">
            {sentUp.map((e) => <EscalationRow key={e.id} item={e} />)}
          </ul>
        </section>
      ) : null}
      {doctor ? (
        <div className="mb-6">
          <DoctorDay consultantId={doctor.id} name={doctor.full_name} w={doctorWords} />
        </div>
      ) : null}
      <HomeWidgets groups={widgetGroups} n={homeNumbers} />
      {role && !simple && dashKind(role.role_code, !!doctor) ? <Suspense fallback={<DashboardLoading />}><RoleDashboard kind={dashKind(role.role_code, !!doctor)!} centreId={role.centre_id ?? null} days={readRange(searchParams?.range)} /></Suspense> : null}
      {stages.length > 0 ? (
        <div className="mb-6">
          <JourneyRail title={`${t('home.rail.title', 'Today')}${role?.centre_name ? ` at ${role.centre_name}` : ''}`} note={t('home.rail.note', 'Tap a number to see the patients behind it.')} stages={stages} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <div>
          <h2 id="work" className="scroll-mt-20 text-xl font-bold tracking-tight text-slate-900">{simple === 'callcentre' ? t('home.calls_title', 'Calls to make') : simple ? t('home.now_title', 'What to do now') : t('home.title', 'My work')}</h2>
          <p className="mt-1 text-sm text-slate-600">{simple ? t('home.simple_sub', 'Most urgent first. Tap a line to open it.') : t('home.subtitle', 'What is waiting on you, oldest first.')}</p>
        </div>
        {rows.length > 0 ? (
          <p className="ml-auto flex gap-3 text-sm font-medium">
            <span className="text-red-800">{rows.filter((r) => r.colour === 'red').length} {words.red.toLowerCase()}</span>
            <span className="text-amber-800">{rows.filter((r) => r.colour === 'amber').length} {words.amber.toLowerCase()}</span>
            <span className="text-emerald-800">{rows.filter((r) => r.colour === 'green').length} {words.green.toLowerCase()}</span>
          </p>
        ) : null}
      </div>

      {!role ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          You are signed in, but no role has been given to you yet. Ask your supervisor to add your role.
        </p>
      ) : loadError ? (
        <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          The work list could not be loaded. Refresh the page. If it keeps happening, tell your supervisor.
        </p>
      ) : rows.length === 0 ? (
        <p className="mt-5 card p-6 text-base text-slate-700">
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
