// Draws a game state as an SVG string. Anything tappable carries data-at.
// Only numbers and fixed strings go into the markup, never text from a link.
import { GAMES, GOMOKU_SIZE, CUPS, inCheck, landing } from './games.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const svg = (w, h, label, inner) => `<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="${label}">${inner}</svg>`;
const tap = (at, label, shape, on) => on
  ? `<g class="tap" data-at="${at}" role="button" tabindex="0" aria-label="${label}">${shape}</g>` : shape;
const disc = (x, y, r, who, cls = '') => `<circle cx="${x}" cy="${y}" r="${r}" class="p${who} ${cls}"/>`;
const cellName = i => 'abcdefgh'[i % 8] + (8 - (i >> 3));

const four = ({ s, legal }) => svg(70, 62, 'Four in a Row board', range(7).map(c => {
  const column = `<rect x="${c * 10}" y="0" width="10" height="62" class="hit"/>` + range(6).map(r => {
    const i = r * 7 + c, v = s.board[i], x = c * 10 + 5, y = r * 10 + 6;
    return `<circle cx="${x}" cy="${y}" r="4" class="hole"/>` + (v === null ? '' : disc(x, y, 4, v, `${i === s.last ? 'last' : ''} ${s.line?.includes(i) ? 'won' : ''}`));
  }).join('');
  return tap(c, `Column ${c + 1}`, column, legal.includes(c));
}).join(''));

function gomoku({ s, legal, sel }) {
  const n = GOMOKU_SIZE, p = i => i * 10 + 5, end = p(n - 1);
  const lines = range(n).map(i => `<path class="line" d="M${p(i)} 5V${end}M5 ${p(i)}H${end}"/>`).join('');
  return svg(n * 10, n * 10, 'Gomoku board', lines + range(n * n).map(i => {
    const x = p(i % n), y = p(Math.floor(i / n)), v = s.board[i];
    if (v !== null) return disc(x, y, 4.3, v, `${i === s.last ? 'last' : ''} ${s.line?.includes(i) ? 'won' : ''}`);
    const ghost = i === sel ? disc(x, y, 4.3, s.turn, 'ghost') : '';
    return tap(i, `Row ${Math.floor(i / n) + 1}, column ${i % n + 1}`,
      `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" class="hit"/>${ghost}`, legal.includes(i));
  }).join(''));
}

const reversi = ({ s, legal }) => svg(80, 80, 'Reversi board', range(64).map(i => {
  const x = i % 8 * 10, y = (i >> 3) * 10, v = s.board[i], can = legal.includes(i);
  const cell = `<rect x="${x + .3}" y="${y + .3}" width="9.4" height="9.4" rx="1" class="cell"/>`
    + (v !== null ? disc(x + 5, y + 5, 3.9, v, i === s.last ? 'last' : s.flipped?.includes(i) ? 'flip' : '')
      // The number is how many discs it would flip.
      : can ? `<circle cx="${x + 5}" cy="${y + 5}" r="2.3" class="hint"/><text x="${x + 5}" y="${y + 6.2}" class="flips">${GAMES.rv.apply(s, i).flipped.length}</text>` : '');
  return tap(i, `Place at ${cellName(i)}`, cell, can);
}).join(''));

function mancala({ s, legal, seat }) {
  const seeds = (n, cx, cy, spread) => range(Math.min(n, 24)).map(k => {
    const a = k * 2.4, r = spread * Math.sqrt(k / Math.max(n, 6));
    return `<circle cx="${(cx + Math.cos(a) * r).toFixed(1)}" cy="${(cy + Math.sin(a) * r).toFixed(1)}" r="1.5" class="seed s${k % 3}"/>`;
  }).join('');
  // The viewer's pits run left to right along the bottom.
  const pit = (who, i) => {
    const mine = who === seat, at = who * 7 + i, n = s.pits[at];
    const x = 21 + (mine ? i : 5 - i) * 11.6, y = mine ? 37 : 17, can = mine && legal.includes(i);
    const hole = `<circle cx="${x}" cy="${y}" r="5.4" class="pit ${can ? 'can' : ''} ${at === s.last ? 'from' : ''}"/>`;
    return tap(i, `Your pit ${i + 1}, ${n} seeds`, hole + seeds(n, x, y, 4.6) + `<text x="${x}" y="${mine ? 48 : 9}">${n}</text>`, can);
  };
  const store = who => {
    const x = who === seat ? 91 : 9, n = s.pits[who * 7 + 6];
    return `<rect x="${x - 6}" y="10" width="12" height="34" rx="6" class="pit store${who}"/>${seeds(n, x, 27, 5)}<text x="${x}" y="51">${n}</text>`;
  };
  return svg(100, 54, 'Mancala board', store(0) + store(1) + [0, 1].flatMap(w => range(6).map(i => pit(w, i))).join(''));
}

