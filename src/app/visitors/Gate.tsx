'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import jsQR from 'jsqr';
import { GATE_WORDS, slotsText } from '@/lib/visitor';
import { scanPass, type GateResult } from './actions';

const TONE = { good: 'border-emerald-300 bg-emerald-50 text-emerald-900', warn: 'border-amber-300 bg-amber-50 text-amber-900', bad: 'border-red-300 bg-red-50 text-red-900' };

/** The gate screen: point the camera at a visitor's pass, or type the pass code. In or out. */
export function Gate() {
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const busy = useRef(false);
  const dirRef = useRef<'in' | 'out'>('in');
  const [dir, setDir] = useState<'in' | 'out'>('in');
  const [camera, setCamera] = useState<'starting' | 'on' | 'off'>('starting');
  const [shown, setShown] = useState<(GateResult & { at: number }) | null>(null);
  const [typed, setTyped] = useState('');

  const submit = useCallback(async (code: string, isTyped: boolean) => {
    if (busy.current && !isTyped) return;
    busy.current = true;
    const out = await scanPass(code, dirRef.current);
    busy.current = false;
    setShown({ ...out, at: Date.now() });
    router.refresh();
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(out.result === 'ok' || out.result === 'out' ? 80 : [80, 60, 80]);
  }, [router]);

  useEffect(() => { dirRef.current = dir; last.current = { code: '', at: 0 }; }, [dir]);

  useEffect(() => {
    let stream: MediaStream | null = null; let timer: ReturnType<typeof setInterval> | null = null; let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream; await video.current.play(); setCamera('on');
        timer = setInterval(() => {
          const v = video.current; const c = canvas.current;
          if (!v || !c || v.videoWidth === 0) return;
          const w = Math.min(640, v.videoWidth); const h = Math.round((v.videoHeight * w) / v.videoWidth);
          c.width = w; c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true }); if (!ctx) return;
          ctx.drawImage(v, 0, 0, w, h);
          const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (!found?.data) return;
          const now = Date.now(); const same = found.data === last.current.code;
          if (same && (busy.current || now - last.current.at < 3000)) { last.current.at = now; return; }
          if (busy.current) return;
          last.current = { code: found.data, at: now };
          void submit(found.data, false);
        }, 250);
      } catch { setCamera('off'); }
    })();
    return () => { stopped = true; if (timer) clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [submit]);

  const word = shown ? GATE_WORDS[shown.result] ?? GATE_WORDS.refused : null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Going in or out">
        {(['in', 'out'] as const).map((d) => (
          <button key={d} type="button" role="radio" aria-checked={dir === d} onClick={() => setDir(d)}
            className={`h-12 rounded-lg border text-base font-semibold ${dir === d ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{d === 'in' ? 'Coming in' : 'Going out'}</button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-300 bg-black">
        <video ref={video} playsInline muted className={`aspect-[4/3] w-full object-cover ${camera === 'on' ? '' : 'hidden'}`} />
        {camera !== 'on' ? <p className="p-6 text-center text-sm text-white">{camera === 'starting' ? 'Starting the camera…' : 'The camera is not available. Allow the camera for this site, or type the pass code below.'}</p> : null}
        <canvas ref={canvas} className="hidden" />
      </div>
      <div aria-live="assertive" className="min-h-24">
        {shown && word ? (
          <div key={shown.at} className={`rounded-xl border-2 p-4 ${TONE[word.tone]}`}>
            <p className="text-lg font-bold">{word.title}</p>
            {shown.name ? <p className="text-xl font-semibold">{shown.name}{shown.kind === 'attendant' ? ' · attendant' : ' · visitor'}</p> : null}
            {shown.patient ? <p className="text-sm">For {shown.patient}{shown.ward ? ` · ${shown.ward}` : ''}{shown.bed ? ` · bed ${shown.bed}` : ''}</p> : null}
            {shown.result === 'outside_hours' && shown.slots ? <p className="text-sm">Visiting hours: {slotsText(shown.slots)}</p> : null}
          </div>
        ) : <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">Hold the visitor&apos;s QR code in front of the camera.</p>}
      </div>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { void submit(typed.trim(), true); setTyped(''); } }}>
        <label className="block min-w-0 flex-1"><span className="mb-1 block text-sm font-medium">Or type the 8-letter pass code</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={12} autoCapitalize="characters" className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-base uppercase" /></label>
        <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold">Check</button>
      </form>
    </div>
  );
}
