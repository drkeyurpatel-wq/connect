import Link from 'next/link';
import { requireStaff } from '@/lib/staff';
import { LIST_GROUPS, LISTS } from '@/lib/admin/lists';
import { StaffShell } from '@/components/staff/StaffShell';

export default async function SettingsPage() {
  const { profile, role, permissions } = await requireStaff();
  const mine = LISTS.filter((l) => permissions.has(l.permission));
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="text-xl font-semibold">Settings</h1>
      {mine.length === 0 && !permissions.has('call.scorecard') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Your role cannot change settings.
        </p>
      ) : LIST_GROUPS.map((group) => {
        const lists = mine.filter((l) => l.group === group);
        if (lists.length === 0) return null;
        return (
          <section key={group} className="mt-5">
            <h2 className="text-sm font-semibold text-slate-600">{group}</h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {lists.map((l) => (
                <li key={l.key}>
                  <Link href={`/settings/${l.key}`} className="block h-full rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                    <div className="text-base font-medium">{l.title}</div>
                    <div className="mt-1 text-sm text-slate-600">{l.intro}</div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {permissions.has('call.scorecard') ? (
        <section className="mt-5">
          <h2 className="text-sm font-semibold text-slate-600">Call centre</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            <li>
              <Link href="/settings/scorecard" className="block h-full rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                <div className="text-base font-medium">Call scorecard</div>
                <div className="mt-1 text-sm text-slate-600">What each answered call is checked against, and the weights.</div>
              </Link>
            </li>
          </ul>
        </section>
      ) : null}
      {permissions.has('masters.manage') ? (
        <section className="mt-5">
          <h2 className="text-sm font-semibold text-slate-600">Other software</h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            <li>
              <Link href="/settings/connections" className="block h-full rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                <div className="text-base font-medium">Connections</div>
                <div className="mt-1 text-sm text-slate-600">Whether each link to other software is working.</div>
              </Link>
            </li>
            <li>
              <Link href="/settings/api-keys" className="block h-full rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                <div className="text-base font-medium">API keys</div>
                <div className="mt-1 text-sm text-slate-600">Keys that let the website and other systems send enquiries in.</div>
              </Link>
            </li>
          </ul>
        </section>
      ) : null}
    </StaffShell>
  );
}
