import type { Metadata, Viewport } from 'next';
import { PwaSetup } from '@/components/shared/PwaSetup';
import './globals.css';

export const metadata: Metadata = {
  title: 'Health1 Connect',
  description: 'Health1 Hospitals: patients, beds, rounds and work lists.',
  appleWebApp: { capable: true, title: 'Health1', statusBarStyle: 'default' },
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
};
export const viewport: Viewport = { themeColor: '#0f766e' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}<PwaSetup /></body>
    </html>
  );
}
