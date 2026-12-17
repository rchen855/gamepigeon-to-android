// Rules for Sea Battle, Filler, Crazy 8 and the word games.
import { random, shuffle } from './rules-action.js';
import { modeOf } from './modes.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const byScore = (a, b) => a === b ? 'draw' : a > b ? 0 : 1;

// ================================================================ Sea Battle
// Smaller seas have fewer but longer ships, so they play faster.
const SEAS = [
  { size: 10, fleet: [4, 3, 3, 2, 2, 2, 1, 1, 1, 1] },
  { size: 9, fleet: [4, 4, 4, 3, 3, 3, 3, 3] },
  { size: 8, fleet: [4, 3, 3, 3, 2, 2, 2] },
];
// A ship is its first square, plus size * size when it points down.
export const shipCells = (m, long, size) => range(long).map(i => m % (size * size) + i * (m >= size * size ? size : 1));
const fitsIn = (m, long, size) => {
  const down = m >= size * size, x = m % size, y = Math.floor(m % (size * size) / size);
  return m >= 0 && m < 2 * size * size && (down ? y + long <= size && long > 1 : x + long <= size);
};
const around = (c, size) => {
  const x = c % size, y = Math.floor(c / size), out = [];
  for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) {
    if (x + dx >= 0 && x + dx < size && y + dy >= 0 && y + dy < size) out.push((y + dy) * size + x + dx);
  }
  return out;
};
function berths(long, ships, size) { // where a ship may go: on the board, touching nothing
  const taken = new Set(ships.flat().flatMap(c => around(c, size)));
  return range(2 * size * size).filter(m => fitsIn(m, long, size) && shipCells(m, long, size).every(c => !taken.has(c)));
}
// Whether ship i of a fleet being arranged could sit at m. All ships as moves.
export const canBerth = ({ fleet, size }, moves, i, m) =>
  berths(fleet[i], moves.flatMap((o, j) => j === i ? [] : [shipCells(o, fleet[j], size)]), size).includes(m);
