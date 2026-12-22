'use client';

import { useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/browser';
import { attachRecording, matchRecordings, recordingSlot } from '../actions';

type Result = { name: string; ok: boolean; why: string; callId?: string };

/** Sends many recording files at once. Each file is matched to its call by the call id in the file name. */
export function BatchUpload() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [results, setResults] = useState<Result[] | null>(null);
  const [problem, setProblem] = useState('');
  async function send() {
    const files = Array.from(input.current?.files ?? []);
    if (files.length === 0) { setProblem('Choose the recording files.'); return; }
    if (files.length > 200) { setProblem('Send at most 200 files at a time.'); return; }
    setBusy(true); setProblem(''); setResults(null);
    const matched = await matchRecordings(files.map((f) => f.name));
    const byName = new Map(matched.map((m) => [m.file_name, m]));
    const used = new Set<string>();
    const out: Result[] = [];
    const storage = createClient().storage.from('call-recordings');
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setProgress(`${i + 1} of ${files.length}`);
      const m = byName.get(file.name);
      if (!m) { out.push({ name: file.name, ok: false, why: 'No call without a recording has its call id in this file name' }); continue; }
      if (used.has(m.call_id)) { out.push({ name: file.name, ok: false, why: 'Another file in this batch is for the same call' }); continue; }
      if (file.size > 50 * 1024 * 1024) { out.push({ name: file.name, ok: false, why: 'Bigger than 50 MB' }); continue; }
      used.add(m.call_id);
      const slot = await recordingSlot(m.call_id, m.centre_id, file.name);
      if (!slot.ok) { out.push({ name: file.name, ok: false, why: slot.error }); continue; }
      const { error } = await storage.uploadToSignedUrl(slot.path, slot.token, file, { contentType: file.type || 'audio/mpeg' });
      if (error) { out.push({ name: file.name, ok: false, why: 'The file could not be sent. Is it an audio file?' }); continue; }
      const done = await attachRecording(m.call_id, slot.path);
      out.push(done.error ? { name: file.name, ok: false, why: done.error } : { name: file.name, ok: true, why: 'Added', callId: m.call_id });
    }
    setResults(out); setBusy(false); setProgress('');
    if (input.current) input.current.value = '';
  }
  const added = results?.filter((r) => r.ok).length ?? 0;
  return (
    <div className="space-y-3">
      <input ref={input} type="file" multiple accept="audio/*,.mp3,.wav,.m4a,.ogg,.gsm" className="block w-full text-sm" />
      <button type="button" onClick={send} disabled={busy} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">
        {busy ? `Sending ${progress}…` : 'Send the recordings'}
      </button>
      {problem ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{problem}</p> : null}
      {results ? (
        <div role="status">
          <p className="text-sm font-semibold">{added} of {results.length} recordings added.</p>
          <ul className="mt-2 space-y-1">
            {results.map((r) => (
              <li key={r.name} className={`rounded-lg px-3 py-2 text-sm ${r.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'}`}>
                <span className="break-all font-medium">{r.name}</span> · {r.ok && r.callId ? <a href={`/calls/${r.callId}`} className="underline">Added. Open the call</a> : r.why}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
