// Rules for Sea Battle, Filler, Crazy 8 and the word games.
import { random, shuffle } from './rules-action.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const byScore = (a, b) => a === b ? 'draw' : a > b ? 0 : 1;

// ================================================================ Sea Battle
export const FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
// A ship is its first square, plus 100 when it points down.
export const shipCells = (m, size) => range(size).map(i => m % 100 + i * (m >= 100 ? 10 : 1));
const around = c => {
  const x = c % 10, y = Math.floor(c / 10), out = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    if (x + dx >= 0 && x + dx < 10 && y + dy >= 0 && y + dy < 10) out.push((y + dy) * 10 + x + dx);
  }
  return out;
};
function berths(ships) { // where the next ship may go: on the board, touching nothing
  const size = FLEET[ships.length], taken = new Set(ships.flat().flatMap(around)), out = [];
  for (let m = 0; m < 200; m++) {
    const x = m % 10, y = Math.floor(m % 100 / 10);
    if (m >= 100 ? y + size > 10 || size === 1 : x + size > 10) continue;
    if (shipCells(m, size).every(c => !taken.has(c))) out.push(m);
  }
  return out;
}
// A full random fleet, as moves. Starts over on the rare layout with no room left.
export function randomFleet(rnd) {
  for (;;) {
    const ships = [], moves = [];
    while (ships.length < FLEET.length) {
      const free = berths(ships);
      if (!free.length) break;
      const m = free[Math.floor(rnd() * free.length)];
      moves.push(m); ships.push(shipCells(m, FLEET[ships.length]));
    }
    if (moves.length === FLEET.length) return moves;
  }
}
export const isSunk = (s, p, ship) => ship.every(c => s.seen[p][c] === 'hit');
export const seaBattle = {
  name: 'Sea Battle', width: 2, undo: false,
  // seen[p] is what has been shot at in player p's water
  init: () => ({ turn: 0, winner: null, ships: [[], []], seen: [Array(100).fill(null), Array(100).fill(null)], last: null }),
  legal: s => s.ships[s.turn].length < FLEET.length ? berths(s.ships[s.turn])
    : range(100).filter(c => s.seen[other(s.turn)][c] === null),
  apply(s, m) {
    const me = s.turn, foe = other(me);
    if (s.ships[me].length < FLEET.length) {
      const ships = s.ships.map((l, p) => p === me ? [...l, shipCells(m, FLEET[l.length])] : l);
      // Player 0 sends a fleet; player 1 answers with a fleet and the first shots.
      return { ...s, ships, turn: me === 0 && ships[0].length === FLEET.length ? 1 : me, last: null };
    }
    const seen = s.seen.map(l => l.slice()), ship = s.ships[foe].find(cells => cells.includes(m));
    seen[foe][m] = ship ? 'hit' : 'miss';
    const next = { ...s, seen, turn: ship ? me : foe, last: m };
    if (ship && isSunk(next, foe, ship)) {
      for (const c of ship.flatMap(around)) seen[foe][c] ??= 'miss'; // ships never touch
      if (s.ships[foe].every(sh => isSunk(next, foe, sh))) next.winner = me;
    }
    return next;
  },
};

// ================================================================ Filler
export const FILL = { w: 8, h: 7, colors: 6 };
const START = [FILL.w * (FILL.h - 1), FILL.w - 1]; // bottom left, top right
const beside = c => {
  const x = c % FILL.w, out = [];
  if (x > 0) out.push(c - 1);
  if (x < FILL.w - 1) out.push(c + 1);
  if (c >= FILL.w) out.push(c - FILL.w);
  if (c < FILL.w * (FILL.h - 1)) out.push(c + FILL.w);
  return out;
};
function spread(cells, owner, p) {
  const todo = range(cells.length).filter(c => owner[c] === p), color = cells[START[p]];
  while (todo.length) for (const n of beside(todo.pop())) if (owner[n] === null && cells[n] === color) { owner[n] = p; todo.push(n); }
}
export const held = (s, p) => s.owner.filter(o => o === p).length;
export const filler = {
  name: 'Filler', width: 1, undo: true,
  init(seed = 0) {
    const rnd = random(seed + 21), cells = [];
    for (let c = 0; c < FILL.w * FILL.h; c++) {
      let color;
      // No two neighbours match at the start, and the corners differ.
      do color = Math.floor(rnd() * FILL.colors);
      while (beside(c).some(n => n < c && cells[n] === color) || (c === START[0] && color === cells[START[1]]));
      cells.push(color);
    }
    const owner = cells.map(() => null);
    START.forEach((c, p) => { owner[c] = p; });
    return { turn: 0, winner: null, cells, owner, idle: 0, last: null };
  },
  legal: s => range(FILL.colors).filter(c => c !== s.cells[START[0]] && c !== s.cells[START[1]]),
  apply(s, color) {
    const owner = s.owner.slice(), cells = s.cells.map((c, i) => owner[i] === s.turn ? color : c);
    spread(cells, owner, s.turn);
    const next = { turn: other(s.turn), winner: null, cells, owner, last: color };
    next.idle = held(next, s.turn) > held(s, s.turn) ? 0 : s.idle + 1;
    if (!owner.includes(null) || next.idle >= 12) next.winner = byScore(held(next, 0), held(next, 1));
    return next;
  },
};

