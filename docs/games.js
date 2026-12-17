// Pure game rules. No DOM, no randomness, no clocks: replaying the same list
// of moves must give the same state on every phone.
//
// Each game provides:
//   width          characters used to encode one move in a link
//   init(seed)     starting state: { turn: 0|1, winner: null|0|1|'draw', ... }
//   legal(state)   array of legal moves (integers), or null when there are too many
//                  to list (aiming games); then check(state, m), if any, decides
//   apply(state,m) next state; assumes m is legal
//   modes          names of its variations, if it has any; see modes.js
//   undo           true, false, or a function of the state before the move
// The seed comes from the game's id, so both phones deal the same cards.
// Use play() rather than apply() for anything that came from a link.

import { random } from './rules-action.js';
import {
  eightBall, nineBall, knockout, paintball, shuffleboard, golf, tanks, archery, darts, basketball,
} from './rules-action.js';
import { modeOf, SEEDS } from './modes.js';
import { seaBattle, filler, crazy8, wordHunt, anagrams, wordBites, twenty } from './rules-more.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);

function lineThrough(board, w, h, at, dx, dy) {
  const who = board[at], cells = [at];
  for (const s of [1, -1]) {
    let x = at % w + dx * s, y = Math.floor(at / w) + dy * s;
    while (x >= 0 && x < w && y >= 0 && y < h && board[y * w + x] === who) {
      cells.push(y * w + x); x += dx * s; y += dy * s;
    }
  }
  return cells;
}
// The winning cells, or null.
const lineOf = (n, b, w, h, at) => [[1, 0], [0, 1], [1, 1], [1, -1]].map(([dx, dy]) => lineThrough(b, w, h, at, dx, dy)).find(l => l.length >= n) ?? null;

// ---------------------------------------------------------------- Four in a Row
const four = {
  name: 'Four in a Row', width: 1, undo: true,
  init: () => ({ turn: 0, winner: null, board: Array(42).fill(null), last: null }),
  legal: s => range(7).filter(c => s.board[c] === null),
  apply(s, col) {
    const board = s.board.slice();
    let at = col + 35;
    while (board[at] !== null) at -= 7;
    board[at] = s.turn;
    const line = lineOf(4, board, 7, 6, at), winner = line ? s.turn : board.includes(null) ? null : 'draw';
    return { turn: other(s.turn), winner, board, last: at, line };
  },
};

// ---------------------------------------------------------------- Gomoku
export const GOMOKU_SIZE = 13;
const gomoku = {
  name: 'Gomoku', width: 2, undo: true,
  init: () => ({ turn: 0, winner: null, board: Array(GOMOKU_SIZE ** 2).fill(null), last: null }),
  legal: s => range(GOMOKU_SIZE ** 2).filter(i => s.board[i] === null),
  apply(s, at) {
    const board = s.board.slice();
    board[at] = s.turn;
    const line = lineOf(5, board, GOMOKU_SIZE, GOMOKU_SIZE, at), winner = line ? s.turn : board.includes(null) ? null : 'draw';
    return { turn: other(s.turn), winner, board, last: at, line };
  },
};

// ---------------------------------------------------------------- Reversi
function flips(board, who, at) {
  if (board[at] !== null) return [];
  const out = [];
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    if (!dx && !dy) continue;
    const run = [];
    let x = at % 8 + dx, y = (at >> 3) + dy;
    while (x >= 0 && x < 8 && y >= 0 && y < 8 && board[y * 8 + x] === other(who)) {
      run.push(y * 8 + x); x += dx; y += dy;
    }
    if (run.length && x >= 0 && x < 8 && y >= 0 && y < 8 && board[y * 8 + x] === who) out.push(...run);
  }
  return out;
}
const reversiMoves = (board, who) => range(64).filter(i => flips(board, who, i).length);
export const countOf = (board, who) => board.filter(c => c === who).length;
const byScore = (a, b) => a === b ? 'draw' : a > b ? 0 : 1;
const reversi = {
  name: 'Reversi', width: 1, undo: true,
  init() {
    const board = Array(64).fill(null);
    board[27] = board[36] = 1; board[28] = board[35] = 0;
    return { turn: 0, winner: null, board, last: null };
  },
  legal: s => reversiMoves(s.board, s.turn),
  apply(s, at) {
    const board = s.board.slice(), flipped = flips(board, s.turn, at);
    for (const i of [at, ...flipped]) board[i] = s.turn;
    const next = other(s.turn);
    if (reversiMoves(board, next).length) return { turn: next, winner: null, board, flipped, last: at };
    // Opponent has no move: the same player goes again, or the game is over.
    const again = reversiMoves(board, s.turn).length > 0;
    return {
      turn: s.turn, board, flipped, last: at,
      winner: again ? null : byScore(countOf(board, 0), countOf(board, 1)),
    };
  },
};

