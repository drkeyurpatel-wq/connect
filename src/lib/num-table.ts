import { show, type Kind } from './cockpit';

/**
 * A column of a table of numbers. The first column is the name of the row. `v` is what is sorted by and shown; `kind` says in which unit.
 * `total` is the number of all rows together: by default the sum of a count; for a share or a time it is given, because a sum would be wrong.
 */
export type NumCol<R> = {
  key: string; label: string; group?: string; help?: string; kind?: Kind | 'text'; v: (r: R) => number | string | null; sub?: (r: R) => string | null;
  bad?: (r: R) => boolean; href?: (r: R) => string | null; /** A bar behind the number: how much of the largest one. */ bar?: boolean; total?: (rows: R[]) => number | null; /** Not on a phone. */ desk?: boolean;
};
export const partOf = (a: number, b: number): number | null => (b > 0 ? Math.round((100 * a) / b) : null);
export const sumBy = <R>(rows: R[], v: (r: R) => number | null | undefined): number => rows.reduce((t, r) => t + (Number(v(r)) || 0), 0);
export const textOfCell = <R>(c: NumCol<R>, v: number | string | null): string => (v === null || v === '' ? '–' : typeof v === 'string' ? v : show(c.kind && c.kind !== 'text' ? c.kind : 'n', v, true));

/** Sorted by a column. Rows without a value come last whichever way it goes; equal ones keep the order of their names. */
export function sortRows<R>(rows: R[], cols: NumCol<R>[], key: string, up: boolean): R[] {
  const col = cols.find((c) => c.key === key) ?? cols[0]; const name = (r: R) => String(cols[0].v(r) ?? ''); const dir = up ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = col.v(a); const y = col.v(b); const byName = name(a).localeCompare(name(b));
    if (x === null && y === null) return byName; if (x === null) return 1; if (y === null) return -1;
    return (typeof x === 'string' || typeof y === 'string' ? String(x).localeCompare(String(y)) : x - y) * dir || byName;
  });
}
/** What stands in the last line: the sum of a count, the given number of a share, nothing for a time without one. */
export function totalOf<R>(c: NumCol<R>, rows: R[]): number | null {
  if (c.total) return c.total(rows);
  return !c.kind || c.kind === 'n' || c.kind === 'rupees' ? (rows.some((r) => typeof c.v(r) === 'number') ? sumBy(rows, (r) => c.v(r) as number | null) : null) : null;
}
