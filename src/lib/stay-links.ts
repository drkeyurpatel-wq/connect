import type { RoomPerson } from '@/components/hq/Room';

/** The patient's own phone during and after a stay: the code beside the bed, and the feedback page. As crm.stay_links_page gives it. */
export type StayLink = { id: string; purpose: 'bedside' | 'survey'; moment: string | null; at: string; until: string; live: boolean; used: string | null; uses: number; by: string | null };
export type StayLinks = {
  id: string; status: string; head: Omit<RoomPerson, 'mobile'>; practice: boolean; mobile: string | null; bed: string | null; ward: string | null; doctor: string | null; what: string | null; came: string; day: number; goes: string | null; left: string | null; may: { ask: boolean; mark: boolean }; /** The patient has died: the family is not asked for a mark. */ died?: boolean;
  links: StayLink[]; requests: { n: number; open: number; last: string | null }; marks: { id: string; moment: string; score: number; at: string }[]; /** Moments for which feedback is there already. */ given: string[];
};
export const LINK_KIND: Record<string, string> = { bedside: 'Code beside the bed', survey: 'Feedback page' };
export const MOMENT_WORD: Record<string, string> = { discharge: 'Going home', day30: '30 days later' };

const ASK: Record<string, { en: string; gu: string; hi: string }> = {
  documents: { en: 'Your reports and papers from Health1 are here:', gu: 'Health1 માંથી તમારા રિપોર્ટ અને કાગળો અહીં છે:', hi: 'Health1 से आपकी रिपोर्ट और काग़ज़ यहाँ हैं:' },
  education: { en: 'To read and watch, from Health1:', gu: 'Health1 તરફથી વાંચવા અને જોવા માટે ઉપયોગી માહિતી:', hi: 'Health1 की ओर से पढ़ने और देखने के लिए काम की जानकारी:' },
  card: { en: 'Your family’s Health1 card is here:', gu: 'તમારા પરિવારનું Health1 કાર્ડ અહીં છે:', hi: 'आपके परिवार का Health1 कार्ड यहाँ है:' },
  video: { en: 'Your video visit with the Health1 doctor opens here, from 15 minutes before the time:', gu: 'Health1 ના ડૉક્ટર સાથેની તમારી વીડિયો મુલાકાત અહીં ખૂલશે, સમયથી 15 મિનિટ પહેલાંથી:', hi: 'Health1 के डॉक्टर के साथ आपकी वीडियो मुलाक़ात यहाँ खुलेगी, समय से 15 मिनट पहले से:' },
  outcome: { en: 'A few questions about how you are since your treatment. It takes two minutes:', gu: 'સારવાર પછી તમને કેવું છે તે વિશે થોડા પ્રશ્નો. બે મિનિટ લાગશે:', hi: 'इलाज के बाद आप कैसे हैं, इस बारे में कुछ सवाल। दो मिनट लगेंगे:' },
};
/** What goes with the link on WhatsApp, in the patient's own language. */
export function linkAsk(lang: string | null, purpose: string, url: string): string {
  const w = ASK[purpose]; if (w) return `${lang === 'gu' ? w.gu : lang === 'hi' ? w.hi : w.en} ${url}`;
  if (purpose === 'bedside') return lang === 'gu' ? `સફાઈ, નર્સ, ભોજન કે બિલ વિશે તમારા બેડ પરથી જ અહીં જણાવો: ${url}` : lang === 'hi' ? `सफ़ाई, नर्स, खाने या बिल के लिए अपने बेड से ही यहाँ बताइए: ${url}` : `Ask for cleaning, a nurse or food, or about your bill, from your bed: ${url}`;
  return lang === 'gu' ? `Health1 હોસ્પિટલમાં તમારો અનુભવ કેવો રહ્યો? એક મિનિટમાં અહીં જણાવો: ${url}` : lang === 'hi' ? `Health1 हॉस्पिटल में आपका अनुभव कैसा रहा? एक मिनट में यहाँ बताइए: ${url}` : `How was your stay at Health1? Tell us in one minute: ${url}`;
}
