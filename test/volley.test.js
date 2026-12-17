import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, replay, play, chessFromFen, CUPS, seedOf, material } from '../docs/games.js';
import { SEEDS } from '../docs/modes.js';
import { randomFleet } from '../docs/rules-more.js';
import { newId, toFragment, fromFragment, merge, messageText, smsHref, checksum } from '../docs/link.js';

const end = (code, moves, seed) => replay(GAMES[code], moves, seed).at(-1);
const perft = (s, d) => d === 0 ? 1 : GAMES.ch.legal(s).reduce((n, m) => n + perft(GAMES.ch.apply(s, m), d - 1), 0);
const at = n => 'abcdefgh'.indexOf(n[0]) + (8 - n[1]) * 8;
const uci = list => list.split(' ').map(m => at(m.slice(0, 2)) * 64 + at(m.slice(2)));

test('chess move generation matches published perft counts', () => {
  assert.deepEqual([1, 2, 3].map(d => perft(GAMES.ch.init(), d)), [20, 400, 8902]);
  const kiwipete = chessFromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -');
  assert.deepEqual([1, 2, 3].map(d => perft(kiwipete, d)), [48, 2039, 97862]);
  const pins = chessFromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -');
  assert.deepEqual([1, 2, 3, 4].map(d => perft(pins, d)), [14, 191, 2812, 43238]);
});
test('chess ends in checkmate', () => {
  assert.equal(end('ch', uci('f2f3 e7e5 g2g4 d8h4')).winner, 1);
});
test('chess promotes to any piece, matching published counts', () => {
  const s = chessFromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq -');
  assert.deepEqual([1, 2, 3].map(d => perft(s, d)), [6, 264, 9467]);
  const g = GAMES.ch, w = chessFromFen('7k/P7/8/8/8/8/p7/7K w - -'), b = { ...w, turn: 1 };
  assert.deepEqual([0, 8, 16, 24].map(n => play(g, w, 8 * 64 + n).board[0]), ['Q', 'R', 'B', 'N']);
  assert.deepEqual([56, 48, 40, 32].map(to => play(g, b, 48 * 64 + to).board[56]), ['q', 'r', 'b', 'n']);
  assert.equal(play(g, w, 8 * 64 + 16).last, 8 * 64);
  assert.equal(material(w, 0), 1);
});
test('chess draws: repetition, too few pieces, stalemate', () => {
  const there = uci('g1f3 g8f6 f3g1 f6g8');
  assert.equal(end('ch', there).winner, null);
  assert.deepEqual([end('ch', [...there, ...there]).winner, end('ch', [...there, ...there]).why], ['draw', 'Same position three times']);
  assert.equal(play(GAMES.ch, chessFromFen('7k/8/8/8/8/8/6pK/8 w - -'), 55 * 64 + 54).winner, 'draw');
  assert.match(play(GAMES.ch, chessFromFen('k7/8/1K6/8/8/8/8/2Q5 w - -'), uci('c1c7')[0]).why, /Stalemate/);
});
test('variations come from the id alone', () => {
  for (const g of Object.values(GAMES)) for (let m = 0; m < (g.modes?.length ?? 1); m++) for (let i = 0; i < 40; i++) {
    const id = newId(m, g.modes?.length ?? 1);
    assert.match(id, /^[a-z0-9]{8}$/);
    if (g.modes) assert.equal(Math.floor(seedOf(id) / SEEDS) % g.modes.length, m);
  }
});
test('four in a row: vertical, and no wrap around the edge', () => {
  assert.equal(end('c4', [0, 1, 0, 1, 0, 1, 0]).winner, 0);
  assert.equal(end('c4', [4, 0, 5, 0, 6, 1]).winner, null);
  assert.throws(() => end('c4', [0, 0, 0, 0, 0, 0, 0]), /illegal/);
});
test('gomoku: five diagonal wins', () => {
  assert.equal(end('gm', [0, 1, 14, 2, 28, 3, 42, 4, 56]).winner, 0);
});
test('mancala: free turn and capture', () => {
  assert.equal(end('mc', [2]).turn, 0);
  const g = GAMES.mc;
  const s = g.apply({ ...g.init(), pits: [1, 0, 3, 0, 0, 0, 0, 2, 0, 0, 0, 5, 0, 0] }, 0);
  assert.equal(s.pits[6], 6);
});
test('mancala avalanche: keeps going until an empty pit or the store', () => {
  const g = GAMES.mc, s = g.init(SEEDS);
  assert.equal(s.avalanche, true);
  const one = g.apply({ ...s, pits: [1, 1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 5, 0, 0] }, 0);
  assert.deepEqual([one.pits.slice(0, 7), one.laps, one.turn], [[0, 0, 1, 1, 0, 0, 0], [[0, 1], [1, 2, 3]], 1]);
  for (let seed = 0; seed < 200; seed++) { const { pits } = g.init(2 * SEEDS + seed); assert.equal(pits.reduce((a, b) => a + b), 48); assert.deepEqual(pits.slice(0, 7), pits.slice(7)); }
});
test('checkers relaxed: a jump can be turned down', () => {
  const g = GAMES.ck, board = Array(64).fill(null);
  board[60] = { who: 0, king: false }; board[53] = { who: 1, king: false }; board[1] = { who: 1, king: false };
  assert.equal(g.legal({ ...g.init(), board }).length, 1);
  assert.equal(g.legal({ ...g.init(SEEDS), board }).length, 2);
});
test('dots and boxes: closing a box scores and keeps the turn', () => {
  const s = end('db', [0, 3, 12, 13]);
  assert.equal(s.boxes[0], 1);
  assert.equal(s.turn, 1);
});
test('checkers: capture is forced, multi-jump keeps the turn', () => {
  const g = GAMES.ck, man = who => ({ who, king: false });
  const board = Array(64).fill(null);
  board[60] = man(0); board[53] = man(1); board[39] = man(1); board[1] = man(1); board[56] = man(0);
  const s = { ...g.init(), board };
  assert.deepEqual(g.legal(s), [60 * 64 + 46]);
  const hop = play(g, s, 60 * 64 + 46);
  assert.equal(hop.turn, 1, "no second jump, so the turn passes");
  board[39] = null; board[37] = man(1);
  const hop2 = play(g, { ...s, board }, 60 * 64 + 46);
  assert.equal(hop2.turn, 0);
  assert.deepEqual(g.legal(hop2), [46 * 64 + 28]);
});
test('cup pong: hits, misses, balls back, win', () => {
  const aim = c => (c.x2 >> 1) * 64 + c.y;
  assert.equal(end('cp', [0, 0]).turn, 1);
  assert.equal(end('cp', [aim(CUPS[0]), aim(CUPS[1])]).turn, 0);
  assert.equal(end('cp', [aim(CUPS[0]), aim(CUPS[0])]).turn, 1, 'a sunk cup is gone');
  assert.equal(end('cp', CUPS.map(aim)).winner, 0);
});

