import Link from 'next/link';
import { switchRole } from '@/app/actions';
import { getPermissions, roleLabel, type StaffProfile, type StaffRole } from '@/lib/staff';

/** Header for every staff screen: who is signed in, the role and centre in use, and sign out. */
export async function StaffShell({ profile, activeRole, children }: {
  profile: StaffProfile; activeRole: StaffRole | null; children: React.ReactNode;
}) {
  const permissions = await getPermissions();
  const settings = ['masters.manage', 'staff.manage', 'journey.manage'].some((p) => permissions.has(p));
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3">
          <div className="flex items-center gap-2 text-base font-semibold">
            <span className="inline-block h-6 w-6 rounded bg-brand" aria-hidden />
            Health1 Connect
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:ml-auto sm:w-auto">
            {profile.roles.length > 1 ? (
              <form action={switchRole} className="flex w-full items-center gap-2 sm:w-auto">
                <label htmlFor="staff_role_id" className="shrink-0 text-sm text-slate-600">Working as</label>
                <select id="staff_role_id" name="staff_role_id" defaultValue={activeRole?.staff_role_id}
                  className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm sm:flex-none">
                  {profile.roles.map((r) => (
                    <option key={r.staff_role_id} value={r.staff_role_id}>{roleLabel(r)}</option>
                  ))}
                </select>
                <button type="submit" className="h-11 shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-medium">Change</button>
              </form>
            ) : activeRole ? (
              <span className="text-sm text-slate-600">{roleLabel(activeRole)}</span>
            ) : null}
            <span className="mr-auto text-sm font-medium sm:mr-0">{profile.full_name}</span>
            <form action="/auth/sign-out" method="post">
              <button type="submit" className="h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">Sign out</button>
            </form>
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-2 px-4 pb-3">
          <Link href="/" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">My work</Link>
          <Link href="/people" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Patients</Link>
          {settings ? (
            <Link href="/settings" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Settings</Link>
          ) : null}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">{children}</main>
    </div>
  );
}
