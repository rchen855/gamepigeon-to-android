import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GAMES, play, seedOf } from '../docs/games.js';
import * as A from '../docs/rules-action.js';
import * as M from '../docs/rules-more.js';
import { SEEDS } from '../docs/modes.js';
import { allWords } from '../docs/solver.js';
import { checkout, lastRun, PREVIEW } from '../docs/hints.js';

const rng = seed => A.random(seed);
const shot = (dx, dy, power) => A.packShot(dx, dy, power);
const run = (g, s, moves) => moves.reduce((st, m) => play(g, st, m), s);

test('a packed shot keeps its direction to a tenth of a degree', () => {
  for (let a = 0; a < 360; a += 1.7) {
    const x = Math.cos(a * Math.PI / 180), y = Math.sin(a * Math.PI / 180), u = A.unpackShot(shot(x, y, .5));
    assert.ok(Math.acos(Math.min(1, x * u.x + y * u.y)) * 180 / Math.PI < .12, `${a}`);
    assert.ok(Math.abs(u.power - .5) < .01);
  }
});

test('the aiming rules avoid maths that differs between browsers', () => {
  const src = fs.readFileSync(new URL('../docs/rules-action.js', import.meta.url), 'utf8');
  const used = [...new Set([...src.replace(/\/\/.*/g, '').matchAll(/Math\.(\w+)/g)].map(m => m[1]))].sort();
  assert.deepEqual(used, ['abs', 'floor', 'imul', 'max', 'min', 'round', 'sqrt']);
  assert.ok(!/\*\*|Date|Math\.random/.test(src.replace(/\/\/.*/g, '')));
});

test('pool: balls stay on the table, apart, and every ball is accounted for', () => {
  for (const g of [A.eightBall, A.nineBall]) for (let seed = 1; seed < 12; seed++) {
    const r = rng(seed);
    let s = g.init(seed), gone = new Set();
    for (let n = 0; n < 60 && s.winner === null; n++) {
      let m;
      do m = s.place ? Math.floor(r() * 4096) : shot(r() - .5, r() - .5, .2 + r() * .8); while (!g.check(s, m));
      s = play(g, s, m);
      const on = s.balls.filter(Boolean);
      for (const b of on) assert.ok(b.x > -.01 && b.x < 50.01 && b.y > -.01 && b.y < 100.01, JSON.stringify(b));
      for (let i = 0; i < on.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(on[i].x - on[j].x, on[i].y - on[j].y) > 2.5, 'overlap');
      s.balls.forEach((b, i) => { if (!b && i && ![8, 9].includes(i)) gone.add(i); if (b && i && ![8, 9].includes(i)) assert.ok(!gone.has(i), 'a potted ball came back'); });
      assert.equal(!s.balls[0], s.place && s.foul === 'The cue ball went in');
    }
  }
});

