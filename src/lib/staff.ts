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

/** The signed-in staff member with their roles, or null when not signed in or not on the staff list. */
export async function getStaffProfile(): Promise<StaffProfile | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.schema('crm').rpc('my_profile');
  if (error || !data) return null;
  return data as StaffProfile;
}

/** The role the staff member is working in now: the one they picked, or their first. */
export function getActiveRole(profile: StaffProfile): StaffRole | null {
  const picked = cookies().get(ROLE_COOKIE)?.value;
  return profile.roles.find((r) => r.staff_role_id === picked) ?? profile.roles[0] ?? null;
}

export function roleLabel(role: StaffRole): string {
  return role.centre_name ? `${role.role_name} · ${role.centre_name}` : `${role.role_name} · All centres`;
}
