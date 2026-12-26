import { notFound } from 'next/navigation';
import { Knowledge } from '@/components/hq/Knowledge';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One article, with the list beside it on a computer. */
export default function KnowledgeArticlePage({ params, searchParams }: { params: { id: string }; searchParams: { q?: string; kind?: string } }) {
  if (!ID.test(params.id)) notFound();
  return <Knowledge q={searchParams.q} kind={searchParams.kind} open={params.id} />;
}