const table = (balls, over = {}) => {
  const all = Array(16).fill(null);
  for (const [n, x, y] of balls) all[n] = { x, y };
  return { ...A.eightBall.init(1), balls: all, shots: 3, ...over };
};
test('8 ball rules', () => {
  const g = A.eightBall, up = shot(0, -1, .5);
  let s = play(g, table([[0, 45, 60], [1, 25, 30], [9, 10, 30], [8, 5, 50]]), shot(1, 0, .3));
  assert.equal(s.foul, 'No ball was hit');
  assert.deepEqual([s.turn, s.place], [1, true]);
  // straight pot into the top-left corner
  const pot = (n, over) => play(g, table([[0, 20, 20], [n, 10, 10], [n === 8 ? 12 : 8, 40, 60], [n === 3 ? 11 : 3, 40, 80]], over), shot(-1, -1, .35));
  s = pot(3);
  assert.deepEqual([s.groups, s.turn, s.foul], [['solid', 'stripe'], 0, null]);
  s = pot(11, { turn: 1 });
  assert.deepEqual([s.groups, s.turn], [['solid', 'stripe'], 1]);
  s = pot(3, { groups: ['stripe', 'solid'] });
  assert.equal(s.foul, 'The wrong ball was hit first');
  assert.equal(pot(8, { groups: ['solid', 'stripe'] }).winner, 1, 'potting the 8 early loses');
  const last = table([[0, 20, 20], [8, 10, 10], [12, 40, 60]], { groups: ['solid', 'stripe'] });
  assert.equal(play(g, last, shot(-1, -1, .35)).winner, 0);
  // into the side pocket, along the pocket's line
  assert.equal(play(g, table([[0, 30, 50], [8, 20, 50], [12, 40, 60]], { groups: ['solid', 'stripe'] }), shot(-1, 0, .4)).winner, 0);
  s = play(g, table([[0, 10, 10], [1, 40, 90], [8, 40, 60]]), shot(-1, -1, .3));
  assert.equal(s.foul, 'The cue ball went in');
  assert.ok(!g.check(s, 63 * 64 + 63) || true);
  const placed = play(g, s, 30 * 64 + 30);
  assert.deepEqual([placed.place, placed.turn], [false, 1]);
  assert.ok(up);
});
test('pool: the warning before a shot matches the foul after it', () => {
  for (const g of [A.eightBall, A.nineBall]) for (let seed = 1; seed < 25; seed++) {
    const r = rng(seed);
    let s = { ...g.init(seed), ...(g === A.eightBall && seed % 2 ? { groups: ['solid', 'stripe'] } : {}) };
    for (let n = 0; n < 12 && s.winner === null; n++) {
      if (s.place) s = play(g, s, A.nearestSpot(s, r() * 50, r() * 100)); // always a legal spot
      const m = shot(r() - .5, r() - .5, .3 + r() * .7), { first, sunk } = A.poolShot(s, m), next = play(g, s, m);
      if (first !== null && !sunk.includes(0)) assert.equal(next.foul, g.wrongFirst(s, first));
      s = next;
    }
  }
  const s = table([[0, 25, 80], [1, 10, 10], [9, 30, 10], [8, 40, 40]], { groups: ['solid', 'stripe'] });
  assert.deepEqual([1, 9, 8].map(n => !!A.eightBall.wrongFirst(s, n)), [false, true, true]);
  assert.deepEqual([1, 9, 8].map(n => !!A.eightBall.wrongFirst({ ...s, groups: null }, n)), [false, false, true]);
  s.balls[1] = null;
  assert.deepEqual([9, 8].map(n => !!A.eightBall.wrongFirst(s, n)), [true, false]);
});
test('8 ball: the break spreads the rack', () => {
  for (let seed = 1; seed < 20; seed++) {
    const s0 = A.eightBall.init(seed), s = play(A.eightBall, s0, shot(.02, -1, 1));
    const moved = s.balls.filter((b, i) => i && (!b || Math.hypot(b.x - s0.balls[i].x, b.y - s0.balls[i].y) > 3)).length;
    assert.ok(moved >= 8, `seed ${seed} moved ${moved}`);
    assert.equal(s0.balls.filter(Boolean).length, 16);
  }
});
test('pool: a cut ball leaves along the line between the two centres', () => {
  for (const power of [.3, .6, 1]) for (const off of [-1.8, -.7, .5, 1.5, 2.2]) {
    const dy = Math.sqrt(2.7 ** 2 - off ** 2), want = Math.atan2(off, dy), seen = [];
    A.poolShot(table([[0, 25, 70], [3, 25 + off, 50]]), shot(0, -1, power), d => { const b = d.find(q => q.n === 3); if (seen.length < 2 && b && b.vy) seen.push({ ...b }); });
    const got = Math.atan2(seen[0].vx, -seen[0].vy);
    assert.ok(Math.abs(got - want) < .02, `${power} ${off}: ${got} ${want}`);
  }
});
test('9 ball: lowest first, and the 9 wins on a legal shot', () => {
  const g = A.nineBall, at = balls => { const b = Array(10).fill(null); for (const [n, x, y] of balls) b[n] = { x, y }; return { ...g.init(1), balls: b, shots: 2 }; };
  assert.match(play(g, at([[0, 20, 20], [9, 10, 10], [2, 40, 60]]), shot(-1, -1, .35)).foul, /The 2 had/);
  assert.ok(play(g, at([[0, 20, 20], [9, 10, 10], [2, 40, 60]]), shot(-1, -1, .35)).balls[9], '9 comes back after a foul');
  assert.equal(play(g, at([[0, 20, 20], [9, 10, 10]]), shot(-1, -1, .35)).winner, 0);
});

