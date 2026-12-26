import { notFound } from 'next/navigation';
import { ListHead } from '@/components/hq/List';
import { LIST_GROUPS, LISTS } from '@/lib/admin/lists';
import { requireStaff } from '@/lib/staff';
import { SettingsBrowse, type SettingsPart } from './SettingsBrowse';

export default async function SettingsPage() {
  const { permissions } = await requireStaff();
  const parts: SettingsPart[] = LIST_GROUPS.map((g) => ({
    name: g.name, help: g.help,
    items: LISTS.filter((l) => l.group === g.name && permissions.has(l.permission)).map((l) => ({ href: `/settings/${l.key}`, title: l.title, intro: l.intro })),
  }));
  if (permissions.has('masters.manage') || permissions.has('staff.manage')) parts.unshift({ name: 'Start here', help: 'What a hospital still needs before its first patient', items: [{ href: '/settings/ready', title: 'Is the hospital ready?', intro: 'Doctors, OPD hours, staff, beds and theatres: what is there, what is missing, and the way to it.' }] });
  if (permissions.has('call.scorecard')) parts.push({ name: 'Call centre', help: 'How answered calls are marked', items: [{ href: '/settings/scorecard', title: 'Call scorecard', intro: 'What each answered call is checked against, and the weights.' }] });
  if (permissions.has('masters.manage')) {
    parts.push({ name: 'Screens on the wall', help: 'TVs in the waiting room, at the nursing station and in the command room', items: [{ href: '/settings/screens', title: 'Screens on the wall', intro: 'Connect a TV with a number, choose what it shows, and see which ones are on. Nobody signs in on a TV.' }] });
    parts.push({ name: 'Other software', help: 'Links to the website and other systems', items: [
      { href: '/settings/connections', title: 'Connections', intro: 'Whether each link to other software is working.' },
      { href: '/settings/api-keys', title: 'API keys', intro: 'Keys that let the website and other systems send enquiries in.' }] });
  }
  if (permissions.has('audit.view')) parts.push({ name: 'Who did what', help: 'Every record that was opened, changed or downloaded', items: [{ href: '/settings/audit', title: 'Who looked at what', intro: 'Who opened, changed or downloaded which patient’s record, and who signed in.' }] });
  const shown = parts.filter((p) => p.items.length > 0); if (shown.length === 0) notFound();
  return (
    <>
      <ListHead title="Settings" note="Everything the app works with. A change is used at once, by everyone." />
      <SettingsBrowse parts={shown} />
    </>
  );
}
