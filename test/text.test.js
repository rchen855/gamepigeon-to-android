import test from 'node:test';
import assert from 'node:assert/strict';
import { GAMES, replay, play, seedOf } from '../docs/games.js';
import { TEXT_GAMES, readReply, writeTurn, takeReplies } from '../docs/text.js';

test('replies are read, chat is left alone, illegal moves are flagged', () => {
  const s = GAMES.c4.init();
  for (const t of ['4', ' 4 ', '4.', '4!', '4️⃣']) assert.equal(readReply('c4', s, t), 3, t);
  for (const t of ['haha 4 sure', '44', '8', '0', '', 'ok', '4pm?']) assert.equal(readReply('c4', s, t), null, t);
  const full = replay(GAMES.c4, [0, 0, 0, 0, 0, 0]).at(-1);
  assert.equal(readReply('c4', full, '1'), 'illegal');
});

test('the example in every prompt is itself a legal reply', () => {
  let checked = 0;
  for (const code of ['rv', 'ck']) for (let seed = 1; seed < 20; seed++) {
    let states = [GAMES[code].init()], r = seed;
    while (states.at(-1).winner === null && states.length < 120) {
      const s = states.at(-1), legal = GAMES[code].legal(s);
      if (s.turn === 1) {
        const example = /like ([\d ]+)\./.exec(writeTurn(code, states))[1];
        assert.ok(Number.isInteger(readReply(code, s, example)), `${code} ${example}`);
        checked++;
      }
      r = (r * 48271) % 2147483647;
      states.push(play(GAMES[code], s, legal[r % legal.length]));
    }
  }
  assert.ok(checked > 200);
});

test('every legal friend move can be typed', () => {
  const digits = (n, max) => n ? digits(n - 1, max).flatMap(p => Array.from({ length: max }, (_, i) => p + (i + 1))) : [''];
  for (const code of TEXT_GAMES) {
    const first = GAMES[code].legal(GAMES[code].init()).find(m => GAMES[code].apply(GAMES[code].init(), m).turn === 1);
    const s = replay(GAMES[code], [first]).at(-1);
    const typed = digits({ c4: 1, mc: 1, rv: 2, ck: 4 }[code], 8).map(t => readReply(code, s, t)).filter(Number.isInteger);
    assert.deepEqual([...new Set(typed)].sort((a, b) => a - b), [...GAMES[code].legal(s)].sort((a, b) => a - b), code);
  }
});

test('checkers board is turned so the friend plays up the screen', () => {
  const states = replay(GAMES.ck, [GAMES.ck.legal(GAMES.ck.init())[0]]);
  const rows = writeTurn('ck', states).split('\n').slice(2, 10);
  assert.match(rows[7], /🔵/);
  assert.match(rows[0], /🟠/);
});

test('incoming texts reach the right game and nothing else', () => {
  const game = (over) => ({ code: 'c4', text: true, name: 'Sam', seat: 0, moves: [3], sent: 1, sentAt: 100, ...over });
  const a = game(), b = game({ sentAt: 200 }), c = game({ name: 'Alex', sentAt: 300 });
  const changed = takeReplies([a, b, c], [
    { from: 'sam', text: 'nice one', at: 250 },
    { from: 'sam', text: '5', at: 260 },
    { from: 'Sam', text: '2', at: 150 },
    { from: 'Stranger', text: '1', at: 400 },
  ], replay);
  assert.deepEqual(a.moves, [3, 1], 'sent before game b existed');
  assert.deepEqual(b.moves, [3, 4]);
  assert.deepEqual(c.moves, [3]);
  assert.equal(changed.length, 2);
  const old = game({ sentAt: 500 });
  assert.equal(takeReplies([old], [{ from: 'Sam', text: '1', at: 400 }], replay).length, 0, 'older than the board');
});

test('replies follow the variation the game was started with', () => {
  const g = { id: '1bcdefgh', code: 'ck', text: true, name: 'Sam', seat: 0, sent: 3, sentAt: 100 }; // 1: Relaxed
  // orange 5,0 to 4,1, blue 2,3 to 3,2, then orange elsewhere: blue could jump, but need not
  g.moves = [40 * 64 + 33, 21 * 64 + 28, 42 * 64 + 35];
  const s = replay(GAMES.ck, g.moves, seedOf(g.id)).at(-1), legal = GAMES.ck.legal(s), step = legal.find(m => Math.abs((m >> 9) - ((m & 63) >> 3)) === 1);
  assert.ok(legal.some(m => Math.abs((m >> 9) - ((m & 63) >> 3)) === 2) && step);
  const at = i => `${(63 - i >> 3) + 1}${(63 - i) % 8 + 1}`;
  takeReplies([g], [{ from: 'Sam', text: `${at(step >> 6)} ${at(step & 63)}`, at: 200 }], replay);
  assert.equal(g.moves[3], step);
});

test('a free turn asks the friend to go again', () => {
  const states = replay(GAMES.mc, [0, 2]); // friend ends in their store
  assert.equal(states.at(-1).turn, 1);
  assert.match(writeTurn('mc', states), /You go again/);
});
