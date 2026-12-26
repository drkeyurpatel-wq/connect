import { notFound } from 'next/navigation';
import { AutoPrint } from '@/components/shared/AutoPrint';
import { waitFor, type TokenCard } from '@/lib/check-in';
import { clock, dayMonth } from '@/lib/due';
import { wordsFor } from '@/lib/labels';
import { plain } from '@/lib/line';
import { inWords } from '@/lib/screen-words';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The slip with the token, for a receipt printer, in the language of the patient. Opens the print box by itself. */
export default async function TokenSlip({ params }: { params: { id: string } }) {
  await requireStaff(); if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('token_slip', { p_visit: params.id }); if (!data) notFound();
  const c = data as TokenCard & { language: string | null }; const { lang, words } = await wordsFor(c.language); const say = (en: string) => inWords(en, words) ?? en; const m = waitFor(c.before, c.inside, c.each); const before = c.before + (c.inside ? 1 : 0);
  return (
    <main lang={lang} className="mx-auto w-[72mm] bg-white p-[4mm] text-center text-black">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/health1-logo.webp" alt="Health1" className="mx-auto h-9 w-auto" />
      <p className="mt-1 text-xs">{c.centre}</p>
      <p className="mt-3 text-sm">{say('Token')}</p><p className="text-[72px] font-bold leading-none tabular-nums">{c.token}</p>
      <p className="mt-3 text-base font-semibold leading-tight">{plain(c.doctor)}</p>{c.area ? <p className="text-xs">{say(c.area)}</p> : null}{c.room ? <p className="mt-1 text-base font-bold leading-tight">{say('Room')} {c.room}</p> : null}
      <p className="mt-3 border-t border-black pt-2 text-sm font-semibold leading-tight">{c.name}</p><p className="text-xs">{c.h1}</p>
      <p className="mt-2 text-xs">{dayMonth(c.at)}, {clock(c.at)}</p>
      <p className="mt-1 text-xs">{before === 0 ? say('You are next') : <>{say('Patients before you')}: {before}{m ? <>, {say('about')} {m} min</> : null}</>}</p>
      <AutoPrint />
    </main>
  );
}
