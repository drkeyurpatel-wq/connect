import { parseRupees } from '@/lib/format';

/** Landing pages are a list of blocks, top to bottom. Everything about a block's fields is described here, so the editor and the public page agree. */
export type BlockType = 'hero' | 'text' | 'doctors' | 'package' | 'faq' | 'map' | 'call' | 'whatsapp' | 'form';
export type Block = { type: BlockType } & Record<string, string | number | string[] | undefined>;
export type Lang = 'en' | 'gu' | 'hi';

type FieldKind = 'text' | 'long' | 'lines' | 'rupees' | 'phone' | 'url';
export type FieldSpec = { key: string; label: string; kind: FieldKind; required?: boolean; hint?: string };

export const BLOCKS: Record<BlockType, { label: string; about: string; fields: FieldSpec[] }> = {
  hero: { label: 'Top banner', about: 'The big heading at the top of the page.', fields: [
    { key: 'heading', label: 'Heading', kind: 'text', required: true },
    { key: 'subheading', label: 'Line under the heading', kind: 'text' },
  ] },
  text: { label: 'Text', about: 'A heading and a few lines of writing.', fields: [
    { key: 'heading', label: 'Heading', kind: 'text' },
    { key: 'body', label: 'Text', kind: 'long', required: true },
  ] },
  doctors: { label: 'Doctors', about: 'A card for each doctor.', fields: [
    { key: 'heading', label: 'Heading', kind: 'text' },
    { key: 'items', label: 'Doctors, one on each line', kind: 'lines', required: true, hint: 'Write: Name | Degrees | One line about the doctor. Example: Dr. A Shah | MS Ortho | 15 years in joint replacement' },
  ] },
  package: { label: 'Package and price', about: 'A package with its price and what it includes.', fields: [
    { key: 'name', label: 'Package name', kind: 'text', required: true },
    { key: 'price_paise', label: 'Price in rupees', kind: 'rupees' },
    { key: 'items', label: 'What is included, one on each line', kind: 'lines' },
    { key: 'note', label: 'Small note under the price', kind: 'text' },
  ] },
  faq: { label: 'Questions and answers', about: 'Common questions with short answers.', fields: [
    { key: 'heading', label: 'Heading', kind: 'text' },
    { key: 'items', label: 'Questions, one on each line', kind: 'lines', required: true, hint: 'Write: Question | Answer. Example: How long is the stay? | Usually 3 to 4 days.' },
  ] },
  map: { label: 'Address and directions', about: 'The address with a button that opens the map.', fields: [
    { key: 'heading', label: 'Heading', kind: 'text' },
    { key: 'address', label: 'Address', kind: 'long', required: true },
    { key: 'map_url', label: 'Map link', kind: 'url', hint: 'Paste the share link from Google Maps. It must start with https://' },
  ] },
  call: { label: 'Call button', about: 'A big button that dials a number.', fields: [
    { key: 'phone', label: 'Phone number', kind: 'phone', required: true },
    { key: 'label', label: 'Words on the button', kind: 'text' },
  ] },
  whatsapp: { label: 'WhatsApp button', about: 'A big button that opens a WhatsApp chat.', fields: [
    { key: 'phone', label: 'WhatsApp number', kind: 'phone', required: true },
    { key: 'label', label: 'Words on the button', kind: 'text' },
  ] },
  form: { label: 'Form', about: 'The enquiry form, or the registration form on an event page.', fields: [
    { key: 'heading', label: 'Heading above the form', kind: 'text' },
  ] },
};

export const BLOCK_TYPES = Object.keys(BLOCKS) as BlockType[];
export const LANGUAGES: Record<Lang, string> = { en: 'English', gu: 'Gujarati', hi: 'Hindi' };

/** Sample text starts with this mark. A page cannot go live while any is left. */
export const SAMPLE = '✎ ';

/** Reads blocks from the database, dropping anything that is not a block we know. */
export function readBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((b): b is Block => !!b && typeof b === 'object' && typeof (b as { type?: unknown }).type === 'string' && (b as { type: string }).type in BLOCKS);
}

export function hasSample(blocks: Block[]): boolean {
  return blocks.some((b) => Object.values(b).some((v) => (typeof v === 'string' && v.startsWith(SAMPLE)) || (Array.isArray(v) && v.some((x) => x.startsWith(SAMPLE)))));
}