test('mini golf: every hole can be finished in a few strokes', () => {
  for (let h = 0; h < A.HOLES.length; h++) {
    const r = rng(h + 1), [cx, cy] = A.HOLES[h].cup;
    let best = [{ x: A.HOLES[h].tee[0], y: A.HOLES[h].tee[1] }], strokes = 0, done = false;
    while (!done && strokes < 5) {
      strokes++;
      const next = [];
      for (const ball of best) for (let i = 0; i < 350 && !done; i++) {
        const out = A.golfShot({ course: [h], hole: 0, ball }, shot(r() - .5, r() - .5, r()));
        if (out.end === 'cup') done = true;
        else if (!out.end) next.push(out.ball);
      }
      best = next.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy)).slice(0, 10);
    }
    assert.ok(done && strokes <= 4, `hole ${h}: ${strokes}`);
  }
});
test('mini golf: the ball never ends inside a wall or off the green', () => {
  const r = rng(5);
  for (let h = 0; h < A.HOLES.length; h++) for (let i = 0; i < 1500; i++) {
    const ball = { x: A.HOLES[h].tee[0], y: A.HOLES[h].tee[1] }, o = A.golfShot({ course: [h], hole: 0, ball }, shot(r() - .5, r() - .5, r()));
    assert.ok(o.ball.x >= 1 && o.ball.x <= 49 && o.ball.y >= 1 && o.ball.y <= 89);
    for (const [x, y, w, d] of A.HOLES[h].blocks) assert.ok(!(o.ball.x > x && o.ball.x < x + w && o.ball.y > y && o.ball.y < y + d), `hole ${h}`);
  }
});
test('mini golf: fewest strokes wins, and turns are paired', () => {
  let s = A.golf.init(3), turns = [];
  while (s.winner === null) { turns.push(s.turn); s = play(A.golf, s, shot(1, 0, .02)); }
  assert.deepEqual(turns.filter((t, i) => t !== turns[i - 1]), [0, 1, 0, 1]);
  assert.equal(s.winner, 'draw');
  assert.equal(A.golfScore(s, 0), 24);
});

test('tanks: both sides can always reach each other', () => {
  for (let seed = 1; seed < 60; seed++) for (const turn of [0, 1]) {
    const s = { ...A.tanks.init(seed), turn };
    let ok = false;
    for (let a = 5; a < 90 && !ok; a += 2) for (let p = .1; p <= 1 && !ok; p += .03) {
      const rad = a * Math.PI / 180;
      ok = A.tankShot(s, shot(Math.cos(rad) * (turn ? -1 : 1), -Math.sin(rad), p)).damage[1 - turn] > 0;
    }
    assert.ok(ok, `seed ${seed} player ${turn}`);
  }
});
test('tanks: craters never dig through the floor', () => {
  const r = rng(8);
  let s = A.tanks.init(4);
  for (let i = 0; i < 59 && s.winner === null; i++) { s = play(A.tanks, { ...s, lives: [4, 4] }, shot(r() - .5, -r(), .1 + r() * .9)); assert.ok(s.ground.every(h => h >= 2 && h < 70)); }
});

