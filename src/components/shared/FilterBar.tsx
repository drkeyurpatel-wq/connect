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

const control = 'h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-sm md:h-8 md:text-grid';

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
    <form action={saveFilters} className="rounded-lg border border-line bg-white p-3 md:p-2">
      <input type="hidden" hidden name="_shown" value={shown.join(',')} />
      <input type="hidden" hidden name="_path" value={path} />
      <div className={shown.length === 1 ? 'flex items-end gap-2 md:items-center' : 'grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end md:items-center'}>
        {shown.map((key) => (
          <label key={key} className={`${shown.length === 1 ? 'min-w-0 flex-1 sm:flex-none' : ''} block sm:w-44 md:flex md:w-auto md:items-center md:gap-2`}>
            <span className="mb-1 block text-xs font-medium text-slate-600 md:mb-0">{LABELS[key]}</span>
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
        <div className={`${shown.length === 1 ? 'shrink-0' : 'col-span-2 sm:col-span-1'} flex gap-2`}>
          <button type="submit" className="h-11 flex-1 rounded-md border border-slate-300 bg-white px-4 text-sm font-semibold hover:bg-slate-50 sm:flex-none md:h-8 md:px-3 md:text-grid">Show</button>
          {active ? (
            <button type="submit" name="_clear" value="1" className="h-11 flex-1 rounded-md border border-slate-300 px-4 text-sm font-medium sm:flex-none md:h-8 md:px-3 md:text-grid">
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
