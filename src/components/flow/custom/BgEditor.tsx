'use client';
// Background remover and Change background (the app's custom/image/BgEditor): the subject is found by ormbg in the
// browser (src/lib/segment.ts), then shown on the chosen background: Transparent, White, Light blue, Sand, Blur
// original, a custom colour or your own photo (the app's swatches, src/tools/image/background.ts). "Fix edges" paints
// the mask: Erase takes more away, Restore brings the photo back; undo / redo / reset. Save makes the final image here
// (PNG when transparent, else JPG) and the handler just returns it.
// Many photos at once: each is cut out in turn (the one on screen first). Under the photo, a strip like remove.bg's:
// "+" adds photos, click one to work on it, × removes it, "Remove all" clears them. The chosen background applies to
// all of them, edge fixes to their own photo. "Download all" gives one ZIP. Nothing is stored: the photos and masks
// are only in memory and go when the page does.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Brush, Eraser, ImagePlus, Loader2, Palette, Redo2, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useT } from '@/i18n/client';
import { decodeImage } from '@/lib/image';
import { zipFiles } from '@/lib/zip';
import { cancelSubject, stageLabel, stopSubjectWork, SubjectCancelled, subjectMask } from '@/lib/segment';
import { capLongest } from '@/tools/image/sizes';
import { BG_SWATCHES, bgBlurSigma, bgFileName, type BgKind, type BrushMode } from '@/tools/image/background';
import { ToolError } from '@/tools/types';
import { Button } from '../../ui/Button';
import { Choice } from '../../custom/makedoc/parts';
import { PhotoStrip } from '../PhotoStrip';
import { FindingSparkles } from './FindingSparkles';
import type { CustomSetupProps } from './index';

/** Photos are worked on at most this big (memory; plenty for sharing and print). */
const WORK_SIDE = 2048;

type Stroke = { mode: BrushMode; width: number; points: { x: number; y: number }[] };

/** The model's mask with the brush strokes painted in, as a canvas whose alpha is the subject. */
function maskCanvas(alpha: Uint8ClampedArray, w: number, h: number, strokes: Stroke[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let i = 0; i < alpha.length; i++) {
    img.data[i * 4 + 3] = alpha[i];
  }
  g.putImageData(img, 0, 0);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const s of strokes) {
    g.globalCompositeOperation = s.mode === 'erase' ? 'destination-out' : 'source-over';
    g.strokeStyle = '#000';
    g.lineWidth = s.width * w;
    g.beginPath();
    s.points.forEach((p, i) => (i ? g.lineTo(p.x * w, p.y * h) : g.moveTo(p.x * w, p.y * h)));
    if (s.points.length === 1) g.lineTo(s.points[0].x * w + 0.1, s.points[0].y * h);
    g.stroke();
  }
  return c;
}

/** The subject on the chosen background. */
function compose(photo: HTMLCanvasElement, mask: HTMLCanvasElement, kind: BgKind, color: string, bgPhoto: ImageBitmap | null): HTMLCanvasElement {
  const { width: w, height: h } = photo;
  const cut = document.createElement('canvas');
  cut.width = w;
  cut.height = h;
  const cg = cut.getContext('2d')!;
  cg.drawImage(photo, 0, 0);
  cg.globalCompositeOperation = 'destination-in';
  cg.drawImage(mask, 0, 0);

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const g = out.getContext('2d')!;
  if (kind === 'blur') {
    g.filter = `blur(${bgBlurSigma(w, h)}px)`;
    g.drawImage(photo, 0, 0);
    g.filter = 'none';
  } else if (kind === 'photo' && bgPhoto) {
    const k = Math.max(w / bgPhoto.width, h / bgPhoto.height);
    g.drawImage(bgPhoto, (w - bgPhoto.width * k) / 2, (h - bgPhoto.height * k) / 2, bgPhoto.width * k, bgPhoto.height * k);
  } else if (kind !== 'transparent') {
    g.fillStyle = kind === 'custom' ? color : BG_SWATCHES.find((s) => s.value === kind)?.color ?? '#FFFFFF';
    g.fillRect(0, 0, w, h);
  }
  g.drawImage(cut, 0, 0);
  return out;
}

/** Quick picks under "Custom color" (the board's swatches cover white, light blue and sand). */
const QUICK_COLORS = ['#FDE68A', '#FCA5A5', '#F9A8D4', '#C4B5FD', '#93C5FD', '#86EFAC', '#111827', '#6B7280'];

