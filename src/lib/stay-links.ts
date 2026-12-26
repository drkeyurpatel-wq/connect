import type { RoomPerson } from '@/components/hq/Room';

/** The patient's own phone during and after a stay: the code beside the bed, and the feedback page. As crm.stay_links_page gives it. */
export type StayLink = { id: string; purpose: 'bedside' | 'survey'; moment: string | null; at: string; until: string; live: boolean; used: string | null; uses: number; by: string | null };
export type StayLinks = {
  id: string; status: string; head: Omit<RoomPerson, 'mobile'>; practice: boolean; mobile: string | null; bed: string | null; ward: string | null; doctor: string | null; what: string | null; came: string; day: number; goes: string | null; left: string | null; may: { ask: boolean; mark: boolean };
  links: StayLink[]; requests: { n: number; open: number; last: string | null }; marks: { id: string; moment: string; score: number; at: string }[]; /** Moments for which feedback is there already. */ given: string[];
};
export const LINK_KIND: Record<string, string> = { bedside: 'Code beside the bed', survey: 'Feedback page' };
export const MOMENT_WORD: Record<string, string> = { discharge: 'Going home', day30: '30 days later' };

/** What goes with the link on WhatsApp, in the patient's own language. */
export function linkAsk(lang: string | null, purpose: string, url: string): string {
  if (purpose === 'bedside') return lang === 'gu' ? `સફાઈ, નર્સ, ભોજન કે બિલ વિશે તમારા બેડ પરથી જ અહીં જણાવો: ${url}` : lang === 'hi' ? `सफ़ाई, नर्स, खाने या बिल के लिए अपने बेड से ही यहाँ बताइए: ${url}` : `Ask for cleaning, a nurse or food, or about your bill, from your bed: ${url}`;
  return lang === 'gu' ? `Health1 હોસ્પિટલમાં તમારો અનુભવ કેવો રહ્યો? એક મિનિટમાં અહીં જણાવો: ${url}` : lang === 'hi' ? `Health1 हॉस्पिटल में आपका अनुभव कैसा रहा? एक मिनट में यहाँ बताइए: ${url}` : `How was your stay at Health1? Tell us in one minute: ${url}`;
}
