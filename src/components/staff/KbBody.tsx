import { kbBlocks } from '@/lib/knowledge';
import { gapsOf } from '@/lib/script';

/** A gap the caller fills while speaking: a name, a day, a time. */
const Text = ({ t }: { t: string }) => <>{gapsOf(t).map((x, i) => (x.gap ? <span key={i} className="rounded bg-amber-100 px-1 font-medium text-amber-950">{x.text}</span> : <span key={i}>{x.text}</span>))}</>;

/** The text of an article: what to read out stands on green, a list as a list. */
export function KbBody({ body, small }: { body: string; /** Beside a form, where the page itself is read. */ small?: boolean }) {
  return (
    <div className={small ? 'space-y-2 text-grid leading-normal text-slate-800' : 'space-y-2.5 text-name leading-relaxed text-slate-800'}>
      {kbBlocks(body).map((b, i) => b.type === 'list'
        ? <ul key={i} className="list-disc space-y-1 pl-5 marker:text-slate-400">{b.items.map((t, j) => <li key={j}><Text t={t} /></li>)}</ul>
        : b.type === 'say'
          ? <p key={i} className="rounded-r-md border-l-[3px] border-brand bg-teal-50 px-3 py-2"><span className="mr-1.5 text-xs font-semibold text-teal-900">Say</span><Text t={b.text} /></p>
          : <p key={i}><Text t={b.text} /></p>)}
    </div>
  );
}
