import { Check, ChevronDown, MapPin, MessageCircle, Phone } from 'lucide-react';
import { cx } from '@/components/hq/ui';
import { formatRupees } from '@/lib/format';
import { PUBLIC_WORDS, type Block, type Lang } from '@/lib/pages';

const str = (v: unknown): string => (typeof v === 'string' ? v : ''); const rows = (v: unknown): string[][] => (Array.isArray(v) ? v.map((l) => String(l).split('|').map((x) => x.trim())) : []);
/** WhatsApp links need the country code; a bare 10-digit number is taken as Indian. */
const waNumber = (p: string): string => { const d = p.replace(/^\+/, ''); return d.length === 10 ? `91${d}` : d; };
const initials = (name: string) => name.replace(/^(dr|prof)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((x) => x.slice(0, 1).toUpperCase()).join('');
export const phoneOf = (blocks: Block[]): string | null => { const b = blocks.find((x) => x.type === 'call'); return b ? str(b.phone) || null : null; };

/** The four arms of the Health1 cross, large and quiet in the corner, never behind the words. */
function Cross({ phone }: { phone?: boolean }) {
  return <svg viewBox="0 0 200 200" className={cx('absolute -right-24 -top-24 h-64 w-64 text-white opacity-[0.09]', !phone && 'lg:-bottom-28 lg:-left-20 lg:right-auto lg:top-auto lg:h-72 lg:w-72')} aria-hidden fill="currentColor"><rect x="74" y="0" width="52" height="68" /><rect x="0" y="74" width="68" height="52" /><rect x="132" y="74" width="68" height="52" /><rect x="74" y="132" width="52" height="68" /></svg>;
}
function Hero({ b, lang, hospitals, phone }: { b: Block; lang: Lang; hospitals: string[]; phone?: boolean }) {
  return (
    <section className="relative overflow-hidden bg-brand text-white"><Cross phone={phone} />
      <div className={cx('relative mx-auto max-w-6xl px-4', phone ? 'py-8' : 'py-9 lg:grid lg:min-h-[21rem] lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-10 lg:py-12')}><div className={cx(!phone && 'lg:self-center')}>
        <h1 className={cx('break-words font-semibold leading-[1.15] tracking-tight', phone ? 'text-3xl' : 'text-3xl sm:text-4xl lg:text-[2.75rem]')}>{str(b.heading)}</h1>
        {str(b.subheading) ? <p className={cx('mt-3 max-w-[38rem] text-teal-50', phone ? 'text-lg' : 'text-lg lg:text-xl')}>{str(b.subheading)}</p> : null}
        {hospitals.length > 0 ? <p className="mt-5 flex items-start gap-2 text-base text-teal-50"><MapPin className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /><span><span className="sr-only">{PUBLIC_WORDS[lang].at}: </span>{hospitals.join(', ')}</span></p> : null}
      </div></div>
    </section>);
}

/**
 * Draws a landing page from its blocks. The form is passed in, so the same drawing serves the public page and the staff preview (`phone`: as on a
 * phone, whatever the width). On a computer the form stands beside the text and stays in view; on a phone it stands where the editor put it.
 */
export function PageBlocks({ blocks, lang, form, hospitals = [], phone, above }: { blocks: Block[]; lang: Lang; form: React.ReactNode; hospitals?: string[]; phone?: boolean; above?: React.ReactNode }) {
  const w = PUBLIC_WORDS[lang]; const hero = blocks[0]?.type === 'hero' ? blocks[0] : null; const rest = hero ? blocks.slice(1) : blocks; const side = !phone && rest.some((b) => b.type === 'form') && rest.length > 1; const wide = (c: string) => (phone ? '' : c);
  const head = (b: Block) => (str(b.heading) ? <h2 className="text-xl font-semibold leading-snug sm:text-2xl">{str(b.heading)}</h2> : null);
  const button = 'inline-flex h-14 w-full items-center justify-center gap-2 rounded-lg px-5 text-lg font-semibold sm:w-auto';
  const draw = (b: Block): React.ReactNode => {
    switch (b.type) {
      case 'hero': return <div className="rounded-xl bg-brand px-5 py-7 text-white"><h2 className="break-words text-2xl font-semibold leading-tight">{str(b.heading)}</h2>{str(b.subheading) ? <p className="mt-2 text-lg">{str(b.subheading)}</p> : null}</div>;
      case 'text': return <>{head(b)}<p className="mt-2 max-w-[42rem] whitespace-pre-line text-[1.0625rem] leading-relaxed text-slate-800">{str(b.body)}</p></>;
      case 'doctors': return <>{head(b)}<ul className={cx('mt-3 grid gap-3', wide('sm:grid-cols-2'))}>{rows(b.items).map((d, j) => <li key={j} className="flex gap-3 rounded-xl border border-line bg-white p-4"><span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-teal-50 text-base font-semibold text-teal-900" aria-hidden>{initials(d[0] ?? '')}</span><span className="min-w-0"><b className="block text-lg font-semibold leading-snug">{d[0]}</b>{d[1] ? <span className="block text-sm text-slate-600">{d[1]}</span> : null}{d[2] ? <span className="mt-1 block text-base">{d.slice(2).join(' | ')}</span> : null}</span></li>)}</ul></>;
      case 'package': return <div className="rounded-xl border border-line bg-white p-5"><h2 className="text-xl font-semibold leading-snug">{str(b.name)}</h2>{typeof b.price_paise === 'number' ? <p className="mt-1 text-3xl font-semibold text-teal-800">{formatRupees(b.price_paise)}</p> : null}{str(b.note) ? <p className="mt-1 text-sm text-slate-600">{str(b.note)}</p> : null}
        {Array.isArray(b.items) && b.items.length > 0 ? <><p className="mt-4 text-sm font-semibold">{w.includes}</p><ul className={cx('mt-2 grid gap-x-6 gap-y-2', wide('sm:grid-cols-2'))}>{b.items.map((x, j) => <li key={j} className="flex gap-2 text-base"><Check className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden /><span>{x}</span></li>)}</ul></> : null}</div>;
      case 'faq': return <>{head(b)}<div className="mt-3 divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">{rows(b.items).map((q, j) => <details key={j} className="group"><summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-base font-semibold hover:bg-slate-50 [&::-webkit-details-marker]:hidden"><span className="flex-1">{q[0]}</span><ChevronDown className="h-5 w-5 shrink-0 text-slate-500 group-open:rotate-180" aria-hidden /></summary><p className="px-4 pb-4 text-base leading-relaxed text-slate-800">{q.slice(1).join(' | ')}</p></details>)}</div></>;
      case 'map': return <>{head(b)}<div className="mt-3 rounded-xl border border-line bg-white p-4"><p className="flex gap-2 text-base"><MapPin className="mt-0.5 h-5 w-5 shrink-0 text-teal-700" aria-hidden /><span className="whitespace-pre-line">{str(b.address)}</span></p>{/^https:\/\//i.test(str(b.map_url)) ? <a href={str(b.map_url)} target="_blank" rel="noopener noreferrer" className={cx(button, 'mt-3 !h-12 border border-brand text-teal-800 hover:bg-teal-50')}>{w.directions}</a> : null}</div></>;
      case 'call': return <a href={`tel:${str(b.phone)}`} className={cx(button, 'bg-brand text-white hover:bg-teal-800')}><Phone className="h-5 w-5" aria-hidden /><span>{str(b.label) || w.call}</span></a>;
      case 'whatsapp': return <a href={`https://wa.me/${waNumber(str(b.phone))}`} target="_blank" rel="noopener noreferrer" className={cx(button, 'border border-brand bg-white text-teal-800 hover:bg-teal-50')}><MessageCircle className="h-5 w-5" aria-hidden /><span>{str(b.label) || w.whatsapp}</span></a>;
      case 'form': return <div className={cx('rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5', side && 'lg:sticky lg:top-5')}>{str(b.heading) ? <h2 className="text-xl font-semibold leading-snug">{str(b.heading)}</h2> : null}<div className="mt-3">{form}</div></div>;
      default: return null;
    }
  };
  return (
    <>
      {hero ? <Hero b={hero} lang={lang} hospitals={hospitals} phone={phone} /> : null}
      <div className={cx('mx-auto px-4', side ? 'max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-x-10' : phone ? '' : 'max-w-3xl')}>
        {above ? <div className={cx('pt-6', side && 'lg:col-start-1')}>{above}</div> : null}
        {rest.map((b, i) => <section key={i} id={b.type === 'form' ? 'form' : undefined} className={cx('scroll-mt-4 pt-7 last:pb-10', side && (b.type === 'form' ? cx('lg:col-start-2 lg:row-start-1 lg:pb-10', hero ? 'lg:-mt-[17rem] lg:pt-0' : '') : 'lg:col-start-1'))} style={side && b.type === 'form' ? { gridRowEnd: 'span 60' } : undefined}>{draw(b)}</section>)}
      </div>
    </>
  );
}
