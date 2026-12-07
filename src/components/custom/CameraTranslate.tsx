'use client';
// Camera translate on the web (the app's live camera translate, as a snapshot here): take a picture with the camera or
// choose a photo, the text is read in the browser (Tesseract, src/lib/ocr.ts) and translated by the browser's own
// on-device translator (Chrome's Translator API: nothing leaves the computer; the language pack downloads once).
// Browsers without it get "Open in Google Translate", which sends the text to Google only when clicked.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Copy, ExternalLink, ImagePlus, Languages, Loader2, RefreshCw, SwitchCamera } from 'lucide-react';
import { useT } from '@/i18n/client';
import { readText, RTL_LANGS, type OcrLang } from '@/lib/ocr';
import { Button } from '../ui/Button';

const FROM: { ocr: OcrLang; code: string; label: string }[] = [
  { ocr: 'eng', code: 'en', label: 'English' },
  { ocr: 'urd', code: 'ur', label: 'اردو' },
  { ocr: 'ara', code: 'ar', label: 'العربية' },
];
const TO: { code: string; label: string }[] = [
  { code: 'ur', label: 'اردو' },
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'zh', label: '中文' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'de', label: 'Deutsch' },
];
const RTL_CODES = new Set(['ur', 'ar']);

type TranslatorApi = {
  availability: (o: { sourceLanguage: string; targetLanguage: string }) => Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  create: (o: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (m: EventTarget) => void;
  }) => Promise<{ translate: (text: string) => Promise<string> }>;
};
const translatorApi = () => (globalThis as unknown as { Translator?: TranslatorApi }).Translator;

