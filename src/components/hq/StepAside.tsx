'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import type { Step } from '@/lib/ai';
import type { Reason } from '@/lib/patient-chart';
import { NothingHere, WhyBox, type PartRow } from './Room';
import { Side } from './Side';
import { btn, cx } from './ui';

/** The next step of one thing on its page: the same panel as beside a list. A saved step brings the page up to date. */
export function StepAside({ id }: { id: string }) {
  const router = useRouter(); const [at, setAt] = useState(id); const [rev, setRev] = useState(0); useEffect(() => setAt(id), [id]);
  const again = () => { setRev((n) => n + 1); router.refresh(); window.dispatchEvent(new Event('h1:changed')); };
  return <Side key={at} id={at} rev={rev} row={null} run={false} bare alone onClose={() => setAt(id)} onSaved={again} onSkip={() => setAt(id)} onOpen={setAt} />;
}
/** Nothing for the reader's desk now, and who has the next step. */
export const NothingNow = ({ next }: { next?: { label: string; desk: string; staff: string | null; due: string | null } }) => <NothingHere mine={null} now={Date.now()} next={next ? ({ key: 'next', state: 'open', say: [], also: null, count: null, mine: false, ...next } as PartRow) : undefined} />;
export const StepLink = ({ href, children, quiet }: { href: string; children: React.ReactNode; quiet?: boolean }) => <Link href={href} className={cx(btn(quiet ? 'plain' : 'main', 'md'), 'w-full max-lg:h-11')}><span>{children}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>;
/** What the rules see in this patient, beside the step. */
export function WhyAside({ risk, reasons, steps, person, phone }: { risk: number; reasons: Reason[]; steps: Step[]; person: string; phone: string | null }) {
  const router = useRouter(); return reasons.length === 0 && steps.length === 0 ? null : <WhyBox risk={risk} reasons={reasons} steps={steps} person={person} phone={phone} onDone={() => router.refresh()} />;
}