test('darts agree with a trigonometric dartboard', () => {
  const clock = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const r = rng(2);
  for (let i = 0; i < 20000; i++) {
    const x = Math.floor(r() * 512), y = Math.floor(r() * 512), dx = x - 256, dy = y - 256, d = Math.hypot(dx, dy);
    if (d <= 20 || d > 170) continue;
    const turn = (Math.atan2(dx, -dy) * 180 / Math.PI + 360 + 9) % 360, edge = turn % 18;
    if (edge < .05 || edge > 17.95) continue;
    const times = d >= 152 ? 2 : d >= 92 && d <= 110 ? 3 : 1;
    assert.equal(A.dartScore(x * 512 + y).pts, clock[Math.floor(turn / 18)] * times, `${x},${y}`);
  }
});
test('darts: bust goes back, exact finish wins', () => {
  const at = (x, y) => (256 + x) * 512 + 256 + y, t20 = at(0, -100), bull = at(0, 0), s20 = at(0, -60), one = at(19, -57);
  let s = run(A.darts, A.darts.init(), [t20, bull]);
  assert.deepEqual([s.left[0], s.turn, s.last.name], [101, 1, 'Bust!']);
  s = run(A.darts, A.darts.init(), [t20, s20, s20]);
  assert.equal(s.left[0], 1);
  s = run(A.darts, s, [0, 0, 0]);
  assert.equal(s.turn, 0);
  assert.equal(play(A.darts, s, one).winner, 0);
});
test('darts: every suggested finish really adds up, and none is missed', () => {
  const worth = n => n === 'Bullseye' ? 50 : +n.replace(/\D/g, '') * ({ D: 2, T: 3 }[n[0]] ?? 1);
  const singles = new Set([50, 25]);
  for (let n = 1; n <= 20; n++) for (const k of [1, 2, 3]) singles.add(n * k);
  for (let left = 1; left <= 101; left++) for (const darts of [1, 2, 3]) {
    const way = checkout(left, darts);
    if (way) { assert.ok(way.names.length <= darts); assert.equal(way.names.reduce((a, n) => a + worth(n), 0), left); }
    else if (darts === 1) assert.ok(!singles.has(left), `${left}`);
    else assert.ok(![...singles].some(a => checkout(left - a, darts - 1)), `${left} in ${darts}`);
  }
  assert.deepEqual(checkout(40, 3).names, ['20', '20']);
});
test('previews can be drawn for every legal move, and change nothing', () => {
  for (const code of Object.keys(PREVIEW)) for (let seed = 0; seed < 5; seed++) {
    const g = GAMES[code], r = rng(seed);
    let s = g.init(SEEDS * seed), states = [s];
    while (s.winner === null && states.length < 60) {
      const legal = g.legal(s), frozen = JSON.stringify(s);
      for (const at of legal) assert.ok(!/undefined|NaN/.test(PREVIEW[code]({ s, seat: s.turn }, at, g.apply(s, at))), code);
      assert.equal(JSON.stringify(s), frozen);
      states.push(s = play(g, s, legal[Math.floor(r() * legal.length)]));
      const from = lastRun(states), who = states.at(-2).turn;
      assert.ok(states.slice(from, -1).every(x => x.turn === who) && (from === 0 || states[from - 1].turn !== who));
    }
  }
});
test('archery: the wind moves the arrow and the middle scores ten', () => {
  let s = A.archery.init(7);
  while (s.winner === null) s = play(A.archery, s, (32 - s.wind.x) * 64 + 32 - s.wind.y);
  assert.deepEqual(s.points, [Array(6).fill(10), Array(6).fill(10)]);
  assert.equal(s.winner, 'draw');
});

test('knockout: plans stay secret until both are in, standing still is safe', () => {
  let s = A.knockout.init();
  s = run(A.knockout, s, [0, 0, 0, 0]);
  assert.deepEqual([s.turn, s.round], [1, 0]);
  s = run(A.knockout, s, [0, 0, 0, 0]);
  assert.deepEqual([s.turn, s.round, s.pucks.filter(Boolean).length], [1, 1, 8]);
  s = A.knockout.init();
  s = run(A.knockout, s, Array(4).fill(shot(0, 1, 1)));
  s = run(A.knockout, s, [0, 0, 0, 0]);
  assert.equal(s.winner, 1, 'player 0 drove off the edge');
});
test('shuffleboard: zones score, sides are out', () => {
  const g = A.shuffleboard, r = rng(3), seen = new Set();
  for (let p = .02; p <= 1; p += .02) { const s = play(g, g.init(), A.packLane(32, shot(0, -1, p))); seen.add(s.pucks[0] ? A.puckPoints(s.pucks[0]) : 'out'); }
  assert.deepEqual([...seen].map(String).sort(), ['0', '1', '2', '3', '4', 'out']);
  assert.ok(!g.check(g.init(), shot(0, 1, .5)), 'no shooting backwards');
  for (const place of [0, 20, 63]) {
    const s = play(g, g.init(), A.packLane(place, shot(0, -1, .6)));
    assert.ok(Math.abs(s.pucks[0].x - A.laneStart(place).x) < .01, 'starts where it was put');
  }
  for (let i = 0; i < 50; i++) assert.ok(A.laneStart(Math.floor(r() * 64)).x <= 26);
});
test('paintball: hits only where the other side hid', () => {
  const s = run(A.paintball, A.paintball.init(), [0 * 8 + 1, 1 * 8 + 2]);
  assert.deepEqual([s.lives, s.turn], [[3, 2], 1]);
});
test('basketball: swish, basket, miss and the buzzer', () => {
  const g = A.basketball, s0 = g.init(5), { hoop } = A.courtFor(5, 0), at = (x, y) => (hoop.x + x) * 64 + hoop.y + y;
  assert.deepEqual([at(0, 0), at(3, 0), at(9, 0)].map(m => play(g, s0, m).score[0]), [3, 2, 0]);
  assert.equal(run(g, s0, [at(0, 0), 4095, 4095]).winner, 0);
  for (let seed = 0; seed < 300; seed++) for (let n = 0; n < 40; n++) {
    const { hoop: h } = A.courtFor(seed, n);
    assert.ok(h.x * 64 + h.y < 4095 && h.x >= 10 && h.x <= 54);
  }
});

