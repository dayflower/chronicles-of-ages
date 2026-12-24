import { generateSteps } from "../generation/generate.ts";
import type { WorkerMessage } from "./client.ts";

const post = (m: WorkerMessage) => self.postMessage(m);
self.onmessage = ({
  data,
}: MessageEvent<{ version: number; seed: number }>) => {
  try {
    const it = generateSteps(data.version, data.seed);
    for (;;) {
      const s = it.next();
      if (s.done) {
        post({ type: s.value.ok ? "done" : "failure", result: s.value });
        return;
      }
      post({ type: "progress", ...s.value });
    }
  } catch (e) {
    post({
      type: "crash",
      message: String(e instanceof Error ? (e.stack ?? e) : e),
    });
  }
};
