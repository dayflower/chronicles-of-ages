// World-specific tones. The context starts only after a user gesture.
let ctx = null, voice = null, muted = false;
export const setVoice = (a) => { voice = a; };
export const setMuted = (m) => { muted = m; };
export function unlock() { if (!ctx && 'AudioContext' in globalThis) { try { ctx = new AudioContext(); } catch { ctx = null; } } ctx?.resume?.().catch(() => {}); }
const CUES = { tap: [[0, 0, 0.5]], move: [[0, 0, 0.8], [2, 0.09, 0.8]], change: [[0, 0, 1], [2, 0.1, 1], [4, 0.2, 1.4]], play: [[3, 0, 0.6]], hurt: [[0, 0, 0.9, -12]], win: [[0, 0, 1], [2, 0.12, 1], [3, 0.24, 1], [4, 0.36, 2]], lose: [[2, 0, 1, -12], [0, 0.2, 1.8, -12]], error: [[1, 0, 0.4, -12]] };
export function cue(name) {
  if (!ctx || !voice || muted) return;
  for (const [step, delay, length, shift = 0] of CUES[name] ?? CUES.tap) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = voice.wave; o.frequency.value = voice.root * 2 ** ((voice.scale[step] + shift + 12) / 12);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(['square', 'sawtooth'].includes(voice.wave) ? 0.035 : 0.085, t + voice.attack); g.gain.exponentialRampToValueAtTime(0.0001, t + voice.attack + voice.release * length);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + voice.attack + voice.release * length + 0.05);
  }
}
