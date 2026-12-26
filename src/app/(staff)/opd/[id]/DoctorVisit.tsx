'use client';

import { useRouter } from 'next/navigation';
import { Consult } from '@/components/hq/Consult';
import type { VisitPage } from '@/lib/doctor-day';

/** One visit as a page of its own, for the doctor who opens it from a link: the same story and the same advice as on My day. */
export function DoctorVisit({ d }: { d: VisitPage }) {
  const router = useRouter();
  return <div className="rounded-lg border border-line bg-white"><Consult id={`opd:${d.visit.id}`} first={d} wide onCalled={() => router.refresh()} onSaved={(called) => (called ? router.push(`/opd/${called}`) : router.refresh())} /></div>;
}
