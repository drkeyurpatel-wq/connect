import Link from 'next/link';
import { switchRole } from '@/app/actions';
import { getPermissions, roleLabel, type StaffProfile, type StaffRole } from '@/lib/staff';
import { getLabels, getScreenWords } from '@/lib/labels';
import { ScreenWords } from './ScreenWords';
import { LanguageSwitch } from './LanguageSwitch';

/** Header for every staff screen: who is signed in, the role and centre in use, and sign out. */
export async function StaffShell({ profile, activeRole, children }: {
  profile: StaffProfile; activeRole: StaffRole | null; children: React.ReactNode;
}) {
  const [permissions, t, screenWords] = await Promise.all([getPermissions(), getLabels(), getScreenWords()]);
  const settings = ['masters.manage', 'staff.manage', 'journey.manage'].some((p) => permissions.has(p));
  return (
    <div className="min-h-screen bg-slate-50">
      {screenWords ? <ScreenWords lang={screenWords.lang} words={screenWords.words} /> : null}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2 text-base font-semibold">
            <span className="inline-block h-6 w-6 rounded bg-brand" aria-hidden />
            Health1 Connect
          </div>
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
            <LanguageSwitch current={profile.preferred_language} />
            <form action="/auth/sign-out" method="post">
              <button type="submit" className="h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">{t('nav.sign_out', 'Sign out')}</button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl flex-wrap gap-2 px-4 pb-3">
          <Link href="/" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.my_work', 'My work')}</Link>
          <Link href="/people" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.patients', 'Patients')}</Link>
          {permissions.has('lead.view') ? (
            <Link href="/leads" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.leads', 'Leads')}</Link>
          ) : null}
          {permissions.has('lead.view') || permissions.has('call.view_all') ? (
            <Link href="/calls" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.calls', 'Calls')}</Link>
          ) : null}
          {permissions.has('inbox.view') ? (
            <Link href="/inbox" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.whatsapp', 'WhatsApp')}</Link>
          ) : null}
          {permissions.has('appointment.view') ? (
            <Link href="/appointments" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.appointments', 'Appointments')}</Link>
          ) : null}
          {permissions.has('opd.view') ? (
            <Link href="/opd" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.opd', 'OPD')}</Link>
          ) : null}
          {permissions.has('case.view') ? (
            <Link href="/cases" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.cases', 'Admissions')}</Link>
          ) : null}
          {permissions.has('bed.view') ? (
            <>
              <Link href="/admissions" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.arrivals', 'Arrivals')}</Link>
              <Link href="/beds" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.beds', 'Beds')}</Link>
              <Link href="/inpatients" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.inpatients', 'In-patients')}</Link>
              <Link href="/discharge" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.discharge', 'Discharge')}</Link>
              {permissions.has('stay.service') ? <Link href="/rounds" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.rounds', 'Rounds')}</Link> : null}
            </>
          ) : null}
          {permissions.has('ot.view') ? (
            <Link href="/ot" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.ot', 'Theatre')}</Link>
          ) : null}
          {permissions.has('order.view') ? (
            <Link href="/diagnostics" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.diagnostics', 'Lab and radiology')}</Link>
          ) : null}
          {permissions.has('followup.view') ? (
            <Link href="/followups" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.followups', 'Follow-ups')}</Link>
          ) : null}
          {permissions.has('survey.view') ? (
            <Link href="/surveys" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.surveys', 'Feedback')}</Link>
          ) : null}
          {permissions.has('marketing.view') ? (
            <Link href="/marketing" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.marketing', 'Marketing')}</Link>
          ) : null}
          {permissions.has('cockpit.view') || activeRole?.role_code === 'consultant' ? (
            <Link href="/cockpit" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.cockpit', permissions.has('cockpit.view') ? 'Cockpit' : 'My numbers')}</Link>
          ) : null}
          {permissions.has('network.view') || permissions.has('network.manage') ? (
            <Link href="/network" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.network', 'Network')}</Link>
          ) : null}
          <Link href="/events" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.events', 'Events')}</Link>
          <Link href="/board" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.board', 'Board')}</Link>
          {settings ? (
            <Link href="/settings" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">{t('nav.settings', 'Settings')}</Link>
          ) : null}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
    </div>
  );
}
