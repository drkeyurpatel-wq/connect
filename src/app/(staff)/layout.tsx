import { switchRole } from '@/app/actions';
import { claudeReady } from '@/connectors/claude';
import { HqFrame, type Pulse } from '@/components/hq/Frame';
import { CentrePicker } from '@/components/staff/CentrePicker';
import { LanguageSwitch } from '@/components/staff/LanguageSwitch';
import { RolePicker } from '@/components/staff/RolePicker';
import { ScreenWords } from '@/components/staff/ScreenWords';
import { RightsProvider } from '@/components/shared/Rights';
import { getFilters } from '@/lib/filters';
import { getSay, getScreenWords } from '@/lib/labels';
import { AREAS, nameOf, navFor, SCREENS } from '@/lib/menu';
import { IDLE_MINUTES, requireStaff, roleLabel } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * The frame around every staff screen: menu with live numbers, search, hospital and account. It is drawn once and stays while the
 * person moves between screens, so a tap changes only the page.
 */
export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const { profile, role, permissions, consultantId } = await requireStaff();
  const group = Boolean(role && !role.centre_id); const crm = createClient().schema('crm'); const picked = group ? getFilters().centre ?? null : role?.centre_id ?? null;
  const [say, words, centres, pulse] = await Promise.all([
    getSay(), getScreenWords(),
    group ? crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order').order('name').then(({ data }) => (data ?? []) as { id: string; name: string }[]) : Promise.resolve([]),
    crm.rpc('pulse', { p_role: role?.role_id ?? null, p_centre: picked }).then(({ data }) => data as Pulse | null),
  ]);
  const has = (p: string) => permissions.has(p); const groups = navFor(role?.role_code ?? null, has, Boolean(consultantId)).map((g) => ({ ...g, label: g.label ? say(g.label) : null, items: g.items.map((i) => ({ ...i, label: say(i.label), short: i.short ? say(i.short) : undefined })) }));
  const initials = profile.full_name.replace(/^(dr|mr|mrs|ms|prof)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'H1';
  const finder = AREAS.flatMap((a) => SCREENS.filter((s) => s.area === a.key && s.show(has, role?.role_code ?? null))).map((s) => ({ href: s.href, label: say(nameOf(s, role?.role_code ?? null)), help: say(s.help) }));

  return (
    <RightsProvider codes={Array.from(permissions)} model={claudeReady()}>
      <ScreenWords lang={words.lang} words={words.words} />
      <HqFrame groups={groups} finder={finder} canFind={permissions.has('person.view')} user={{ name: profile.full_name, role: role?.role_name ?? '', at: role ? role.centre_name ?? 'All hospitals' : '', initials }} hospital={role?.centre_name ?? ''} first={pulse} role={role?.role_id ?? null} centre={picked} idle={IDLE_MINUTES}
        picker={centres.length > 1 ? <CentrePicker centres={centres} current={getFilters().centre ?? ''} all={say('All hospitals')} label={say('Hospital')} /> : null}
        account={<>
          <LanguageSwitch current={profile.preferred_language} />
          {profile.roles.length > 1 ? <RolePicker action={switchRole} current={role?.staff_role_id ?? ''} label={say('Working as')} roles={profile.roles.map((r) => ({ id: r.staff_role_id, name: roleLabel(r) }))} /> : null}
          <form action="/auth/sign-out" method="post"><button type="submit" className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm font-medium hover:border-brand">{say('Sign out')}</button></form>
        </>}>
        {children}
      </HqFrame>
    </RightsProvider>
  );
}
