import { createClient } from '@/lib/supabase/server';
import { getFilters, type FilterKey } from '@/lib/filters';
import { saveFilters } from './filter-actions';

type Option = { id: string; name: string };

const LABELS: Record<FilterKey, string> = {
  centre: 'Centre', team: 'Team', speciality: 'Speciality', consultant: 'Consultant',
  payer: 'Payer', source: 'Source', from: 'From', to: 'To',
};

const TABLES: Partial<Record<FilterKey, { table: string; label: string }>> = {
  centre: { table: 'centre', label: 'name' },
  team: { table: 'team', label: 'name' },
  speciality: { table: 'speciality', label: 'name' },
  consultant: { table: 'consultant', label: 'full_name' },
  payer: { table: 'payer', label: 'name' },
  source: { table: 'source', label: 'name' },
};

const control = 'h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm';

/**
 * The one filter bar used on every list and dashboard. Each screen says which filters apply to it;
 * the selection is kept for the whole app, so it follows the user from screen to screen.
 */
export async function FilterBar({ fields, path }: { fields: FilterKey[]; path: string }) {
  const current = getFilters();
  const supabase = createClient();
  const options: Partial<Record<FilterKey, Option[]>> = {};
  await Promise.all(fields.map(async (key) => {
    const source = TABLES[key];
    if (!source) return;
    const { data } = await supabase.schema('crm').from(source.table)
      .select(`id, ${source.label}`).is('deleted_at', null).eq('active', true).order(source.label);
    options[key] = ((data ?? []) as unknown as Record<string, string>[]).map((r) => ({ id: r.id, name: r[source.label] }));
  }));
  // A list with nothing to choose from (for example a centre filter for someone who has one centre) is left out.
  const shown = fields.filter((key) => key === 'from' || key === 'to' || (options[key]?.length ?? 0) > 1);
  if (shown.length === 0) return null;
  const active = shown.some((key) => current[key]);

  return (
    <form action={saveFilters} className="rounded-xl border border-slate-200 bg-white p-3">
      <input type="hidden" name="_shown" value={shown.join(',')} />
      <input type="hidden" name="_path" value={path} />
      <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end">
        {shown.map((key) => (
          <label key={key} className="block sm:w-44">
            <span className="mb-1 block text-xs font-medium text-slate-600">{LABELS[key]}</span>
            {key === 'from' || key === 'to' ? (
              <input type="date" name={key} defaultValue={current[key] ?? ''} className={control} />
            ) : (
              <select name={key} defaultValue={current[key] ?? ''} className={control}>
                <option value="">All</option>
                {(options[key] ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            )}
          </label>
        ))}
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <button type="submit" className="h-11 flex-1 rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg sm:flex-none">Show</button>
          {active ? (
            <button type="submit" name="_clear" value="1" className="h-11 flex-1 rounded-lg border border-slate-300 px-4 text-sm font-medium sm:flex-none">
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
