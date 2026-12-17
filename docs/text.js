// Text mode: the other player needs no app, no link and no web page. They get the
// board drawn in emoji and answer with a number. All the rules run on this phone.
//
// The app user is always player 0 (orange); the friend texting back is player 1.
import { GAMES, seedOf } from './games.js';

const DISC = { null: '⚪', 0: '🟠', 1: '🔵' };
const key = n => `${n}️⃣`;
const range = n => Array.from({ length: n }, (_, i) => i);
const grid = (w, h, cell) => range(h).map(y => range(w).map(x => cell(y * w + x)).join(''));
// Boards whose squares are named by row then column get a digit on every line.
const numbered = rows => [`⬜${range(8).map(x => key(x + 1)).join('')}`, ...rows.map((r, y) => key(y + 1) + r)].join('\n');
const spot = i => `${(i >> 3) + 1}${i % 8 + 1}`;
const turned = i => 63 - i; // checkers is shown from the friend's side

// board(s): what the friend sees. ask(s): how to answer, using a move that is legal now.
// read(text): the move the text means, undefined if it is just chat.
const TEXT = {
  c4: {
    board: s => [range(7).map(c => key(c + 1)).join(''), ...grid(7, 6, i => DISC[s.board[i]])].join('\n'),
    ask: () => 'Reply with a column, 1 to 7.',
    read: t => /^[1-7]$/.test(t) ? t - 1 : undefined,
  },
  rv: {
    board: s => numbered(grid(8, 8, i => s.board[i] === null ? '🟩' : DISC[s.board[i]])),
    ask: s => `Reply row then column, like ${spot(GAMES.rv.legal(s)[0])}.`,
    read: t => /^[1-8][ ,]*[1-8]$/.test(t) ? (t[0] - 1) * 8 + (t.at(-1) - 1) : undefined,
  },
  ck: {
    board: s => numbered(grid(8, 8, v => {
      const i = turned(v), p = s.board[i];
      return p ? (p.king ? ['🔶', '🔷'] : ['🟠', '🔵'])[p.who] : (i % 8 + (i >> 3)) % 2 ? '⬛' : '⬜';
    })),
    ask(s) {
      const legal = GAMES.ck.legal(s), m = legal[0];
      const jump = legal.every(m => Math.abs((m >> 9) - ((m & 63) >> 3)) === 2);
      return `Reply from and to, row then column, like ${spot(turned(m >> 6))} ${spot(turned(m & 63))}.${jump ? ' You must jump.' : ''}`;
    },
    read(t) {
      const d = t.replace(/to|[^\d]/g, '');
      if (!/^[1-8]{4}$/.test(d) || !/^[\d ,>-]*(to)?[\d ,]*$/.test(t)) return undefined;
      const at = (r, c) => turned((r - 1) * 8 + (c - 1));
      return at(d[0], d[1]) * 64 + at(d[2], d[3]);
    },
  },
  mc: {
    // Both rows are laid out so the friend's pits sit at the bottom, left to right.
    board: s => `Me: ${s.pits.slice(0, 6).reverse().join(' ')}  (store ${s.pits[6]})\nYou: ${s.pits.slice(7, 13).join(' ')}  (store ${s.pits[13]})`,
    ask: () => 'Your pits are 1 to 6, left to right. Reply with one.',
    read: t => /^[1-6]$/.test(t) ? t - 1 : undefined,
  },
};
export const TEXT_GAMES = Object.keys(TEXT);

const clean = t => t.normalize('NFKC').replace(/[️⃣]/g, '').trim().toLowerCase().replace(/[.!]+$/, '');

// Returns a legal move, 'illegal' for something move-shaped, or null for chat.
export function readReply(code, state, text) {
  const move = TEXT[code].read(clean(text));
  if (move === undefined) return null;
  return GAMES[code].legal(state).includes(move) ? move : 'illegal';
}

// The text to send after the app user's turn.
export function writeTurn(code, states) {
  const s = states.at(-1), board = TEXT[code].board(s);
  const head = `${GAMES[code].name}${code === 'mc' ? '' : ' - you are 🔵'}`;
  if (s.winner !== null) {
    return `${head}\n${board}\n${s.winner === 'draw' ? "It's a draw!" : s.winner === 1 ? 'You win!' : 'I win!'}`;
  }
  const again = states.at(-2)?.turn === 1 ? 'You go again! ' : '';
  return `${head}\n${board}\n${again}${TEXT[code].ask(s)}`;
}

// One friend can have several games going. A reply belongs to the game whose
// board they were sent most recently. Returns changed games.
export function takeReplies(games, inbox, replay) {
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const changed = new Set(), now = g => replay(GAMES[g.code], g.moves, g.id ? seedOf(g.id) : 0).at(-1);
  for (const msg of [...inbox].sort((a, b) => a.at - b.at)) {
    const g = games
      .filter(g => g.text && g.name && same(g.name, msg.from) && g.sentAt && msg.at > g.sentAt && g.sent === g.moves.length)
      .sort((a, b) => b.sentAt - a.sentAt)
      .find(g => { const s = now(g); return s.winner === null && s.turn !== g.seat; });
    if (!g) continue;
    const move = readReply(g.code, now(g), msg.text);
    if (move === null) continue;
    if (move === 'illegal') g.oops = msg.text.trim().slice(0, 20);
    else { g.moves.push(move); delete g.oops; }
    changed.add(g);
  }
  return [...changed];
}
