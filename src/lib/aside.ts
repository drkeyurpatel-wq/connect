import type { OpenThing } from '@/components/hq/AlsoOpen';
import type { Here } from './line';
import { createClient } from './supabase/server';

/** What stands beside a chat or a loyalty card: how to reach the patient, whether the patient is in the house, the next step of the reader's own desk, and what else is open. */
export type Aside = { /** The doctor who saw the patient last. */ seen?: string | null; person: { id: string; name: string; h1: string; age: number | null; sex: string | null; lang: string | null; city: string | null; phones: string[]; here: Here | null; card: string | null; died_on: string | null }; step: string | null; open: OpenThing[] };
export async function patientAside(person: string, centre: string): Promise<Aside | null> {
  const { data } = await createClient().schema('crm').rpc('patient_aside', { p_person: person, p_centre: centre });
  return (data as Aside | null) ?? null;
}
