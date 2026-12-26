// Display helpers. Amounts are stored as integer paise and times in UTC;
// screens show Indian rupee format and India time.

const rupeeFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** 34500000 paise -> "₹3,45,000". Paise are shown only when they are not zero. */
export function formatRupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '—';
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const rest = abs % 100;
  const tail = rest === 0 ? '' : `.${String(rest).padStart(2, '0')}`;
  return `${sign}₹${rupeeFormat.format(rupees)}${tail}`;
}

/** Short form for cards and dashboards: "₹3.9 L", "₹1.2 Cr", "₹45,000". */
export function formatRupeesShort(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '—';
  const sign = paise < 0 ? '-' : '';
  const rupees = Math.abs(paise) / 100;
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (rupees >= 1_00_00_000) return `${sign}₹${trim(rupees / 1_00_00_000)} Cr`;
  if (rupees >= 1_00_000) return `${sign}₹${trim(rupees / 1_00_000)} L`;
  return `${sign}₹${rupeeFormat.format(Math.round(rupees))}`;
}

const istDate = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric',
});
const istTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true,
});

function toDate(value: string | Date): Date | null {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "17 Dec 2026" in India time. */
export function formatDateIST(value: string | Date | null | undefined): string {
  const d = value ? toDate(value) : null;
  return d ? istDate.format(d) : '—';
}

/** "7:05 pm" in India time. */
export function formatTimeIST(value: string | Date | null | undefined): string {
  const d = value ? toDate(value) : null;
  return d ? istTime.format(d).toLowerCase() : '—';
}

/** "17 Dec 2026, 7:05 pm" in India time. */
export function formatDateTimeIST(value: string | Date | null | undefined): string {
  const d = value ? toDate(value) : null;
  return d ? `${istDate.format(d)}, ${istTime.format(d).toLowerCase()}` : '—';
}

/**
 * Mobile number in one stored form, with country code. Same rules as
 * crm_private.normalise_mobile in the database. Returns null when the number cannot be used.
 */
export function normaliseMobile(input: string | null | undefined): string | null {
  // Digits typed on a Gujarati or Hindi keyboard are digits too.
  const raw = (input ?? '').replace(/[\u0966-\u096F\u0AE6-\u0AEF]/g, (d) => String((d.charCodeAt(0) & 0x7f) - 0x66));
  const digits = raw.replace(/[^0-9]/g, '');
  if (/^[6-9][0-9]{9}$/.test(digits)) return `+91${digits}`;
  if (/^0[6-9][0-9]{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^91[6-9][0-9]{9}$/.test(digits)) return `+${digits}`;
  if (/^\s*\+/.test(raw) && /^[1-9][0-9]{7,14}$/.test(digits)) return `+${digits}`;
  return null;
}

/** "XXXXXX2345", for roles that may not see the full number. */
export function maskMobile(mobile: string | null | undefined): string {
  const digits = (mobile ?? '').replace(/[^0-9]/g, '');
  return digits.length >= 4 ? `XXXXXX${digits.slice(-4)}` : '—';
}

/** "2 h 05 min", "45 min", "3 d 4 h" for clocks on tasks and boards. */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(Math.abs(seconds)));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m} min`;
}

/** "R. P." for wall screens and shared views, where full names must not show. */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length === 0 ? '—' : parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
}

/** Rupees typed by a person ("3,45,000" or "1250.50") as paise. Returns null when it is not an amount. */
export function parseRupees(input: string | null | undefined): number | null {
  const v = (input ?? '').replace(/[₹,\s]/g, '');
  if (!/^[0-9]{1,10}(\.[0-9]{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}
