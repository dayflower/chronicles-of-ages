// Minimal Japanese conjugation. Verbs are written in dictionary form with a class.
const ROWS = {
  う: ['わ', 'い', 'っ'], く: ['か', 'き', 'い'], ぐ: ['が', 'ぎ', 'い'], す: ['さ', 'し', 'し'], つ: ['た', 'ち', 'っ'],
  ぬ: ['な', 'に', 'ん'], ぶ: ['ば', 'び', 'ん'], む: ['ま', 'み', 'ん'], る: ['ら', 'り', 'っ'],
};
const VOICED = 'ぐぬぶむ';
// cls: 1 = ichidan, 5 = godan, s = suru
export function conjugate(verb, cls, form) {
  if (cls === 's') {
    const stem = verb.slice(0, -2);
    return stem + { dict: 'する', past: 'した', te: 'して', neg: 'しない', stem: 'し', passive: 'された', passiveTe: 'されて', want: 'したい', cause: 'させる' }[form];
  }
  const stem = verb.slice(0, -1), last = verb.at(-1);
  if (cls === 1) return stem + { dict: 'る', past: 'た', te: 'て', neg: 'ない', stem: '', passive: 'られた', passiveTe: 'られて', want: 'たい', cause: 'させる' }[form];
  const [a, i, o] = ROWS[last];
  const onbin = verb.endsWith('行く') ? 'っ' : o;
  const v = VOICED.includes(last);
  return stem + { dict: last, past: onbin + (v ? 'だ' : 'た'), te: onbin + (v ? 'で' : 'て'), neg: `${a}ない`, stem: i, passive: `${a}れた`, passiveTe: `${a}れて`, want: `${i}たい`, cause: `${a}せる` }[form];
}
export const V = (verb, cls) => (form = 'dict') => conjugate(verb, cls, form);
export const sentence = (s) => (/[。！？」]$/.test(s) ? s : `${s}。`);
