import { switchRole } from '@/app/actions';
import { CentrePicker } from '@/components/staff/CentrePicker';
import { LanguageSwitch } from '@/components/staff/LanguageSwitch';
import { RolePicker } from '@/components/staff/RolePicker';
import { ScreenWords } from '@/components/staff/ScreenWords';
import { StaffFrame } from '@/components/staff/StaffFrame';
import { getFilters } from '@/lib/filters';
import { getSay, getScreenWords } from '@/lib/labels';
import { menuFor } from '@/lib/menu';
import { requireStaff, roleLabel } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * The frame around every staff screen: menu, search, centre, language and account. It is drawn once and stays while the person moves
 * between screens, so a tap changes only the page.
 */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { profile, role, permissions, consultantId } = await requireStaff();
  const group = Boolean(role && !role.centre_id);
  const [say, words, centres] = await Promise.all([
    getSay(), getScreenWords(),
    group ? createClient().schema('crm').from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('name').then(({ data }) => (data ?? []) as { id: string; name: string }[]) : Promise.resolve([]),
  ]);
  const { main, more } = menuFor(role?.role_code ?? null, (p) => permissions.has(p), Boolean(consultantId));
  const initials = profile.full_name.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'H1';
  const finder = [...main.map((m) => ({ href: m.href, label: say(m.label), help: '' })), ...more.flatMap((a) => a.screens.map((s) => ({ href: s.href, label: say(s.label), help: say(s.help) })))];

  return (
    <>
      {words ? <ScreenWords lang={words.lang} words={words.words} /> : null}
      <StaffFrame menu={main.map((m) => ({ ...m, label: say(m.label), short: say(m.short) }))} finder={finder} canFind={permissions.has('person.view')}
        user={{ name: profile.full_name, role: role ? roleLabel(role) : '', initials }}
        words={{ more: say('More'), find: say('Find a patient'), look: say('Name, mobile or Health1 ID'), close: say('Close'), screens: say('Screens'), noMatch: say('No screen with that name.'), menu: say('Menu') }}
        tools={<>
          {centres.length > 1 ? <CentrePicker centres={centres} current={getFilters().centre ?? ''} all={say('All centres')} label={say('Centre')} /> : null}
          <LanguageSwitch current={profile.preferred_language} />
        </>}
        account={<>
          {profile.roles.length > 1 ? <RolePicker action={switchRole} current={role?.staff_role_id ?? ''} label={say('Working as')} roles={profile.roles.map((r) => ({ id: r.staff_role_id, name: roleLabel(r) }))} /> : null}
          <form action="/auth/sign-out" method="post"><button type="submit" className="h-12 w-full rounded-lg border border-slate-300 px-3 text-base font-medium">{say('Sign out')}</button></form>
        </>}>
        {children}
      </StaffFrame>
    </>
  );
}
