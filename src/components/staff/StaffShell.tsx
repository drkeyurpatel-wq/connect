import Link from 'next/link';
import { switchRole } from '@/app/actions';
import { getPermissions, roleLabel, type StaffProfile, type StaffRole } from '@/lib/staff';
import { getLabels, getScreenWords } from '@/lib/labels';
import { ScreenWords } from './ScreenWords';
import { LanguageSwitch } from './LanguageSwitch';
import { BrandMark } from '@/components/shared/BrandMark';
import { NavMenu, type NavGroup } from './NavMenu';

/** Header for every staff screen: who is signed in, the role and centre in use, and sign out. */
export async function StaffShell({ profile, activeRole, children }: {
  profile: StaffProfile; activeRole: StaffRole | null; children: React.ReactNode;
}) {
  const [permissions, t, screenWords] = await Promise.all([getPermissions(), getLabels(), getScreenWords()]);
  const settings = ['masters.manage', 'staff.manage', 'journey.manage'].some((p) => permissions.has(p));
  const has = (p: string) => permissions.has(p);
  const item = (show: boolean, href: string, key: string, label: string) => (show ? [{ href, label: t(key, label) }] : []);
  const groups: NavGroup[] = [
    { label: t('nav.group.today', 'Today'), items: [
      ...item(true, '/', 'nav.my_work', 'My work'), ...item(true, '/people', 'nav.patients', 'Patients'), ...item(true, '/board', 'nav.board', 'Board'),
    ] },
    { label: t('nav.group.before', 'Before admission'), items: [
      ...item(has('lead.view'), '/leads', 'nav.leads', 'Leads'), ...item(has('lead.view') || has('call.view_all'), '/calls', 'nav.calls', 'Calls'),
      ...item(has('inbox.view'), '/inbox', 'nav.whatsapp', 'WhatsApp'), ...item(has('appointment.view'), '/appointments', 'nav.appointments', 'Appointments'), ...item(has('appointment.view'), '/health-checks', 'nav.healthchecks', 'Health checks'),
      ...item(has('opd.view'), '/opd', 'nav.opd', 'OPD'), ...item(has('case.view'), '/cases', 'nav.cases', 'Admissions'), ...item(has('lead.view') || has('case.view') || has('opd.view'), '/packages', 'nav.packages', 'Package prices'), ...item(has('opinion.view'), '/opinions', 'nav.opinions', 'Second opinions'),
    ] },
    { label: t('nav.group.stay', 'In hospital'), items: [
      ...item(has('bed.view'), '/admissions', 'nav.arrivals', 'Arrivals'), ...item(has('bed.view'), '/beds', 'nav.beds', 'Beds'),
      ...item(has('bed.view'), '/inpatients', 'nav.inpatients', 'In-patients'), ...item(has('bed.view') && has('stay.service'), '/rounds', 'nav.rounds', 'Rounds'),
      ...item(has('ot.view'), '/ot', 'nav.ot', 'Theatre'), ...item(has('daycare.view'), '/daycare', 'nav.daycare', 'Day-care'), ...item(has('visitor.scan'), '/visitors', 'nav.visitors', 'Visitor gate'), ...item(has('order.view'), '/diagnostics', 'nav.diagnostics', 'Lab and radiology'),
      ...item(has('cashless.view'), '/cashless', 'nav.cashless', 'Insurance'), ...item(has('bed.view'), '/complaints', 'nav.complaints', 'Complaints'), ...item(has('grievance.view'), '/grievances', 'nav.grievances', 'Grievance register'), ...item(has('bed.view'), '/discharge', 'nav.discharge', 'Discharge'),
    ] },
    { label: t('nav.group.after', 'After going home'), items: [
      ...item(has('followup.view'), '/followups', 'nav.followups', 'Follow-ups'), ...item(has('followup.view') || has('discharge.work') || has('stay.plan'), '/home-care', 'nav.homecare', 'Home care'), ...item(has('survey.view'), '/surveys', 'nav.surveys', 'Feedback'),
    ] },
    { label: t('nav.group.growth', 'Growth'), items: [
      ...item(has('marketing.view'), '/marketing', 'nav.marketing', 'Marketing'), ...item(has('network.view') || has('network.manage'), '/network', 'nav.network', 'Network'), ...item(has('loyalty.view'), '/loyalty', 'nav.loyalty', 'Loyalty cards'), ...item(has('camp.screen') || has('marketing.view'), '/camps', 'nav.camps', 'Health camps'),
      ...item(true, '/events', 'nav.events', 'Events'),
    ] },
    { label: t('nav.group.numbers', 'Numbers'), items: [
      ...item(has('cockpit.view') || activeRole?.role_code === 'consultant', '/cockpit', 'nav.cockpit', has('cockpit.view') ? 'Cockpit' : 'My numbers'),
      ...item(has('cockpit.view'), '/huddle', 'nav.huddle', 'Daily huddle'), ...item(true, '/scoreboard', 'nav.scoreboard', has('cockpit.view') ? 'Staff scoreboard' : 'My scoreboard'), ...item(true, '/knowledge', 'nav.knowledge', 'Knowledge base'), ...item(has('cockpit.view'), '/reports', 'nav.reports', 'Reports'), ...item(settings, '/settings', 'nav.settings', 'Settings'),
    ] },
  ].filter((g) => g.items.length > 0);
  return (
    <div className="min-h-screen bg-[#f4f7f6] pb-20 md:pb-0">
      {screenWords ? <ScreenWords lang={screenWords.lang} words={screenWords.words} /> : null}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link href="/" aria-label="Health1 Connect, My work"><BrandMark /></Link>
          <div className="flex w-full flex-wrap items-center gap-3 sm:ml-auto sm:w-auto">
            {profile.roles.length > 1 ? (
              <form action={switchRole} className="flex w-full items-center gap-2 sm:w-auto">
                <label htmlFor="staff_role_id" className="shrink-0 text-sm text-slate-600">{t('nav.working_as', 'Working as')}</label>
                <select id="staff_role_id" name="staff_role_id" defaultValue={activeRole?.staff_role_id}
                  className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:flex-none">
                  {profile.roles.map((r) => (
                    <option key={r.staff_role_id} value={r.staff_role_id}>{roleLabel(r)}</option>
                  ))}
                </select>
                <button type="submit" className="h-11 shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-medium">{t('nav.change', 'Change')}</button>
              </form>
            ) : activeRole ? (
              <span className="text-sm text-slate-600">{roleLabel(activeRole)}</span>
            ) : null}
            <span className="mr-auto text-sm font-medium sm:mr-0" data-keep-words>{profile.full_name}</span>
            <div className="hidden items-center gap-3 md:flex">
              <LanguageSwitch current={profile.preferred_language} />
              <form action="/auth/sign-out" method="post">
                <button type="submit" className="h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">{t('nav.sign_out', 'Sign out')}</button>
              </form>
            </div>
          </div>
        </div>
        <NavMenu groups={groups} menuLabel={t('nav.menu', 'Menu')} closeLabel={t('nav.close', 'Close')} extras={(
          <div className="flex flex-wrap items-center gap-3">
            <LanguageSwitch current={profile.preferred_language} />
            <form action="/auth/sign-out" method="post" className="ml-auto">
              <button type="submit" className="h-11 rounded-lg border border-slate-300 px-4 text-base font-medium">{t('nav.sign_out', 'Sign out')}</button>
            </form>
          </div>
        )} />
      </header>
      <main className="mx-auto max-w-6xl px-4 py-5">{children}</main>
    </div>
  );
}