function dots({ s, legal }) {
  const { n } = s, step = 70 / n, p = i => 6 + i * step, half = step / 2;
  const boxes = s.boxes.map((v, b) => v === null ? ''
    : `<rect x="${p(b % n) + 1.5}" y="${p(Math.floor(b / n)) + 1.5}" width="${step - 3}" height="${step - 3}" rx="1.5" class="p${v} box"/>`).join('');
  const edges = s.edges.map((v, e) => {
    const flat = e < n * (n + 1), i = flat ? e : e - n * (n + 1), across = flat ? n : n + 1;
    const row = Math.floor(i / across), x = p(i % across), y = p(row);
    const line = `<path d="M${x} ${y}${flat ? 'h' : 'v'}${step}" class="edge ${v === null ? '' : `e${v}`} ${e === s.last ? 'new' : ''}" style="--long:${step}"/>`;
    const [cx, cy] = flat ? [x + half, y] : [x, y + half];
    const hit = `<path d="M${cx - half} ${cy}l${half} ${-half}l${half} ${half}l${-half} ${half}z" class="hit"/>`;
    return tap(e, `${flat ? 'Horizontal' : 'Vertical'} line, row ${row + 1}, number ${i % across + 1}`, hit + line, legal.includes(e));
  }).join('');
  const points = range((n + 1) ** 2).map(i => `<circle cx="${p(i % (n + 1))}" cy="${p(Math.floor(i / (n + 1)))}" r="1.7" class="dot"/>`).join('');
  return svg(82, 82, 'Dots and Boxes board', boxes + edges + points);
}

// Shared by chess and checkers: pick a piece, then a square.
function squares({ s, legal, seat, sel, must }, name, pieceName, piece) {
  const from = new Set(legal.map(m => m >> 6)), to = new Set(legal.filter(m => m >> 6 === sel).map(m => m & 63));
  const moved = s.last === null ? [] : [s.last >> 6, s.last & 63];
  const at = i => { const v = seat === 1 ? 63 - i : i; return [v % 8 * 10, (v >> 3) * 10]; };
  // Lets the stylesheet slide the piece that just moved in from where it was.
  const slide = (i, art) => {
    if (i !== moved[1]) return art;
    const [a, b] = [at(moved[0]), at(i)];
    return `<g class="slid" style="--dx:${a[0] - b[0]}px;--dy:${a[1] - b[1]}px">${art}</g>`;
  };
  return svg(80, 80, `${name} board`, range(64).map(i => {
    const [x, y] = at(i), p = s.board[i];
    const shade = (i % 8 + (i >> 3)) % 2 ? 'dark' : 'light';
    const shape = `<rect data-sq="${i}" x="${x}" y="${y}" width="10" height="10" class="${shade} ${moved.includes(i) ? 'moved' : ''} ${i === sel ? 'sel' : ''}"/>`
      + (p ? `<g data-man="${i}">${slide(i, piece(p, x + 5, y + 5, i))}</g>` : '')
      + (must && from.has(i) && i !== sel ? `<circle cx="${x + 5}" cy="${y + 5}" r="4.5" class="must"/>` : '')
      + (to.has(i) ? `<circle cx="${x + 5}" cy="${y + 5}" r="${p ? 4.5 : 1.4}" class="${p ? 'ring' : 'hint'}"/>` : '');
    return tap(i, cellName(i) + (p ? `, ${pieceName(p)}` : ''), shape, from.has(i) || to.has(i));
  }).join(''));
}

