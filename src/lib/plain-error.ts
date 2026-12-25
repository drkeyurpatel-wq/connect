/** Words the database engine uses about itself. Our own rules never do: they speak in plain sentences. */
const ENGINE = /violates|duplicate key|constraint|permission denied for|relation "|column "|operator does not exist|function .* (?:does not exist|is not unique)|syntax|null value in|out of range|deadlock|timeout|canceling statement|could not serialize|schema cache|JSON object|fetch failed|ECONN|socket hang/i;

/**
 * What a person reads when something could not be saved. A sentence written for staff passes through as it is;
 * anything technical becomes one sentence that says what to do next.
 */
export function clean(code: string | undefined, message: string | undefined): string {
  const m = (message ?? '').trim();
  if (m && !ENGINE.test(m)) return m;
  if (/fetch failed|ECONN|socket hang/i.test(m)) return 'No connection to the server. Check the internet and try again.';
  if (code === '57014' || /timeout/i.test(m)) return 'This took too long. Try again in a moment.';
  if (code === '23505') return 'This is already saved. Look for it in the list.';
  if (code === '42501') return 'Your role is not allowed to do this.';
  if (code === '23503') return 'One of the choices is no longer there. Open the screen again and pick again.';
  if (code === '23514' || code === '23502' || code?.startsWith('22')) return 'Something here is missing or not right. Check each box and try again.';
  return 'This could not be saved. Try again. If it happens again, tell the app admin.';
}
