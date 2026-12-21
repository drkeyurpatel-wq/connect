/** Kinds of patient document, in the order staff pick them. */
export const DOCUMENT_KINDS: [string, string][] = [
  ['report', 'Test report'],
  ['discharge_summary', 'Discharge summary'],
  ['prescription', 'Prescription'],
  ['bill', 'Bill or receipt'],
  ['letter', 'Letter or certificate'],
  ['other', 'Other'],
];
export const documentKind = (k: string) => DOCUMENT_KINDS.find(([v]) => v === k)?.[1] ?? 'Document';
export const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const DOCUMENT_MAX_BYTES = 20 * 1024 * 1024;

/** A file name safe for the store: letters, digits, dot, dash and underscore only. */
export function safeFileName(name: string): string {
  const clean = name.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[._]+/, '').slice(-100);
  return clean || 'document';
}
