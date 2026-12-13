'use client';
// Voice messages, recording (the app's useVoiceNote): the microphone records AAC in MP4 where the browser can (Chrome,
// Edge, Safari), else Opus in WebM; at most a minute, then it stops by itself and the note is ready to send.
import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_VOICE_S = 60;
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

export type Recording = { blob: Blob; seconds: number };

export function useRecorder(onLimit: (r: Recording) => void) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const done = useRef<((r: Recording | null) => void) | null>(null);
  const limit = useRef(onLimit);
  useEffect(() => {
    limit.current = onLimit;
  }, [onLimit]);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    rec.current?.stream.getTracks().forEach((x) => x.stop());
    rec.current = null;
    setState('idle');
    setSeconds(0);
  };

  /** Stops; keep = the recording is wanted (else it's thrown away). */
  const stop = useCallback((keep: boolean): Promise<Recording | null> => {
    const r = rec.current;
    if (!r || r.state === 'inactive') {
      cleanup();
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      done.current = (x) => resolve(keep ? x : null);
      r.stop();
    });
  }, []);

  const start = useCallback(async () => {
    setProblem(null);
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const type = TYPES.find((x) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(x));
      const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48_000 } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const out: Recording = { blob: new Blob(chunks.current, { type: r.mimeType || type || 'audio/webm' }), seconds: Math.min(MAX_VOICE_S, (Date.now() - started.current) / 1000) };
        const cb = done.current;
        done.current = null;
        cleanup();
        cb?.(out.seconds >= 0.8 ? out : null);
      };
      rec.current = r;
      started.current = Date.now();
      r.start(250);
      setState('recording');
      timer.current = setInterval(() => {
        const s = (Date.now() - started.current) / 1000;
        setSeconds(Math.floor(s));
        // a minute: stops by itself and goes out
        if (s >= MAX_VOICE_S) void stop(true).then((x) => x && limit.current(x));
      }, 250);
    } catch (e) {
      cleanup();
      setProblem((e as Error)?.name === 'NotAllowedError' ? 'denied' : 'failed');
    }
  }, [stop]);

  useEffect(() => () => void stop(false), [stop]);
  return { state, seconds, problem, start, stop };
}
