import { ListHead } from '@/components/hq/List';
import { Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { ICONS } from '@/components/staff/icons';
import { menuFor, type Screen } from '@/lib/menu';
import { requireStaff } from '@/lib/staff';

export const metadata = { title: 'All screens · Health1 Connect' };

const Row = ({ s }: { s: Pick<Screen, 'href' | 'label' | 'icon'> & { help?: string } }) => { const Icon = ICONS[s.icon]; return (
  <li><Link href={s.href} className="flex min-h-11 items-start gap-2.5 px-3 py-2 hover:bg-slate-50 lg:min-h-0 lg:py-1.5">{Icon ? <Icon className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden /> : null}<span className="min-w-0 text-grid"><span className="block font-semibold">{s.label}</span>{s.help ? <span className="block text-xs text-slate-600">{s.help}</span> : null}</span></Link></li>); };

/** Every screen this person may open that is not in their short menu, each with a line saying what it is for. */
export default async function MorePage() {
  const { role, permissions, consultantId } = await requireStaff(); const { main, more } = menuFor(role?.role_code ?? null, (p) => permissions.has(p), Boolean(consultantId));
  const spill = main.slice(4); // On a phone the fifth entry does not fit in the bottom bar, so it is listed here first.
  return (
    <>
      <ListHead title="All screens" note="Everything else you can open, and what it is for." />
      <div className="mt-3 gap-3 md:columns-2 xl:columns-3 [&>*]:mb-3 [&>*]:break-inside-avoid">
        {spill.length > 0 ? <Panel className="lg:!hidden"><PanelHead title="From your menu" /><ul className="divide-y divide-line">{spill.map((m) => <Row key={m.key} s={m} />)}</ul></Panel> : null}
        {more.map((a) => <Panel key={a.key}><PanelHead title={a.label} /><ul className="divide-y divide-line">{a.screens.map((s) => <Row key={s.key} s={s} />)}</ul></Panel>)}
      </div>
    </>
  );
}
