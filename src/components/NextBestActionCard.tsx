'use client';

import { useEffect, useState, useTransition } from 'react';
import clsx from 'clsx';

interface Recommendation {
  id: string;
  action_code: string;
  action_label: string;
  rationale: string;
  confidence: number;
  urgency: 'low' | 'normal' | 'high' | 'now';
  status: 'pending' | 'shown' | 'accepted' | 'rejected' | 'expired';
  expires_at: string;
  generated_at: string;
}

const URGENCY_STYLE: Record<Recommendation['urgency'], string> = {
  now: 'bg-rose-500 text-white',
  high: 'bg-amber-500 text-white',
  normal: 'bg-slate-500 text-white',
  low: 'bg-slate-300 text-slate-700',
};

const URGENCY_LABEL: Record<Recommendation['urgency'], string> = {
  now: 'Now',
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

export function NextBestActionCard({ leadId }: { leadId: string }) {
  const [state, setState] = useState<'loading' | 'empty' | 'ready' | 'generating' | 'error'>('loading');
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function load() {
    setState('loading');
    try {
      const resp = await fetch(`/api/ai/leads/${leadId}/recommendation`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(await resp.text());
      const body = await resp.json();
      if (body.recommendation) {
        setRec(body.recommendation);
        setState('ready');
      } else {
        setState('empty');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'failed');
      setState('error');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId]);

  async function generate() {
    setState('generating');
    setError(null);
    try {
      const resp = await fetch(`/api/ai/leads/${leadId}/recommendation`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ force: true }),
      });
      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        throw new Error(body.reason ?? 'generation_failed');
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'failed');
      setState('error');
    }
  }

  async function act(status: 'accepted' | 'rejected') {
    if (!rec) return;
    startTransition(async () => {
      const resp = await fetch(`/api/ai/leads/${leadId}/recommendation`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ rec_id: rec.id, status }),
      });
      if (resp.ok) {
        setRec({ ...rec, status });
      }
    });
  }

  if (state === 'loading') {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="h-4 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="mt-3 h-6 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="mt-2 h-3 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  }

  if (state === 'empty' || !rec) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs uppercase text-slate-500">Next best action</div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              No active recommendation. The recommender refreshes every 30 min, or generate one now.
            </p>
          </div>
          <button
            onClick={generate}
            disabled={state === 'generating' || !!pending}
            className="shrink-0 rounded bg-brand px-3 py-1.5 text-xs font-medium text-brand-fg disabled:opacity-60"
          >
            {state === 'generating' ? 'Generating…' : 'Generate'}
          </button>
        </div>
        {error && <div className="mt-2 rounded bg-rose-50 px-2 py-1 text-xs text-rose-700 dark:bg-rose-950 dark:text-rose-300">{error}</div>}
      </div>
    );
  }

  const acted = rec.status === 'accepted' || rec.status === 'rejected';

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase text-slate-500">Next best action</div>
        <span className={clsx('rounded px-2 py-0.5 text-xs font-medium', URGENCY_STYLE[rec.urgency])}>
          {URGENCY_LABEL[rec.urgency]}
        </span>
      </div>
      <h3 className="mt-2 text-base font-semibold">{rec.action_label}</h3>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{rec.rationale}</p>
      <div className="mt-3 flex items-center gap-3 text-xs text-slate-500">
        <span>Confidence {Math.round(rec.confidence * 100)}%</span>
        <span>·</span>
        <span>{rec.action_code}</span>
      </div>

      {acted ? (
        <div
          className={clsx(
            'mt-3 rounded px-3 py-1.5 text-xs font-medium',
            rec.status === 'accepted'
              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
          )}
        >
          {rec.status === 'accepted' ? 'Marked as accepted' : 'Dismissed'}
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => act('accepted')}
            disabled={pending}
            className="rounded bg-brand px-3 py-1.5 text-xs font-medium text-brand-fg disabled:opacity-60"
          >
            Mark as done
          </button>
          <button
            onClick={() => act('rejected')}
            disabled={pending}
            className="rounded border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Dismiss
          </button>
          <button
            onClick={generate}
            disabled={pending}
            className="ml-auto text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
          >
            Refresh
          </button>
        </div>
      )}

      {error && (
        <div className="mt-2 rounded bg-rose-50 px-2 py-1 text-xs text-rose-700 dark:bg-rose-950 dark:text-rose-300">
          {error}
        </div>
      )}
    </div>
  );
}
