// transformers.js fetches ONNX Runtime's WebAssembly (26 MB) from jsDelivr and saves a copy by streaming the response
// into Cache Storage. On the live server that save fails ("Cache.put() encountered a network error"), so the file was
// fetched again while the person waited on "Preparing". Instead: this site serves the files from /ort
// (scripts/copy-pdfjs.mjs), and we read the whole engine first, then save those bytes, and hand them to the runtime.
type Env = { useWasmCache?: boolean; backends: { onnx: { wasm?: { wasmPaths?: unknown; wasmBinary?: ArrayBuffer }; versions?: { web?: string } } } };

const CACHE = 'zipyzee-engine';

async function engineBytes(url: string, key: string): Promise<ArrayBuffer> {
  const cache = typeof caches === 'undefined' ? undefined : await caches.open(CACHE).catch(() => undefined);
  const kept = await cache?.match(key);
  if (kept) return kept.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`engine ${res.status}`);
  const bytes = await res.arrayBuffer();
  // not waited for: the model can start while the copy is written
  void cache?.put(key, new Response(bytes.slice(0), { headers: { 'content-type': 'application/wasm' } })).catch((e) => console.warn('[engine] could not be saved', e));
  return bytes;
}

/** Call right after importing transformers.js, before loading a model. Keeps the build it picked for this browser. */
export async function serveEngineFromHere(env: Env) {
  const wasm = env.backends.onnx.wasm;
  const paths = wasm?.wasmPaths as { mjs?: string; wasm?: string } | undefined;
  if (!wasm || !paths?.mjs || !paths.wasm) return;
  const own = (url: string) => `${location.origin}/ort/${url.slice(url.lastIndexOf('/') + 1)}`;
  const file = own(paths.wasm);
  env.useWasmCache = false;
  wasm.wasmPaths = { mjs: own(paths.mjs), wasm: file };
  if (wasm.wasmBinary) return;
  try {
    // the version in the key: a new release of the runtime gets a new copy
    wasm.wasmBinary = await engineBytes(file, `${file}?v=${env.backends.onnx.versions?.web ?? ''}`);
  } catch (e) {
    console.warn('[engine] the runtime will fetch it itself', e);
  }
}