export function CameraTranslate() {
  const t = useT();
  const [from, setFrom] = useState(FROM[0]);
  const [to, setTo] = useState(TO[0].code);
  const [photo, setPhoto] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [reading, setReading] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [translating, setTranslating] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [noApi, setNoApi] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((x) => x.stop());
    stream.current = null;
    setCamera(false);
  }, []);
  useEffect(() => stop, [stop]);

  const openCamera = async (side = facing) => {
    setNote(null);
    stop();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: side }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      stream.current = s;
      setCamera(true);
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => {});
        }
      });
    } catch {
      setNote(t('Camera not available. Allow the camera for this site, or choose a photo.'));
    }
  };

  const translate = useCallback(
    async (source: string, src = from, dest = to) => {
      setResult(null);
      setNoApi(false);
      if (!source.trim()) return;
      if (src.code === dest) return setResult(source);
      const api = translatorApi();
      if (!api) return setNoApi(true);
      try {
        const state = await api.availability({ sourceLanguage: src.code, targetLanguage: dest });
        if (state === 'unavailable') return setNoApi(true);
        setTranslating(0);
        const tr = await api.create({
          sourceLanguage: src.code,
          targetLanguage: dest,
          monitor: (m) => m.addEventListener('downloadprogress', (e) => setTranslating(Math.round(((e as unknown as { loaded: number }).loaded ?? 0) * 100))),
        });
        setResult(await tr.translate(source));
      } catch {
        setNoApi(true);
      }
      setTranslating(null);
    },
    [from, to],
  );

  const read = async (src: Blob | HTMLCanvasElement) => {
    setResult(null);
    setText('');
    setReading(0);
    try {
      const r = await readText(src, [from.ocr], (pct) => setReading(pct));
      const words = r.text.trim();
      setText(words);
      if (!words) setNote(t('No text found. Try a closer, sharper photo with good light.'));
      else await translate(words);
    } catch {
      setNote(t('The text couldn\'t be read. Try again.'));
    }
    setReading(null);
  };

  const capture = () => {
    const v = video.current;
    if (!v || v.readyState < 2) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    setPhoto(c.toDataURL('image/jpeg', 0.9));
    stop();
    void read(c);
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    setNote(null);
    stop();
    setPhoto(URL.createObjectURL(f));
    void read(f);
  };


  const copy = (s: string) => void navigator.clipboard?.writeText(s);
  const googleLink = `https://translate.google.com/?sl=${from.code}&tl=${to}&op=translate&text=${encodeURIComponent(text.slice(0, 4500))}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="card p-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          {t('From')}
          <select value={from.ocr} onChange={(e) => {
              const next = FROM.find((x) => x.ocr === e.target.value) ?? FROM[0];
              setFrom(next);
              if (text) void translate(text, next, to);
            }} className="h-10 rounded-tile bg-surface border border-line-strong px-3 text-[14px]">
            {FROM.map((x) => (
              <option key={x.ocr} value={x.ocr}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <Languages size={18} className="text-secondary" aria-hidden="true" />
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          {t('To')}
          <select value={to} onChange={(e) => {
              setTo(e.target.value);
              if (text) void translate(text, from, e.target.value);
            }} className="h-10 rounded-tile bg-surface border border-line-strong px-3 text-[14px]">
            {TO.map((x) => (
              <option key={x.code} value={x.code}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <span className="ms-auto flex gap-2">
          <Button variant="secondary" onClick={() => void openCamera()}>
            <Camera size={16} aria-hidden="true" className="inline me-1.5" />
            {t('Use camera')}
          </Button>
          <Button variant="secondary" onClick={() => input.current?.click()}>
            <ImagePlus size={16} aria-hidden="true" className="inline me-1.5" />
            {t('Choose a photo')}
          </Button>
        </span>
        <input ref={input} type="file" accept="image/*" className="sr-only" tabIndex={-1} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {note && (
        <p className="text-[14px] text-error" role="alert">
          {note}
        </p>
      )}

      {camera ? (
        <div className="card overflow-hidden relative bg-black">
          <video ref={video} playsInline muted className="w-full max-h-[60vh] object-contain" />
          <div className="absolute bottom-4 inset-x-0 flex justify-center items-center gap-4">
            <button
              type="button"
              onClick={() => {
                const next = facing === 'environment' ? 'user' : 'environment';
                setFacing(next);
                void openCamera(next);
              }}
              aria-label={t('Switch camera')}
              className="size-12 rounded-full bg-black/50 text-white grid place-items-center"
            >
              <SwitchCamera size={20} aria-hidden="true" />
            </button>
            <button type="button" onClick={capture} aria-label={t('Take picture')} className="size-16 rounded-full bg-white border-4 border-white/50 shadow-raised" />
            <button type="button" onClick={stop} className="h-12 px-4 rounded-full bg-black/50 text-white text-[14px] font-semibold">
              {t('Cancel')}
            </button>
          </div>
        </div>
      ) : !photo ? (
        <div className="card p-10 flex flex-col items-center text-center gap-3">
          <span className="size-16 rounded-[20px] bg-category-tint text-category grid place-items-center">
            <Languages size={30} aria-hidden="true" />
          </span>
          <p className="text-[15px] text-secondary max-w-md">{t('Take a picture of a sign, a menu or a page, or choose a photo. The text is read and translated in your browser.')}</p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card p-3 flex flex-col gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- the photo being read (an object / data URL) */}
            <img src={photo} alt="" className="w-full max-h-96 object-contain rounded-lg bg-fill" />
            {reading !== null && (
              <p className="flex items-center gap-2 text-[13px] text-secondary">
                <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                {t('Reading the text... {pct}%', { pct: reading })}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3">
            <div className="card p-4 flex flex-col gap-2">
              <div className="flex items-center">
                <p className="flex-1 text-[13px] font-semibold">{t('Text found')}</p>
                {text && (
                  <button type="button" onClick={() => copy(text)} aria-label={t('Copy')} title={t('Copy')} className="size-8 rounded-full grid place-items-center hover:bg-fill">
                    <Copy size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} dir={RTL_LANGS.includes(from.ocr) ? 'rtl' : 'ltr'} className="w-full rounded-tile bg-surface border border-line-strong p-3 text-[15px]" />
              <button type="button" onClick={() => void translate(text)} disabled={!text.trim()} className="self-start inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline disabled:opacity-40">
                <RefreshCw size={14} aria-hidden="true" />
                {t('Translate again')}
              </button>
            </div>
            <div className="card p-4 flex flex-col gap-2">
              <div className="flex items-center">
                <p className="flex-1 text-[13px] font-semibold">{t('Translation')}</p>
                {result && (
                  <button type="button" onClick={() => copy(result)} aria-label={t('Copy')} title={t('Copy')} className="size-8 rounded-full grid place-items-center hover:bg-fill">
                    <Copy size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
              {translating !== null ? (
                <p className="flex items-center gap-2 text-[13px] text-secondary">
                  <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  {translating > 0 && translating < 100 ? t('Getting the language pack... {pct}%', { pct: translating }) : t('Translating')}
                </p>
              ) : result ? (
                <p className="whitespace-pre-wrap text-[16px] leading-relaxed" dir={RTL_CODES.has(to) ? 'rtl' : 'ltr'}>
                  {result}
                </p>
              ) : noApi && text ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[14px] text-secondary">{t('This browser can\'t translate on this computer. Chrome or Edge can, or open the text in Google Translate (it sends the text to Google).')}</p>
                  <a href={googleLink} target="_blank" rel="noopener noreferrer" className="self-start inline-flex items-center gap-1.5 text-primary font-semibold hover:underline">
                    {t('Open in Google Translate')}
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </div>
              ) : (
                <p className="text-[14px] text-secondary">{reading !== null ? t('Reading the text...') : '—'}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
