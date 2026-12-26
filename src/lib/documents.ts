/** Kinds of patient document, in the order staff pick them. */
export const DOCUMENT_KINDS: [string, string][] = [
  ['report', 'Test report'],
  ['discharge_summary', 'Discharge summary'],
  ['prescription', 'Prescription'],
  ['bill', 'Bill or receipt'],
  ['letter', 'Letter or certificate'],
  ['other', 'Other'],
];
const KIND_IN: Record<'gu' | 'hi', Record<string, string>> = {
  gu: { report: 'ટેસ્ટ રિપોર્ટ', discharge_summary: 'ડિસ્ચાર્જ સારાંશ', prescription: 'પ્રિસ્ક્રિપ્શન', bill: 'બિલ અથવા રસીદ', letter: 'પત્ર અથવા પ્રમાણપત્ર', other: 'અન્ય' },
  hi: { report: 'टेस्ट रिपोर्ट', discharge_summary: 'डिस्चार्ज सारांश', prescription: 'पर्चा', bill: 'बिल या रसीद', letter: 'पत्र या प्रमाणपत्र', other: 'अन्य' },
};
/** The kind of a document in the language of the patient. */
export const documentKindIn = (k: string, lang: string | null | undefined): string => (lang === 'gu' || lang === 'hi' ? KIND_IN[lang][k] : null) ?? documentKind(k);
export const documentKind = (k: string) => DOCUMENT_KINDS.find(([v]) => v === k)?.[1] ?? 'Document';
export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;

/** A file name safe for the store: letters, digits, dot, dash and underscore only. */
export function safeFileName(name: string): string {
  const clean = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-100);
  return clean || 'document';
}
