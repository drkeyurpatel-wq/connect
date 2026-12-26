import type { Step } from './ai';
import type { Here } from './line';
import type { Reason } from './patient-chart';
import { createClient } from './supabase/server';

type Raw = { row?: { risk: number; reasons: Reason[]; open: boolean; what: string | null } | null; person?: { here?: Here | null; age: number | null; sex: string | null; lang: string | null; phones: string[] } | null; ai?: Step[]; payer?: string | null } | null;
/** What stands beside one thing on its page: how likely we lose the patient and why, prepared steps, whether the patient is in the house, and how to reach them. */
export type Beside = { risk: number; reasons: Reason[]; steps: Step[]; here: Here | null; what: string | null; age: number | null; sex: string | null; language: string | null; phone: string | null; /** The company that pays for a health check. */ payer: string | null };
export async function beside(kind: string, id: string): Promise<Beside> {
  const { data } = await createClient().schema('crm').rpc('beside', { p_kind: kind, p_id: id }); const d = data as Raw; const pe = d?.person ?? null; const open = Boolean(d?.row?.open);
  return { risk: d?.row?.risk ?? 0, reasons: open ? d?.row?.reasons ?? [] : [], steps: open ? d?.ai ?? [] : [], here: pe?.here ?? null, what: d?.row?.what ?? null, age: pe?.age ?? null, sex: pe?.sex ?? null, language: pe?.lang ?? null, phone: pe?.phones[0] ?? null, payer: d?.payer ?? null };
}
