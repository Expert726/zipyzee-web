// What src/lib/segment.ts (the page) and segment.worker.ts (the model) both need.
export const MODEL = 'onnx-community/ormbg-ONNX';
/** The model's input and mask are this wide and high. */
export const MASK_SIDE = 1024;

export type Stage = { kind: 'download' | 'prepare' | 'remove'; percent: number };
export type ToWorker = { id: number; rgba: Uint8ClampedArray };
export type FromWorker = { id: number } & ({ type: 'stage'; stage: Stage } | { type: 'mask'; alpha: Uint8ClampedArray } | { type: 'error' });
