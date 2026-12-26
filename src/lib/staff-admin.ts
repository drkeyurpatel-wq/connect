/** What the staff screens read from crm.staff_choices, crm.staff_card and crm.staff_list. */
export type StaffPlace = { id: string; name: string };
export type StaffRoleChoice = { id: string; code: string; name: string; group: boolean };
export type FreeDoctor = { id: string; name: string; speciality: string; centre: string };
export type StaffChoices = { all: boolean; roles: StaffRoleChoice[]; places: StaffPlace[]; doctors: FreeDoctor[] };
export type StaffCard = {
  id: string; name: string; active: boolean; home: string; may_change: boolean; me: boolean; pin_since: string | null; locked_until: string | null; link_until: string | null; last_in: string | null;
  roles: { id: string; code: string; name: string; centre: string | null; mine: boolean }[]; doctor: { id: string; name: string; speciality: string; centre: string } | null;
};
export type StaffRow = { id: string; name: string; centre: string; last4: string; roles: string | null; on: boolean; no_role: boolean; no_pin: boolean; no_doctor: boolean; last_in: string | null };
export type StaffPage = { total: number; size: number; counts: { all: number; role: number; pin: number; doctor: number; off: number }; rows: StaffRow[] };

const plainName = (n: string) => n.toLowerCase().replace(/^dr\.?\s+/, '').replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim();
/** The doctor of the list that has the same name as the person, when there is exactly one. */
export function sameDoctor(name: string, doctors: FreeDoctor[]): FreeDoctor | null {
  const me = plainName(name); if (!me) return null; const hit = doctors.filter((d) => plainName(d.name) === me); return hit.length === 1 ? hit[0] : null;
}

/** The message that goes with a PIN link, in the language of the person's screens. */
export function pinMessage(language: string, name: string, url: string): string {
  if (language === 'gu') return `નમસ્તે ${name}. Health1 Connect માટે તમારો PIN પસંદ કરવા આ લિંક ખોલો: ${url}\nલિંક એક જ વાર ચાલે છે, 48 કલાક સુધી. પછી તમારા મોબાઇલ નંબર અને PIN થી સાઇન ઇન કરો. આ લિંક બીજા કોઈને મોકલશો નહીં.`;
  if (language === 'hi') return `नमस्ते ${name}. Health1 Connect के लिए अपना PIN चुनने के लिए यह लिंक खोलें: ${url}\nलिंक एक ही बार चलता है, 48 घंटे तक। फिर अपने मोबाइल नंबर और PIN से साइन इन करें। यह लिंक किसी और को न भेजें।`;
  return `Hello ${name}. Open this link to choose your PIN for Health1 Connect: ${url}\nIt works once, for 48 hours. Then sign in with your mobile number and the PIN. Do not pass this link on.`;
}
