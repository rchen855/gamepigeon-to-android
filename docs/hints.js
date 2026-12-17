// What a finger is over, before it lets go, and looking back at the last turn. These only
// show where a move would go, never whether it is a good one.
import { GAMES, GOMOKU_SIZE } from './games.js';

// ---- previews. Each returns a drawing to lay over the board while a finger is on `at`.
export const PREVIEW = {
  c4: (v, at, to) => `<rect x="${at * 10}" width="10" height="62" class="lane-glow"/><circle cx="${to.last % 7 * 10 + 5}" cy="${Math.floor(to.last / 7) * 10 + 6}" r="4" class="p${v.s.turn} ghost"/>`,
  db: () => '',
  rv: (v, at) => `<circle cx="${at % 8 * 10 + 5}" cy="${(at >> 3) * 10 + 5}" r="3.9" class="p${v.s.turn} ghost"/>`,
  gm(v, at) {
    const x = at % GOMOKU_SIZE * 10 + 5, y = Math.floor(at / GOMOKU_SIZE) * 10 + 5, end = GOMOKU_SIZE * 10;
    return `<path d="M${x} 0V${end}M0 ${y}H${end}" class="sight-line"/><circle cx="${x}" cy="${y}" r="4.3" class="p${v.s.turn} ghost"/>`;
  },
  mc: () => '',
};
export const after = (code, s, at) => GAMES[code].apply(s, at);

// ---- looking back. `states` runs from the start of the game to what is on screen.
// How many of the newest moves belong to whoever moved last.
export function lastRun(states) {
  let n = states.length - 1;
  if (n < 1) return 0;
  const who = states[n - 1].turn;
  while (n > 0 && states[n - 1].turn === who) n--;
  return n;
}
