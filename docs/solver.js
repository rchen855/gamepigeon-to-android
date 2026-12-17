// Finds every word a board holds, to show what was missed once a round is over.
import { touching } from './rules-more.js';

const SOLVE = {
  wh({ letters, w }) {
    const at = {};
    letters.forEach((l, i) => { if (l) (at[l] ??= []).push(i); });
    const walk = (word, path) => path.length === word.length
      || (at[word[path.length]] ?? []).some(i => !path.includes(i) && (!path.length || touching(path.at(-1), i, w)) && walk(word, [...path, i]));
    return word => walk(word, []);
  },
  an: ({ letters }) => word => {
    const left = [...letters];
    return word.length <= left.length && [...word].every(l => { const i = left.indexOf(l); if (i >= 0) left.splice(i, 1); return i >= 0; });
  },
  // A line crosses a block that lies along it whole, and takes one letter of a block
  // standing across it.
  wb({ blocks }) {
    const spell = (rest, down, used, room) => !rest || blocks.some((b, i) => !used.includes(i)
      && (b.s.length === 1 || !!b.down === down ? [b.s] : [...b.s]).some(bit => bit.length <= room && rest.startsWith(bit) && spell(rest.slice(bit.length), down, [...used, i], room - bit.length)));
    return word => spell(word, false, [], 8) || spell(word, true, [], 9);
  },
};
export function allWords(code, s, dictionary) {
  const fits = SOLVE[code](s), have = new Set(s.letters ?? s.blocks.flatMap(b => [...b.s]));
  return [...dictionary].filter(w => w.length >= 3 && w.length <= 9 && [...w].every(l => have.has(l)) && fits(w));
}
