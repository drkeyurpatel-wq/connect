/**
 * Simple mode: the call centre and the front desk see a short flat menu and a home screen with only their work list and a
 * few numbers. Everything else still works through links from those screens, but stays out of their way.
 */
export type SimpleKind = 'callcentre' | 'frontdesk';

export function simpleKind(roleCode: string | null | undefined): SimpleKind | null {
  if (roleCode === 'call_centre_agent' || roleCode === 'call_centre_head') return 'callcentre';
  if (roleCode === 'front_desk') return 'frontdesk';
  return null;
}

export type SimpleItem = { key: string; href: string; label: string };

/** The whole menu for a simple role: four or five screens, no areas and no tab strips. */
export function simpleMenu(kind: SimpleKind): SimpleItem[] {
  if (kind === 'callcentre') return [
    { key: 'work', href: '/', label: 'Calls to make' },
    { key: 'leads', href: '/leads', label: 'Enquiries' },
    { key: 'appointments', href: '/appointments', label: 'Appointments' },
    { key: 'patients', href: '/people', label: 'Find a patient' },
    { key: 'scripts', href: '/knowledge', label: 'Call scripts' },
  ];
  return [
    { key: 'work', href: '/', label: 'My work' },
    { key: 'opd', href: '/opd', label: 'OPD queue' },
    { key: 'appointments', href: '/appointments', label: 'Appointments' },
    { key: 'patients', href: '/people', label: 'Find or add a patient' },
  ];
}
