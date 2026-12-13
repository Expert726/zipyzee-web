'use client';
// PowerPoint to PDF on the web (the app sends it to the conversion server; here it runs in the browser): the .pptx is
// drawn slide by slide in the preview frame (src/tools/pptx/render.ts), and Save as PDF prints that frame with the
// browser at the slide's own size, one slide per page, with real text. "Include hidden slides" adds the ones hidden
// in the show. Old .ppt files (PowerPoint 97-2003) can't be read in a browser: the screen asks to save them as .pptx
// first. Nothing is uploaded.
import { useRef, useState } from 'react';
import { AlertTriangle, Download, Loader2, Presentation, Upload } from 'lucide-react';
import { useT } from '@/i18n/client';
import { fileStem } from '@/lib/format';
import { drawDeck, type DrawnDeck } from '@/tools/pptx/render';
import { Button } from '../ui/Button';

const MAX_BYTES = 100 * 1024 * 1024;

export function PptToPdf() {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [hidden, setHidden] = useState(false);
  const [deck, setDeck] = useState<DrawnDeck | null>(null);
  const [state, setState] = useState<'idle' | 'drawing' | 'ready'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const opened = useRef(false);
  const urls = useRef<string[]>([]);

  const choose = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (/\.(ppt|pps|pot)$/i.test(f.name) || f.type === 'application/vnd.ms-powerpoint')
      return setError(t('{name} is an old PowerPoint file (.ppt). Open it in PowerPoint and save it as .pptx, then try again.', { name: f.name }));
    if (!/\.(pptx|ppsx|potx)$/i.test(f.name) && !/presentationml/.test(f.type)) return setError(t('{name} isn\'t a PowerPoint file. Choose a .pptx file.', { name: f.name }));
    if (f.size > MAX_BYTES) return setError(t('{name} is too large (over 100 MB).', { name: f.name }));
    setFile(f);
    if (frame.current) void draw(f);
  };

  /** Draws the slides in the preview frame (when a file is chosen, the frame opens, or "hidden slides" changes). */
  const draw = async (f: File | null = file, withHidden = hidden) => {
    const doc = frame.current?.contentDocument;
    if (!f || !doc) return;
    setState('drawing');
    setError(null);
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    doc.open();
    doc.write(
      '<!doctype html><html><head><meta charset="utf-8"><style id="zz-page"></style><style>body{margin:0;background:#E9ECE4;padding:16px;display:flex;flex-direction:column;align-items:center;gap:16px} .zz-slide{box-shadow:0 2px 10px rgba(0,0,0,.15);flex:none;transform-origin:top left} p{margin:0}</style></head><body></body></html>',
    );
    doc.close();
    try {
      const d = await drawDeck(f, doc.body, withHidden);
      urls.current = d.urls;
      setDeck(d);
      fitPreview(d);
      // pictures load before printing
      await Promise.all(Array.from(doc.images).map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
      setState('ready');
    } catch {
      setState('idle');
      setDeck(null);
      setError(t('{name} couldn\'t be opened. It may be damaged, or protected with a password.', { name: f.name }));
    }
  };

  /** The preview shows slides scaled to the frame's width (printing uses their real size). */
  const fitPreview = (d: DrawnDeck) => {
    const doc = frame.current?.contentDocument;
    const w = frame.current?.clientWidth ?? 800;
    if (!doc) return;
    const scale = Math.min(1, (w - 48) / d.width);
    doc.getElementById('zz-page')!.textContent = `@media screen { .zz-slide { zoom: ${scale}; } }`;
  };

  const save = () => {
    const w = frame.current?.contentWindow;
    const d = frame.current?.contentDocument;
    if (!w || !d || !file || !deck) return;
    d.title = fileStem(file.name);
    const inW = deck.width / 96;
    const inH = deck.height / 96;
    const scale = Math.min(1, (frame.current!.clientWidth - 48) / deck.width);
    d.getElementById('zz-page')!.textContent =
      `@media screen { .zz-slide { zoom: ${scale}; } }\n` +
      `@page { size: ${inW}in ${inH}in; margin: 0; }\n` +
      `@media print { body { padding: 0 !important; gap: 0 !important; background: none !important; display: block !important; } .zz-slide { box-shadow: none !important; zoom: 1 !important; break-after: page; } .zz-slide:last-child { break-after: auto; } }\n` +
      `html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`;
    w.focus();
    w.print();
  };

  return (
    <div className="flex flex-col gap-4">
      {!file ? (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            choose(e.dataTransfer.files[0]);
          }}
          className={`card p-10 flex flex-col items-center gap-3 text-center border-2 border-dashed ${dragging ? 'border-primary bg-primary/5' : 'border-line-strong'}`}
        >
          <span className="size-14 rounded-[18px] lime-fill grid place-items-center">
            <Upload size={26} aria-hidden="true" />
          </span>
          <span className="text-[17px] font-semibold">{t('Choose a PowerPoint file')}</span>
          <span className="text-[14px] text-secondary">{t('Or drop a .pptx here. It stays on your computer.')}</span>
        </button>
      ) : (
        <div className="card p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="flex items-center gap-2 min-w-0 flex-1">
            <Presentation size={20} className="text-primary shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate" dir="auto">
              {file.name}
            </span>
            {deck && <span className="text-[13px] text-secondary shrink-0">· {t('{count} slides', { count: deck.slides })}</span>}
            <button type="button" onClick={() => input.current?.click()} className="text-[13px] font-medium text-primary hover:underline shrink-0">
              {t('Change')}
            </button>
          </span>
          {(deck?.skipped || hidden) ? (
            <label className="flex items-center gap-2 text-[14px]">
              <input
                type="checkbox"
                checked={hidden}
                onChange={(e) => {
                  setHidden(e.target.checked);
                  void draw(file, e.target.checked);
                }}
                className="size-4 accent-[var(--primary)]"
              />
              {t('Include hidden slides')}
            </label>
          ) : null}
          <Button arrow disabled={state !== 'ready'} onClick={save}>
            <Download size={16} aria-hidden="true" className="inline me-1.5" />
            {t('Save as PDF')}
          </Button>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept=".pptx,.ppsx,.potx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.ppt"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {error && (
        <p className="flex items-start gap-2 text-[14px] text-error" role="alert">
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      {file && (
        <>
          {state === 'ready' && (
            <p className="text-[13px] text-secondary px-1">
              {t('Check the slides, then Save as PDF and choose "Save as PDF" in the print window. Charts, SmartArt and videos aren\'t drawn, and fonts your computer doesn\'t have are replaced by similar ones.')}
            </p>
          )}
          <div className="card p-2 bg-fill relative">
            {state === 'drawing' && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-fill/80 rounded-[inherit]">
                <span className="flex items-center gap-2 text-[14px] text-secondary">
                  <Loader2 size={18} className="animate-spin text-primary" aria-hidden="true" />
                  {t('Opening the slides...')}
                </span>
              </div>
            )}
            <iframe
              ref={(el) => {
                frame.current = el;
                if (el && !opened.current) {
                  opened.current = true;
                  setTimeout(() => void draw(), 0);
                }
              }}
              title={t('Slides preview')}
              className="w-full h-[75vh] rounded-md bg-white border border-line"
            />
          </div>
        </>
      )}
    </div>
  );
}
