import Link from '@/components/shared/Link';
import { ICONS } from '@/components/staff/icons';
import { menuFor } from '@/lib/menu';
import { requireStaff } from '@/lib/staff';

export const metadata = { title: 'More · Health1 Connect' };

/** Every screen this person may open that is not in their short menu, each with a line saying what it is for. */
export default async function MorePage() {
  const { role, permissions, consultantId } = await requireStaff();
  const { main, more } = menuFor(role?.role_code ?? null, (p) => permissions.has(p), Boolean(consultantId));
  const spill = main.slice(4); // On a phone the fifth entry does not fit in the bottom bar, so it is listed here first.
  return (
    <div>
      <h1 className="page-title">More</h1>
      <p className="mt-1 text-base text-slate-600">Every other screen you can open, and what it is for.</p>
      {spill.length > 0 ? (
        <ul className="mt-6 lg:hidden">{spill.map((m) => { const Icon = ICONS[m.icon]; return (
          <li key={m.key}><Link href={m.href} className="flex min-h-14 items-center gap-3 rounded-lg border border-teal-700 px-4 text-lg font-semibold text-teal-800">{Icon ? <Icon className="h-5 w-5" aria-hidden /> : null}{m.label}</Link></li>); })}</ul>
      ) : null}
      <div className="mt-6 space-y-8">
        {more.map((a) => (
          <section key={a.key} aria-labelledby={`area-${a.key}`}>
            <h2 id={`area-${a.key}`} className="text-lg font-semibold">{a.label}</h2>
            <ul className="mt-2 grid gap-x-8 border-t border-slate-200 sm:grid-cols-2">
              {a.screens.map((s) => { const Icon = ICONS[s.icon]; return (
                <li key={s.key} className="border-b border-slate-200">
                  <Link href={s.href} className="flex min-h-16 items-center gap-3.5 py-2.5 hover:bg-slate-50">
                    {Icon ? <Icon className="h-5 w-5 shrink-0 text-teal-700" aria-hidden /> : null}
                    <span className="min-w-0"><span className="block text-base font-semibold">{s.label}</span><span className="block text-sm text-slate-600">{s.help}</span></span>
                  </Link>
                </li>); })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
