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
/** Short notes the app writes itself, in the family's language. What staff write stays as they wrote it. */
const NOTE: Record<string, { gu: string; hi: string }> = {
  'Moved to the ICU for close watch': { gu: '\u0aa8\u0a9c\u0ac0\u0a95\u0aa8\u0ac0 \u0aa6\u0ac7\u0a96\u0ab0\u0ac7\u0a96 \u0aae\u0abe\u0a9f\u0ac7 ICU \u0aae\u0abe\u0a82 \u0ab0\u0abe\u0a96\u0acd\u0aaf\u0abe \u0a9b\u0ac7', hi: '\u0928\u091c\u093c\u0926\u0940\u0915\u0940 \u0926\u0947\u0916\u0930\u0947\u0916 \u0915\u0947 \u0932\u093f\u090f ICU \u092e\u0947\u0902 \u0930\u0916\u093e \u0939\u0948' },
  'Moved back to the ward': { gu: '\u0aaa\u0abe\u0a9b\u0abe \u0ab5\u0acb\u0ab0\u0acd\u0aa1\u0aae\u0abe\u0a82 \u0ab2\u0abe\u0ab5\u0acd\u0aaf\u0abe \u0a9b\u0ac7', hi: '\u0935\u093e\u092a\u0938 \u0935\u093e\u0930\u094d\u0921 \u092e\u0947\u0902 \u0932\u093e\u090f \u0939\u0948\u0902' },
  'Moved to another hospital': { gu: '\u0aac\u0ac0\u0a9c\u0ac0 \u0ab9\u0acb\u0ab8\u0acd\u0aaa\u0abf\u0a9f\u0ab2\u0aae\u0abe\u0a82 \u0a96\u0ab8\u0ac7\u0aa1\u0acd\u0aaf\u0abe \u0a9b\u0ac7', hi: '\u0926\u0942\u0938\u0930\u0947 \u0905\u0938\u094d\u092a\u0924\u093e\u0932 \u092e\u0947\u0902 \u092d\u0947\u091c\u093e \u0939\u0948' },
};
export const noteText = (note: string, lang: 'en' | 'gu' | 'hi'): string => (lang === 'en' ? note : NOTE[note]?.[lang] ?? note);
export const kindText = (k: string, lang: 'en' | 'gu' | 'hi' = 'en') => (FAMILY_KIND[k] ?? FAMILY_KIND.general)[lang];
