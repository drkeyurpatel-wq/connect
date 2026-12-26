/** The language somebody wrote in, by the letters they used. */
export const lettersOf = (text: string): 'gu' | 'hi' | 'en' => { const n = (r: RegExp) => (text.match(r) ?? []).length; const gu = n(/[\u0A80-\u0AFF]/g); const hi = n(/[\u0900-\u097F]/g); return gu > hi && gu > 3 ? 'gu' : hi > 3 ? 'hi' : 'en'; };

/**
 * A reply to a public review to start from. It never says that somebody was a patient or what for: everybody can read it,
 * and the reviewer's visit is private even when they write about it themselves. Staff change it before they post it.
 */
export function replyFor(rating: number, hospital: string | null, text: string | null): { lang: 'gu' | 'hi' | 'en'; text: string } {
  const lang = lettersOf(text ?? ''); const us = `Health1${hospital ? ` ${hospital}` : ''}`; const good = rating >= 4;
  const words = {
    en: good ? `Thank you for your kind words, and for taking the time to write. We have shared them with the team.\nTeam ${us}` : `Thank you for telling us. We are sorry to read this, and we want to put it right. Please call the hospital and ask for the unit head, so that we can hear from you what happened.\nTeam ${us}`,
    gu: good ? `તમારા સારા શબ્દો માટે અને સમય કાઢીને લખવા બદલ આભાર. અમે આ વાત અમારી ટીમને પહોંચાડી છે.\nટીમ ${us}` : `જણાવવા બદલ આભાર. આ વાંચીને અમને દુઃખ થયું, અને અમે આને સુધારવા માંગીએ છીએ. કૃપા કરીને હોસ્પિટલમાં ફોન કરીને યુનિટ હેડ સાથે વાત કરો, જેથી શું થયું તે અમે તમારી પાસેથી સાંભળી શકીએ.\nટીમ ${us}`,
    hi: good ? `आपके अच्छे शब्दों के लिए और समय निकालकर लिखने के लिए धन्यवाद। हमने यह बात अपनी टीम तक पहुँचा दी है।\nटीम ${us}` : `बताने के लिए धन्यवाद। यह पढ़कर हमें खेद है, और हम इसे ठीक करना चाहते हैं। कृपया अस्पताल में फ़ोन करके यूनिट हेड से बात करें, ताकि क्या हुआ यह हम आपसे सुन सकें।\nटीम ${us}`,
  };
  return { lang, text: words[lang] };
}
