'use client';

import { Printer } from 'lucide-react';
import { btn } from '@/components/hq/ui';

/** Opens the browser's print box. Hidden on the printed page itself. */
export function PrintButton({ label = 'Print', kind = 'main' }: { label?: string; kind?: 'main' | 'plain' }) {
  return <button type="button" onClick={() => window.print()} className={`${btn(kind)} print:hidden`}><Printer className="h-4 w-4" aria-hidden /><span>{label}</span></button>;
}
