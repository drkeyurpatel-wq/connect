import Link from '@/components/shared/Link';

export type Stop = { code: string; name: string; help: string | null; now: number; late: number; nobody: number; later: number };

/**
 * The line painted on the hospital floor. Every patient is on it, at one of nine stops. The number in the circle is how many are
 * there now; red says how many of them are late. Down the page on a phone, across it on a computer. Tap a stop to see who is there.
 */
export function Line({ stops, current, base }: { stops: Stop[]; current: string | null; base: string }) {
  return (
    <ol className="floor-line">
      {stops.map((s) => {
        const on = s.code === current;
        return (
          <li key={s.code}>
            <Link href={on ? base : `${base}?stop=${s.code}`} aria-current={on ? 'true' : undefined} className="group flex w-full items-center gap-4 rounded-lg py-1.5 md:flex-col md:gap-2.5 md:py-2">
              <span className={`floor-stop ${on ? 'is-on' : s.now === 0 ? 'is-empty' : ''}`}>{s.now}</span>
              <span className="min-w-0 flex-1 md:text-center">
                <span className={`block text-lg font-semibold leading-tight md:text-base ${on ? 'text-teal-800' : 'text-slate-900 group-hover:text-teal-800'}`}>{s.name}</span>
                {s.help ? <span className="block text-sm text-slate-600 md:hidden">{s.help}</span> : null}
              </span>
              <span className="shrink-0 text-base font-semibold text-red-700 md:-mt-1.5 md:min-h-6">{s.late > 0 ? <>{s.late} late</> : null}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** The same line, small, on one patient's page: filled where they have been, ringed where they are now. */
export function SmallLine({ stops, here }: { stops: { code: string; name: string; passed: boolean }[]; here: string[] }) {
  const now = stops.filter((s) => here.includes(s.code));
  return (
    <div>
      <ol className="small-line" aria-label="Where the patient is">
        {stops.map((s) => (
          <li key={s.code} className={here.includes(s.code) ? 'is-here' : s.passed ? 'is-passed' : ''} aria-current={here.includes(s.code) ? 'step' : undefined}>
            <span className="small-stop" aria-hidden />
            <span className="small-name">{s.name}</span>
          </li>
        ))}
      </ol>
      {now.length > 0 ? <p className="mt-2.5 text-base md:hidden"><span className="text-slate-600">Now:</span> {now.map((s, i) => <span key={s.code} className="font-semibold text-teal-800">{i > 0 ? ', ' : ''}<span>{s.name}</span></span>)}</p> : null}
    </div>
  );
}