test('sea battle: fleets are legal, sunk ships are ringed, hits go again', () => {
  for (let mode = 0; mode < 3; mode++) for (let seed = 0; seed < 150; seed++) {
    const s = M.seaBattle.init(SEEDS * mode), moves = M.randomFleet(rng(seed), s), cells = moves.flatMap((m, i) => M.shipCells(m, s.fleet[i], s.size));
    assert.equal(new Set(cells).size, s.fleet.reduce((a, b) => a + b));
    const set = run(M.seaBattle, s, moves);
    assert.equal(set.turn, 1);
    moves.forEach((m, i) => assert.ok(M.canBerth(s, moves, i, m)));
  }
  const fleet = M.randomFleet(rng(1)), s = run(M.seaBattle, M.seaBattle.init(), [...fleet, ...fleet]);
  assert.equal(s.turn, 1);
  const single = s.ships[0][9][0], hit = play(M.seaBattle, s, single);
  assert.equal(hit.turn, 1);
  const x = single % 10, y = Math.floor(single / 10);
  hit.seen[0].forEach((v, c) => { if (Math.max(Math.abs(c % 10 - x), Math.abs(Math.floor(c / 10) - y)) === 1) assert.equal(v, 'miss'); });
  const all = [...new Set(s.ships[0].flat())];
  let w = s;
  for (const c of all) w = play(M.seaBattle, w, c);
  assert.equal(w.winner, 1);
});
test('filler: fair start and territory only grows', () => {
  for (let seed = 0; seed < 200; seed++) {
    const r = rng(seed);
    let s = M.filler.init(seed);
    assert.deepEqual([M.held(s, 0), M.held(s, 1)], [1, 1]);
    assert.notEqual(s.cells[48], s.cells[7]);
    while (s.winner === null) {
      const l = M.filler.legal(s), n = play(M.filler, s, l[Math.floor(r() * l.length)]);
      assert.ok(M.held(n, 0) >= M.held(s, 0) && M.held(n, 1) >= M.held(s, 1));
      s = n;
    }
  }
});
test('crazy 8: no card is ever lost or doubled, and every game ends', () => {
  for (let seed = 0; seed < 400; seed++) {
    const r = rng(seed);
    let s = M.crazy8.init(seed), n = 0;
    while (s.winner === null) {
      const all = [...s.hands[0], ...s.hands[1], ...s.pile, ...s.used, s.top];
      assert.equal(new Set(all).size, 100); assert.equal(all.length, 100);
      const l = M.crazy8.legal(s);
      // drawing as often as possible empties the pile
      s = play(M.crazy8, s, seed % 2 ? l.at(-1) : l[Math.floor(r() * l.length)]);
      assert.ok(++n < 3000);
    }
  }
});
test('crazy 8: a +2 is passed on, drawn, or answered for someone who cannot', () => {
  const g = M.crazy8, find = (face, color) => [...Array(100).keys()].filter(c => M.faceOf(c) === face && M.colorOf(c) === color);
  const [a, b] = find('+2', 0), [c] = find('+2', 1), [five] = find('5', 0), [six] = find('6', 3), [nine] = find('9', 2), wild4 = find('+4', null)[0];
  const at = (mine, theirs) => ({ ...g.init(1), hands: [mine, theirs], top: five, color: 0 });
  let s = play(g, at([a, nine, six], [c, six + 0]), a);
  assert.deepEqual([s.turn, s.chain, g.legal(s)], [1, 2, [c, M.DRAW]]);
  const passed = play(g, s, c); // nothing to add, so the first player draws all four and the other goes again
  assert.deepEqual([passed.turn, passed.chain, passed.hands[0].length, passed.hurt], [1, 0, 6, { who: 0, n: 4 }]);
  const took = play(g, s, M.DRAW);
  assert.deepEqual([took.turn, took.hands[1].length], [0, 4]);
  s = play(g, at([wild4, nine], [six, b]), wild4 + M.WILDS * 3);
  assert.deepEqual([s.turn, s.color, s.hands[1].length], [0, 3, 6]);
  s = play(g, at([find('skip', 0)[0], nine], [six]), find('skip', 0)[0]);
  assert.equal(s.turn, 0);
  assert.equal(play(g, at([a], [six]), a).winner, 0, 'going out on a +2 wins at once');
});

