import { ListHead } from '@/components/hq/List';
import { Panel } from '@/components/hq/ui';
import { LIST_GROUPS, LISTS } from '@/lib/admin/lists';
import { requireStaff } from '@/lib/staff';
import { SettingsBrowse, type SettingsPart } from './SettingsBrowse';

export default async function SettingsPage() {
  const { permissions } = await requireStaff();
  const parts: SettingsPart[] = LIST_GROUPS.map((g) => ({
    name: g.name, help: g.help,
    items: LISTS.filter((l) => l.group === g.name && permissions.has(l.permission)).map((l) => ({ href: `/settings/${l.key}`, title: l.title, intro: l.intro })),
  }));
  if (permissions.has('call.scorecard')) parts.push({ name: 'Call centre', help: 'How answered calls are marked', items: [{ href: '/settings/scorecard', title: 'Call scorecard', intro: 'What each answered call is checked against, and the weights.' }] });
  if (permissions.has('masters.manage')) {
    parts.push({ name: 'Other software', help: 'Links to the website and other systems', items: [
      { href: '/settings/connections', title: 'Connections', intro: 'Whether each link to other software is working.' },
      { href: '/settings/api-keys', title: 'API keys', intro: 'Keys that let the website and other systems send enquiries in.' }] });
  }
  const shown = parts.filter((p) => p.items.length > 0);
  return (
    <>
      <ListHead title="Settings" note="Everything the app works with. A change is used at once, by everyone." />
      {shown.length === 0 ? <Panel className="mt-3 px-4 py-10 text-center"><p className="text-head font-semibold">Your role cannot change settings</p><p className="mt-1 text-grid text-slate-600">Ask the app admin if something here must change.</p></Panel> : <SettingsBrowse parts={shown} />}
    </>
  );
}
