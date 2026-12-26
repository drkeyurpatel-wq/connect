import { cache } from 'react';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { ROLE_COOKIE } from '@/lib/session';

export { ROLE_COOKIE, SEEN_COOKIE, IDLE_MINUTES } from '@/lib/session';

export type StaffRole = {
  staff_role_id: string;
  role_id: string;
  role_code: string;
  role_name: string;
  scope: 'group' | 'centre' | 'team' | 'own';
  centre_id: string | null;
  centre_name: string | null;
  team_id: string | null;
};

export type StaffProfile = {
  staff_id: string;
  full_name: string;
  preferred_language: 'en' | 'gu' | 'hi';
  home_centre_id: string;
  roles: StaffRole[];
};

type Session = StaffProfile & { permissions: string[]; consultant_id: string | null };

/** Everything the frame and the screens need to know about the signed-in person, in one database call per request. */
const getSession = cache(async (): Promise<Session | null> => {
  // The middleware has already checked the sign-in with the auth server on this request, and the database checks the token
  // again on every query, so the session in the cookie is enough here; no second trip to the auth server.
  const supabase = createClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data, error } = await supabase.schema('crm').rpc('my_session');
  if (error || !data) return null;
  return data as Session;
});

/** The signed-in staff member with their roles, or null when not signed in or not on the staff list. */
export const getStaffProfile = cache(async (): Promise<StaffProfile | null> => getSession());

/** The role the staff member is working in now: the one they picked, or their first. */
export function getActiveRole(profile: StaffProfile): StaffRole | null {
  const picked = cookies().get(ROLE_COOKIE)?.value;
  return profile.roles.find((r) => r.staff_role_id === picked) ?? profile.roles[0] ?? null;
}

export function roleLabel(role: StaffRole): string {
  return role.centre_name ? `${role.role_name} · ${role.centre_name}` : `${role.role_name} · All centres`;
}

/** A doctor without any other role: sees the own patients only, and so no picture of a whole ward. The database decides in the same way (own_consultant_id). */
export const ownPatientsOnly = (p: StaffProfile): boolean => p.roles.length > 0 && p.roles.every((r) => r.scope === 'own');

/** Permission codes held in any role. Used to show or hide actions; the database still checks every action. */
export const getPermissions = cache(async (): Promise<Set<string>> => new Set((await getSession())?.permissions ?? []));

/** Loads the signed-in staff member for a screen, or sends them to sign-in. */
export async function requireStaff(): Promise<{ profile: StaffProfile; role: StaffRole | null; permissions: Set<string>; consultantId: string | null }> {
  const session = await getSession();
  if (!session) {
    const { redirect } = await import('next/navigation');
    redirect('/auth/sign-out');
  }
  const profile = session as Session;
  return { profile, role: getActiveRole(profile), permissions: await getPermissions(), consultantId: profile.consultant_id };
}
