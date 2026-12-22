/** What each kind of family update says, in the family's language. The staff note follows it. */
export const FAMILY_KIND: Record<string, { en: string; gu: string; hi: string }> = {
  daily: { en: 'Today\u2019s update', gu: 'આજની માહિતી', hi: 'आज की जानकारी' },
  round: { en: 'After the doctor\u2019s round', gu: 'ડૉક્ટરની વિઝિટ પછી', hi: 'डॉक्टर के राउंड के बाद' },
  condition: { en: 'About the condition', gu: 'તબિયત વિશે', hi: 'तबियत के बारे में' },
  shifted: { en: 'Shifted to another bed or ward', gu: 'બીજા બેડ અથવા વોર્ડમાં ખસેડ્યા', hi: 'दूसरे बेड या वार्ड में शिफ़्ट किया' },
  theatre_in: { en: 'Taken into the operation theatre', gu: 'ઑપરેશન થિયેટરમાં લઈ ગયા', hi: 'ऑपरेशन थिएटर में ले गए' },
  theatre_out: { en: 'Operation finished', gu: 'ઑપરેશન પૂરું થયું', hi: 'ऑपरेशन पूरा हुआ' },
  fit_to_go: { en: 'Fit to go home: discharge papers are being made', gu: 'ઘરે જવા તૈયાર: રજાના કાગળ બની રહ્યા છે', hi: 'घर जाने लायक: छुट्टी के कागज़ बन रहे हैं' },
  left: { en: 'Gone home', gu: 'ઘરે ગયા', hi: 'घर चले गए' },
  general: { en: 'Update', gu: 'માહિતી', hi: 'जानकारी' },
};
export const STAFF_KINDS = ['daily', 'round', 'condition', 'shifted', 'general'] as const;
export const kindText = (k: string, lang: 'en' | 'gu' | 'hi' = 'en') => (FAMILY_KIND[k] ?? FAMILY_KIND.general)[lang];
