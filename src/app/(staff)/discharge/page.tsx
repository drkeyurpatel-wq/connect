import { QueuePage, type SearchParams } from '@/components/hq/QueuePage';

/** Who goes home: the steps still open, which desk has them, and how long the patient has waited since the doctor said yes. */
export default function DischargePage({ searchParams }: { searchParams: SearchParams }) {
  return <QueuePage list="home" params={searchParams} />;
}
