import { cx } from '@/components/hq/ui';
import { CallHospital } from './CallHospital';

/**
 * The frame of every page a patient or a family opens from a link: the four colours of Health1, the logo and the page's own language.
 * `wide` for pages that are also read on a computer; `flush` when the page brings its own edges; `centre` is the hospital of the patient, whose number then stands below.
 */
export function PublicFrame({ lang = 'en', wide, flush, right, centre, children }: { lang?: string; wide?: boolean; flush?: boolean; right?: React.ReactNode; centre?: string | null; children: React.ReactNode }) {
  const width = wide ? 'max-w-6xl' : 'max-w-md';
  return (
    <div lang={lang} className="flex min-h-screen flex-col bg-canvas text-slate-900">
      <div className="brand-bar h-1 shrink-0" aria-hidden />
      <header className="shrink-0 border-b border-line bg-white"><div className={cx('mx-auto flex h-14 w-full items-center gap-3 px-4', width)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/health1-logo.webp" alt="Health1 Hospitals" className="h-9 w-auto" />{right ? <div className="ml-auto flex items-center gap-2">{right}</div> : null}</div></header>
      <main className={cx('w-full flex-1', !flush && cx('mx-auto px-4 py-5', width))}>{children}</main>
      <footer className="shrink-0 border-t border-line bg-white px-4 py-4 text-center text-sm text-slate-600">{centre ? <CallHospital centre={centre} lang={lang} /> : null}{centre ?? 'Health1 Hospitals'}</footer>
    </div>
  );
}
