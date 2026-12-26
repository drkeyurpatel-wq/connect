export type PatientLang = 'en' | 'gu' | 'hi';

/** Words on the pages a patient opens from a link. Gujarati and Hindi wording still needs a native speaker's check. */
export const PATIENT_WORDS: Record<PatientLang, Record<string, string>> = {
  en: {
    bedTitle: 'How can we help?', bed: 'Bed', tap: 'Tap what you need. Our team will come.', note: 'Anything to add? (optional)', send: 'Send', sending: 'Sending…',
    sent: 'We have told the team. Someone will come soon.', already: 'We already have this request. Someone is on the way.', waiting: 'Already asked for',
    gone: 'This page is no longer in use. Please ask the nurse.', ended: 'This page was for your stay, which has ended. Thank you for choosing Health1.',
    urgent: 'For anything urgent, press the nurse call button.',
    surveyTitle: 'How was your stay?', surveyAsk: 'How likely are you to recommend Health1 to family and friends?', low: 'Not at all', high: 'Very likely',
    why: 'What is this about? (optional)', comment: 'Tell us more (optional)', submit: 'Send my answer', thanks: 'Thank you. Your answer helps us do better.',
    surveyDone: 'We already have your answer. Thank you.', surveyGone: 'This link is no longer in use. If you have already answered, thank you.',
    review: 'Would you share this on Google? It helps other families.', reviewButton: 'Write a Google review', pick: 'Please pick a score.',
  },
  gu: {
    bedTitle: 'અમે કેવી રીતે મદદ કરી શકીએ?', bed: 'બેડ', tap: 'તમારે જે જોઈએ તે દબાવો. અમારી ટીમ આવશે.', note: 'બીજું કંઈ કહેવું છે? (મરજિયાત)', send: 'મોકલો', sending: 'મોકલી રહ્યા છીએ…',
    sent: 'અમે ટીમને જાણ કરી દીધી છે. કોઈ જલ્દી આવશે.', already: 'આ વિનંતી અમારી પાસે છે. કોઈ આવી રહ્યું છે.', waiting: 'પહેલેથી માંગેલું',
    gone: 'આ પેજ હવે ચાલુ નથી. કૃપા કરીને નર્સને કહો.', ended: 'આ પેજ તમારા રોકાણ માટે હતું, જે પૂરું થયું છે. Health1 પસંદ કરવા બદલ આભાર.',
    urgent: 'કોઈ પણ તાત્કાલિક જરૂર માટે નર્સ કૉલ બટન દબાવો.',
    surveyTitle: 'તમારો અનુભવ કેવો રહ્યો?', surveyAsk: 'તમે તમારા પરિવાર અને મિત્રોને Health1 ની ભલામણ કરશો?', low: 'બિલકુલ નહીં', high: 'ચોક્કસ',
    why: 'આ શેના વિશે છે? (મરજિયાત)', comment: 'વધુ જણાવો (મરજિયાત)', submit: 'મારો જવાબ મોકલો', thanks: 'આભાર. તમારો જવાબ અમને વધુ સારું કરવામાં મદદ કરે છે.',
    surveyDone: 'તમારો જવાબ અમને મળી ગયો છે. આભાર.', surveyGone: 'આ લિંક હવે ચાલુ નથી. જો તમે જવાબ આપી દીધો હોય, તો આભાર.',
    review: 'શું તમે આ Google પર લખશો? તે બીજા પરિવારોને મદદ કરે છે.', reviewButton: 'Google પર રિવ્યૂ લખો', pick: 'કૃપા કરીને સ્કોર પસંદ કરો.',
  },
  hi: {
    bedTitle: 'हम कैसे मदद कर सकते हैं?', bed: 'बेड', tap: 'आपको जो चाहिए उसे दबाएँ। हमारी टीम आएगी।', note: 'कुछ और बताना है? (वैकल्पिक)', send: 'भेजें', sending: 'भेज रहे हैं…',
    sent: 'हमने टीम को बता दिया है। कोई जल्द आएगा।', already: 'यह अनुरोध हमारे पास है। कोई आ रहा है।', waiting: 'पहले से माँगा हुआ',
    gone: 'यह पेज अब चालू नहीं है। कृपया नर्स से कहें।', ended: 'यह पेज आपके ठहरने के लिए था, जो पूरा हो गया है। Health1 चुनने के लिए धन्यवाद।',
    urgent: 'किसी भी तुरंत ज़रूरत के लिए नर्स कॉल बटन दबाएँ।',
    surveyTitle: 'आपका अनुभव कैसा रहा?', surveyAsk: 'क्या आप अपने परिवार और दोस्तों को Health1 की सलाह देंगे?', low: 'बिल्कुल नहीं', high: 'ज़रूर',
    why: 'यह किस बारे में है? (वैकल्पिक)', comment: 'और बताएँ (वैकल्पिक)', submit: 'मेरा जवाब भेजें', thanks: 'धन्यवाद। आपका जवाब हमें बेहतर करने में मदद करता है।',
    surveyDone: 'आपका जवाब हमें मिल चुका है। धन्यवाद।', surveyGone: 'यह लिंक अब चालू नहीं है। अगर आप जवाब दे चुके हैं, तो धन्यवाद।',
    review: 'क्या आप इसे Google पर लिखेंगे? इससे दूसरे परिवारों को मदद मिलती है।', reviewButton: 'Google पर रिव्यू लिखें', pick: 'कृपया स्कोर चुनें।',
  },
};

export function patientWords(lang: unknown): Record<string, string> {
  return PATIENT_WORDS[(lang === 'gu' || lang === 'hi' ? lang : 'en') as PatientLang];
}

const LOCALE: Record<string, string> = { gu: 'gu-IN', hi: 'hi-IN' };
const intl = (lang: unknown, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE[String(lang)] ?? 'en-IN', { timeZone: 'Asia/Kolkata', ...o });
/** A day as a patient reads it: "26 December 2026", "26 ડિસેમ્બર, 2026". A date without a time is taken as that day in India. */
export const dayIn = (lang: unknown, at: string, year = true): string => intl(lang, { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T12:00:00+05:30` : at));
/** A day and time: "26 December, 8:12 am". */
export const whenIn = (lang: unknown, at: string): string => { const d = new Date(at); return `${intl(lang, { day: 'numeric', month: 'long' }).format(d)}, ${intl(lang, { hour: 'numeric', minute: '2-digit' }).format(d)}`; };
