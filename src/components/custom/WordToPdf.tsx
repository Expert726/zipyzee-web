'use client';
// Word to PDF on the web (the app sends it to the conversion server; here it runs in the browser): docx-preview draws
// the .docx as Word lays it out (page size, margins, fonts, headers and footers, tables, pictures, Word's own page
// breaks) inside the preview frame, and Save as PDF prints that frame with the browser: real text, links kept if
// wanted. Options as in the app: page size (Same as file / A4 / Letter) and "Keep links clickable". Old .doc files
// (Word 97-2003) can't be read in a browser: the screen asks to save them as .docx first. Nothing is uploaded.
import { useRef, useState } from 'react';
import { AlertTriangle, Download, FileText, Loader2, Upload } from 'lucide-react';
import { useT } from '@/i18n/client';
import { fileStem } from '@/lib/format';
import { Button } from '../ui/Button';

type Size = 'same' | 'a4' | 'letter';
const MAX_BYTES = 50 * 1024 * 1024;

export function WordToPdf() {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [size, setSize] = useState<Size>('same');
  const [links, setLinks] = useState(true);
  const [state, setState] = useState<'idle' | 'drawing' | 'ready'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // the frame's first appearance starts the first drawing
  const opened = useRef(false);

  const choose = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    if (/\.doc$/i.test(f.name) || f.type === 'application/msword')
      return setError(t('{name} is an old Word file (.doc). Open it in Word and save it as .docx, then try again.', { name: f.name }));
    if (!/\.docx$/i.test(f.name) && f.type !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      return setError(t('{name} isn\'t a Word document. Choose a .docx file.', { name: f.name }));
    if (f.size > MAX_BYTES) return setError(t('{name} is too large (over 50 MB).', { name: f.name }));
    setFile(f);
    // the frame is already there when a file is changed; a first file draws when the frame opens (onLoad)
    if (frame.current) void draw(f);
  };

  /** Draws the document in the preview frame: when a file is chosen, when the frame opens, when "Keep links" changes. */
  const draw = async (f: File | null = file, keepLinks = links) => {
    const doc = frame.current?.contentDocument;
    if (!f || !doc) return;
    setState('drawing');
    setError(null);
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"><style id="zz-page"></style></head><body style="margin:0"><div id="zz-doc"></div></body></html>');
    doc.close();
    try {
      const { renderAsync } = await import('docx-preview');
      await renderAsync(f, doc.getElementById('zz-doc')!, doc.head, {
        inWrapper: true,
        hideWrapperOnPrint: true,
        breakPages: true,
        ignoreLastRenderedPageBreak: false,
        useBase64URL: true,
        renderHeaders: true,
        renderFooters: true,
        renderFootnotes: true,
        renderEndnotes: true,
        renderAltChunks: false,
        renderComments: false,
        renderChanges: false,
      });
      if (!keepLinks) doc.querySelectorAll('a[href]').forEach((a) => a.removeAttribute('href'));
      setState('ready');
    } catch {
      setState('idle');
      setError(t('{name} couldn\'t be opened. It may be damaged, or protected with a password.', { name: f.name }));
    }
  };

  const save = () => {
    const w = frame.current?.contentWindow;
    const d = frame.current?.contentDocument;
    if (!w || !d || !file) return;
    d.title = fileStem(file.name);
    // page size: the document's own (its first section), or A4 / Letter with the text reflowed to fit
    const first = d.querySelector<HTMLElement>('section.docx');
    const css =
      size === 'same'
        ? `@page { size: ${first?.style.width || '210mm'} ${first?.style.minHeight || '297mm'}; margin: 0; }`
        : `@page { size: ${size === 'a4' ? 'A4' : 'letter'}; margin: 0; } section.docx { width: auto !important; min-height: auto !important; }`;
    d.getElementById('zz-page')!.textContent = `${css}\nsection.docx { break-after: page; box-shadow: none !important; margin: 0 !important; } section.docx:last-child { break-after: auto; } html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`;
    w.focus();
    w.print();
  };

  const choice = (on: boolean) => `px-4 min-h-10 rounded-full text-[14px] font-medium border ${on ? 'bg-ink text-on-ink border-transparent' : 'bg-surface border-line-strong hover:bg-fill'}`;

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
          <span className="text-[17px] font-semibold">{t('Choose a Word file')}</span>
          <span className="text-[14px] text-secondary">{t('Or drop a .docx here. It stays on your computer.')}</span>
        </button>
      ) : (
        <div className="card p-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="flex items-center gap-2 min-w-0 flex-1">
            <FileText size={20} className="text-primary shrink-0" aria-hidden="true" />
            <span className="font-semibold truncate" dir="auto">
              {file.name}
            </span>
            <button type="button" onClick={() => input.current?.click()} className="text-[13px] font-medium text-primary hover:underline shrink-0">
              {t('Change')}
            </button>
          </span>
          <fieldset className="flex items-center gap-2">
            <legend className="sr-only">{t('Page size')}</legend>
            {(
              [
                ['same', t('Same as file')],
                ['a4', 'A4'],
                ['letter', t('Letter')],
              ] as [Size, string][]
            ).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={size === k} onClick={() => setSize(k)} className={choice(size === k)}>
                {label}
              </button>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={links} onChange={(e) => {
                setLinks(e.target.checked);
                void draw(file, e.target.checked);
              }} className="size-4 accent-[var(--primary)]" />
            {t('Keep links clickable')}
          </label>
          <Button arrow disabled={state !== 'ready'} onClick={save}>
            <Download size={16} aria-hidden="true" className="inline me-1.5" />
            {t('Save as PDF')}
          </Button>
        </div>
      )}
      <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.doc" className="sr-only" tabIndex={-1} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />

      {error && (
        <p className="flex items-start gap-2 text-[14px] text-error" role="alert">
          <AlertTriangle size={16} aria-hidden="true" className="shrink-0 mt-0.5" />
          {error}
        </p>
      )}

      {file && (
        <>
          {state === 'ready' && <p className="text-[13px] text-secondary px-1">{t('Check the pages, then Save as PDF and choose "Save as PDF" in the print window. Fonts your computer doesn\'t have are replaced by similar ones.')}</p>}
          <div className="card p-2 bg-fill relative">
            {state === 'drawing' && (
              <div className="absolute inset-0 z-10 grid place-items-center bg-fill/80 rounded-[inherit]">
                <span className="flex items-center gap-2 text-[14px] text-secondary">
                  <Loader2 size={18} className="animate-spin text-primary" aria-hidden="true" />
                  {t('Opening the document...')}
                </span>
              </div>
            )}
            <iframe
              ref={(el) => {
                frame.current = el;
                // an empty frame is ready as soon as it exists (its load comes before React listens): draw then
                if (el && !opened.current) {
                  opened.current = true;
                  setTimeout(() => void draw(), 0);
                }
              }} title={t('Document preview')} className="w-full h-[75vh] rounded-md bg-white border border-line" />
          </div>
        </>
      )}
    </div>
  );
}
