'use client';

import { useState } from 'react';
import { DropBox } from '@/components/hq/SheetBox';
import { btn, Chip, cx, Panel, PanelHead, TWO } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/browser';
import { attachRecording, matchRecordings, recordingSlot } from '../actions';

type Result = { name: string; ok: boolean; why: string; callId?: string };

/** Sends many recording files at once. Each file is matched to its call by the call id in the file name. */
export function BatchUpload() {
  const [files, setFiles] = useState<File[]>([]); const [busy, setBusy] = useState(false); const [at, setAt] = useState(0); const [results, setResults] = useState<Result[]>([]); const [problem, setProblem] = useState(''); const [round, setRound] = useState(0);
  async function send() {
    if (files.length === 0) { setProblem('Choose the recordings first.'); return; }
    if (files.length > 200) { setProblem('Send at most 200 files at a time.'); return; }
    setBusy(true); setProblem(''); setResults([]);
    const matched = await matchRecordings(files.map((f) => f.name)); const byName = new Map(matched.map((m) => [m.file_name, m])); const used = new Set<string>();
    const out: Result[] = []; const note = (r: Result) => { out.push(r); setResults([...out]); }; const storage = createClient().storage.from('call-recordings');
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i]; setAt(i + 1); const m = byName.get(file.name);
      if (!m) { note({ name: file.name, ok: false, why: 'No call without a recording has its call id in this name' }); continue; }
      if (used.has(m.call_id)) { note({ name: file.name, ok: false, why: 'Another file here is for the same call' }); continue; }
      if (file.size > 50 * 1024 * 1024) { note({ name: file.name, ok: false, why: 'Bigger than 50 MB' }); continue; }
      used.add(m.call_id);
      const slot = await recordingSlot(m.call_id, m.centre_id, file.name);
      if (!slot.ok) { note({ name: file.name, ok: false, why: slot.error }); continue; }
      const { error } = await storage.uploadToSignedUrl(slot.path, slot.token, file, { contentType: file.type || 'audio/mpeg' });
      if (error) { note({ name: file.name, ok: false, why: 'The file could not be sent. Is it an audio file?' }); continue; }
      const done = await attachRecording(m.call_id, slot.path);
      note(done.error ? { name: file.name, ok: false, why: done.error } : { name: file.name, ok: true, why: 'Added', callId: m.call_id });
    }
    setBusy(false); setFiles([]); setRound((n) => n + 1);
  }
  const added = results.filter((r) => r.ok).length; const some = (n: number) => <b className="font-semibold tabular-nums text-slate-900" data-keep-words>{n.toLocaleString('en-IN')}</b>;
  return (
    <div className={TWO}>
      <div className="min-w-0 space-y-3">
        <Panel><PanelHead title="The recordings" />
          <div className="space-y-3 p-3">
            <DropBox key={round} many accept="audio/*,.mp3,.wav,.m4a,.ogg,.gsm" note="Up to 200 audio files, each up to 50 MB." onFiles={(f) => { setFiles(f); setProblem(''); }} chosen={files.length > 0 ? <>{some(files.length)} <span>{files.length === 1 ? 'file' : 'files'}</span></> : undefined} />
            {problem ? <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-grid font-medium text-red-800">{problem}</p> : null}
            <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 text-grid text-slate-600" aria-live="polite">{busy ? <><span>Sending</span> {some(at)} <span>of</span> {some(files.length)}</> : results.length > 0 ? <>{some(added)} <span>of</span> {some(results.length)} <span>added.</span></> : null}</p><button type="button" onClick={() => void send()} disabled={busy || files.length === 0} className={cx(btn('main', 'md'), 'max-sm:w-full max-lg:h-12')}>{busy ? 'Sending' : 'Send the recordings'}</button></div>
          </div>
          {results.length > 0 ? <ul className="divide-y divide-line border-t border-line text-grid">{results.map((r) => <li key={r.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5"><span className="min-w-0 flex-1 basis-48 break-all font-medium" data-keep-words>{r.name}</span>{r.ok && r.callId ? <><Chip tone="good">Added</Chip><Link href={`/calls/${r.callId}`} className="font-medium text-teal-800 underline-offset-4 hover:underline">Open the call</Link></> : <span className="text-amber-900">{r.why}</span>}</li>)}</ul> : null}
        </Panel>
      </div>
      <aside className="space-y-3">
        <Panel><PanelHead title="How it works" /><ol className="list-inside list-decimal space-y-1.5 p-3 text-grid text-slate-700"><li>Upload the call log first, so the calls are in the list.</li><li>Choose the recordings. Each name holds the call id of the phone system, as in the call log.</li><li>A file that fits no call is listed and left out. A call takes one recording.</li></ol></Panel>
        <Panel><PanelHead title="Who can listen" /><p className="p-3 text-grid text-slate-700">Recordings stay in a private store. Only people who may see a call can play it, and every play is written to the log.</p></Panel>
      </aside>
    </div>
  );
}