// ================================================================ Crazy 8
// Card = rank * 4 + suit. Rank 0 is the ace, 7 the eight.
export const rankOf = c => c >> 2, suitOf = c => c & 3;
export const DRAW = 60, PASS = 61;
const EIGHT = 7, TWO = 1, QUEEN = 11;
const fits = (s, c) => rankOf(c) === EIGHT || suitOf(c) === s.suit || rankOf(c) === rankOf(s.top);
function take(s, hands, who, n) { // moves n cards from the pile; changes s.pile and s.used
  for (; n > 0; n--) {
    if (!s.pile.length) {
      s.pile = shuffle(s.used, random(s.seed + 77 + ++s.deals));
      s.used = [];
    }
    if (!s.pile.length) return false;
    hands[who].push(s.pile.pop());
  }
  return true;
}
export const crazy8 = {
  name: 'Crazy 8', width: 2, undo: false,
  init(seed = 0) {
    const deck = shuffle(range(52), random(seed + 33)), hands = [deck.splice(0, 7), deck.splice(0, 7)];
    const at = deck.findIndex(c => rankOf(c) !== EIGHT), [top] = deck.splice(at, 1);
    return { turn: 0, winner: null, seed, deals: 0, hands, pile: deck, used: [], top, suit: suitOf(top), drew: false, stuck: 0, last: null };
  },
  // An eight is played as card + 64 * the suit it calls.
  legal(s) {
    const plays = s.hands[s.turn].filter(c => fits(s, c)).flatMap(c => rankOf(c) === EIGHT ? range(4).map(q => c + 64 * q) : [c]);
    return s.drew ? [...plays, PASS] : plays.length ? plays : [DRAW];
  },
  apply(s, m) {
    const me = s.turn, foe = other(me), hands = s.hands.map(h => h.slice()), next = { ...s, hands, pile: s.pile.slice(), used: s.used.slice(), drew: false, last: m };
    if (m === PASS) return { ...next, turn: foe };
    if (m === DRAW) {
      if (!take(next, hands, me, 1)) { // no cards anywhere: skip, and stop when neither side can move
        next.stuck = s.stuck + 1;
        if (next.stuck === 2) next.winner = byScore(hands[1].length, hands[0].length);
        return { ...next, turn: foe };
      }
      next.drew = fits(s, hands[me].at(-1));
      return { ...next, stuck: 0, turn: next.drew ? me : foe };
    }
    const card = m & 63, rank = rankOf(card);
    hands[me].splice(hands[me].indexOf(card), 1);
    Object.assign(next, { top: card, suit: rank === EIGHT ? m >> 6 : suitOf(card), stuck: 0 });
    next.used.push(s.top);
    if (!hands[me].length) return { ...next, winner: me };
    if (rank === TWO) take(next, hands, foe, 2);
    return { ...next, turn: rank === TWO || rank === QUEEN ? me : foe }; // twos and queens skip the other player
  },
};

// ================================================================ words
export const ROUND_SECONDS = 80;
const POINTS = [0, 0, 0, 100, 400, 800, 1400, 1800, 2200, 2600];
export const wordPoints = w => POINTS[Math.min(w.length, 9)];
export const wordScore = (s, p) => s.words[p].reduce((n, w) => n + wordPoints(w), 0);
const finish = s => s.turn === 0 ? { ...s, turn: 1, path: [], last: null }
  : { ...s, path: [], last: null, winner: byScore(wordScore(s, 0), wordScore(s, 1)) };
const addWord = (s, w) => ({ ...s, path: [], words: s.words.map((l, p) => p === s.turn ? [...l, w] : l), last: w });

