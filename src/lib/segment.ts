'use client';
// The subject in a photo (the app's Segmenter, ML Kit there), in the browser: ormbg (Apache-2.0, an ISNet model made
// for background removal; onnx-community/ormbg-ONNX), run by transformers.js (Apache-2.0) in a worker
// (segment.worker.ts) on WebGPU or WebAssembly. Downloaded from Hugging Face on first use and kept by the browser; the
// photo never leaves the page. The photo is shrunk to the model's size first, and the mask is then stretched back over
// the full photo.
//
// Was BiRefNet lite (2026-11-07, 115 MB): ~16 s per photo on one CPU core, it failed on WebGPU ("Too many storage
// buffers in shader") and ran out of WebAssembly memory on several cores (std::bad_alloc).
import { t, type Translate } from '@/i18n';
import { ToolError } from '@/tools/types';
import { MASK_SIDE, type FromWorker, type Stage, type ToWorker } from './segmentShared';

export type { Stage };

/** Thrown to whoever was waiting when cancelSubject() ends the work. */
export class SubjectCancelled extends ToolError {}

type Job = { resolve: (alpha: Uint8ClampedArray) => void; reject: (e: Error) => void; onStage?: (s: Stage) => void };
const jobs = new Map<number, Job>();
let worker: Worker | null = null;
let lastId = 0;

function failure() {
  return new ToolError(navigator.onLine ? t('Couldn\'t find the subject in this photo. Try another one.') : t('The background tool is downloading (one time). Stay online for a minute, then try again.'));
}

/** Ends the worker (and with it the download or the model's run); every waiting photo gets `error`. */
function stop(error: () => Error) {
  worker?.terminate();
  worker = null;
  const waiting = [...jobs.values()];
  jobs.clear();
  waiting.forEach((j) => j.reject(error()));
}

export const cancelSubject = () => stop(() => new SubjectCancelled('cancelled'));

/** Leaving a tool: ends work in progress. An idle worker stays, with its model, so the next photo starts at once. */
export function stopSubjectWork() {
  if (jobs.size) cancelSubject();
}

function start(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./segment.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    const job = jobs.get(m.id);
    if (!job) return;
    if (m.type === 'stage') return job.onStage?.(m.stage);
    jobs.delete(m.id);
    if (m.type === 'mask') job.resolve(m.alpha);
    else job.reject(failure());
  };
  worker.onerror = (e) => {
    console.error(e.message || 'the background worker could not start');
    stop(failure);
  };
  return worker;
}

/** The status line for a stage. */
export function stageLabel(t: Translate, s: Stage): string {
  if (s.kind === 'download') return `${t('Downloading the background tool (one time only)…')} ${s.percent}%`;
  return s.kind === 'prepare' ? t('Preparing the background tool…') : t('Removing the background…');
}

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** The model-sized mask stretched to the photo's size, one byte per pixel. */
function stretch(alpha: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const small = canvas(MASK_SIDE, MASK_SIDE);
  const sg = small.getContext('2d')!;
  const px = sg.createImageData(MASK_SIDE, MASK_SIDE);
  for (let i = 0; i < alpha.length; i++) {
    px.data[i * 4] = alpha[i];
    px.data[i * 4 + 3] = 255;
  }
  sg.putImageData(px, 0, 0);
  const big = canvas(w, h);
  const bg = big.getContext('2d', { willReadFrequently: true })!;
  bg.imageSmoothingQuality = 'high';
  bg.drawImage(small, 0, 0, w, h);
  const data = bg.getImageData(0, 0, w, h).data;
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4];
  small.width = small.height = big.width = big.height = 0;
  return out;
}

/**
 * The subject's mask for a photo: one byte per pixel (0-255), the photo's size. `signal`: a tool's Cancel button
 * (ToolFlow), which ends the work like cancelSubject().
 */
export async function subjectMask(img: ImageBitmap | HTMLCanvasElement, onStage?: (s: Stage) => void, signal?: { cancelled: boolean }): Promise<Uint8ClampedArray> {
  const small = canvas(MASK_SIDE, MASK_SIDE);
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, MASK_SIDE, MASK_SIDE);
  const rgba = g.getImageData(0, 0, MASK_SIDE, MASK_SIDE).data;
  small.width = small.height = 0;
  const { width, height } = img;

  const id = ++lastId;
  const watch = signal && setInterval(() => signal.cancelled && cancelSubject(), 100);
  try {
    const alpha = await new Promise<Uint8ClampedArray>((resolve, reject) => {
      jobs.set(id, { resolve, reject, onStage });
      start().postMessage({ id, rgba } satisfies ToWorker, [rgba.buffer]);
    });
    return stretch(alpha, width, height);
  } finally {
    if (watch) clearInterval(watch);
  }
}
