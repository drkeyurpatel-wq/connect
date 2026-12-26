import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Failed } from '@/components/line/Slip';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import type { ScreensData } from '@/lib/wall';
import { Screens } from './Screens';

/** TVs in waiting rooms, at nursing stations and in the command room: connect one with its number, see which are on, stop one. */
export default async function ScreensPage() {
  const { role, permissions } = await requireStaff(); if (!permissions.has('masters.manage')) notFound();
  const { data, error } = await createClient().schema('crm').rpc('wall_screens', { p_centre: role?.centre_id ?? null });
  return (
    <>
      <SubHead back="Settings" backTo="/settings" title="Screens on the wall" note="A TV shows the waiting room, the beds, the in-patients or the command centre, and nobody signs in on it. It shows tokens, bed numbers and first letters, never a name." />
      {error || !data ? <Failed /> : <Screens d={data as ScreensData} host={headers().get('host') ?? ''} />}
    </>
  );
}
