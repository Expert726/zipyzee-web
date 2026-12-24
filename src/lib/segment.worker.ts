// The background model, off the page's thread (src/lib/segment.ts starts this): the page stays responsive while it
// works, and Cancel stops it for real by ending the worker. ormbg takes the photo at 1024 x 1024 and answers with a
// mask the same size. WebGPU when the browser has it with 16-bit support (the fp16 model, 88 MB), else
// WebAssembly (the 8-bit model, 44 MB); if WebGPU fails at any step it carries on with WebAssembly.
import { serveEngineFromHere } from './ortEngine';
import { MASK_SIDE, MODEL, type FromWorker, type ToWorker } from './segmentShared';

type Tensor = { data: ArrayLike<number> };
type Loaded = { device: 'webgpu' | 'wasm'; mask: (rgba: Uint8ClampedArray) => Promise<Uint8ClampedArray>; dispose: () => Promise<unknown> };

const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

let loading: Promise<Loaded> | null = null;
/** Set once WebGPU has failed here, so it isn't tried again. */
let gpuBroken = false;

/** How long a step took, in the console: says where the time goes if a photo is ever slow. */
async function timed<T>(step: string, run: () => Promise<T>): Promise<T> {
  const began = performance.now();
  const value = await run();
  console.info(`[segment] ${step}: ${((performance.now() - began) / 1000).toFixed(1)} s`);
  return value;
}

async function pickDevice(): Promise<'webgpu' | 'wasm'> {
  const wasm = (why: string) => {
    console.info(`[segment] using WebAssembly: ${why}`);
    return 'wasm' as const;
  };
  if (gpuBroken) return wasm('WebGPU failed earlier');
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
    if (!gpu) return wasm('this browser has no WebGPU');
    const adapter = await gpu.requestAdapter();
    if (!adapter) return wasm('WebGPU gave no graphics adapter');
    return adapter.features.has('shader-f16') ? 'webgpu' : wasm('the graphics adapter has no 16-bit support');
  } catch (e) {
    return wasm(`WebGPU could not be asked (${e})`);
  }
}

async function load(id: number): Promise<Loaded> {
  const tf = await import('@huggingface/transformers');
  await timed('engine file', () => serveEngineFromHere(tf.env as never));
  const device = await timed('choosing the engine', pickDevice);
  const dtype = device === 'webgpu' ? 'fp16' : 'q8';
  const file = `https://huggingface.co/${MODEL}/resolve/main/onnx/model_${device === 'webgpu' ? 'fp16' : 'quantized'}.onnx`;
  const kept = await caches.open('transformers-cache').then((c) => c.match(file)).catch(() => undefined);
  post({ id, type: 'stage', stage: { kind: kept ? 'prepare' : 'download', percent: 0 } });
  let shown = -1;
  const progress_callback = (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (kept || p.status !== 'progress' || !p.file?.endsWith('.onnx') || !p.total) return;
    const percent = Math.round(((p.loaded ?? 0) / p.total) * 100);
    if (percent === shown) return;
    shown = percent;
    post({ id, type: 'stage', stage: percent >= 100 ? { kind: 'prepare', percent: 0 } : { kind: 'download', percent } });
  };
  try {
    const model = await timed(`model on ${device}`, () => tf.AutoModel.from_pretrained(MODEL, { dtype, device, progress_callback }));
    const processor = await timed('processor', () => tf.AutoProcessor.from_pretrained(MODEL, {}));
    const run = model as unknown as (inputs: Record<string, unknown>) => Promise<Record<string, Tensor>>;
    return {
      device,
      dispose: () => model.dispose(),
      async mask(rgba) {
        const raw = new tf.RawImage(rgba, MASK_SIDE, MASK_SIDE, 4).rgb();
        const { pixel_values } = (await processor(raw)) as { pixel_values: unknown };
        const out = await run({ pixel_values });
        // alphas: 0-1 already (no sigmoid needed), one value per pixel
        const alphas = (out.alphas ?? Object.values(out)[0]).data;
        const alpha = new Uint8ClampedArray(MASK_SIDE * MASK_SIDE);
        for (let i = 0; i < alpha.length; i++) {
          if (!Number.isFinite(alphas[i])) throw new Error('the model answered with no numbers');
          alpha[i] = alphas[i] * 255;
        }
        return alpha;
      },
    };
  } catch (e) {
    if (device !== 'webgpu') throw e;
    console.warn('[segment] WebGPU failed, using WebAssembly', e);
    gpuBroken = true;
    return load(id);
  }
}

async function cut(id: number, rgba: Uint8ClampedArray): Promise<Uint8ClampedArray> {
  loading ??= load(id);
  const model = await loading;
  post({ id, type: 'stage', stage: { kind: 'remove', percent: 0 } });
  try {
    const alpha = await timed(`ormbg on ${model.device}`, () => model.mask(rgba));
    return alpha;
  } catch (e) {
    if (model.device !== 'webgpu') throw e;
    console.warn('[segment] WebGPU failed, using WebAssembly', e);
    gpuBroken = true;
    loading = null;
    await model.dispose().catch(() => {});
    return cut(id, rgba);
  }
}

// one photo at a time: the model has one session
let queue: Promise<unknown> = Promise.resolve();

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const { id, rgba } = e.data;
  queue = queue.then(async () => {
    try {
      const alpha = await cut(id, rgba);
      post({ id, type: 'mask', alpha }, [alpha.buffer]);
    } catch (err) {
      loading = null;
      console.error(err);
      post({ id, type: 'error' });
    }
  });
};
