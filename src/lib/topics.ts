import { G_CATEGORY } from './grievance';

/** What a complaint can be about: the kinds of the grievance register, and going home, which patients name in feedback and reviews. */
export const TOPIC: Record<string, string> = { ...Object.fromEntries(Object.entries(G_CATEGORY).filter(([k]) => k !== 'other')), discharge: 'Going home', other: G_CATEGORY.other };
/** The names the warnings use (crm_private.watch_topics), and what they are about. */
const SAID: Record<string, string> = { Doctors: 'doctor', Nursing: 'nursing', Rooms: 'room', Food: 'food', Billing: 'billing', 'Waiting time': 'waiting', 'Going home': 'discharge', 'Staff behaviour': 'behaviour', Cleanliness: 'cleanliness', 'Building and equipment': 'facility', 'Patient safety': 'safety' };
export const topicOf = (name: string | undefined): string | null => SAID[name ?? ''] ?? null;
export const topicNames = (topics: string[] | null | undefined): string[] => (topics ?? []).map((t) => TOPIC[t]).filter(Boolean);