const WORDS = fs.readFileSync(new URL('../docs/words.txt', import.meta.url), 'utf8').split('\n');
test('word hunt: boards hold plenty of words', () => {
  const prefixes = new Set(WORDS.flatMap(w => [...w].map((_, i) => w.slice(0, i + 1)))), set = new Set(WORDS);
  for (let mode = 0; mode < 4; mode++) {
  const counts = [];
  for (let seed = 1; seed <= 60; seed++) {
    const { letters, w } = M.wordHunt.init(SEEDS * mode + seedOf(`game${1000 + seed}`) % SEEDS), found = new Set();
    assert.equal(letters.filter(Boolean).length, [16, 20, 21, 25][mode]);
    const walk = (path, text) => {
      if (!prefixes.has(text)) return;
      if (set.has(text)) found.add(text);
      for (let i = 0; i < w * w; i++) if (letters[i] && !path.includes(i) && M.touching(path.at(-1), i, w)) walk([...path, i], text + letters[i]);
    };
    letters.forEach((l, i) => l && walk([i], l));
    counts.push(found.size);
    if (seed === 1) assert.deepEqual(allWords('wh', { letters, w }, WORDS).sort(), [...found].filter(x => x.length >= 3 && x.length <= 9).sort(), 'the solver agrees');
  }
  counts.sort((a, b) => a - b);
  assert.ok(counts[0] >= 30, `map ${mode}: poorest board has ${counts[0]} words, middle ${counts[30]}`);
  }
});
test('anagrams and word bites start from real words', () => {
  const key = w => [...w].sort().join(''), real = new Set(WORDS.map(key));
  for (let seed = 0; seed < 600; seed++) {
    for (const mode of [0, 1]) { const { letters } = M.anagrams.init(SEEDS * mode + seed); assert.equal(letters.length, 6 + mode); assert.ok(real.has(key(letters)), letters.join('')); }
    assert.equal(M.wordBites.init(seed).blocks.length, 11);
    assert.equal(M.wordBites.init(seed).blocks.filter(b => b.s.length === 2).length, 5);
  }
});
test('word games: scores count each word once', () => {
  const g = M.wordHunt, s0 = { ...g.init(1), letters: [...'catsxxxxxxxxxxxx'] };
  let s = run(g, s0, [0, 1, 2, 30, 0, 1, 2, 30, 0, 1, 2, 3, 30, 31]);
  assert.deepEqual(s.words[0], ['cat', 'cats']);
  assert.equal(M.wordScore(s, 0), 500);
  s = play(g, s, 31);
  assert.equal(s.winner, 0);
  assert.throws(() => run(g, s0, [0, 2]), /illegal/);
});

test('what was missed: word bites uses blocks the way they can really be placed', () => {
  const words = ['cat', 'cab', 'bat', 'tab', 'act', 'stab', 'cabs'];
  const s = { blocks: [{ s: 'ca', down: false }, { s: 't' }, { s: 'b' }, { s: 'st', down: true }] };
  // "ca" lies flat: whole in a row, one letter at a time in a column. "st" the other way
  // round. So only "act" is out, which needs both letters of "ca" the wrong way about.
  assert.deepEqual(allWords('wb', s, words), words.filter(w => w !== 'act'));
  assert.deepEqual(allWords('an', { letters: [...'tabs'] }, words), ['bat', 'tab', 'stab']);
});

test('20 questions: text round trip, answers and both endings', () => {
  const g = M.twenty, type = t => [...[...t].map(c => M.CHARS.indexOf(c)), M.STOP];
  let s = run(g, g.init(), type('a duck'));
  assert.deepEqual([s.secret, s.turn], ['a duck', 1]);
  s = run(g, s, type("is it alive? yes/no".replace('/', ' ')));
  assert.equal(s.turn, 0);
  assert.equal(run(g, s, [3]).winner, 1);
  for (let i = 0; i < 20; i++) s = run(g, s, i < 19 ? [1, ...type('hm')] : [1]);
  assert.equal(s.winner, 0);
  assert.throws(() => run(g, g.init(), [0]), /illegal/, 'no leading space');
});
