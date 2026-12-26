import { AiDesk } from '@/components/hq/AiDesk';
import { claudeReady } from '@/connectors/claude';
import { Failed } from '@/components/line/Slip';
import type { DeskData } from '@/lib/ai';
import { getFilters } from '@/lib/filters';
import { hospitalPicked } from '@/lib/hospital';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** What the AI has prepared for this person to decide. */
export default async function AiPage() {
  const { role } = await requireStaff(); const centre = role?.centre_id ?? getFilters().centre ?? null;
  const [{ data, error }, hospital] = await Promise.all([createClient().schema('crm').rpc('ai_desk', { p: centre ? { centre } : {} }), hospitalPicked(role)]);
  if (error || !data) return <Failed />;
  return <AiDesk key={centre ?? 'all'} first={data as DeskData} centre={centre} hospital={hospital.name} model={claudeReady()} />;
}
