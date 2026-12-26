/** When a figure of a hospital turns amber or red. The limits come from Settings, Targets. Used by the command centre and by its wall screen. */
export type LimitTone = 'none' | 'warn' | 'bad';
export type Limits = { /** Minutes to the first call. */ call: number; /** Minutes in the OPD. */ opd: number; /** Share of beds, 0 to 1. */ beds: number; /** Per cent of surgery patients lost. */ lost: number; /** Operations that may start late. */ ot: number };
export const limitsOf = (t: Record<string, number | null | undefined>): Limits => ({ call: t.FIRST_CALL ?? 10, opd: t.OPD_WAIT ?? 25, beds: (t.BEDS_TAKEN ?? 90) / 100, lost: t.LOST ?? 30, ot: t.THEATRE_LATE ?? 2 });
/** Amber above the limit, red when it is `far` times over it. */
export const over = (v: number | null | undefined, limit: number, far = 2): LimitTone => ((v ?? 0) > limit * far ? 'bad' : (v ?? 0) > limit ? 'warn' : 'none');
/** Some late work is normal: amber from a third, red from half of the patients of a stop. */
export const lateTone = (x: { n: number; late: number } | undefined): LimitTone => (!x || x.n === 0 ? 'none' : x.late / x.n > 0.5 ? 'bad' : x.late / x.n > 0.33 ? 'warn' : 'none');
export const bedTone = (full: number, limit: number): LimitTone => (full > limit + 0.05 ? 'bad' : full > limit ? 'warn' : 'none');
export const theatreTone = (late: number, limit: number): LimitTone => (late > limit ? 'bad' : late > 0 ? 'warn' : 'none');
