import Link from '@/components/shared/Link';
import { formatRupeesShort } from '@/lib/format';
import { minutes, openLink, percent, type GridRow } from '@/lib/cockpit';

/** One number with its label. With a link, tapping it opens the list behind it. */
export function Num({ n, label, href, warn }: { n: number | string; label: string; href?: string; warn?: boolean }) {
  const figure = <span className={`block text-2xl font-semibold leading-none ${warn ? 'text-red-700' : href ? 'text-brand' : 'text-slate-900'}`}>{n}</span>;
  const body = <>{figure}<span className="mt-1 block text-xs leading-snug text-slate-600">{label}</span></>;
  return href ? <Link href={href} className="-mx-2 rounded-lg px-2 py-1.5 hover:bg-teal-50">{body}</Link> : <span className="py-1.5">{body}</span>;
}

export function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <p className="text-sm font-semibold text-slate-700">{title}</p>
      <div className="mt-1 grid grid-cols-3 gap-x-3 gap-y-1 sm:grid-cols-6">{children}</div>
    </div>
  );
}

/** One consultant's blocks: today, pipeline, stay, discharge, after. Every count opens the list behind it. */
export function ConsultantBlocks({ r }: { r: GridRow }) {
  const to = (path: string) => openLink(path, { centre: r.centre_id, consultant: r.consultant_id });
  return (
    <>
      <Block title="Today">
        <Num n={r.opd_booked_today} label="OPD booked" href={to('/appointments')} />
        <Num n={r.opd_seen_today} label="Seen" href={to('/opd')} />
        <Num n={r.opd_waiting_now} label="Waiting now" href={to('/opd')} warn={r.opd_waiting_now > 0} />
        <Num n={r.inpatients} label="In-patients" href={to('/inpatients')} />
        <Num n={r.ot_today} label="Theatre cases" href={to('/ot')} />
        <Num n={`${r.discharges_done_today} of ${r.discharges_done_today + r.discharges_planned_today}`} label="Discharges done" href={to('/discharge')} />
      </Block>
      <Block title="Pipeline, for the days chosen">
        <Num n={r.appointments} label="Appointments" href={to('/appointments')} />
        <Num n={percent(r.appointments_kept, r.appointments)} label="Came" />
        <Num n={r.opd_visits} label="OPD visits" href={to('/opd')} />
        <Num n={r.advised} label="Admission advised" href={to('/cases')} />
        <Num n={r.admitted} label="Admitted" href={to('/inpatients')} />
        <Num n={percent(r.advised_converted, r.advised)} label="Advised, then admitted" />
        <Num n={r.open_cases} label="Still deciding" href={to('/cases')} />
        {r.open_estimate_paise === null ? null : <Num n={formatRupeesShort(Number(r.open_estimate_paise))} label="Estimate value open" href={to('/cases')} />}
        <Num n={r.open_over_7_days} label="Advised over 7 days ago" href={to('/cases')} warn={r.open_over_7_days > 0} />
      </Block>
      <Block title="Stay">
        <Num n={r.long_stay} label="Staying longer than expected" href={to('/inpatients')} warn={r.long_stay > 0} />
        <Num n={r.open_complaints} label="Complaints open" href={to('/inpatients')} warn={r.open_complaints > 0} />
        <Num n={r.round_score === null ? '—' : `${Number(r.round_score).toFixed(1)} of 5`} label="Bedside round score" />
      </Block>
      <Block title="Discharge and after, for the days chosen">
        <Num n={r.discharges} label="Discharges" href={to('/discharge')} />
        <Num n={minutes(r.discharge_median_minutes)} label="Usual time to leave" />
        <Num n={percent(r.fit_before_10, r.fit_marked)} label="Fit marked before 10 am" />
        <Num n={r.followups_missed} label="Follow-ups missed" href={to('/followups')} warn={r.followups_missed > 0} />
        <Num n={r.feedback_score === null ? '—' : `${Number(r.feedback_score).toFixed(1)} of 10`} label={`Feedback (${r.feedback_count})`} href={r.feedback_count > 0 ? to('/surveys') : undefined} />
        <Num n={r.review_rating === null ? '—' : `${Number(r.review_rating).toFixed(1)} ★`} label={`Reviews (${r.review_count})`} href={r.review_count > 0 ? to('/marketing/reviews') : undefined} />
      </Block>
    </>
  );
}

/** The From and To boxes used on every cockpit screen. */
export function DayRange({ from, to, today, children }: { from: string; to: string; today: string; children?: React.ReactNode }) {
  return (
    <form className="mt-3 flex flex-wrap items-end gap-2">
      <label className="block"><span className="mb-1 block text-sm font-medium">From</span><input type="date" name="from" defaultValue={from} max={today} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm" /></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">To</span><input type="date" name="to" defaultValue={to} max={today} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm" /></label>
      {children}
      <button type="submit" className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Show</button>
    </form>
  );
}
