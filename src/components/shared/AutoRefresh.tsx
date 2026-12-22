'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Reloads the screen's data every few seconds, so boards stay current without anyone touching them. */
export function AutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}