// A full random fleet, as moves. Starts over on the rare layout with no room left.
export function randomFleet(rnd, { fleet, size } = SEAS[0]) {
  for (;;) {
    const ships = [], moves = [];
    for (const long of fleet) {
      const free = berths(long, ships, size);
      if (!free.length) break;
      const m = free[Math.floor(rnd() * free.length)];
      moves.push(m); ships.push(shipCells(m, long, size));
    }
    if (moves.length === fleet.length) return moves;
  }
}
export const isSunk = (s, p, ship) => ship.every(c => s.seen[p][c] === 'hit');
export const seaBattle = {
  name: 'Sea Battle', width: 2, undo: false, modes: SEAS.map(({ size }) => `${size} × ${size}`),
  // seen[p] is what has been shot at in player p's water
  init(seed = 0) {
    const sea = SEAS[modeOf(seed, SEAS.length)], calm = () => Array(sea.size * sea.size).fill(null);
    return { ...sea, turn: 0, winner: null, ships: [[], []], seen: [calm(), calm()], last: null };
  },
  legal: s => s.ships[s.turn].length < s.fleet.length ? berths(s.fleet[s.ships[s.turn].length], s.ships[s.turn], s.size)
    : range(s.size * s.size).filter(c => s.seen[other(s.turn)][c] === null),
  apply(s, m) {
    const me = s.turn, foe = other(me);
    if (s.ships[me].length < s.fleet.length) {
      const ships = s.ships.map((l, p) => p === me ? [...l, shipCells(m, s.fleet[l.length], s.size)] : l);
      // Player 0 sends a fleet; player 1 answers with a fleet and the first shots.
      return { ...s, ships, turn: me === 0 && ships[0].length === s.fleet.length ? 1 : me, last: null };
    }
    const seen = s.seen.map(l => l.slice()), ship = s.ships[foe].find(cells => cells.includes(m));
    seen[foe][m] = ship ? 'hit' : 'miss';
    const next = { ...s, seen, turn: ship ? me : foe, last: m };
    if (ship && isSunk(next, foe, ship)) {
      for (const c of ship.flatMap(c => around(c, s.size))) seen[foe][c] ??= 'miss'; // ships never touch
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
    return { turn: 0, winner: null, cells, owner, idle: 0, got: [], last: null };
  },
  legal: s => range(FILL.colors).filter(c => c !== s.cells[START[0]] && c !== s.cells[START[1]]),
  apply(s, color) {
    const owner = s.owner.slice(), cells = s.cells.map((c, i) => owner[i] === s.turn ? color : c);
    spread(cells, owner, s.turn);
    const next = { turn: other(s.turn), winner: null, cells, owner, got: range(cells.length).filter(c => owner[c] === s.turn && s.owner[c] === null), last: color };
    next.idle = held(next, s.turn) > held(s, s.turn) ? 0 : s.idle + 1;
    if (!owner.includes(null) || next.idle >= 12) next.winner = byScore(held(next, 0), held(next, 1));
    return next;
  },
};

// ================================================================ Crazy 8
// Four colours of 23 cards, then four 8s and four +4s that go on anything.
const FACES = ['0', ...['1', '2', '3', '4', '5', '6', '7', '9', 'skip', 'reverse', '+2'].flatMap(f => [f, f])];
const WILD = 4 * FACES.length, DECK = WILD + 8;
export const isWild = c => c >= WILD;
export const faceOf = c => c >= WILD + 4 ? '+4' : c >= WILD ? '8' : FACES[c % FACES.length];
export const colorOf = c => isWild(c) ? null : Math.floor(c / FACES.length);
export const WILDS = 128, DRAW = 600, PASS = 601; // a wild is played as card + WILDS * the colour it calls
const COST = { '+2': 2, '+4': 4 };
const fits = (s, c) => s.chain ? faceOf(c) === faceOf(s.top) : isWild(c) || colorOf(c) === s.color || faceOf(c) === faceOf(s.top);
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
    const deck = shuffle(range(DECK), random(seed + 33)), hands = [deck.splice(0, 7), deck.splice(0, 7)];
    const at = deck.findIndex(c => /^\d$/.test(faceOf(c)) && !isWild(c)), [top] = deck.splice(at, 1);
    // chain: cards waiting to be picked up by whoever cannot add to them
    return { turn: 0, winner: null, seed, deals: 0, hands, pile: deck, used: [], top, color: colorOf(top), chain: 0, drew: false, stuck: 0, hurt: null, last: null };
  },
  legal(s) {
    const plays = s.hands[s.turn].filter(c => fits(s, c)).flatMap(c => isWild(c) ? range(4).map(q => c + WILDS * q) : [c]);
    return s.chain ? [...plays, DRAW] : s.drew ? [...plays, PASS] : plays.length ? plays : [DRAW];
  },
  apply(s, m) {
    const me = s.turn, foe = other(me), hands = s.hands.map(h => h.slice()), next = { ...s, hands, pile: s.pile.slice(), used: s.used.slice(), drew: false, hurt: null, last: m };
    const pickUp = (who, n) => { const had = hands[who].length; take(next, hands, who, n); next.chain = 0; next.hurt = { who, n: hands[who].length - had }; };
    if (m === PASS) return { ...next, turn: foe };
    if (m === DRAW && s.chain) { pickUp(me, s.chain); return { ...next, turn: foe }; }
    if (m === DRAW) {
      if (!take(next, hands, me, 1)) { // no cards anywhere: skip, and stop when neither side can move
        next.stuck = s.stuck + 1;
        if (next.stuck === 2) next.winner = byScore(hands[1].length, hands[0].length);
        return { ...next, turn: foe };
      }
      next.drew = fits(s, hands[me].at(-1));
      return { ...next, stuck: 0, turn: next.drew ? me : foe };
    }
    const card = m % WILDS, face = faceOf(card);
    hands[me].splice(hands[me].indexOf(card), 1);
    Object.assign(next, { top: card, color: isWild(card) ? Math.floor(m / WILDS) : colorOf(card), stuck: 0 });
    next.used.push(s.top);
    if (!hands[me].length) return { ...next, winner: me };
    if (face === 'skip' || face === 'reverse') return { ...next, turn: me }; // with two players a reverse is a skip
    if (!COST[face]) return { ...next, turn: foe };
    next.chain = s.chain + COST[face];
    if (hands[foe].some(c => fits(next, c))) return { ...next, turn: foe };
    pickUp(foe, next.chain); // no answer to it, so no need for a text just to say so
    return { ...next, turn: me };
  },
};

// ================================================================ words
const POINTS = [0, 0, 0, 100, 400, 800, 1400, 1800, 2200, 2600];
const ANAGRAM_POINTS = [0, 0, 0, 100, 400, 1200, 2000, 3000];
export const wordPoints = (w, s) => (s.few ? ANAGRAM_POINTS : POINTS)[Math.min(w.length, s.few ? 7 : 9)];
export const wordScore = (s, p) => s.words[p].reduce((n, w) => n + wordPoints(w, s), 0);
const finish = s => s.turn === 0 ? { ...s, turn: 1, path: [], last: null }
  : { ...s, path: [], last: null, winner: byScore(wordScore(s, 0), wordScore(s, 1)) };
