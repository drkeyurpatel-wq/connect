import { createClient } from '@/lib/supabase/server';
import type { Filters } from '@/lib/filters';

export type LeadRow = {
  id: string; centre_id: string; centre_name: string; person_id: string; full_name: string; health1_id: string; mobile_masked: string | null;
  source_name: string; speciality_name: string | null; concern_text: string | null; owner_staff_id: string | null; owner_name: string | null;
  score: number; attempts: number; created_at: string; first_response_seconds: number | null; callback_at: string | null;
  closed_at: string | null; stage_code: string; stage_name: string; stage_order: number; next_task: string | null;
  next_due_at: string | null; colour: 'green' | 'amber' | 'red' | 'none'; is_training: boolean;
};

export type LeadView = 'mine' | 'unassigned' | 'open' | 'closed';

const COLUMNS = 'id, centre_id, centre_name, person_id, full_name, health1_id, mobile_masked, source_name, speciality_name, concern_text, owner_staff_id, owner_name, score, attempts, created_at, first_response_seconds, callback_at, closed_at, stage_code, stage_name, stage_order, next_task, next_due_at, colour, is_training';

/** Leads for a list or board, with the common filters applied. Highest score first, then oldest. */
export async function loadLeads(opts: { view: LeadView; staffId: string; filters: Filters; q?: string; limit?: number }) {
  let query = createClient().schema('crm').from('lead_live').select(COLUMNS).limit(opts.limit ?? 100);
  if (opts.view === 'closed') query = query.not('closed_at', 'is', null).order('closed_at', { ascending: false });
  else {
    query = query.is('closed_at', null).order('score', { ascending: false }).order('created_at');
    if (opts.view === 'mine') query = query.eq('owner_staff_id', opts.staffId);
    if (opts.view === 'unassigned') query = query.is('owner_staff_id', null);
  }
  const f = opts.filters;
  if (f.centre) query = query.eq('centre_id', f.centre);
  if (f.speciality) query = query.eq('speciality_id', f.speciality);
  if (f.source) query = query.eq('source_id', f.source);
  if (f.from) query = query.gte('created_at', `${f.from}T00:00:00+05:30`);
  if (f.to) query = query.lte('created_at', `${f.to}T23:59:59+05:30`);
  const q = (opts.q ?? '').trim();
  if (q) {
    const safe = q.replace(/[%,()]/g, ' ');
    query = /^[0-9]{4}$/.test(safe) ? query.eq('mobile_masked', `XXXXXX${safe}`)
      : /^h1-/i.test(safe) ? query.eq('health1_id', safe.toUpperCase())
      : query.ilike('full_name', `%${safe}%`);
  }
  const { data, error } = await query;
  return { rows: (data ?? []) as LeadRow[], failed: Boolean(error) };
}