// ---------------------------------------------------------------- Mancala
// pits 0-5 + store 6 belong to player 0; pits 7-12 + store 13 to player 1.
// Avalanche: a last seed that lands on others picks them all up and carries on.
const MANCALA = ['Capture', 'Avalanche', 'Capture, mixed start', 'Avalanche, mixed start'];
function mixedPits(seed) { // the same for both sides, so it is fair
  const rnd = random(seed + 61), side = Array(6).fill(1);
  for (let left = 18; left;) { const i = Math.floor(rnd() * 6); if (side[i] < 7) { side[i]++; left--; } }
  return [...side, 0, ...side, 0];
}
const mancala = {
  name: 'Mancala', width: 1, undo: true, modes: MANCALA,
  init(seed = 0) {
    const mode = modeOf(seed, MANCALA.length);
    return { turn: 0, winner: null, pits: mode > 1 ? mixedPits(seed) : range(14).map(i => i % 7 === 6 ? 0 : 4), avalanche: mode % 2 === 1, last: null, laps: [], took: 0 };
  },
  legal: s => range(6).filter(i => s.pits[i + s.turn * 7]),
  apply(s, choice) {
    const pits = s.pits.slice(), laps = []; // laps: where each handful came from and how far it went
    const mine = s.turn * 7, store = mine + 6, skip = other(s.turn) * 7 + 6, last = mine + choice;
    let at = last, took = 0;
    do {
      let hand = pits[at];
      const lap = [at];
      pits[at] = 0;
      while (hand) {
        at = (at + 1) % 14;
        if (at === skip) continue;
        pits[at]++; hand--; lap.push(at);
      }
      laps.push(lap);
    } while (s.avalanche && at !== store && pits[at] > 1);
    if (!s.avalanche && at >= mine && at < store && pits[at] === 1 && pits[12 - at]) {
      took = pits[12 - at] + 1;
      pits[store] += took;
      pits[at] = pits[12 - at] = 0;
    }
    const left = p => pits.slice(p * 7, p * 7 + 6).reduce((a, b) => a + b, 0);
    let winner = null;
    if (!left(0) || !left(1)) {
      for (const p of [0, 1]) { pits[p * 7 + 6] += left(p); pits.fill(0, p * 7, p * 7 + 6); }
      winner = byScore(pits[6], pits[13]);
    }
    return { ...s, turn: at === store ? s.turn : other(s.turn), winner, pits, last, laps, took };
  },
};

// ---------------------------------------------------------------- Dots & Boxes
// n x n boxes. The horizontal edges come first, n + 1 rows of n, then n rows of n + 1.
export const boxEdges = (b, n) => {
  const x = b % n, y = Math.floor(b / n), flat = n * (n + 1);
  return [y * n + x, (y + 1) * n + x, flat + y * (n + 1) + x, flat + y * (n + 1) + x + 1];
};
const DOTS = ['Small', 'Medium', 'Large'];
const dots = {
  name: 'Dots & Boxes', width: 1, undo: true, modes: DOTS,
  init(seed = 0) {
    const n = 3 + modeOf(seed, DOTS.length);
    return { turn: 0, winner: null, n, edges: Array(2 * n * (n + 1)).fill(null), boxes: Array(n * n).fill(null), last: null };
  },
  legal: s => range(s.edges.length).filter(i => s.edges[i] === null),
  apply(s, e) {
    const edges = s.edges.slice(), boxes = s.boxes.slice();
    edges[e] = s.turn;
    let scored = false;
    for (const b of range(boxes.length)) {
      if (boxes[b] === null && boxEdges(b, s.n).every(i => edges[i] !== null)) { boxes[b] = s.turn; scored = true; }
    }
    return {
      turn: scored ? s.turn : other(s.turn), n: s.n, edges, boxes, last: e,
      winner: boxes.includes(null) ? null : byScore(countOf(boxes, 0), countOf(boxes, 1)),
    };
  },
};

