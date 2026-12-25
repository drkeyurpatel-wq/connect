import Link from '@/components/shared/Link';
import {
  AlarmClock, Armchair, BedDouble, CalendarCheck, CalendarClock, CalendarDays, ClipboardList, DoorOpen, FileText, HeartPulse, Home, Hourglass, LayoutGrid, LogIn, LogOut,
  MessageSquareText, MessageSquareWarning, PhoneCall, PhoneForwarded, PhoneMissed, Scissors, ShieldCheck, Stethoscope, UserPlus, Users,
} from 'lucide-react';

export type HomeNumbers = Record<string, number>;
type Tile = { key: string; label: string; href: string; sub?: string; tone?: 'late' | 'warn' | 'good' };
type Group = { title: string; tiles: Tile[] };

/** Which tiles each kind of role sees on its home screen. Every tile opens the list behind its number. */
export function tilesFor(roleCode: string, has: (p: string) => boolean, n: HomeNumbers, isDoctor: boolean): Group[] {
  const v = (k: string) => Number(n[k] ?? 0);
  const late = (k: string): Tile['tone'] => (v(k) > 0 ? 'late' : undefined);
  const frontDesk: Group = { title: 'Front desk today', tiles: [
    { key: 'appts_today', label: 'Appointments today', href: '/appointments', sub: `${v('appts_to_arrive')} still to arrive` },
    { key: 'opd_waiting', label: 'Waiting in OPD now', href: '/opd', tone: v('opd_waiting') > 5 ? 'warn' : undefined },
    { key: 'opd_seen', label: 'Seen by a doctor', href: '/opd' },
    { key: 'daycare_today', label: 'Day-care today', href: '/daycare', sub: `${v('daycare_in_chair')} in the chair` },
    { key: 'confirm_calls', label: 'Confirm calls to make', href: '/?show=calls', tone: late('confirm_calls') },
    { key: 'beds_free', label: 'Beds free', href: '/beds', sub: `of ${v('beds_total')}` },
    { key: 'insurance_waiting', label: 'Insurance approvals waiting', href: '/cashless' },
    { key: 'admissions_tomorrow', label: 'Admissions tomorrow', href: '/cases', sub: v('preop_calls') ? `${v('preop_calls')} day-before calls to make` : undefined },
    { key: 'hc_today', label: 'Health checks today', href: '/health-checks', sub: v('hc_reports') ? `${v('hc_reports')} report${v('hc_reports') === 1 ? '' : 's'} awaited` : undefined },
    { key: 'visitors_inside', label: 'Visitors inside now', href: '/visitors' },
  ] };
  const callCentre: Group = { title: 'Call centre today', tiles: [
    { key: 'leads_today', label: 'New enquiries today', href: '/leads' },
    { key: 'leads_not_called', label: 'Not called yet', href: '/leads', tone: late('leads_not_called') },
    { key: 'lead_calls_due', label: 'Calls due now', href: '/', sub: v('lead_calls_late') ? `${v('lead_calls_late')} late` : 'none late', tone: late('lead_calls_late') },
    { key: 'confirm_calls', label: 'Confirm tomorrow\u2019s appointments', href: '/', sub: `${v('appts_tomorrow')} booked for tomorrow` },
    { key: 'no_show_calls', label: 'Did not come: call back', href: '/', tone: late('no_show_calls') },
    { key: 'booked_today', label: 'Appointments booked today', href: '/appointments', tone: 'good' },
    { key: 'followups_due', label: 'Follow-up calls due', href: '/followups' },
    { key: 'opinions_open', label: 'Second opinions open', href: '/opinions' },
    { key: 'homecare_visits', label: 'Home visits due', href: '/home-care', sub: v('homecare_accept') ? `${v('homecare_accept')} request${v('homecare_accept') === 1 ? '' : 's'} to accept` : undefined, tone: late('homecare_accept') },
  ] };
  const hospital: Group = { title: 'In hospital today', tiles: [
    { key: 'inpatients', label: 'In-patients', href: '/inpatients', sub: `${v('beds_free')} of ${v('beds_total')} beds free` },
    { key: 'admissions_today', label: 'Admitted today', href: '/admissions' },
    { key: 'ot_today', label: 'Theatre cases today', href: '/ot' },
    { key: 'going_home', label: 'Fit to go home', href: '/discharge' },
    { key: 'admissions_tomorrow', label: 'Admissions tomorrow', href: '/cases', sub: v('preop_calls') ? `${v('preop_calls')} day-before calls open` : undefined },
    { key: 'insurance_waiting', label: 'Insurance approvals waiting', href: '/cashless' },
    { key: 'visitors_inside', label: 'Visitors inside now', href: '/visitors' },
  ] };
  const manager: Group[] = [
    { title: 'Enquiry to OPD today', tiles: [
      { key: 'leads_today', label: 'New enquiries', href: '/leads', sub: `${v('leads_not_called')} not called yet`, tone: late('leads_not_called') },
      { key: 'booked_today', label: 'Appointments booked', href: '/appointments' },
      { key: 'appts_today', label: 'Appointments today', href: '/appointments', sub: `${v('appts_to_arrive')} still to arrive` },
      { key: 'opd_seen', label: 'Seen in OPD', href: '/opd', sub: `${v('opd_waiting')} waiting now` },
      { key: 'advised_today', label: 'Advised admission', href: '/cases', sub: `${v('cases_deciding')} still deciding` },
      { key: 'daycare_today', label: 'Day-care sessions', href: '/daycare' },
    ] },
    hospital,
    { title: 'Needs attention', tiles: [
      { key: 'tasks_late', label: 'Late work', href: '/cockpit/late', sub: `of ${v('tasks_open')} open`, tone: late('tasks_late') },
      { key: 'grievances_open', label: 'Open grievances', href: '/grievances', tone: late('grievances_open') },
      { key: 'followups_due', label: 'Follow-up calls due', href: '/followups' },
      { key: 'opinions_open', label: 'Second opinions open', href: '/opinions' },
    ] },
  ];
  const keep = (g: Group[]) => g.map((x) => ({ ...x, tiles: x.tiles.filter((t) => allowed(t.href, has)) })).filter((x) => x.tiles.length > 0);
  if (isDoctor) return keep([{ title: 'My patients today', tiles: [
    { key: 'opinions_open', label: 'Second opinions for me', href: '/opinions', tone: late('opinions_open') },
    { key: 'daycare_today', label: 'My day-care sessions', href: '/daycare' },
    { key: 'ot_today', label: 'My theatre cases', href: '/ot' },
    { key: 'inpatients', label: 'My in-patients', href: '/inpatients' },
    { key: 'cases_deciding', label: 'Advised, still deciding', href: '/cases' },
    { key: 'followups_due', label: 'Follow-up calls due', href: '/followups' },
  ] }]);
  if (['cmd', 'unit_head', 'medical_director', 'app_admin', 'team_lead'].includes(roleCode)) return keep(manager);
  if (['call_centre_agent', 'call_centre_head', 'followup_desk'].includes(roleCode)) return keep([callCentre]);
  if (['nursing_incharge', 'room_coordinator', 'ot_coordinator', 'admission_desk', 'cashless_desk', 'billing'].includes(roleCode)) return keep([hospital]);
  return keep([frontDesk]);
}

