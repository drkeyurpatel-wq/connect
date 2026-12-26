'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import jsQR from 'jsqr';
import { Field } from '@/components/hq/step-parts';
import { btn, cx, field } from '@/components/hq/ui';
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
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Going in or out">{(['in', 'out'] as const).map((d) => <button key={d} type="button" aria-pressed={dir === d} onClick={() => setDir(d)} className={cx('h-12 rounded-md border text-head font-semibold lg:!h-10', dir === d ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white hover:border-teal-700')}>{d === 'in' ? 'Coming in' : 'Going out'}</button>)}</div>
      <div aria-live="assertive" className="min-h-[4.5rem]">
        {shown && word ? (
          <div key={shown.at} className={cx('rounded-md border-2 px-3 py-2.5', TONE[word.tone])}>
            <p className="text-name font-bold">{word.title}</p>
            {shown.name ? <p className="text-name font-semibold"><span data-keep-words>{shown.name}</span>, <span>{shown.kind === 'attendant' ? 'attendant' : 'visitor'}</span></p> : null}
            {shown.patient ? <p className="text-grid"><span>For</span> <span data-keep-words>{[shown.patient, shown.ward, shown.bed].filter(Boolean).join(', ')}</span></p> : null}
            {shown.result === 'outside_hours' && shown.slots ? <p className="text-grid"><span>Visiting hours</span>: <span data-keep-words>{slotsText(shown.slots)}</span></p> : null}
          </div>
        ) : <p className="flex min-h-[4.5rem] items-center justify-center rounded-md border border-dashed border-slate-300 px-3 text-center text-grid text-slate-600">Hold the visitor’s code in front of the camera.</p>}
      </div>
      <div className={cx('overflow-hidden rounded-md border border-slate-300 bg-slate-900', camera !== 'on' && 'flex min-h-24 items-center justify-center')}>
        <video ref={video} playsInline muted className={cx('aspect-[4/3] max-h-[46vh] w-full object-cover', camera !== 'on' && 'hidden')} />
        {camera !== 'on' ? <p className="px-6 py-4 text-center text-grid text-white">{camera === 'starting' ? 'Starting the camera' : 'The camera is not available. Allow it for this site, or type the pass code.'}</p> : null}
        <canvas ref={canvas} className="hidden" />
      </div>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { void submit(typed.trim(), true); setTyped(''); } }}>
        <div className="min-w-0 flex-1"><Field label="Or type the 8 letters of the pass"><input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={12} autoCapitalize="characters" autoComplete="off" className={cx(field, 'uppercase tracking-widest')} /></Field></div>
        <button type="submit" className={cx(btn('plain', 'md'), 'max-lg:h-11')}>Check</button>
      </form>
    </div>
  );
}
