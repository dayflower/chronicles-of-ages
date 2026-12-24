import { generateSteps } from '../generation/generate.js';

self.onmessage = ({ data }) => {
  try {
    const it = generateSteps(data.version, data.seed);
    for (;;) {
      const s = it.next();
      if (s.done) { self.postMessage({ type: s.value.ok ? 'done' : 'failure', result: s.value }); return; }
      self.postMessage({ type: 'progress', ...s.value });
    }
  } catch (e) { self.postMessage({ type: 'crash', message: String(e?.stack ?? e) }); }
};