const addWord = (s, w) => ({ ...s, path: [], words: s.words.map((l, p) => p === s.turn ? [...l, w] : l), last: w });

// Word Hunt and Anagrams: a word is the tiles it uses, then END. DONE is the buzzer.
// The rules check the tiles; the dictionary is checked on the phone that plays.
// deal(rnd, mode) gives the letters, with null for a hole in the grid.
export const END = 30, DONE = 31;
const spell = s => s.path.map(i => s.letters[i]).join('');
const tiles = (name, modes, deal, joined) => ({
  name, width: 1, undo: false, modes,
  init: (seed = 0) => ({ turn: 0, winner: null, ...deal(random(seed + 41), modeOf(seed, modes.length)), path: [], words: [[], []], last: null }),
  legal(s) {
    const open = range(s.letters.length).filter(i => s.letters[i] && !s.path.includes(i) && (!s.path.length || joined(s.path.at(-1), i, s)));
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
export const touching = (a, b, w = 4) => Math.max(Math.abs(a % w - b % w), Math.abs(Math.floor(a / w) - Math.floor(b / w))) === 1;
const MAPS = [{ w: 4, holes: [] }, { w: 5, holes: [0, 4, 12, 20, 24] }, { w: 5, holes: [2, 10, 14, 22] }, { w: 5, holes: [] }];
export const wordHunt = tiles('Word Hunt', ['4 × 4', 'Ring', 'Cross', '5 × 5'], (rnd, mode) => {
  const { w, holes } = MAPS[mode], count = (text, some) => [...text].filter(l => some.includes(l)).length;
  for (;;) { // deal again until there is a fair mix of vowels and not much that is hard to use
    const dice = [...shuffle(DICE, rnd), ...shuffle(DICE, rnd)], letters = range(w * w).map(i => holes.includes(i) ? null : dice[i][Math.floor(rnd() * 6)]);
    const text = letters.join(''), vowels = count(text, 'aeiou') / text.length;
    if (vowels > .34 && vowels < .5 && count(text, 'jkvwxzfb') <= 3 && count(text, 'iu') <= 4) return { w, letters };
  }
}, (a, b, s) => touching(a, b, s.w));

// Words that hide plenty of shorter ones.
const SIXES = ('broken dashes rescue action dealer rebate things thinks closet relate orange garden remain course singer points stolen retain lesion tirade planet search parted sorted listen trains shared stripe spread trades crates master tables alters staple tapers '
  + 'pirate stream dreams leader silent enlist danger gander ranges angels lasted slated desert rested street tender winter writes strain rating tasted treats sister resist priest sprite copies saving spices spared rained detail nailed denial nature tuners insert inters sailed ideals '
  + 'signed design finger fringe island ladies lemons melons losers moaned nested oldest parent person plates petals poster presto reason roasts shower sliced spider steals tenors toners teased thread traces travel waiter wonder yearns hearts heater theory mother others throne eating grades grapes pagers groans organs').split(' ');
const SEVENS = ('painter reading trading smarter parties trainer greatly letters strange teacher learned counter related certain started pirates seating toasted leaders readers streams gardens monster nearest planets pointed present respect roasted sailing section service singers stories teasing thrones '
  + 'trailer traders treason wasting weather western winters wonders despair coaster creates darling details earnest elastic entries fastest flowers germans granite hardest heating holders hunters islands lantern married masters outside panther pattern persona plaster players pleased posters '
  + 'praised prisons rainbow recital rentals retains romance scatter searing shelter similar slander sparkle special staring stapler steward strayed tangled theatre triples').split(' ');
export const anagrams = tiles('Anagrams', ['6 letters', '7 letters'], (rnd, mode) => {
  const list = mode ? SEVENS : SIXES;
  return { few: true, letters: shuffle([...list[Math.floor(rnd() * list.length)]], rnd) };
}, () => true);

// Word Bites: blocks of one or two letters are pushed together to make words. The
// link carries the letters of each word, 0 to 25.
export const BITE_END = 26, BITE_DONE = 27;
const letter = m => String.fromCharCode(97 + m);
export const wordBites = {
  name: 'Word Bites', width: 1, undo: false,
  init(seed = 0) {
    const rnd = random(seed + 51), [a, b, c] = shuffle(SIXES, rnd);
    // Five pairs and six single letters.
    const cut = (w, down) => [{ s: w.slice(0, 2), down }, { s: w[2] }, { s: w[3] }, { s: w.slice(4), down }];
    const blocks = shuffle([...cut(a, false), ...cut(b, true), { s: c.slice(0, 2), down: rnd() < .5 }, { s: c[2] }, { s: c[3] }], rnd);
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