// ---------------------------------------------------------------- Checkers
// American rules: captures are forced (except in Relaxed), a multi-jump is played one hop at a time,
// and a man that reaches the far row is crowned and its turn ends.
// A move is from * 64 + to on the 8x8 board.
function checkersSteps(s, from) {
  const piece = s.board[from], steps = [], jumps = [];
  const x = from % 8, y = from >> 3;
  for (const dy of piece.king ? [-1, 1] : [piece.who === 0 ? -1 : 1]) for (const dx of [-1, 1]) {
    const at = (n) => (x + dx * n >= 0 && x + dx * n < 8 && y + dy * n >= 0 && y + dy * n < 8)
      ? (y + dy * n) * 8 + x + dx * n : -1;
    const one = at(1), two = at(2);
    if (one >= 0 && !s.board[one]) steps.push(from * 64 + one);
    else if (two >= 0 && s.board[one].who !== piece.who && !s.board[two]) jumps.push(from * 64 + two);
  }
  return { steps, jumps };
}
const CHECKERS = ['Must jump', 'Relaxed'];
const checkers = {
  name: 'Checkers', width: 2, undo: true, modes: CHECKERS,
  init: (seed = 0) => ({
    relaxed: modeOf(seed, CHECKERS.length) === 1, turn: 0, winner: null, chain: null, quiet: 0, last: null,
    board: range(64).map(i => {
      const y = i >> 3;
      if ((i % 8 + y) % 2 === 0 || y === 3 || y === 4) return null;
      return { who: y < 3 ? 1 : 0, king: false };
    }),
  }),
  legal(s) {
    const from = s.chain !== null ? [s.chain] : range(64).filter(i => s.board[i]?.who === s.turn);
    const all = from.map(i => checkersSteps(s, i));
    const jumps = all.flatMap(m => m.jumps);
    if (s.chain !== null) return jumps;
    const steps = all.flatMap(m => m.steps);
    return !jumps.length ? steps : s.relaxed ? [...jumps, ...steps] : jumps;
  },
  apply(s, m) {
    const from = m >> 6, to = m & 63, board = s.board.slice();
    const piece = board[from], jump = Math.abs((from >> 3) - (to >> 3)) === 2;
    const crowned = !piece.king && (to >> 3) === (piece.who === 0 ? 0 : 7);
    board[to] = { who: piece.who, king: piece.king || crowned };
    board[from] = null;
    if (jump) board[(from + to) / 2] = null;
    const quiet = jump || !piece.king ? 0 : s.quiet + 1;
    const next = { relaxed: s.relaxed, turn: s.turn, winner: null, board, chain: to, quiet, last: m };
    if (jump && !crowned && checkersSteps(next, to).jumps.length) return next;
    next.chain = null;
    next.turn = other(s.turn);
    if (!checkers.legal(next).length) next.winner = s.turn;
    else if (quiet >= 80) next.winner = 'draw'; // 40 moves each without progress
    return next;
  },
};

// ---------------------------------------------------------------- Chess
// Board index 0 = a8, 63 = h1. Upper case = player 0 (white). A move is
// from * 64 + to, and castling is the king move. A pawn about to promote can only
// land on the last row, so the other rows say what it becomes: the last row is a
// queen, one short of it a rook, then a bishop, then a knight.
const isWhite = p => p >= 'A' && p <= 'Z';
const ownerOf = p => p === null ? null : isWhite(p) ? 0 : 1;
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const SLIDE = { b: DIAG, r: ORTH, q: [...DIAG, ...ORTH] };
const sq = (x, y) => x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;

function attacked(board, at, by) {
  const x = at % 8, y = at >> 3;
  const is = (i, kinds) => i >= 0 && ownerOf(board[i]) === by && kinds.includes(board[i].toLowerCase());
  if (KNIGHT.some(([dx, dy]) => is(sq(x + dx, y + dy), 'n'))) return true;
  if (SLIDE.q.some(([dx, dy]) => is(sq(x + dx, y + dy), 'k'))) return true;
  const py = y + (by === 0 ? 1 : -1);
  if (is(sq(x - 1, py), 'p') || is(sq(x + 1, py), 'p')) return true;
  for (const [dirs, kinds] of [[DIAG, 'bq'], [ORTH, 'rq']]) for (const [dx, dy] of dirs) {
    let n = 1, i;
    while ((i = sq(x + dx * n, y + dy * n)) >= 0 && board[i] === null) n++;
    if (is(i, kinds)) return true;
  }
  return false;
}
export const inCheck = (s, who) => attacked(s.board, s.board.indexOf(who === 0 ? 'K' : 'k'), other(who));

