import type { StaffProfile, StaffRole } from '@/lib/staff';

/** The content of a staff screen. The frame around it (menu, search, account) is drawn once by src/app/(staff)/layout.tsx. */
export function StaffShell({ children }: { profile?: StaffProfile; activeRole?: StaffRole | null; children: React.ReactNode }) {
  return <>{children}</>;
}
