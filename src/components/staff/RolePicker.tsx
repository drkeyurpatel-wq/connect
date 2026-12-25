'use client';

import { useRef } from 'react';

/** For people with more than one role: pick the one to work as now. The menu and the lists follow it. */
export function RolePicker({ roles, current, label, action }: { roles: { id: string; name: string }[]; current: string; label: string; action: (data: FormData) => Promise<void> }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={action}>
      <label className="block">
        <span className="mb-1 block text-sm text-slate-600">{label}</span>
        <select key={current} name="staff_role_id" defaultValue={current} onChange={() => form.current?.requestSubmit()} className="h-12 w-full rounded-lg border border-slate-300 bg-white px-2 text-base">
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
    </form>
  );
}
