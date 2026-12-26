import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { btn, Panel } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { getList } from '@/lib/admin/lists';
import { clock, dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import type { StaffCard, StaffChoices } from '@/lib/staff-admin';
import { createClient } from '@/lib/supabase/server';
import { PinLinkForm, RowForm } from '../../[list]/[id]/RowForm';
import { AddPerson, DoctorLink, Roles } from '../StaffForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const when = (iso: string) => `${dayMonth(iso)}, ${clock(iso)}`;

/** One colleague: roles, the doctor behind the sign-in, the PIN link and the details, all in one place. */
export default async function StaffPersonPage({ params, searchParams }: { params: { id: string }; searchParams: { added?: string } }) {
  const isNew = params.id === 'new'; if (!isNew && !uuid.test(params.id)) notFound();
  const { profile, role, permissions } = await requireStaff(); if (!permissions.has('staff.manage')) notFound();
  const crm = createClient().schema('crm'); const { data: ch } = await crm.rpc('staff_choices'); const choices = (ch ?? { all: false, roles: [], places: [], doctors: [] }) as StaffChoices;
  if (isNew) { const own = role?.centre_id ?? getFilters().centre ?? profile.home_centre_id; return <div className="max-w-4xl"><SubHead back="Staff" backTo="/settings/staff" title="Add a person" /><AddPerson choices={choices} home={choices.places.some((c) => c.id === own) ? own ?? '' : choices.places[0]?.id ?? ''} /></div>; }
  const list = getList('staff')!; const [{ data: c }, { data: row }] = await Promise.all([crm.rpc('staff_card', { p_staff: params.id }), crm.from('staff').select(list.fields.map((f) => f.name).join(', ')).eq('id', params.id).is('deleted_at', null).maybeSingle()]);
  const card = c as StaffCard | null; if (!card) notFound(); const values = row as unknown as Record<string, unknown> | null;
  const initial = Object.fromEntries(list.fields.map((f) => [f.name, values?.[f.name] === null || values?.[f.name] === undefined ? '' : String(values[f.name])])); const doctor = card.roles.some((r) => r.code === 'consultant');
  const options = { centre_id: choices.places.map((p) => ({ value: p.id, label: `Health1 ${p.name}` })) };
  return (
    <>
      <SubHead back="Staff" backTo="/settings/staff" title={card.name} note={<span>{card.last_in ? <><span>Last signed in</span> <span data-keep-words>{when(card.last_in)}</span></> : card.pin_since ? 'Has a PIN, not signed in yet' : 'No PIN yet'}</span>}>{permissions.has('audit.view') ? <Link href={`/settings/audit?staff=${card.id}&days=7`} className={btn('plain')}>What this person opened and changed</Link> : null}</SubHead>
      {searchParams.added ? <p role="status" className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid font-medium text-emerald-900">Added. Now make the PIN link and send it to this person.</p> : null}
      {card.may_change ? null : <p role="note" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-grid text-amber-950">This person also works at another hospital, or for all of them. The app admin or the CMD changes the account and makes the PIN link.</p>}
      {card.locked_until ? <p role="note" className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-grid text-red-900">Locked after five wrong PINs, until <span data-keep-words>{when(card.locked_until)}</span>. A new PIN link opens the account at once.</p> : null}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <div className="grid grid-cols-1 gap-3">
          {card.may_change ? <PinLinkForm staffId={card.id} name={card.name} mobile={initial.mobile || null} language={initial.preferred_language || 'en'} until={card.link_until ? when(card.link_until) : null} since={card.pin_since ? dayMonth(card.pin_since) : null} /> : null}
          <Roles card={card} choices={choices} />
          {doctor && card.may_change ? <DoctorLink card={card} choices={choices} /> : null}
        </div>
        {values ? <RowForm listKey="staff" id={card.id} fields={list.fields} options={options} initial={initial} locked={!card.may_change} className="" /> : <Panel className="px-4 py-8 text-center text-grid text-slate-600">The details of this account belong to another hospital.</Panel>}
      </div>
    </>
  );
}
