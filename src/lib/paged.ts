/** Long lists: the database searches, counts and pages; the screen shows one page. In the address, pages count from 1. */
export const SIZE = 50;
export const pageOf = (v: string | undefined): number => Math.max(0, Math.floor(Number(v) || 1) - 1);
export const rowsOf = (page: number, size = SIZE): [number, number] => [page * size, page * size + size - 1];
export const textOf = (v: string | undefined): string => (v ?? '').trim().slice(0, 60);

/** "Any of these columns holds this text", in the words of the database's web address. */
export function anyHas(columns: string[], q: string): string {
  const like = `"*${q.replace(/["\\]/g, (c) => `\\${c}`)}*"`;
  return columns.map((c) => `${c}.ilike.${like}`).join(',');
}

/** The address of a list with its choices. Empty ones are left out, and so is page 1. */
export function addressOf(path: string, parts: Record<string, string | number | null | undefined | false>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(parts)) if (v !== null && v !== undefined && v !== false && v !== '' && !(k === 'page' && Number(v) <= 1)) u.set(k, String(v));
  const t = u.toString(); return t ? `${path}?${t}` : path;
}

/** Every row of something the web address would cut at 1,000: read in parts, for downloads and for lists to choose from. */
export async function everyRow<T>(part: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>, most = 50_000): Promise<{ rows: T[]; error: { code?: string; message: string } | null }> {
  const rows: T[] = [];
  for (let from = 0; from < most; from += 1000) {
    const { data, error } = await part(from, from + 999); if (error) return { rows, error };
    const got = (data ?? []) as T[]; rows.push(...got); if (got.length < 1000) break;
  }
  return { rows, error: null };
}