/** One line that says what a block holds, for the editor's list. */
export function blockSummary(b: Block): string {
  const first = b.heading ?? b.name ?? b.phone ?? b.address ?? b.body ?? '';
  const n = Array.isArray(b.items) ? ` (${b.items.length})` : '';
  return `${String(first).slice(0, 80)}${n}`;
}

/** Turns the editor's form into a block, or says in plain words what is wrong. */
export function blockFromForm(type: BlockType, get: (key: string) => string): { block?: Block; error?: string } {
  const block: Block = { type };
  for (const f of BLOCKS[type].fields) {
    const raw = get(f.key).trim();
    if (!raw) {
      if (f.required) return { error: `Fill in "${f.label}".` };
      continue;
    }
    if (f.kind === 'text') block[f.key] = raw.slice(0, 200);
    else if (f.kind === 'long') block[f.key] = raw.slice(0, 1500);
    else if (f.kind === 'lines') {
      const lines = raw.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.slice(0, 300));
      if (lines.length > 20) return { error: `"${f.label}" can have up to 20 lines.` };
      block[f.key] = lines;
    } else if (f.kind === 'rupees') {
      const paise = parseRupees(raw);
      if (paise === null || paise < 0) return { error: 'Enter the price in rupees, for example 150000.' };
      block[f.key] = paise;
    } else if (f.kind === 'phone') {
      const digits = raw.replace(/[\s()-]/g, '');
      if (!/^\+?[0-9]{8,13}$/.test(digits)) return { error: 'Enter the phone number with digits only.' };
      block[f.key] = digits;
    } else if (f.kind === 'url') {
      if (!/^https:\/\/[^\s]+$/.test(raw) || raw.length > 500) return { error: 'The link must start with https://' };
      block[f.key] = raw;
    }
  }
  return { block };
}

export const TEMPLATES: Record<string, { label: string; about: string }> = {
  speciality: { label: 'Speciality page', about: 'About a department, its doctors and common questions.' },
  doctor: { label: 'Doctor page', about: 'About one doctor.' },
  package: { label: 'Procedure package', about: 'A package with its price.' },
  health_check: { label: 'Health check', about: 'A health check package.' },
  camp: { label: 'Camp', about: 'A health camp with its place and date.' },
  second_opinion: { label: 'Second opinion', about: 'Invites people to ask for a second opinion.' },
  event: { label: 'Event registration', about: 'For an event from the Events tab, with its registration form.' },
  blank: { label: 'Empty page', about: 'Start with only a heading and a form.' },
};

/** The starting blocks for a new page. Sample lines carry the pencil mark and must be changed before the page goes live. */
export function templateBlocks(template: string, title: string): Block[] {
  const s = (t: string) => `${SAMPLE}${t}`;
  const hero: Block = { type: 'hero', heading: title, subheading: s('One line that says what you offer') };
  const form: Block = { type: 'form', heading: 'Ask us to call you' };
  const faq: Block = { type: 'faq', heading: 'Common questions', items: [s('First question? | Its short answer.'), s('Second question? | Its short answer.')] };
  const map: Block = { type: 'map', heading: 'Where to find us', address: s('Write the full address here') };
  switch (template) {
    case 'speciality': return [hero, { type: 'text', heading: 'What we treat', body: s('Write three or four lines about the conditions treated and how Health1 helps.') }, { type: 'doctors', heading: 'Our doctors', items: [s('Doctor name | Degrees | One line about the doctor')] }, faq, form];
    case 'doctor': return [hero, { type: 'doctors', items: [s('Doctor name | Degrees | One line about the doctor')] }, { type: 'text', heading: 'About the doctor', body: s('Write a few lines about the doctor\'s training and work.') }, form];
    case 'package':
    case 'health_check': return [hero, { type: 'package', name: title, items: [s('First thing included'), s('Second thing included')], note: s('For example: price for a twin-sharing room') }, faq, form];
    case 'camp': return [hero, { type: 'text', heading: 'About the camp', body: s('Write the date, the time and who should come.') }, map, { ...form, heading: 'Register for the camp' }];
    case 'second_opinion': return [hero, { type: 'text', heading: 'How it works', body: s('Write how a person sends reports and when a doctor replies.') }, form];
    case 'event': return [{ type: 'hero', heading: title }, { type: 'text', heading: 'About the event', body: s('Write a few lines about the event and who it is for.') }, { type: 'form', heading: 'Register' }];
    default: return [{ type: 'hero', heading: title }, form];
  }
}

