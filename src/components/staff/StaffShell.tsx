import Link from '@/components/shared/Link';
import { switchRole } from '@/app/actions';
import { getPermissions, roleLabel, type StaffProfile, type StaffRole } from '@/lib/staff';
import { getLabels, getScreenWords } from '@/lib/labels';
import { ScreenWords } from './ScreenWords';
import { LanguageSwitch } from './LanguageSwitch';
import { StaffFrame, type FrameGroup } from './StaffFrame';
import { simpleKind, simpleMenu } from '@/lib/simple-mode';

/** Header for every staff screen: who is signed in, the role and centre in use, and sign out. */
export async function StaffShell({ profile, activeRole, children }: {
  profile: StaffProfile; activeRole: StaffRole | null; children: React.ReactNode;
}) {
  const [permissions, t, screenWords] = await Promise.all([getPermissions(), getLabels(), getScreenWords()]);
  const settings = ['masters.manage', 'staff.manage', 'journey.manage'].some((p) => permissions.has(p));
  const has = (p: string) => permissions.has(p);
  const item = (show: boolean, href: string, key: string, label: string) => (show ? [{ href, label: t(key, label) }] : []);
  const simple = simpleKind(activeRole?.role_code);
  const groups: FrameGroup[] = simple
    ? simpleMenu(simple).map((i) => ({ key: i.key, label: t(`nav.simple.${i.key}`, i.label), items: [{ href: i.href, label: t(`nav.simple.${i.key}`, i.label) }] }))
    : [
    { key: 'today', label: t('nav.group.today', 'Today'), items: [
      ...item(true, '/', 'nav.my_work', 'My work'), ...item(true, '/people', 'nav.patients', 'Patients'), ...item(true, '/board', 'nav.board', 'Board'),
    ] },
    { key: 'before', label: t('nav.group.before', 'Before admission'), items: [
      ...item(has('lead.view'), '/leads', 'nav.leads', 'Leads'), ...item(has('lead.view') || has('call.view_all'), '/calls', 'nav.calls', 'Calls'),
      ...item(has('inbox.view'), '/inbox', 'nav.whatsapp', 'WhatsApp'), ...item(has('appointment.view'), '/appointments', 'nav.appointments', 'Appointments'), ...item(has('appointment.view'), '/health-checks', 'nav.healthchecks', 'Health checks'),
      ...item(has('opd.view'), '/opd', 'nav.opd', 'OPD'), ...item(has('case.view'), '/cases', 'nav.cases', 'Admissions'), ...item(has('lead.view') || has('case.view') || has('opd.view'), '/packages', 'nav.packages', 'Package prices'), ...item(has('opinion.view'), '/opinions', 'nav.opinions', 'Second opinions'),
    ] },
    { key: 'stay', label: t('nav.group.stay', 'In hospital'), items: [
      ...item(has('bed.view'), '/admissions', 'nav.arrivals', 'Arrivals'), ...item(has('bed.view'), '/beds', 'nav.beds', 'Beds'),
      ...item(has('bed.view'), '/inpatients', 'nav.inpatients', 'In-patients'), ...item(has('bed.view') && has('stay.service'), '/rounds', 'nav.rounds', 'Rounds'),
      ...item(has('ot.view'), '/ot', 'nav.ot', 'Theatre'), ...item(has('daycare.view'), '/daycare', 'nav.daycare', 'Day-care'), ...item(has('visitor.scan'), '/visitors', 'nav.visitors', 'Visitor gate'), ...item(has('order.view'), '/diagnostics', 'nav.diagnostics', 'Lab and radiology'),
      ...item(has('cashless.view'), '/cashless', 'nav.cashless', 'Insurance'), ...item(has('bed.view'), '/complaints', 'nav.complaints', 'Complaints'), ...item(has('grievance.view'), '/grievances', 'nav.grievances', 'Grievance register'), ...item(has('bed.view'), '/discharge', 'nav.discharge', 'Discharge'),
    ] },
    { key: 'after', label: t('nav.group.after', 'After going home'), items: [
      ...item(has('followup.view'), '/followups', 'nav.followups', 'Follow-ups'), ...item(has('followup.view') || has('discharge.work') || has('stay.plan'), '/home-care', 'nav.homecare', 'Home care'), ...item(has('survey.view'), '/surveys', 'nav.surveys', 'Feedback'),
    ] },
    { key: 'growth', label: t('nav.group.growth', 'Growth'), items: [
      ...item(has('marketing.view'), '/marketing', 'nav.marketing', 'Marketing'), ...item(has('network.view') || has('network.manage'), '/network', 'nav.network', 'Network'), ...item(has('loyalty.view'), '/loyalty', 'nav.loyalty', 'Loyalty cards'), ...item(has('camp.screen') || has('marketing.view'), '/camps', 'nav.camps', 'Health camps'), ...item(has('marketing.view') || has('cockpit.view') || has('network.view'), '/launches', 'nav.launches', 'Doctor launches'),
      ...item(true, '/events', 'nav.events', 'Events'),
    ] },
    { key: 'numbers', label: t('nav.group.numbers', 'Numbers'), items: [
      ...item(has('cockpit.view') || activeRole?.role_code === 'consultant', '/cockpit', 'nav.cockpit', has('cockpit.view') ? 'Cockpit' : 'My numbers'),
      ...item(has('cockpit.view'), '/huddle', 'nav.huddle', 'Daily huddle'), ...item(true, '/scoreboard', 'nav.scoreboard', has('cockpit.view') ? 'Staff scoreboard' : 'My scoreboard'), ...item(true, '/knowledge', 'nav.knowledge', 'Knowledge base'), ...item(has('cockpit.view'), '/reports', 'nav.reports', 'Reports'), ...item(settings, '/settings', 'nav.settings', 'Settings'),
    ] },
  ].filter((g) => g.items.length > 0);
  const initials = profile.full_name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'H1';
  const account = (
    <>
      {profile.roles.length > 1 ? (
        <form action={switchRole} className="space-y-2">
          <label htmlFor="staff_role_id" className="block text-xs font-medium text-slate-600">{t('nav.working_as', 'Working as')}</label>
          <div className="flex gap-2">
            <select id="staff_role_id" name="staff_role_id" defaultValue={activeRole?.staff_role_id} className="h-10 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm">
              {profile.roles.map((r) => <option key={r.staff_role_id} value={r.staff_role_id}>{roleLabel(r)}</option>)}
            </select>
            <button type="submit" className="h-10 shrink-0 rounded-md border border-slate-300 px-3 text-sm font-medium">{t('nav.change', 'Change')}</button>
          </div>
        </form>
      ) : null}
      <div><p className="mb-1 text-xs font-medium text-slate-600">{t('nav.language', 'Screen language')}</p><LanguageSwitch current={profile.preferred_language} /></div>
      <form action="/auth/sign-out" method="post">
        <button type="submit" className="h-10 w-full rounded-md border border-red-200 px-3 text-sm font-medium text-red-700 hover:bg-red-50">{t('nav.sign_out', 'Sign out')}</button>
      </form>
    </>
  );
  return (
    <>
      {screenWords ? <ScreenWords lang={screenWords.lang} words={screenWords.words} /> : null}
      <StaffFrame groups={groups} account={account}
        user={{ name: profile.full_name, role: activeRole ? roleLabel(activeRole) : '', initials }}
        words={{ menu: t('nav.menu', 'Menu'), close: t('nav.close', 'Close'), search: t('nav.search', 'Search screens…'), hide: t('nav.hide_menu', 'Hide menu'), show: t('nav.show_menu', 'Show menu'), noMatch: t('nav.no_match', 'No screen with that name.') }}>
        {children}
      </StaffFrame>
    </>
  );
}