// Deterministic generator so a failure can be repeated.
const rng = seed => () => (seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 2 ** 32;
test('random full games of every kind survive the trip through a link', () => {
  for (const [code, g] of Object.entries(GAMES)) for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed * 7919), moves = [];
    const id = `${seed.toString(36)}bcd${1000 + seed}`; // a different variation each time
    let s = g.init(seedOf(id));
    if (code === 'bs') for (const m of [...randomFleet(r, s), ...randomFleet(r, s)]) { moves.push(m); s = play(g, s, m); }
    while (s.winner === null && moves.length < 600) {
      const legal = g.legal(s);
      assert.ok(legal === null || legal.length, `${code}: player to move always has a move`);
      let m, tries = 0;
      do m = legal ? legal[Math.floor(r() * legal.length)] : Math.floor(r() * (s.place ? 4096 : 64 ** g.width));
      while (!legal && g.check && !g.check(s, m) && ++tries < 500);
      if (code === 'bb' && s.shots === 60) m = 4095; // out of shots: only the buzzer is left
      moves.push(m); s = play(g, s, m);
    }
    const back = fromFragment(toFragment({ code, id, moves }));
    assert.deepEqual(back.moves, moves);
    assert.deepEqual(end(code, back.moves, seedOf(id)), s);
  }
});
test('cut, altered or cheating links are refused', () => {
  const link = toFragment({ code: 'c4', id: 'abcd1234', moves: [3, 3, 4] });
  for (let i = 1; i < link.length; i++) assert.throws(() => fromFragment(link.slice(0, i)));
  assert.throws(() => fromFragment(link.replace('DDE', 'DDF')), /damaged/);
  const forged = '1/c4/abcd1234/DDDDDDD';
  assert.throws(() => fromFragment(`#${forged}/${checksum(forged)}`), /illegal/);
  assert.throws(() => fromFragment('#1/__/abcd1234/DD/0000'));
});
test('replaying from memory gives exactly what replaying from scratch gives', () => {
  for (const [code, g] of Object.entries(GAMES)) {
    const r = rng(99), seed = 4242, moves = [];
    let s = g.init(seed);
    while (s.winner === null && moves.length < 60) {
      const legal = g.legal(s);
      let m;
      do m = legal ? legal[Math.floor(r() * legal.length)] : Math.floor(r() * (s.place ? 4096 : 64 ** g.width)); while (!legal && g.check && !g.check(s, m));
      moves.push(m); s = play(g, s, m);
    }
    const frozen = JSON.stringify(s);
    for (const n of [moves.length, 3, moves.length, 0, moves.length - 1, moves.length]) replay(g, moves.slice(0, n), seed).push('junk');
    let fresh = g.init(seed);
    for (const m of moves) fresh = g.apply(fresh, m);
    assert.equal(JSON.stringify(replay(g, moves, seed).at(-1)), frozen, code);
    assert.equal(JSON.stringify(fresh), frozen, `${code}: a rule changed an earlier state`);
  }
});
test('junk with a valid checksum is refused quickly, never with a hang', () => {
  const r = rng(5), abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', t0 = Date.now();
  for (let i = 0; i < 4000; i++) {
    const code = Object.keys(GAMES)[i % 25], n = 1 + Math.floor(r() * 400);
    const body = `1/${code}/abcd1234/${Array.from({ length: n }, () => abc[Math.floor(r() * 64)]).join('')}`;
    try { const l = fromFragment(`#${body}/${checksum(body)}`); assert.ok(l.moves.length); } catch (e) { assert.ok(!(e instanceof TypeError || e instanceof RangeError), `${code}: ${e.stack}`); }
  }
  const body = `1/p8/abcd1234/${'ABC'.repeat(5000)}`;
  assert.throws(() => fromFragment(`#${body}/${checksum(body)}`), /too long/);
  assert.ok(Date.now() - t0 < 60000);
});
test('merge handles old, new and conflicting links', () => {
  const g = moves => ({ code: 'c4', moves });
  assert.equal(merge(null, g([1])), 'new');
  assert.equal(merge(g([1]), g([1, 2])), 'update');
  assert.equal(merge(g([1, 2, 3]), g([1, 2])), 'old');
  assert.equal(merge(g([1, 2]), g([1, 3])), 'conflict');
});
test('a typical turn fits in one SMS and the sms link is well formed', () => {
  const url = 'https://example.github.io/gamepigeon-to-android/c4/' + toFragment({ code: 'c4', id: 'abcd1234', moves: [3, 3, 4, 4, 5], from: '+1 (555) 010-1234' });
  const text = messageText('Four in a Row', url, false);
  assert.ok(text.length <= 160, String(text.length));
  assert.match(text, /^[\x20-\x7e]+$/);
  const href = smsHref('(555) 010-1234', text, false);
  assert.ok(href.startsWith('sms:5550101234?body='));
  assert.equal(decodeURIComponent(href.split('body=')[1]), text);
  assert.ok(smsHref('', text, true).startsWith('sms:&body='));
});
test('the sender\'s number survives the link and junk is left out', () => {
  const link = from => fromFragment(toFragment({ code: 'c4', id: 'abcd1234', moves: [3], from }));
  assert.equal(link('+1 (555) 010-1234').from, '+15550101234');
  assert.equal(link('555 010 1234').from, '5550101234');
  for (const junk of ['', '12', 'sam', '1'.repeat(16), '5+5501']) assert.equal(link(junk).from, '');
});
