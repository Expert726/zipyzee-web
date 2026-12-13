'use client';
// Word to PDF on the web (the app sends it to the conversion server; here it runs in the browser): docx-preview draws
// the .docx as Word lays it out (page size, margins, fonts, headers and footers, tables, pictures, Word's own page
// breaks) inside the preview frame, and Save as PDF prints that frame with the browser: real text, links kept if
// wanted. Options as in the app: page size (Same as file / A4 / Letter) and "Keep links clickable". Old .doc files
// (Word 97-2003) are read by src/tools/doc/readDoc.ts (text, paragraphs, headings, bold / italic / underline, sizes,
// colours, tables, page breaks; no pictures) and laid out on A4 or Letter pages. Nothing is uploaded.
import { useRef, useState } from 'react';
import { AlertTriangle, Download, FileText, Loader2, Upload } from 'lucide-react';
import { useT } from '@/i18n/client';
import { fileStem } from '@/lib/format';
import { Button } from '../ui/Button';
import { DocError, docHtml, readDoc } from '@/tools/doc/readDoc';

const isOldDoc = (f: File) => /\.doc$/i.test(f.name) || f.type === 'application/msword';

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
    if (!isOldDoc(f) && !/\.docx$/i.test(f.name) && f.type !== 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      return setError(t('{name} isn\'t a Word document. Choose a .doc or .docx file.', { name: f.name }));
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
    if (isOldDoc(f)) return drawOld(f, doc, keepLinks);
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

  /** An old .doc: read here, laid out as pages of the chosen size (A4 for "Same as file": .doc keeps no size we read). */
  const drawOld = async (f: File, doc: Document, keepLinks: boolean) => {
    void keepLinks;
    try {
      const XLSX = await import('xlsx');
      const blocks = readDoc(new Uint8Array(await f.arrayBuffer()), (b) => XLSX.CFB.read(b, { type: 'array' }));
      if (!blocks.length) throw new DocError('damaged');
      doc.getElementById('zz-doc')!.innerHTML = `<section class="zz-old">${docHtml(blocks)}</section>`;
      const style = doc.createElement('style');
      style.textContent = OLD_DOC_CSS;
      doc.head.appendChild(style);
      setState('ready');
    } catch (e) {
      setState('idle');
      setError(
        e instanceof DocError && e.reason === 'encrypted'
          ? t('{name} is protected with a password. Remove the password in Word, then try again.', { name: f.name })
          : e instanceof DocError && e.reason === 'old'
            ? t('{name} was made by Word 95 or older. Open it in Word and save it as .docx, then try again.', { name: f.name })
            : t('{name} couldn\'t be opened. It may be damaged, or protected with a password.', { name: f.name }),
      );
    }
  };

  const save = () => {
    const w = frame.current?.contentWindow;
    const d = frame.current?.contentDocument;
    if (!w || !d || !file) return;
    d.title = fileStem(file.name);
    // page size: the document's own (its first section), or A4 / Letter with the text reflowed to fit
    const first = d.querySelector<HTMLElement>('section.docx');
    const css = d.querySelector('section.zz-old')
      ? `@page { size: ${size === 'letter' ? 'letter' : 'A4'}; margin: 25mm 22mm; }`
      : size === 'same'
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
          <span className="text-[14px] text-secondary">{t('Or drop a .doc or .docx here. It stays on your computer.')}</span>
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
      <input ref={input} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.doc,application/msword" className="sr-only" tabIndex={-1} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />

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

/** How an old .doc looks: a page-like column on screen, plain flow when printed (the browser makes the pages). */
const OLD_DOC_CSS = `
body { background: #E9ECE4; }
section.zz-old { box-sizing: border-box; width: 210mm; min-height: 297mm; margin: 16px auto; padding: 25mm 22mm; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.15);
  font: 11pt/1.4 Calibri, Carlito, Arial, sans-serif; color: #000; white-space: pre-wrap; word-wrap: break-word; }
section.zz-old p { margin: 0 0 6pt; }
section.zz-old h1, section.zz-old h2, section.zz-old h3, section.zz-old h4, section.zz-old h5, section.zz-old h6 { margin: 12pt 0 6pt; font-weight: 700; }
section.zz-old h1 { font-size: 16pt; } section.zz-old h2 { font-size: 13pt; } section.zz-old h3 { font-size: 12pt; }
section.zz-old table { border-collapse: collapse; width: 100%; margin: 6pt 0; }
section.zz-old td { border: 1px solid #999; padding: 3pt 5pt; vertical-align: top; }
section.zz-old td p { margin: 0; }
@media print { body { background: none; } section.zz-old { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; } }
`;
