import type { Metadata, Viewport } from 'next';
import { Hind, Hind_Vadodara, Inter } from 'next/font/google';
import { Suspense } from 'react';
import { PwaSetup } from '@/components/shared/PwaSetup';
import { NavProgress } from '@/components/shared/NavProgress';
import './globals.css';

export const metadata: Metadata = {
  title: 'Health1 Connect',
  description: 'Health1 Hospitals: patients, beds, rounds and work lists.',
  appleWebApp: { capable: true, title: 'Health1', statusBarStyle: 'default' },
  icons: { icon: '/health1-logo.webp', apple: '/icon-192.png' },
};
// Hind Vadodara carries Latin and Gujarati in one design; Hind carries Devanagari for Hindi. One voice across the three languages.
const latinGujarati = Hind_Vadodara({ subsets: ['latin', 'gujarati'], weight: ['400', '500', '600', '700'], variable: '--font-gu', display: 'swap' });
// Inter for English, as in the Health1 HRMS; Hind Vadodara and Hind pick up Gujarati and Hindi letters.
const latin = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-latin', display: 'swap' });
const devanagari = Hind({ subsets: ['devanagari'], weight: ['400', '500', '600', '700'], variable: '--font-hi', display: 'swap' });

export const viewport: Viewport = { themeColor: '#0f766e' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${latin.variable} ${latinGujarati.variable} ${devanagari.variable}`}>
      <body><Suspense fallback={null}><NavProgress /></Suspense>{children}<PwaSetup /></body>
    </html>
  );
}
