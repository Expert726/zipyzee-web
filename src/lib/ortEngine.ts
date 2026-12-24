// transformers.js fetches ONNX Runtime's WebAssembly from jsDelivr by default, and failed to keep a copy of it
// ("Failed to cache ort-wasm-simd-threaded.asyncify.wasm"). This site serves the same files itself from /ort
// (scripts/copy-pdfjs.mjs), so they're cached like any other file.
type Env = { backends: { onnx: { wasm?: { wasmPaths?: unknown } } } };

/** Call right after importing transformers.js, before loading a model. Keeps the build it picked for this browser. */
export function serveEngineFromHere(env: Env) {
  const wasm = env.backends.onnx.wasm;
  const paths = wasm?.wasmPaths as { mjs?: string; wasm?: string } | undefined;
  if (!wasm || !paths?.mjs || !paths.wasm) return;
  const own = (url: string) => `${location.origin}/ort/${url.slice(url.lastIndexOf('/') + 1)}`;
  wasm.wasmPaths = { mjs: own(paths.mjs), wasm: own(paths.wasm) };
}
