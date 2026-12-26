import { redirect } from 'next/navigation';

/** The journey has become the road on top of the patient's chart: every landmark opens there. Old links still lead to it. */
export default function JourneyPage({ params }: { params: { id: string } }) {
  redirect(`/people/${params.id}`);
}
