'use client';

import { useCallback } from 'react';
import { poll } from '@/lib/presence';
import type { WallAnswer, WallData, WallKind } from '@/lib/wall';
import { IdleLock } from '@/components/hq/IdleLock';
import { Wall, type Ask } from './Wall';

/** The same picture for a colleague who is signed in. It closes with the sign-in, so a TV gets its own connection instead. */
export function WallStaff({ first, kind, centre, event, idle, setUp }: { first: WallData; kind: WallKind; centre: string | null; event: string | null; /** Minutes until a screen that nobody uses locks. */ idle: number; /** May connect a TV. */ setUp: boolean }) {
  const ask = useCallback<Ask>(async () => { const r = await poll(`/api/board?${new URLSearchParams({ what: 'wall', kind, ...(centre ? { centre } : {}), ...(event ? { event } : {}) })}`); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as WallAnswer; }, [kind, centre, event]);
  return <><Wall first={first} ask={ask} hint={<span>This view locks with your sign-in. For a TV, open <b>/w</b> on the TV and connect it {setUp ? <a href="/settings/screens" className="font-semibold text-brand underline">in Settings</a> : 'in Settings (unit head)'}: then nobody has to sign in there.</span>} /><IdleLock minutes={idle} /></>;
}
