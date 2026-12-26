import type { Metadata, Viewport } from 'next';
import { WallTv } from '@/components/wall/WallTv';
import { BUILD } from '@/lib/build';

export const metadata: Metadata = { title: 'Health1 screen', robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: '#072b2a' };

/** For a TV: no sign-in, no patient data in the page itself. */
export default function ScreenPage() { return <WallTv build={BUILD} />; }
