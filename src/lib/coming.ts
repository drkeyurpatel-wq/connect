/** A patient who was told on the phone to come to the emergency, as crm.bed_board and crm.direct_desk give it. */
export type OnTheWay = { id: string; pid: string; name: string; h1: string | null; age: number | null; sex: string | null; what: string; came_by: string | null; /** When the patient is expected. */ at: string; late: boolean; centre_id: string; centre: string };
/** What stands as a red line on every screen of a desk, from crm.pulse. */
export type Alert = { id: string; code: string; title: string; name: string; ticket: string | null; at: string; late: boolean; /** The announcement, for an emergency on its way. */ sid: string | null; practice: boolean };

/** How a patient comes to the emergency. The keys are what the database keeps. */
export const CAME_BY: [key: string, label: string][] = [['own', 'Own vehicle'], ['ambulance', 'Ambulance'], ['108', '108'], ['sent', 'Sent by a doctor or hospital']];
export const cameBy = (key: string | null | undefined): string | null => CAME_BY.find(([k]) => k === key)?.[1] ?? null;
/** The minutes that can be picked with one tap. */
export const MINUTES = [10, 20, 30, 45, 60, 90, 120];

/** Minutes until the patient should be here, rounded; below zero when the time is over. */
export const minutesTo = (at: string, now: number) => Math.round((Date.parse(at) - now) / 60_000);
/** Where the red line leads: an emergency to the page where a doctor and a bed are picked, everything else to the step in the list of the desk. */
export const alertHref = (a: Pick<Alert, 'id' | 'code' | 'sid'>) => (a.code === 'EMERGENCY_COMING' && a.sid ? `/admissions/direct?coming=${a.sid}` : `/work?open=task:${a.id}`);
/** "Emergency on the way: chest pain" is one line in the list; in the red line the words and the patient's words stand apart, so that the words can be translated. */
export function alertWords(title: string): { head: string; rest: string | null } { const i = title.indexOf(': '); return i < 0 || title.startsWith('Critical result') ? { head: title, rest: null } : { head: title.slice(0, i), rest: title.slice(i + 2) }; }
