import { Knowledge } from '@/components/hq/Knowledge';

/** Call scripts, answers for patients, hospital rules and how-tos. */
export default function KnowledgePage({ searchParams }: { searchParams: { q?: string; kind?: string } }) {
  return <Knowledge q={searchParams.q} kind={searchParams.kind} />;
}
