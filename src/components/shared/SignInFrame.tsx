import { HeartPulse, ListChecks, Users } from 'lucide-react';

/** The sign-in layout of the Health1 HRMS: the brand colour bar, a teal panel with the logo on the left, the form card on the right. */
export function SignInFrame({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-slate-50">
      <div className="brand-bar h-1.5 w-full" aria-hidden />
      <div className="flex min-h-[calc(100dvh-6px)] flex-col lg:flex-row">
        <section className="relative flex flex-col justify-between overflow-hidden bg-teal-700 p-6 text-white sm:p-8 lg:w-1/2 lg:p-12 xl:p-16">
          <div className="flex items-center gap-4">
            <span className="rounded-2xl bg-white/10 p-2"><span className="flex rounded-xl bg-white px-3 py-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/health1-logo.webp" alt="Health1" className="h-12 w-auto object-contain" />
            </span></span>
            <span>
              <span className="block text-lg font-semibold">Health1 Connect</span>
              <span className="block text-xs text-teal-50/90">Patient journey app of Health1 Super Speciality Hospitals</span>
            </span>
          </div>
          <div className="my-8 hidden lg:block">
            <h2 className="max-w-md text-4xl font-bold leading-tight">Every patient, from first call to follow-up.</h2>
            <ul className="mt-8 space-y-3 text-sm text-teal-50">
              <li className="flex items-center gap-3"><Users className="h-5 w-5 shrink-0" aria-hidden />Enquiries, appointments and OPD in one place</li>
              <li className="flex items-center gap-3"><ListChecks className="h-5 w-5 shrink-0" aria-hidden />Admissions, beds, theatre and discharge on one board</li>
              <li className="flex items-center gap-3"><HeartPulse className="h-5 w-5 shrink-0" aria-hidden />Follow-ups, feedback and home care after going home</li>
            </ul>
          </div>
          <p className="hidden border-t border-white/20 pt-4 text-xs text-teal-50/80 lg:block">Health1 Super Speciality Hospitals · Need help? Ask your supervisor.</p>
        </section>
        <section className="flex flex-1 items-start justify-center p-4 sm:items-center sm:p-8">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h1 className="text-xl font-bold text-slate-900">{title}</h1>
            <p className="mb-5 mt-1 text-sm text-slate-600">{intro}</p>
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}
