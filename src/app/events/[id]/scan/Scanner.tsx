'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { scanCode, type ScanResult } from '../../actions';

type Kind = 'checkin' | 'food' | 'gift';
const KINDS: { value: Kind; label: string }[] = [{ value: 'checkin', label: 'Entry' }, { value: 'food', label: 'Food' }, { value: 'gift', label: 'Kit' }];
const WORDS: Record<ScanResult['result'], { title: string; tone: 'good' | 'warn' | 'bad' }> = {
  ok: { title: 'Recorded', tone: 'good' },
  already: { title: 'Already recorded today', tone: 'warn' },
  not_registered: { title: 'Not a registered delegate. Send to the help desk.', tone: 'bad' },
  other_event: { title: 'This badge is for another event', tone: 'bad' },
  not_found: { title: 'Code not known', tone: 'bad' },
  refused: { title: 'Could not be recorded. Check the signal and try again.', tone: 'bad' },
};
const TONE = { good: 'border-emerald-300 bg-emerald-50 text-emerald-900', warn: 'border-amber-300 bg-amber-50 text-amber-900', bad: 'border-red-300 bg-red-50 text-red-900' };

/** The gate screen: point the phone's camera at a badge, or type the number printed on it. */
export function Scanner({ eventId }: { eventId: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const busy = useRef(false);
  const kindRef = useRef<Kind>('checkin');
  const [kind, setKind] = useState<Kind>('checkin');
  const [camera, setCamera] = useState<'starting' | 'on' | 'off'>('starting');
  const [shown, setShown] = useState<(ScanResult & { at: number }) | null>(null);
  const [count, setCount] = useState(0);
  const [typed, setTyped] = useState('');

  // A typed number is always sent. A camera reading is skipped while another one is still being sent.
  const submit = useCallback(async (code: string, typed: boolean) => {
    if (busy.current && !typed) return;
    busy.current = true;
    const out = await scanCode(eventId, code, kindRef.current);
    busy.current = false;
    setShown({ ...out, at: Date.now() });
    if (out.result === 'ok') setCount((n) => n + 1);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(out.result === 'ok' ? 80 : [80, 60, 80]);
  }, [eventId]);

  useEffect(() => { kindRef.current = kind; last.current = { code: '', at: 0 }; }, [kind]);

  useEffect(() => {
    let stream: MediaStream | null = null; let timer: ReturnType<typeof setInterval> | null = null; let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        setCamera('on');
        timer = setInterval(() => {
          const v = video.current; const c = canvas.current;
          if (!v || !c || v.videoWidth === 0) return;
          const w = Math.min(640, v.videoWidth); const h = Math.round((v.videoHeight * w) / v.videoWidth);
          c.width = w; c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, w, h);
          const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (!found?.data) return;
          // A badge held in front of the camera is sent once. It is sent again only after it has been out of view for two seconds.
          // The camera keeps watching while something is being sent, so a badge that stays in view is never taken for a new one.
          const now = Date.now();
          const same = found.data === last.current.code;
          if (same && (busy.current || now - last.current.at < 2000)) { last.current.at = now; return; }
          if (busy.current) return;
          last.current = { code: found.data, at: now };
          void submit(found.data, false);
        }, 250);
      } catch { setCamera('off'); }
    })();
    return () => { stopped = true; if (timer) clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [submit]);

  const word = shown ? WORDS[shown.result] : null;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="What is being recorded">
        {KINDS.map((k) => (
          <button key={k.value} type="button" role="radio" aria-checked={kind === k.value} onClick={() => setKind(k.value)}
            className={`h-12 rounded-lg border text-base font-semibold ${kind === k.value ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{k.label}</button>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-300 bg-black">
        <video ref={video} playsInline muted className={`aspect-[4/3] w-full object-cover ${camera === 'on' ? '' : 'hidden'}`} />
        {camera !== 'on' ? (
          <p className="p-6 text-center text-sm text-white">{camera === 'starting' ? 'Starting the camera…' : 'The camera is not available. Allow the camera for this site, or type the number below.'}</p>
        ) : null}
        <canvas ref={canvas} className="hidden" />
      </div>
      <div aria-live="assertive" className="min-h-24">
        {shown && word ? (
          <div key={shown.at} className={`rounded-xl border-2 p-4 ${TONE[word.tone]}`}>
            <p className="text-lg font-bold">{word.title}</p>
            {shown.name ? <p className="break-words text-xl font-semibold">{shown.name}</p> : null}
            {shown.name ? <p className="break-words text-sm">{[shown.category, shown.organisation, shown.city].filter(Boolean).join(' · ')}</p> : null}
            {shown.registration_id ? <a href={`/events/${eventId}/delegates/${shown.registration_id}`} className="mt-1 inline-block text-sm font-medium underline">Open this delegate</a> : null}
          </div>
        ) : <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">Hold the badge&apos;s QR code in front of the camera.</p>}
      </div>
      <p className="text-sm text-slate-700">Recorded on this phone since opening: <span className="font-semibold">{count}</span></p>
      <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { void submit(typed.trim(), true); setTyped(''); } }}>
        <label className="block min-w-0 flex-1">
          <span className="mb-1 block text-sm font-medium">Or type the registration number</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} autoCapitalize="characters" className="h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" />
        </label>
        <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold">Record</button>
      </form>
    </div>
  );
}
