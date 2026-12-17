// A whole game fits in a link:  #1/<game>/<id>/<moves>[/<number>]/<check>
// It sits after '#', which browsers never send to the server, so the host of
// this page cannot see anyone's games.
import { GAMES, replay, seedOf } from './games.js';
import { letterFor } from './modes.js';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// Longer than any real game. Shots take the most work to replay, so fewer of those.
const MAX_MOVES = { 1: 2500, 2: 2000, 3: 800, 4: 100 };

export const encodeMoves = (moves, width) => moves.map(m => {
  let out = '';
  for (let i = 0; i < width; i++) { out = B64[m % 64] + out; m = Math.floor(m / 64); }
  return out;
}).join('');

export function decodeMoves(text, width) {
  if (text.length % width) throw new Error('bad length');
  const moves = [];
  for (let i = 0; i < text.length; i += width) {
    let m = 0;
    for (const c of text.slice(i, i + width)) {
      const v = B64.indexOf(c);
      if (v < 0) throw new Error('bad character');
      m = m * 64 + v;
    }
    moves.push(m);
  }
  return moves;
}

// Catches links cut short or altered in transit. It is not anti-cheat. Always
// letters and digits, so messaging apps do not drop the last character.
export function checksum(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return (h % 36 ** 4).toString(36).padStart(4, '0');
}

// <number> is the sender's own phone number, if they gave it, so the other phone
// can reply to the same conversation in one tap. '+' is written as 'p'.
export function cleanNumber(text) {
  const n = text.replace(/[^+\d]/g, '');
  return /^\+?\d{5,15}$/.test(n) ? n : '';
}

export function toFragment({ code, id, moves, from = '' }) {
  const number = cleanNumber(from).replace('+', 'p');
  const body = `1/${code}/${id}/${encodeMoves(moves, GAMES[code].width)}${number && `/${number}`}`;
  return `#${body}/${checksum(body)}`;
}

// Returns { code, id, moves, from } or throws. Every move is checked against the rules.
export function fromFragment(hash) {
  const m = /^#(1\/([a-z0-9]{2})\/([a-z0-9]{8})\/([\w-]+)(?:\/(p?\d{5,15}))?)\/([a-z0-9]{4})$/.exec(hash);
  if (!m || !Object.hasOwn(GAMES, m[2])) throw new Error('not a game link');
  if (checksum(m[1]) !== m[6]) throw new Error('damaged link');
  const game = GAMES[m[2]], moves = decodeMoves(m[4], game.width);
  if (moves.length > MAX_MOVES[game.width]) throw new Error('too long');
  replay(game, moves, seedOf(m[3]));
  return { code: m[2], id: m[3], moves, from: (m[5] ?? '').replace('p', '+') };
}

export function newId(mode = 0, count = 1) {
  const [first, ...rest] = crypto.getRandomValues(new Uint8Array(8));
  return letterFor(mode, count, () => first / 256) + rest.map(b => (b % 36).toString(36)).join('');
}

const startsWith = (long, short) => short.every((m, i) => long[i] === m);

// Decide what to do when a link arrives for a game this phone may already know.
export function merge(saved, incoming) {
  if (!saved) return 'new';
  if (saved.code !== incoming.code) return 'conflict';
  if (startsWith(saved.moves, incoming.moves)) return 'old'; // same or an earlier turn
  if (startsWith(incoming.moves, saved.moves)) return 'update';
  return 'conflict';
}

// Plain ASCII on purpose: one fancy character shrinks an SMS from 160 to 70.
export const messageText = (name, url, over) => `${name} - ${over ? 'good game!' : 'your move!'} ${url}`;

export function smsHref(number, body, isApple) {
  const to = number.replace(/[^+\d]/g, '');
  return `sms:${to}${isApple ? '&' : '?'}body=${encodeURIComponent(body)}`;
}
