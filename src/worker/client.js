// Runs generation in a Worker, or in slices on the main thread. Both execute the same steps.
import { generateSteps } from '../generation/generate.js';

export function requestWorld(version, seed, onProgress) {
  let worker = null, cancelled = false;
  const promise = new Promise((resolve, reject) => {
    const inline = () => {
      const it = generateSteps(version, seed);
      const tick = () => {
        if (cancelled) return;
        try { const s = it.next(); if (s.done) resolve(s.value); else { onProgress(s.value); setTimeout(tick, 0); } } catch (e) { reject(e); }
      };
      setTimeout(tick, 0);
    };
    try { worker = new Worker(new URL('./generator.worker.js', import.meta.url), { type: 'module' }); } catch { inline(); return; }
    let heard = false;
    worker.onmessage = ({ data }) => {
      heard = true;
      if (data.type === 'progress') onProgress(data);
      else { worker.terminate(); if (data.type === 'crash') reject(new Error(data.message)); else resolve(data.result); }
    };
    worker.onerror = (e) => { e.preventDefault?.(); worker.terminate(); if (!heard && !cancelled) inline(); else reject(new Error(e.message)); };
    worker.postMessage({ version, seed });
  });
  return { promise, cancel: () => { cancelled = true; worker?.terminate(); } };
}
