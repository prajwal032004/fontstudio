/// <reference lib="webworker" />

import {
  detectCharacters,
  preprocessImageData,
  type PreprocessOptions,
} from "@/lib/image-processing/vision";

export type TraceWorkerRequest = {
  id: number;
  rgba: ArrayBuffer;
  width: number;
  height: number;
  opts: PreprocessOptions;
  detect: boolean;
};

export type TraceWorkerResponse = {
  id: number;
  width: number;
  height: number;
  binary: ArrayBuffer;
  previewRgba: ArrayBuffer;
  estimatedSkewDeg: number;
  regions?: ReturnType<typeof detectCharacters>;
};

self.onmessage = (e: MessageEvent<TraceWorkerRequest>) => {
  const { id, rgba, width, height, opts, detect } = e.data;
  const res = preprocessImageData(new Uint8ClampedArray(rgba), width, height, opts);
  const regions = detect ? detectCharacters(res.binary, res.width, res.height) : undefined;
  const msg: TraceWorkerResponse = {
    id,
    width: res.width,
    height: res.height,
    binary: res.binary.buffer as ArrayBuffer,
    previewRgba: res.previewRgba.buffer as ArrayBuffer,
    estimatedSkewDeg: res.estimatedSkewDeg,
    regions,
  };
  self.postMessage(msg, [msg.binary, msg.previewRgba]);
};
