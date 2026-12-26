import { everyRow } from '@/lib/paged';
import { createClient } from '@/lib/supabase/server';
import type { ListDef } from './lists';

export type Options = Record<string, { value: string; label: string }[]>;

/** Loads the choices for every lookup field of a list, keyed by field name. */
export async function loadOptions(list: ListDef): Promise<Options> {
  const crm = createClient().schema('crm');
  const out: Options = {};
  await Promise.all(list.fields.filter((f) => f.type === 'lookup' && f.lookup).map(async (f) => {
    const { table, label, by } = f.lookup!;
    const { rows } = await everyRow<Record<string, string>>((from, to) => crm.from(table).select(`${by ?? 'id'}, ${label}`).is('deleted_at', null).order(label).order('id').range(from, to));
    out[f.name] = rows.map((r) => ({ value: r[by ?? 'id'], label: r[label] }));
  }));
  return out;
}

/** Whether the person holds this right for a hospital; without one, for all hospitals together. */
export async function mayAt(permission: string, centre: string | null): Promise<boolean> {
  const { data } = await createClient().schema('crm').rpc('may_at', { p_permission: permission, p_centre: centre });
  return data !== false;
}
