// Differences between a normal web page and the sandboxed claude.ai artifact frame.
import { h } from './dom.js';

export const hosted = () => typeof globalThis.claude?.use === 'function';

// Returns true once the file was handed over, false when this view cannot save files.
export async function saveFile(filename, text) {
  if (hosted()) {
    const downloads = await globalThis.claude.use('downloads').catch(() => null);
    if (!downloads) return false;
    try { await downloads.save({ filename, data: new Blob([text], { type: 'application/json' }) }); return true; } catch { return false; }
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: filename });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