/** Words on the public page, in the page's language. Gujarati and Hindi wording still needs a native speaker's check. */
export const PUBLIC_WORDS: Record<Lang, Record<string, string>> = {
  en: {
    name: 'Your name', mobile: 'Mobile number', help: 'How can we help? (optional)', consent: 'Health1 may call or message me on this number.',
    send: 'Ask Health1 to call me', sending: 'Sending…', thanks: 'Thank you. Health1 will call you shortly.', call: 'Call Health1', whatsapp: 'Message us on WhatsApp', directions: 'Open in maps',
    register: 'Register', org: 'Hospital or organisation (optional)', city: 'City (optional)', kind: 'Kind of registration', free: 'Free',
    regThanks: 'Thank you. We have your registration. Health1 will confirm it on this number.', already: 'You are already registered for this event.',
    closed: 'Registration is closed.', full: 'All places are taken.', includes: 'What is included',
    book: 'Book a visit', hospital: 'Which hospital is nearest to you?', choose: 'Choose', when: 'When would you like to come?', any: 'Any day', today: 'Today', tomorrow: 'Tomorrow', other: 'Another day', part: 'What time suits you?',
    morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', fix: 'We call you to fix the time.', asked: 'You asked for', at: 'Our hospitals', title: 'Ask us to call you', sub: 'Leave your name and number. Our team calls you back.', gone: 'This page is closed, but we are here for you. Leave your name and number, and our team calls you back.', orCall: 'Or call us now',
    eName: 'Please enter your name.', eMobile: 'Please enter your 10-digit mobile number.', eConsent: 'Please tick the box so that Health1 may contact you.', eCentre: 'Please choose the hospital.', eLink: 'This link is not complete. Please scan the code again, or call Health1.', eBusy: 'We are receiving many requests. Please call us, or try again in a few minutes.', eOther: 'Something went wrong. Please try again, or call Health1.',
  },
  gu: {
    name: 'તમારું નામ', mobile: 'મોબાઇલ નંબર', help: 'અમે કેવી રીતે મદદ કરી શકીએ? (મરજિયાત)', consent: 'Health1 મને આ નંબર પર ફોન અથવા મેસેજ કરી શકે છે.',
    send: 'Health1 મને ફોન કરે', sending: 'મોકલી રહ્યા છીએ…', thanks: 'આભાર. Health1 તમને જલ્દી ફોન કરશે.', call: 'Health1 ને ફોન કરો', whatsapp: 'WhatsApp પર મેસેજ કરો', directions: 'નકશામાં ખોલો',
    register: 'નોંધણી કરો', org: 'હોસ્પિટલ અથવા સંસ્થા (મરજિયાત)', city: 'શહેર (મરજિયાત)', kind: 'નોંધણીનો પ્રકાર', free: 'મફત',
    regThanks: 'આભાર. તમારી નોંધણી મળી ગઈ છે. Health1 આ નંબર પર તેની ખાતરી કરશે.', already: 'તમારી નોંધણી પહેલેથી થઈ ગઈ છે.',
    closed: 'નોંધણી બંધ છે.', full: 'બધી જગ્યાઓ ભરાઈ ગઈ છે.', includes: 'શું સામેલ છે',
    book: 'મુલાકાત નક્કી કરો', hospital: 'તમારી સૌથી નજીકની હોસ્પિટલ કઈ છે?', choose: 'પસંદ કરો', when: 'તમે ક્યારે આવવા માંગો છો?', any: 'કોઈ પણ દિવસ', today: 'આજે', tomorrow: 'આવતી કાલે', other: 'બીજો દિવસ', part: 'કયો સમય અનુકૂળ રહેશે?',
    morning: 'સવારે', afternoon: 'બપોરે', evening: 'સાંજે', fix: 'સમય નક્કી કરવા અમે તમને ફોન કરીશું.', asked: 'તમે જણાવ્યું', at: 'અમારી હોસ્પિટલો', title: 'અમે તમને ફોન કરીશું', sub: 'તમારું નામ અને નંબર લખો. અમારી ટીમ તમને ફોન કરશે.', gone: 'આ પેજ બંધ થઈ ગયું છે, પણ અમે તમારી મદદ માટે હાજર છીએ. તમારું નામ અને નંબર લખો, અમારી ટીમ તમને ફોન કરશે.', orCall: 'અથવા હમણાં જ ફોન કરો',
    eName: 'કૃપા કરીને તમારું નામ લખો.', eMobile: 'કૃપા કરીને તમારો 10 આંકડાનો મોબાઇલ નંબર લખો.', eConsent: 'Health1 તમારો સંપર્ક કરી શકે તે માટે બોક્સમાં ટિક કરો.', eCentre: 'કૃપા કરીને હોસ્પિટલ પસંદ કરો.', eLink: 'આ લિંક પૂરી નથી. ફરીથી કોડ સ્કેન કરો અથવા Health1 ને ફોન કરો.', eBusy: 'અત્યારે ઘણી વિનંતીઓ આવી રહી છે. કૃપા કરીને અમને ફોન કરો, અથવા થોડી મિનિટ પછી ફરી પ્રયત્ન કરો.', eOther: 'કંઈક ખોટું થયું. ફરી પ્રયત્ન કરો અથવા Health1 ને ફોન કરો.',
  },
  hi: {
    name: 'आपका नाम', mobile: 'मोबाइल नंबर', help: 'हम कैसे मदद कर सकते हैं? (वैकल्पिक)', consent: 'Health1 मुझे इस नंबर पर फ़ोन या मैसेज कर सकता है।',
    send: 'Health1 मुझे फ़ोन करे', sending: 'भेज रहे हैं…', thanks: 'धन्यवाद। Health1 आपको जल्द फ़ोन करेगा।', call: 'Health1 को फ़ोन करें', whatsapp: 'WhatsApp पर मैसेज करें', directions: 'नक्शे में खोलें',
    register: 'पंजीकरण करें', org: 'अस्पताल या संस्था (वैकल्पिक)', city: 'शहर (वैकल्पिक)', kind: 'पंजीकरण का प्रकार', free: 'निःशुल्क',
    regThanks: 'धन्यवाद। आपका पंजीकरण मिल गया है। Health1 इस नंबर पर इसकी पुष्टि करेगा।', already: 'आपका पंजीकरण पहले से हो चुका है।',
    closed: 'पंजीकरण बंद है।', full: 'सभी जगहें भर चुकी हैं।', includes: 'क्या शामिल है',
    book: 'मुलाक़ात तय करें', hospital: 'आपके सबसे पास कौन सा अस्पताल है?', choose: 'चुनें', when: 'आप कब आना चाहेंगे?', any: 'किसी भी दिन', today: 'आज', tomorrow: 'कल', other: 'कोई और दिन', part: 'कौन सा समय ठीक रहेगा?',
    morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम', fix: 'समय तय करने के लिए हम आपको फ़ोन करेंगे।', asked: 'आपने बताया', at: 'हमारे अस्पताल', title: 'हम आपको फ़ोन करेंगे', sub: 'अपना नाम और नंबर लिखें। हमारी टीम आपको फ़ोन करेगी।', gone: 'यह पेज बंद हो चुका है, पर हम आपकी मदद के लिए मौजूद हैं। अपना नाम और नंबर लिखें, हमारी टीम आपको फ़ोन करेगी।', orCall: 'या अभी फ़ोन करें',
    eName: 'कृपया अपना नाम लिखें।', eMobile: 'कृपया अपना 10 अंकों का मोबाइल नंबर लिखें।', eConsent: 'कृपया बॉक्स पर टिक करें ताकि Health1 आपसे संपर्क कर सके।', eCentre: 'कृपया अस्पताल चुनें।', eLink: 'यह लिंक पूरा नहीं है। कृपया कोड फिर से स्कैन करें या Health1 को फ़ोन करें।', eBusy: 'अभी बहुत सारे अनुरोध आ रहे हैं। कृपया हमें फ़ोन करें, या कुछ मिनट बाद फिर कोशिश करें।', eOther: 'कुछ गड़बड़ हुई। कृपया फिर कोशिश करें या Health1 को फ़ोन करें।',
  },
};

/** The name of a hospital in the language of the page, as written in Settings. */
export const nameIn = (c: { name: string; gu?: string | null; hi?: string | null } | undefined, lang: Lang): string => (c ? (lang === 'gu' ? c.gu : lang === 'hi' ? c.hi : null) || c.name : '');

export function slugFrom(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}
