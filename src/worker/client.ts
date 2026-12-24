// Runs generation in a Worker, or in slices on the main thread. Both execute the same steps.

import { generateSteps } from "../generation/generate.ts";
import type { GenerationProgress, GenerationResult } from "../types.ts";

// Messages from the worker. A page always loads both files from the same build.
export type WorkerMessage =
  | ({ type: "progress" } & GenerationProgress)
  | { type: "done" | "failure"; result: GenerationResult }
  | { type: "crash"; message: string };

export function requestWorld(
  version: number,
  seed: number,
  onProgress: (p: GenerationProgress) => void,
) {
  let worker: Worker | null = null,
    cancelled = false;
  const promise = new Promise<GenerationResult>((resolve, reject) => {
    const inline = () => {
      const it = generateSteps(version, seed);
      const tick = () => {
        if (cancelled) return;
        try {
          const s = it.next();
          if (s.done) resolve(s.value);
          else {
            onProgress(s.value);
            setTimeout(tick, 0);
          }
        } catch (e) {
          reject(e);
        }
      };
      setTimeout(tick, 0);
    };
    let w: Worker;
    try {
      w = worker = new Worker(
        new URL("./generator.worker.ts", import.meta.url),
        { type: "module" },
      );
    } catch {
      inline();
      return;
    }
    let heard = false;
    w.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
      heard = true;
      if (data.type === "progress") onProgress(data);
      else {
        w.terminate();
        if (data.type === "crash") reject(new Error(data.message));
        else resolve(data.result);
      }
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      w.terminate();
      if (!heard && !cancelled) inline();
      else reject(new Error(e.message));
    };
    w.postMessage({ version, seed });
  });
  return {
    promise,
    cancel: () => {
      cancelled = true;
      worker?.terminate();
    },
  };
}