const isJump = m => Math.abs((m >> 9) - ((m & 63) >> 3)) === 2;
export const mustJump = legal => legal.length > 0 && legal.every(isJump);
const checkers = v => squares({ ...v, must: mustJump(v.legal) }, 'Checkers',
  p => `${p.who ? 'blue' : 'orange'} ${p.king ? 'king' : 'man'}`,
  (p, x, y) => disc(x, y, 3.9, p.who) + (p.king
    ? `<path d="M${x - 2.2} ${y + 1.5}v-3l1.2 1.2l1 -2l1 2l1.2 -1.2v3z" class="crown"/>`
    : `<circle cx="${x}" cy="${y}" r="2.6" class="groove"/>`));

// U+FE0E asks for a text glyph, otherwise Android draws the pawn as an emoji.
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const CHESS_NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
function chess(v) {
  const { s } = v, checked = inCheck(s, s.turn) ? s.board.indexOf(s.turn ? 'k' : 'K') : -1;
  // A promotion has four versions of the same step. The board only needs the first.
  const legal = v.legal.filter(m => landing(s.board, m).to === (m & 63));
  return squares({ ...v, legal }, 'Chess',
    p => `${p < 'a' ? 'white' : 'black'} ${CHESS_NAMES[p.toLowerCase()]}`,
    (p, x, y, i) => (i === checked ? `<circle cx="${x}" cy="${y}" r="4.6" class="check"/>` : '')
      + `<text x="${x}" y="${y + 3}" class="piece ${p < 'a' ? 'white' : 'black'}">${GLYPH[p.toLowerCase()]}︎</text>`);
}

// What each side has captured, shown under the board.
const FULL = { q: 1, r: 2, b: 2, n: 2, p: 8 };
export function captured(s, seat) {
  const lost = who => Object.entries(FULL).map(([k, n]) => GLYPH[k].repeat(Math.max(0, n - s.board.filter(p => p === (who ? k : k.toUpperCase())).length))).join('');
  const row = (who, side) => `<span class="${side}" aria-label="${side === 'mine' ? 'You' : 'They'} captured">${[...lost(who)].map(g => `<i class="${who ? 'black' : 'white'}">${g}\uFE0E</i>`).join('')}</span>`;
  return lost(0) || lost(1) ? `<p class="captured">${row(1 - seat, 'mine')}${row(seat, 'theirs')}</p>` : '';
}

// Table seen from the thrower's end: grid row 63 is the far edge.
export const PONG = { w: 74, h: 104, tee: { x: 37, y: 90 } };
export const pongSpot = (x, y) => ({ x: x + 5, y: 70 - y });
function pong({ s, seat, over, missed }) {
  const shown = s.winner !== null ? s.winner : s.turn;
  const rack = CUPS.map((c, i) => {
    const { x, y } = pongSpot(c.x2 / 2, c.y);
    return s.cups[shown][i]
      ? `<circle cx="${x}" cy="${y}" r="4.3" class="cup p${other(shown)}"/><circle cx="${x}" cy="${y}" r="3.1" class="beer"/>`
      : `<circle cx="${x}" cy="${y}" r="4" class="gone"/>`;
  }).join('');
  const ready = !over && s.turn === seat;
  const ball = ready ? `<circle cx="${PONG.tee.x}" cy="${PONG.tee.y}" r="2.4" class="ball"/>` : '';
  // Where your last miss came down, to correct from.
  const spot = ready && missed ? pongSpot(missed.x, missed.y) : null, trace = spot ? `<path d="M${spot.x - 1.4} ${spot.y - 1.4}l2.8 2.8m0 -2.8l-2.8 2.8" class="trace"/>` : '';
  return svg(PONG.w, PONG.h, 'Cup Pong table',
    `<rect x="3" y="2" width="68" height="78" rx="2" class="table"/><path d="M37 2V80" class="mid"/>${rack}${trace}<path id="aim" class="aim"/><g id="ball">${ball}</g>`);
}

export const draw = { cp: pong, c4: four, ch: chess, ck: checkers, rv: reversi, db: dots, mc: mancala, gm: gomoku };