/** Simple mode: three or four numbers only, the ones that say what to do next. */
export function simpleTiles(kind: 'callcentre' | 'frontdesk', n: HomeNumbers, has: (p: string) => boolean): Group[] {
  const v = (k: string) => Number(n[k] ?? 0);
  const late = (k: string): Tile['tone'] => (v(k) > 0 ? 'late' : undefined);
  const tiles: Tile[] = kind === 'callcentre' ? [
    { key: 'leads_not_called', label: 'New enquiries not called', href: '/leads', tone: late('leads_not_called') },
    { key: 'lead_calls_due', label: 'Calls due now', href: '/#work', sub: v('lead_calls_late') ? `${v('lead_calls_late')} late` : undefined, tone: late('lead_calls_late') },
    { key: 'confirm_calls', label: 'Confirm tomorrow\u2019s visits', href: '/#work' },
    { key: 'booked_today', label: 'Booked today', href: '/appointments', tone: 'good' },
  ] : [
    { key: 'appts_today', label: 'Appointments today', href: '/appointments', sub: `${v('appts_to_arrive')} still to arrive` },
    { key: 'opd_waiting', label: 'Waiting now', href: '/opd', tone: v('opd_waiting') > 5 ? 'warn' : undefined },
    { key: 'opd_seen', label: 'Seen by a doctor', href: '/opd' },
  ];
  return [{ title: '', tiles: tiles.filter((t) => allowed(t.href.replace('/#work', '/'), has)) }];
}

