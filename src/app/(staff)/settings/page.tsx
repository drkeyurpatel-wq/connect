import { PageHead } from '@/components/line/PageHead';
import { Empty } from '@/components/line/Slip';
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
    <div className="max-w-6xl">
      <PageHead title="Settings" sub="Everything the app works with. A change is used at once, by everyone." />
      {shown.length === 0 ? <Empty title="Your role cannot change settings">Ask the app admin if something here must change.</Empty> : <SettingsBrowse parts={shown} />}
    </div>
  );
}