const BECOMES = 'qrbn';
// Where a chess move really lands, and what a promoting pawn turns into (else null).
export function landing(board, m) {
  const from = m >> 6, to = m & 63, p = board[from];
  if (p === 'P' && from >> 3 === 1) return { to: to & 7, becomes: BECOMES[to >> 3] };
  if (p === 'p' && from >> 3 === 6) return { to: 56 + (to & 7), becomes: BECOMES[7 - (to >> 3)] };
  return { to, becomes: null };
}
function chessMove(s, m) {
  const from = m >> 6, { to, becomes } = landing(s.board, m), board = s.board.slice();
  const p = board[from], kind = p.toLowerCase();
  board[to] = p; board[from] = null;
  let ep = null;
  if (kind === 'p') {
    if (to === s.ep) board[to + (s.turn === 0 ? 8 : -8)] = null;
    if (Math.abs(from - to) === 16) ep = (from + to) / 2;
    if (becomes) board[to] = s.turn === 0 ? becomes.toUpperCase() : becomes;
  }
  if (kind === 'k' && Math.abs(from - to) === 2) {
    const [a, b] = to > from ? [to + 1, to - 1] : [to - 2, to + 1];
    board[b] = board[a]; board[a] = null;
  }
  const lost = { 60: 'KQ', 63: 'K', 56: 'Q', 4: 'kq', 7: 'k', 0: 'q' };
  const castle = [...s.castle].filter(c => !lost[from]?.includes(c) && !lost[to]?.includes(c)).join('');
  return { board, ep, castle };
}

function chessLegal(s) {
  const out = [], me = s.turn;
  const add = (from, to) => {
    const m = from * 64 + to;
    if (inCheck(chessMove(s, m), me)) return;
    out.push(m);
    if (landing(s.board, m).becomes) for (const n of [8, 16, 24]) out.push(me === 0 ? m + n : m - n);
  };
  for (const from of range(64)) {
    const p = s.board[from];
    if (p === null || ownerOf(p) !== me) continue;
    const x = from % 8, y = from >> 3, kind = p.toLowerCase();
    if (kind === 'p') {
      const d = me === 0 ? -1 : 1, one = sq(x, y + d);
      if (s.board[one] === null) {
        add(from, one);
        if (y === (me === 0 ? 6 : 1) && s.board[sq(x, y + 2 * d)] === null) add(from, sq(x, y + 2 * d));
      }
      for (const dx of [-1, 1]) {
        const to = sq(x + dx, y + d);
        if (to >= 0 && (to === s.ep || ownerOf(s.board[to]) === other(me))) add(from, to);
      }
    } else if (kind === 'n' || kind === 'k') {
      for (const [dx, dy] of kind === 'n' ? KNIGHT : SLIDE.q) {
        const to = sq(x + dx, y + dy);
        if (to >= 0 && ownerOf(s.board[to]) !== me) add(from, to);
      }
      if (kind === 'k' && !attacked(s.board, from, other(me))) {
        const [k, q] = me === 0 ? 'KQ' : 'kq';
        const open = (...is) => is.every(i => s.board[i] === null);
        if (s.castle.includes(k) && open(from + 1, from + 2) && !attacked(s.board, from + 1, other(me))) add(from, from + 2);
        if (s.castle.includes(q) && open(from - 1, from - 2, from - 3) && !attacked(s.board, from - 1, other(me))) add(from, from - 2);
      }
    } else {
      for (const [dx, dy] of SLIDE[kind]) {
        for (let n = 1, to; (to = sq(x + dx * n, y + dy * n)) >= 0; n++) {
          if (ownerOf(s.board[to]) === me) break;
          add(from, to);
          if (s.board[to] !== null) break;
        }
      }
    }
  }
  return out;
}

export function chessFromFen(fen) {
  const [rows, turn, castle, ep] = fen.split(' ');
  const board = [...rows.replaceAll('/', '')].flatMap(c => /\d/.test(c) ? Array(+c).fill(null) : [c]);
  const s = {
    board, turn: turn === 'w' ? 0 : 1, castle: castle === '-' ? '' : castle, winner: null, quiet: 0, last: null, why: null,
    ep: ep === '-' ? null : 'abcdefgh'.indexOf(ep[0]) + (8 - ep[1]) * 8,
  };
  return { ...s, past: [position(s)] };
}
const position = s => `${s.board.map(p => p ?? '.').join('')}${s.turn}${s.castle}${s.ep}`;
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const material = (s, who) => s.board.reduce((n, p) => n + (p !== null && ownerOf(p) === who ? WORTH[p.toLowerCase()] : 0), 0);
// Neither side can ever mate with a lone bishop or knight.
const tooFew = board => { const men = board.filter(p => p && !'Kk'.includes(p)); return !men.length || (men.length === 1 && 'BbNn'.includes(men[0])); };
const chess = {
  name: 'Chess', width: 2, undo: true,
  init: () => chessFromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -'),
  legal: chessLegal,
  apply(s, m) {
    const from = m >> 6, { to } = landing(s.board, m);
    const progress = s.board[to] !== null || s.board[from].toLowerCase() === 'p';
    const next = { ...chessMove(s, m), turn: other(s.turn), winner: null, why: null, quiet: progress ? 0 : s.quiet + 1, last: from * 64 + to };
    const now = position(next), draw = why => { next.winner = 'draw'; next.why = why; };
    next.past = progress ? [now] : [...s.past, now]; // a capture or pawn move can never be repeated
    if (!chessLegal(next).length) {
      if (inCheck(next, next.turn)) { next.winner = s.turn; next.why = 'Checkmate'; } else draw('Stalemate');
    } else if (tooFew(next.board)) draw('Not enough pieces left to mate');
    else if (next.past.filter(p => p === now).length === 3) draw('Same position three times');
    else if (next.quiet >= 100) draw('Fifty moves without progress');
    return next;
  },
};