// Word Hunt and Anagrams: a word is the tiles it uses, then END. DONE is the buzzer.
// The rules check the tiles; the dictionary is checked on the phone that plays.
export const END = 16, DONE = 17;
const spell = s => s.path.map(i => s.letters[i]).join('');
const tiles = (name, letters, joined) => ({
  name, width: 1, undo: false,
  init: (seed = 0) => ({ turn: 0, winner: null, letters: letters(random(seed + 41)), path: [], words: [[], []], last: null }),
  legal(s) {
    const open = range(s.letters.length).filter(i => !s.path.includes(i) && (!s.path.length || joined(s.path.at(-1), i)));
    if (!s.path.length) return s.words[s.turn].length < 200 ? [...open, DONE] : [DONE];
    // A path that cannot become a new word is dropped by ending it.
    return s.path.length >= 3 || !open.length ? [...open, END] : open;
  },
  apply(s, m) {
    if (m === DONE) return finish(s);
    if (m !== END) return { ...s, path: [...s.path, m], last: null };
    const w = spell(s);
    return w.length < 3 || s.words[s.turn].includes(w) ? { ...s, path: [], last: null } : addWord(s, w);
  },
});
// The sixteen dice of a classic word-grid, weighted towards words that exist.
const DICE = ['aaeegn', 'abbjoo', 'achops', 'affkps', 'aoottw', 'cimotu', 'deilrx', 'delrvy', 'distty', 'eeghnw', 'eeinsu', 'ehrtvw', 'eiosst', 'elrtty', 'himnsu', 'hlnnrz'];
export const touching = (a, b) => Math.max(Math.abs(a % 4 - b % 4), Math.abs((a >> 2) - (b >> 2))) === 1;
export const wordHunt = tiles('Word Hunt', rnd => shuffle(DICE, rnd).map(d => d[Math.floor(rnd() * 6)]), touching);

// Six-letter words that hide plenty of shorter ones.
const SIXES = ('tested renter cosset broken dashes rescue action dealer rebate things thinks closet relate orange garden remain course singer points '
  + 'stolen retain lesion tirade planet search parted sorted listen trains shared stripe spread trades crates master tables alters staple tapers').split(' ');
export const anagrams = tiles('Anagrams', rnd => shuffle([...SIXES[Math.floor(rnd() * SIXES.length)]], rnd), () => true);

// Word Bites: blocks of one or two letters are pushed together to make words. The
// link carries the letters of each word, 0 to 25.
export const BITE_END = 26, BITE_DONE = 27;
const letter = m => String.fromCharCode(97 + m);
export const wordBites = {
  name: 'Word Bites', width: 1, undo: false,
  init(seed = 0) {
    const rnd = random(seed + 51), [a, b, c] = shuffle(SIXES, rnd), cut = (w, down) => [{ s: w.slice(0, 2), down }, { s: w[2] }, { s: w[3] }, { s: w.slice(4), down }];
    const blocks = shuffle([...cut(a, false), ...cut(b, true), ...[...c.slice(0, 3)].map(s => ({ s }))], rnd);
    return { turn: 0, winner: null, blocks, path: [], words: [[], []], last: null };
  },
  legal(s) {
    const have = s.blocks.map(b => b.s).join(''), used = s.path.join('');
    const count = (text, l) => text.split(l).length - 1;
    const open = range(26).filter(m => count(have, letter(m)) > count(used, letter(m)));
    if (!s.path.length) return s.words[s.turn].length < 200 ? [...open, BITE_DONE] : [BITE_DONE];
    return s.path.length >= 9 ? [BITE_END] : s.path.length >= 3 ? [...open, BITE_END] : open;
  },
  apply(s, m) {
    if (m === BITE_DONE) return finish(s);
    if (m !== BITE_END) return { ...s, path: [...s.path, letter(m)], last: null };
    const w = s.path.join('');
    return s.words[s.turn].includes(w) ? { ...s, path: [], last: null } : addWord(s, w);
  },
};

// ================================================================ 20 Questions
// Typed text travels one character per move, STOP ends it.
export const CHARS = " abcdefghijklmnopqrstuvwxyz0123456789'?,.-!&", STOP = 63;
export const ANSWERS = ['Yes', 'No', 'Sometimes', 'You got it!'];
export const LONGEST = { secret: 40, ask: 80 };
export const twenty = {
  name: '20 Questions', width: 1, undo: before => before.phase === 'answer',
  init: () => ({ turn: 0, winner: null, phase: 'secret', typed: '', secret: '', log: [], last: null }),
  legal(s) {
    if (s.phase === 'answer') return range(4);
    const chars = s.typed.length < LONGEST[s.phase] ? range(CHARS.length).slice(s.typed ? 0 : 1) : [];
    return s.typed ? [...chars, STOP] : chars;
  },
  apply(s, m) {
    if (s.phase === 'answer') {
      const log = [...s.log.slice(0, -1), { q: s.log.at(-1).q, a: m }];
      const winner = m === 3 ? 1 : log.length === 20 ? 0 : null;
      return { ...s, log, winner, phase: 'ask', turn: winner === null ? 1 : 0, last: m };
    }
    if (m !== STOP) return { ...s, typed: s.typed + CHARS[m], last: null };
    if (s.phase === 'secret') return { ...s, secret: s.typed, typed: '', phase: 'ask', turn: 1, last: null };
    return { ...s, log: [...s.log, { q: s.typed, a: null }], typed: '', phase: 'answer', turn: 0, last: null };
  },
};