/** What has been worked out for a photo. */
type Result = { alpha?: Uint8ClampedArray; failed?: string; strokes: Stroke[] };
const NO_STROKES: Stroke[] = [];
const photoKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

/** The photo as a canvas, at most WORK_SIDE. */
async function openPhoto(file: File): Promise<HTMLCanvasElement> {
  const bmp = await decodeImage(file);
  const size = capLongest({ w: bmp.width, h: bmp.height }, WORK_SIDE);
  const c = document.createElement('canvas');
  c.width = size.w;
  c.height = size.h;
  c.getContext('2d')!.drawImage(bmp, 0, 0, size.w, size.h);
  bmp.close();
  return c;
}

const toBlob = (c: HTMLCanvasElement, png: boolean) => new Promise<Blob | null>((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function BgEditor({ tool, files, onStart, onFiles }: CustomSetupProps) {
  const t = useT();
  const change = tool.id === 'change-bg';
  const photos = useMemo(() => files.map((file) => ({ id: photoKey(file), file })), [files]);
  const [picked, setActiveId] = useState<string | null>(null);
  const active = photos.find((p) => p.id === picked) ?? photos[0];
  const file = active.file;
  const key = active.id;
  const addInput = useRef<HTMLInputElement>(null);
  const [results, setResults] = useState(() => new Map<string, Result>());
  const update = (id: string, change: (r: Result) => Result) => setResults((m) => new Map(m).set(id, change(m.get(id) ?? { strokes: NO_STROKES })));
  const result = results.get(key);
  const alpha = result?.alpha ?? null;
  const strokes = result?.strokes ?? NO_STROKES;
  const setStrokes = (next: (s: Stroke[]) => Stroke[]) => update(key, (r) => ({ ...r, strokes: next(r.strokes) }));
  const [opened, setOpened] = useState<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const photo = opened?.key === key ? opened.canvas : null;
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Cancel stops the whole queue until "Try again"
  const [paused, setPaused] = useState(false);
  const running = useRef(false);
  useEffect(() => () => stopSubjectWork(), []);
  const [kind, setKind] = useState<BgKind>(change ? 'white' : 'transparent');
  const [color, setColor] = useState('#FDE68A');
  const [bgPhoto, setBgPhoto] = useState<ImageBitmap | null>(null);
  const [mode, setMode] = useState<BrushMode | null>(null);
  const [brush, setBrush] = useState(4); // % of the photo's width
  const [undone, setUndone] = useState<Stroke[]>([]);
  const [showBefore, setShowBefore] = useState(false);
  const [saving, setSaving] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Stroke | null>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const colorInput = useRef<HTMLInputElement>(null);
  // what's typed in the hex box (kept apart from the colour until it's a whole #RRGGBB)
  const [hex, setHex] = useState('#FDE68A');
  const [lastColor, setLastColor] = useState(color);
  if (lastColor !== color) {
    setLastColor(color);
    setHex(color.toUpperCase());
  }

  // the photo on screen
  useEffect(() => {
    let alive = true;
    openPhoto(file).then(
      (canvas) => alive && setOpened({ key, canvas }),
      () => alive && update(key, (r) => ({ ...r, failed: t('This photo could not be read. Try another one.') })),
    );
    return () => {
      alive = false;
    };
  }, [file, key, t]);

  // the next photo to cut out, the one on screen first; one at a time
  const waiting = (id: string) => !results.get(id)?.alpha && !results.get(id)?.failed;
  const next = paused ? undefined : waiting(key) ? active : photos.find((p) => waiting(p.id));
  useEffect(() => {
    if (!next || running.current) return;
    running.current = true;
    (async () => {
      let outcome: Partial<Result> | null = null;
      try {
        const c = await openPhoto(next.file);
        outcome = { alpha: await subjectMask(c, (s) => setStage(stageLabel(t, s))) };
        c.width = c.height = 0;
      } catch (e) {
        if (e instanceof SubjectCancelled) setPaused(true);
        else outcome = { failed: e instanceof ToolError ? e.message : t('This photo could not be read. Try another one.') };
      }
      running.current = false;
      setStage(null);
      // always a new map, so the next photo starts
      setResults((m) => (outcome ? new Map(m).set(next.id, { strokes: NO_STROKES, ...m.get(next.id), ...outcome }) : new Map(m)));
    })();
  }, [next, results, t]);

  const ready = !!alpha && !!photo;
  const finished = photos.filter((p) => results.get(p.id)?.alpha);
  const pending = photos.filter((p) => waiting(p.id));
  const status = !paused && waiting(key) ? stage ?? t('Finding the subject…') : null;
  const many = photos.length > 1;

  const pick = (id: string) => {
    setActiveId(id);
    setUndone([]);
    setMode(null);
    setError(null);
  };
  const addPhotos = (list: FileList | null) => {
    const added = [...(list ?? [])].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (!added.length) return;
    onFiles?.([...new Map([...files, ...added].map((f) => [photoKey(f), f])).values()]);
    pick(photoKey(added[0]));
  };
  const removePhoto = (id: string) => {
    setResults((m) => {
      const next = new Map(m);
      next.delete(id);
      return next;
    });
    onFiles?.(photos.filter((p) => p.id !== id).map((p) => p.file));
    if (id === key) pick(photos.find((p) => p.id !== id)?.id ?? '');
  };
  const strip = (
    <>
      <PhotoStrip photos={photos} active={key} busy={paused ? undefined : new Set(pending.map((p) => p.id))} onPick={pick} onRemove={removePhoto} onAdd={() => addInput.current?.click()} />
      <input
        ref={addInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          addPhotos(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );

  const mask = useMemo(() => (photo && alpha ? maskCanvas(alpha, photo.width, photo.height, strokes) : null), [photo, alpha, strokes]);

  // the preview
  useEffect(() => {
    const c = view.current;
    if (!c || !photo) return;
    c.width = photo.width;
    c.height = photo.height;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    if (showBefore || !mask) g.drawImage(photo, 0, 0);
    else g.drawImage(compose(photo, mask, kind, color, bgPhoto), 0, 0);
  }, [photo, mask, kind, color, bgPhoto, showBefore]);

  const pt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  // a stroke in progress is drawn straight onto the preview; it joins the mask when the pointer lifts
  const paintLive = (s: Stroke) => {
    const c = view.current;
    if (!c) return;
    const g = c.getContext('2d')!;
    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = s.width * c.width;
    g.strokeStyle = s.mode === 'erase' ? 'rgba(239,68,68,0.45)' : 'rgba(34,197,94,0.45)';
    const [a, b] = s.points.slice(-2);
    g.beginPath();
    g.moveTo(a.x * c.width, a.y * c.height);
    g.lineTo((b ?? a).x * c.width, (b ?? a).y * c.height);
    g.stroke();
    g.restore();
  };

  const render = async (source: HTMLCanvasElement, r: Result) => {
    const m = maskCanvas(r.alpha!, source.width, source.height, r.strokes);
    const out = compose(source, m, kind, color, bgPhoto);
    const blob = await toBlob(out, kind === 'transparent');
    m.width = m.height = out.width = out.height = 0;
    return blob;
  };

  // one photo: on to the result screen; one of many: downloaded here, so the others stay
  const save = async () => {
    if (!photo || !result?.alpha) return;
    setSaving(true);
    const blob = await render(photo, result);
    setSaving(false);
    if (!blob) return;
    if (many) download(blob, bgFileName(file.name, kind));
    else onStart({ blob, name: bgFileName(file.name, kind), remove: !change });
  };

  const downloadAll = async () => {
    setSaving(true);
    setError(null);
    try {
      const out: { name: string; blob: Blob }[] = [];
      for (const p of finished) {
        const c = await openPhoto(p.file);
        const blob = await render(c, results.get(p.id)!);
        c.width = c.height = 0;
        if (blob) out.push({ name: bgFileName(p.file.name, kind), blob });
      }
      download(await zipFiles(out), change ? 'new-backgrounds.zip' : 'no-background.zip');
    } catch (e) {
      console.error(e);
      setError(t('Something went wrong. Try again.'));
    }
    setSaving(false);
  };

  const swatches = BG_SWATCHES;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
      <section className="card p-3 sm:p-4 flex flex-col items-center gap-3">
        <div className="relative w-full flex justify-center rounded-lg bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] bg-[length:22px_22px]">
          <canvas
            ref={view}
            aria-label={showBefore ? t('Before') : t('After')}
            className={`block max-w-full max-h-[70vh] w-auto h-auto ${mode && ready ? 'cursor-crosshair touch-none' : ''}`}
            onPointerDown={(e) => {
              if (!mode || !ready || showBefore) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drawing.current = { mode, width: brush / 100, points: [pt(e)] };
              paintLive(drawing.current);
            }}
            onPointerMove={(e) => {
              if (!drawing.current || !e.buttons) return;
              drawing.current.points.push(pt(e));
              paintLive(drawing.current);
            }}
            onPointerUp={() => {
              // taken now: the state update runs later, after drawing.current is cleared
              const stroke = drawing.current;
              drawing.current = null;
              if (!stroke) return;
              setStrokes((s) => [...s, stroke]);
              setUndone([]);
            }}
            onPointerCancel={() => (drawing.current = null)}
          />
          {status && photo && <FindingSparkles label={status} />}
          {!photo && (
            <div className="min-h-64 w-full grid place-items-center" role="status">
              <Loader2 size={28} className="animate-spin text-primary" aria-hidden="true" />
              <span className="sr-only">{status ?? t('Opening the photo…')}</span>
            </div>
          )}
        </div>
        {result?.failed && (
          <p className="text-[14px] text-error text-center" role="alert">
            {result.failed}
          </p>
        )}
        {!paused && pending.length > 0 && (
          <Button variant="secondary" onClick={cancelSubject}>
            {t('Cancel')}
          </Button>
        )}
        {paused && pending.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap justify-center" role="status">
            <p className="text-[14px] text-secondary">{t('Cancelled')}</p>
            <Button onClick={() => setPaused(false)}>{t('Try again')}</Button>
          </div>
        )}
        <Choice value={showBefore ? 'before' : 'after'} options={[['after', t('After')], ['before', t('Before')]]} onChange={(v) => setShowBefore(v === 'before')} />
        <div className="w-full border-t border-line pt-4 mt-1 flex flex-col items-center gap-2">
          {strip}
          {many && (
            <div className="flex items-center gap-3 flex-wrap justify-center">
              <p className="text-[13px] text-secondary" role="status">
                {t('{done} of {total} photos ready', { done: finished.length, total: photos.length })}
              </p>
              <button type="button" onClick={() => { stopSubjectWork(); onFiles?.([]); }} className="min-h-10 px-3 rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium text-error hover:bg-fill">
                <Trash2 size={16} aria-hidden="true" />
                {t('Remove all')}
              </button>
            </div>
          )}
        </div>
      </section>

      <aside className="card p-5 flex flex-col gap-5 lg:sticky lg:top-20">
        <fieldset>
          <legend className="text-[13px] font-semibold mb-2">{t('Background')}</legend>
          <div className="grid grid-cols-4 gap-2" role="radiogroup">
            {swatches.map((s) => {
              const on = kind === s.value;
              const look =
                s.value === 'transparent'
                  ? 'bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] bg-[length:10px_10px]'
                  : s.value === 'blur'
                    ? 'bg-gradient-to-br from-[#C9BFB0] to-[#E8E2D8]'
                    : '';
              const custom = s.value === 'custom';
              return (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={s.label}
                  title={s.label}
                  disabled={!ready}
                  onClick={() => {
                    if (s.value === 'photo') return bgInput.current?.click();
                    setKind(s.value);
                    // the custom tile opens the colour picker straight away
                    if (custom) colorInput.current?.click();
                  }}
                  className={`aspect-square rounded-tile border-2 grid place-items-center disabled:opacity-40 ${on ? 'border-primary' : 'border-line'} ${look}`}
                  style={
                    s.color
                      ? { background: s.color }
                      : custom
                        ? { background: on ? color : 'conic-gradient(from 90deg, #F87171, #FBBF24, #A3E635, #34D399, #38BDF8, #818CF8, #E879F9, #F87171)' }
                        : undefined
                  }
                >
                  {custom && (
                    <span className="size-7 rounded-full bg-white/85 grid place-items-center shadow-sm">
                      <Palette size={16} className="text-[#3F3A33]" aria-hidden="true" />
                    </span>
                  )}
                  {s.value === 'photo' && <ImagePlus size={20} className="text-secondary" aria-hidden="true" />}
                  {s.value === 'blur' && <span className="text-[10px] font-semibold text-[#3F3A33]">{t('Blur')}</span>}
                </button>
              );
            })}
          </div>
          {/* the system colour picker, opened by the custom tile */}
          <input
            ref={colorInput}
            type="color"
            value={color}
            onChange={(e) => {
              setColor(e.target.value);
              setKind('custom');
            }}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
          {kind === 'custom' && (
            <div className="mt-3 flex flex-col gap-2.5">
              <p className="text-[13px] font-semibold">{t('Custom color')}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Custom color')}>
                {QUICK_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color.toLowerCase() === c.toLowerCase()}
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={`size-8 rounded-full border ${color.toLowerCase() === c.toLowerCase() ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface border-transparent' : 'border-line-strong'}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => colorInput.current?.click()} aria-label={t('More colors')} title={t('More colors')} className="size-10 shrink-0 rounded-tile border border-line-strong" style={{ background: color }} />
                <input
                  value={hex}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setHex(v);
                    const full = v.startsWith('#') ? v : `#${v}`;
                    if (/^#[0-9a-f]{6}$/i.test(full)) setColor(full);
                  }}
                  onBlur={() => setHex(color.toUpperCase())}
                  maxLength={7}
                  spellCheck={false}
                  dir="ltr"
                  aria-label={t('Hex code')}
                  className="flex-1 min-w-0 min-h-10 rounded-tile bg-surface border border-line-strong px-3 text-[14px] font-mono uppercase"
                />
              </div>
            </div>
          )}
          <input
            ref={bgInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                setBgPhoto(await createImageBitmap(f));
                setKind('photo');
              } catch {
                setError(t('This photo could not be read. Try another one.'));
              }
            }}
          />
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className="text-[13px] font-semibold mb-2">{t('Fix edges')}</legend>
          <div className="flex gap-2">
            {(
              [
                ['erase', t('Erase'), Eraser],
                ['restore', t('Restore'), Brush],
              ] as const
            ).map(([m, label, Icon]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={!ready}
                onClick={() => setMode(mode === m ? null : m)}
                className={`flex-1 min-h-10 rounded-full inline-flex items-center justify-center gap-1.5 text-sm font-medium border disabled:opacity-40 ${mode === m ? 'bg-ink text-on-ink border-transparent' : 'border-line-strong hover:bg-fill'}`}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          {mode && (
            <label className="flex flex-col gap-1 text-[13px] font-semibold">
              <span className="flex">
                <span className="flex-1">{t('Brush size')}</span>
                <span className="text-primary">{brush}%</span>
              </span>
              <input type="range" min={1} max={15} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="accent-[var(--primary)]" />
            </label>
          )}
          <div className="flex gap-1">
            <button type="button" disabled={!strokes.length} onClick={() => { setUndone((u) => [strokes[strokes.length - 1], ...u]); setStrokes((s) => s.slice(0, -1)); }} aria-label={t('Undo')} title={t('Undo')} className="size-10 rounded-full grid place-items-center hover:bg-fill disabled:opacity-30">
              <Undo2 size={18} aria-hidden="true" />
            </button>
            <button type="button" disabled={!undone.length} onClick={() => { setStrokes((s) => [...s, undone[0]]); setUndone((u) => u.slice(1)); }} aria-label={t('Redo')} title={t('Redo')} className="size-10 rounded-full grid place-items-center hover:bg-fill disabled:opacity-30">
              <Redo2 size={18} aria-hidden="true" />
            </button>
            <button type="button" disabled={!strokes.length} onClick={() => { setStrokes(() => []); setUndone([]); }} className="ms-auto min-h-10 px-3 rounded-full inline-flex items-center gap-1.5 text-[13px] font-medium hover:bg-fill disabled:opacity-30">
              <RotateCcw size={16} aria-hidden="true" />
              {t('Reset edges')}
            </button>
          </div>
        </fieldset>

        <p className="text-[12px] text-secondary">{t('Removed in your browser. Saves as {value}.', { value: kind === 'transparent' ? 'PNG' : 'JPG' })}</p>
        {error && (
          <p className="text-[13px] text-error" role="alert">
            {error}
          </p>
        )}
        {many ? (
          <div className="flex flex-col gap-2">
            <p className="text-[12px] text-secondary">{t('The background applies to every photo.')}</p>
            <Button disabled={saving || pending.length > 0 && !paused || !finished.length} aria-busy={saving} onClick={() => void downloadAll()} className="w-full">
              {t('Download all as ZIP ({count})', { count: finished.length })}
            </Button>
            <Button variant="secondary" disabled={!ready || saving} onClick={() => void save()} className="w-full">
              {t('Download this photo')}
            </Button>
          </div>
        ) : (
          <Button arrow disabled={!ready || saving} onClick={() => void save()} className="w-full">
            {t(tool.verb)}
          </Button>
        )}
      </aside>
    </div>
  );
}