// ---------------------------------------------------------------- Cup Pong
// The thrower's phone turns the swipe into a landing point on a 64x64 grid and
// the link carries that point, so both phones agree on what was hit using
// integers only. Two balls a turn; sink both and you shoot again.
export const CUPS = range(4).flatMap(r => range(r + 1).map(i => ({ x2: 64 + (2 * i - r) * 9, y: 34 + 8 * r })));
const CUP_REACH = 80; // squared, in half-grid units; below half the cup spacing
const pong = {
  name: 'Cup Pong', width: 2, undo: false,
  // cups[p] is the rack player p is shooting at
  init: () => ({ turn: 0, winner: null, cups: [Array(10).fill(true), Array(10).fill(true)], ball: 0, hits: 0, last: null }),
  legal: () => null,
  apply(s, m) {
    const x = m >> 6, y = m & 63;
    const hit = CUPS.findIndex((c, i) => s.cups[s.turn][i] && (2 * x - c.x2) ** 2 + (2 * (y - c.y)) ** 2 <= CUP_REACH);
    const cups = s.cups.map(c => c.slice());
    if (hit >= 0) cups[s.turn][hit] = false;
    const hits = s.hits + (hit >= 0 ? 1 : 0);
    const winner = cups[s.turn].includes(true) ? null : s.turn;
    const last = { x, y, hit, by: s.turn };
    if (s.ball === 0) return { turn: s.turn, winner, cups, ball: 1, hits, last };
    return { turn: hits === 2 ? s.turn : other(s.turn), winner, cups, ball: 0, hits: 0, last };
  },
};

// Keys appear in links, so never rename or reuse one.
export const GAMES = {
  cp: pong, c4: four, ch: chess, ck: checkers, rv: reversi, db: dots, mc: mancala, gm: gomoku,
  p8: eightBall, p9: nineBall, ko: knockout, pb: paintball, sb: shuffleboard, gf: golf, tk: tanks, ar: archery, dt: darts, bb: basketball,
  bs: seaBattle, fl: filler, c8: crazy8, wh: wordHunt, an: anagrams, wb: wordBites, tq: twenty,
};

// Turns a game's id into the number its cards, terrain or letters are dealt from.
export function seedOf(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  return h % SEEDS + SEEDS * parseInt(id[0], 36); // the first letter picks the variation
}
export const canUndo = (game, before) => typeof game.undo === 'function' ? game.undo(before) : game.undo;

export function play(game, state, move) {
  if (state.winner !== null) throw new Error('game is over');
  const legal = game.legal(state);
  const ok = Number.isInteger(move) && move >= 0 && move < 64 ** game.width && (legal === null ? game.check?.(state, move) ?? true : legal.includes(move));
  if (!ok) throw new Error('illegal move');
  return game.apply(state, move);
}
// Every state from the start to the end of the move list. The last run of each game
// is kept, because working out a long pool match again takes a phone a while.
const known = new Map();
export function replay(game, moves, seed = 0) {
  const key = `${game.name}/${seed}`, last = known.get(key);
  let same = 0;
  if (last) while (same < moves.length && same < last.moves.length && moves[same] === last.moves[same]) same++;
  const states = last ? last.states.slice(0, same + 1) : [game.init(seed)];
  for (const m of moves.slice(same)) states.push(play(game, states.at(-1), m));
  known.delete(key);
  known.set(key, { moves: moves.slice(), states: states.slice() });
  if (known.size > 40) known.delete(known.keys().next().value);
  return states;
}
