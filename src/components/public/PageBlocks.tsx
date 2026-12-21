import { formatRupees } from '@/lib/format';
import { PUBLIC_WORDS, type Block, type Lang } from '@/lib/pages';

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const rows = (v: unknown): string[][] => (Array.isArray(v) ? v.map((l) => String(l).split('|').map((x) => x.trim())) : []);

/** WhatsApp links need the country code; a bare 10-digit number is taken as Indian. */
const waNumber = (p: string): string => { const d = p.replace(/^\+/, ''); return d.length === 10 ? `91${d}` : d; };

/** Draws a landing page from its blocks. The form is passed in, so the same drawing serves the public page and the staff preview. */
export function PageBlocks({ blocks, lang, form }: { blocks: Block[]; lang: Lang; form: React.ReactNode }) {
  const w = PUBLIC_WORDS[lang];
  return (
    <div className="space-y-8">
      {blocks.map((b, i) => {
        const heading = str(b.heading) ? <h2 className="text-xl font-semibold">{str(b.heading)}</h2> : null;
        switch (b.type) {
          case 'hero':
            return (
              <section key={i} className="rounded-2xl bg-brand px-5 py-8 text-brand-fg">
                <h1 className="break-words text-3xl font-semibold leading-tight">{str(b.heading)}</h1>
                {str(b.subheading) ? <p className="mt-3 text-lg">{str(b.subheading)}</p> : null}
              </section>
            );
          case 'text':
            return <section key={i}>{heading}<p className="mt-2 whitespace-pre-line text-base text-slate-800">{str(b.body)}</p></section>;
          case 'doctors':
            return (
              <section key={i}>{heading}
                <ul className="mt-3 space-y-3">
                  {rows(b.items).map((d, j) => (
                    <li key={j} className="rounded-xl border border-slate-200 bg-white p-4">
                      <span className="block text-lg font-semibold">{d[0]}</span>
                      {d[1] ? <span className="block text-sm text-slate-600">{d[1]}</span> : null}
                      {d[2] ? <span className="mt-1 block text-base">{d.slice(2).join(' | ')}</span> : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          case 'package':
            return (
              <section key={i} className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-xl font-semibold">{str(b.name)}</h2>
                {typeof b.price_paise === 'number' ? <p className="mt-1 text-3xl font-semibold text-brand">{formatRupees(b.price_paise)}</p> : null}
                {str(b.note) ? <p className="mt-1 text-sm text-slate-600">{str(b.note)}</p> : null}
                {Array.isArray(b.items) && b.items.length > 0 ? (
                  <>
                    <p className="mt-4 text-sm font-semibold">{w.includes}</p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-base">{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>
                  </>
                ) : null}
              </section>
            );
          case 'faq':
            return (
              <section key={i}>{heading}
                <div className="mt-3 space-y-2">
                  {rows(b.items).map((q, j) => (
                    <details key={j} className="rounded-xl border border-slate-200 bg-white p-4">
                      <summary className="cursor-pointer text-base font-semibold">{q[0]}</summary>
                      <p className="mt-2 text-base text-slate-800">{q.slice(1).join(' | ')}</p>
                    </details>
                  ))}
                </div>
              </section>
            );
          case 'map':
            return (
              <section key={i}>{heading}
                <p className="mt-2 whitespace-pre-line text-base">{str(b.address)}</p>
                {/^https:\/\//i.test(str(b.map_url)) ? <a href={str(b.map_url)} target="_blank" rel="noopener noreferrer" className="mt-3 flex h-14 items-center justify-center rounded-lg border border-brand px-4 text-lg font-semibold text-brand">{w.directions}</a> : null}
              </section>
            );
          case 'call':
            return <a key={i} href={`tel:${str(b.phone)}`} className="flex h-14 items-center justify-center rounded-lg bg-brand px-4 text-lg font-semibold text-brand-fg">{str(b.label) || w.call}</a>;
          case 'whatsapp':
            return <a key={i} href={`https://wa.me/${waNumber(str(b.phone))}`} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center justify-center rounded-lg border border-brand px-4 text-lg font-semibold text-brand">{str(b.label) || w.whatsapp}</a>;
          case 'form':
            return <section key={i} id="form">{heading}<div className="mt-3">{form}</div></section>;
          default:
            return null;
        }
      })}
    </div>
  );
}
