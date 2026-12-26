import { AiDesk } from '@/components/hq/AiDesk';
import { claudeReady } from '@/connectors/claude';
import { Failed } from '@/components/line/Slip';
import type { DeskData, ModelUse } from '@/lib/ai';
import { getFilters } from '@/lib/filters';
import { hospitalPicked } from '@/lib/hospital';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** What the AI has prepared for this person to decide. */
export default async function AiPage() {
  const { role, permissions } = await requireStaff(); const model = claudeReady(); const centre = role?.centre_id ?? getFilters().centre ?? null;
  const crm = createClient().schema('crm');
  const [{ data, error }, hospital, use] = await Promise.all([crm.rpc('ai_desk', { p: centre ? { centre } : {} }), hospitalPicked(role), model && permissions.has('masters.manage') ? crm.rpc('ai_use') : null]);
  if (error || !data) return <Failed />;
  return <AiDesk key={centre ?? 'all'} first={data as DeskData} centre={centre} hospital={hospital.name} model={model} use={(use?.data ?? null) as ModelUse | null} />;
}
