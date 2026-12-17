// The small helps around a game: previews under the finger, what happened before, and
// what would finish a leg of darts. Nothing here changes a rule.
import { GAMES, GOMOKU_SIZE } from './games.js';

// ---- previews. Each returns a drawing to lay over the board while a finger is on `at`.
const pitSpot = (i, seat) => i % 7 === 6 ? [i === seat * 7 + 6 ? 91 : 9, 27]
  : i >= seat * 7 && i < seat * 7 + 6 ? [21 + (i - seat * 7) * 11.6, 37] : [21 + (5 - i % 7) * 11.6, 17];
export const PREVIEW = {
  c4: (v, at, to) => `<rect x="${at * 10}" width="10" height="62" class="lane-glow"/><circle cx="${to.last % 7 * 10 + 5}" cy="${Math.floor(to.last / 7) * 10 + 6}" r="4" class="p${v.s.turn} ghost"/>`,
  db: () => '',
  rv: (v, at, to) => `<circle cx="${at % 8 * 10 + 5}" cy="${(at >> 3) * 10 + 5}" r="3.9" class="p${v.s.turn} ghost"/>${to.flipped.map(i => `<circle cx="${i % 8 * 10 + 5}" cy="${(i >> 3) * 10 + 5}" r="4.3" class="ring"/>`).join('')}`,
  gm(v, at) {
    const x = at % GOMOKU_SIZE * 10 + 5, y = Math.floor(at / GOMOKU_SIZE) * 10 + 5, end = GOMOKU_SIZE * 10;
    return `<path d="M${x} 0V${end}M0 ${y}H${end}" class="sight-line"/><circle cx="${x}" cy="${y}" r="4.3" class="p${v.s.turn} ghost"/>`;
  },
  // Where the last seed ends up, and what that is worth.
  mc(v, at, to) {
    const { s, seat } = v, end = to.laps.at(-1).at(-1), [x, y] = pitSpot(end, seat), store = end % 7 === 6;
    const gain = to.took ? `Captures ${to.took}` : to.turn === s.turn && to.winner === null ? 'Free turn' : s.avalanche && to.laps.length > 1 ? `${to.laps.length} laps` : '';
    return `${store ? `<rect x="${x - 6}" y="10" width="12" height="34" rx="6" class="ring"/>` : `<circle cx="${x}" cy="${y}" r="6" class="ring"/>`}${gain ? `<text x="50" y="28.6" class="gain">${gain}</text>` : ''}`;
  },
};
export const after = (code, s, at) => GAMES[code].apply(s, at);

// ---- darts: the easiest way to land on exactly zero, as names, or null. Plain numbers
// are far easier to hit than the thin rings, so 20 then 20 beats Double 20.
const some = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
const TARGETS = [
  ...some(20, n => ({ pts: n, name: `${n}`, cost: 10 })), { pts: 25, name: '25', cost: 24 },
  ...some(20, n => ({ pts: 2 * n, name: `Double ${n}`, cost: 25 })), ...some(20, n => ({ pts: 3 * n, name: `Triple ${n}`, cost: 25 })), { pts: 50, name: 'Bullseye', cost: 40 },
].sort((a, b) => b.pts - a.pts);
export function checkout(left, darts) {
  if (!darts || left <= 0) return null;
  let best = null;
  for (const t of TARGETS) {
    if (t.pts > left || (best && t.cost >= best.cost)) continue;
    const rest = t.pts === left ? { cost: 0, names: [] } : checkout(left - t.pts, darts - 1);
    if (rest && (!best || t.cost + rest.cost < best.cost)) best = { cost: t.cost + rest.cost, names: [t.name, ...rest.names] };
  }
  return best;
}

// ---- looking back. `states` runs from the start of the game to what is on screen.
export const lastWhere = (states, test) => { for (let i = (states?.length ?? 0) - 1; i >= 0; i--) if (test(states[i], i)) return states[i]; return null; };
// How many of the newest moves belong to whoever moved last.
export function lastRun(states) {
  let n = states.length - 1;
  if (n < 1) return 0;
  const who = states[n - 1].turn;
  while (n > 0 && states[n - 1].turn === who) n--;
  return n;
}