const NEED: Record<string, string> = {
  '/appointments': 'appointment.view', '/opd': 'opd.view', '/daycare': 'daycare.view', '/beds': 'bed.view', '/cashless': 'cashless.view', '/cases': 'case.view',
  '/leads': 'lead.view', '/followups': 'followup.view', '/opinions': 'opinion.view', '/inpatients': 'bed.view', '/admissions': 'bed.view', '/ot': 'ot.view',
  '/discharge': 'bed.view', '/grievances': 'grievance.view', '/cockpit/late': 'cockpit.view',
  '/health-checks': 'appointment.view', '/visitors': 'visitor.scan', '/home-care': 'followup.view',
};
function allowed(href: string, has: (p: string) => boolean) {
  const path = href.split('?')[0];
  return path === '/' || !NEED[path] || has(NEED[path]);
}

const TILE_ICON: Record<string, [typeof Users, string]> = {
  appts_today: [CalendarDays, 'bg-teal-50 text-teal-700'], opd_waiting: [Hourglass, 'bg-amber-50 text-amber-700'], opd_seen: [Stethoscope, 'bg-emerald-50 text-emerald-700'],
  daycare_today: [Armchair, 'bg-indigo-50 text-indigo-700'], confirm_calls: [PhoneCall, 'bg-sky-50 text-sky-700'], beds_free: [BedDouble, 'bg-teal-50 text-teal-700'],
  insurance_waiting: [ShieldCheck, 'bg-violet-50 text-violet-700'], admissions_tomorrow: [CalendarClock, 'bg-indigo-50 text-indigo-700'], hc_today: [HeartPulse, 'bg-rose-50 text-rose-700'],
  visitors_inside: [DoorOpen, 'bg-slate-100 text-slate-700'], leads_today: [UserPlus, 'bg-teal-50 text-teal-700'], leads_not_called: [PhoneMissed, 'bg-rose-50 text-rose-700'],
  lead_calls_due: [PhoneCall, 'bg-amber-50 text-amber-700'], no_show_calls: [PhoneForwarded, 'bg-orange-50 text-orange-700'], booked_today: [CalendarCheck, 'bg-emerald-50 text-emerald-700'],
  followups_due: [ClipboardList, 'bg-sky-50 text-sky-700'], opinions_open: [MessageSquareText, 'bg-violet-50 text-violet-700'], homecare_visits: [Home, 'bg-emerald-50 text-emerald-700'],
  inpatients: [Users, 'bg-teal-50 text-teal-700'], admissions_today: [LogIn, 'bg-emerald-50 text-emerald-700'], ot_today: [Scissors, 'bg-indigo-50 text-indigo-700'],
  going_home: [LogOut, 'bg-sky-50 text-sky-700'], advised_today: [FileText, 'bg-amber-50 text-amber-700'], tasks_late: [AlarmClock, 'bg-rose-50 text-rose-700'],
  grievances_open: [MessageSquareWarning, 'bg-orange-50 text-orange-700'], cases_deciding: [FileText, 'bg-amber-50 text-amber-700'],
};

export function HomeWidgets({ groups, n }: { groups: Group[]; n: HomeNumbers }) {
  if (groups.length === 0) return null;
  const tone = { late: 'text-red-700', warn: 'text-amber-700', good: 'text-emerald-700' } as const;
  return (
    <div className="mb-8 space-y-6">
      {groups.map((g) => (
        <section key={g.title}>
          {g.title ? <h2 className="mb-3 text-base font-semibold text-slate-900">{g.title}</h2> : null}
          <div className={`stagger grid grid-cols-2 gap-3.5 sm:grid-cols-3 ${g.title ? 'xl:grid-cols-6' : 'lg:grid-cols-4'}`}>
            {g.tiles.map((t) => {
              const [Icon, chip] = TILE_ICON[t.key] ?? [LayoutGrid, 'bg-teal-50 text-teal-700'];
              return (
                <Link key={`${g.title}-${t.key}`} href={t.href.startsWith('/?') ? '/' : t.href} className="card group block p-3.5 sm:p-5">
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0 pt-0.5 text-xs font-medium leading-snug text-slate-600 sm:text-sm">{t.label}</span>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${chip}`}><Icon className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden /></span>
                  </span>
                  <span className={`mt-2 block text-2xl font-bold tabular-nums tracking-tight sm:mt-3 lg:text-3xl ${t.tone ? tone[t.tone] : 'text-slate-900'}`}>{Number(n[t.key] ?? 0)}</span>
                  {t.sub ? <span className="mt-1 block text-xs text-slate-500">{t.sub}</span> : null}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
