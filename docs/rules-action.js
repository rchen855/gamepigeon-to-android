// Rules for the aiming games. Both phones replay every shot from the link and must
// get the same answer, so only + - * / and Math.sqrt are used here: browsers agree
// on those to the last bit, but not on sin, cos or atan.

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const byScore = (a, b) => a === b ? 'draw' : a > b ? 0 : 1;

// Same numbers on every phone for the same seed.
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6d2b79f5 >>> 0;
    let t = Math.imul(a ^ a >>> 15, a | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const shuffle = (list, rnd) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// ---- a shot: 12 bits of direction (a point on a square's edge) and 6 of power
export function packShot(dx, dy, power) { // power 0..1
  const ax = Math.abs(dx), ay = Math.abs(dy), big = Math.max(ax, ay) || 1;
  const side = ax >= ay ? (dx >= 0 ? 0 : 2) : (dy >= 0 ? 1 : 3);
  const t = [dy, -dx, -dy, dx][side] / big;
  const step = Math.max(0, Math.min(1023, Math.round((t + 1) * 512)));
  return (side * 1024 + step) * 64 + Math.max(0, Math.min(63, Math.round(power * 63)));
}
export function unpackShot(m) {
  const power = m % 64, d = Math.floor(m / 64), side = d >> 10, t = (d & 1023) / 512 - 1;
  const [x, y] = [[1, t], [-t, 1], [-1, -t], [t, -1]][side];
  const len = Math.sqrt(x * x + y * y);
  return { x: x / len, y: y / len, power: power / 63 };
}

// ---- sliding discs. after(b) handles walls and holes and may set b.out.
export function slide(discs, { friction, bounce = 0.95, after, onHit, limit = 3000 }, tick) {
  for (let n = 0; n < limit; n++) {
    let fast = 0;
    for (const b of discs) if (!b.out) fast = Math.max(fast, b.vx * b.vx + b.vy * b.vy);
    const parts = Math.floor(Math.sqrt(fast) / .6) + 1;
    for (let part = 0; part < parts; part++) {
      for (const b of discs) if (!b.out) { b.x += b.vx / parts; b.y += b.vy / parts; }
      for (let i = 0; i < discs.length; i++) {
        for (let j = i + 1; j < discs.length; j++) if (!discs[i].out && !discs[j].out) collide(discs[i], discs[j], bounce, onHit);
      }
      for (const b of discs) if (!b.out) after(b);
    }
    let moving = false;
    for (const b of discs) {
      if (b.out) continue;
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy), f = b.drag ?? friction;
      if (v <= f) b.vx = b.vy = 0;
      else { const k = (v - f) / v; b.vx *= k; b.vy *= k; moving = true; }
    }
    tick?.(discs);
    if (!moving) break;
  }
  return discs;
}
function collide(a, b, bounce, onHit) {
  let dx = b.x - a.x, dy = b.y - a.y;
  const gap = a.r + b.r, d2 = dx * dx + dy * dy;
  if (d2 >= gap * gap || d2 === 0) return;
  const wx = b.vx - a.vx, wy = b.vy - a.vy, ww = wx * wx + wy * wy, dw = dx * wx + dy * wy;
  if (dw < 0) {
    // Wind back to the instant they touched, so the bounce angle is exact.
    const t = Math.min(1, (dw + Math.sqrt(dw * dw + ww * (gap * gap - d2))) / ww);
    a.x -= a.vx * t; a.y -= a.vy * t; b.x -= b.vx * t; b.y -= b.vy * t;
    dx = b.x - a.x; dy = b.y - a.y;
    const d = Math.sqrt(dx * dx + dy * dy), nx = dx / d, ny = dy / d, k = -(wx * nx + wy * ny) * (1 + bounce) / 2;
    a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny;
    a.x += a.vx * t; a.y += a.vy * t; b.x += b.vx * t; b.y += b.vy * t;
    onHit?.(a, b);
    dx = b.x - a.x; dy = b.y - a.y;
  }
  const d = Math.sqrt(dx * dx + dy * dy), push = (gap - d) / 2;
  if (push > 0 && d > 0) { a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push; }
}
const hasPower = (s, m) => m % 64 > 0;

// ================================================================ pool
export const POOL = { w: 50, h: 100, r: 1.35, pockets: [[0, 0, 2.9], [50, 0, 2.9], [0, 100, 2.9], [50, 100, 2.9], [-1.2, 50, 2.3], [51.2, 50, 2.3]] };
export const poolSpot = m => ({ x: 2 + (m >> 6) * 46 / 63, y: 2 + (m & 63) * 96 / 63 });
const CUE_START = { x: 25, y: 75 };

function rack(order, rows, seed) {
  const rnd = random(seed), balls = Array(Math.max(...order) + 1).fill(null);
  balls[0] = { ...CUE_START };
  let n = 0, y = 25;
  for (const size of rows) {
    for (let i = 0; i < size; i++) {
      // Racked slightly loose and uneven. A perfect rack hands all the energy to the
      // two corner balls and barely breaks.
      balls[order[n++]] = { x: 25 + (2 * i - size + 1) * 1.43 + (rnd() - .5) * .14, y: y + (rnd() - .5) * .14 };
    }
    y -= 2.48;
  }
  return balls;
}
export function poolShot(s, m, tick) {
  const { x, y, power } = unpackShot(m), v = .1 + power * (.6 + 1.4 * power); // finer control of soft shots
  const discs = s.balls.flatMap((b, n) => b ? [{ n, x: b.x, y: b.y, vx: 0, vy: 0, r: POOL.r }] : []);
  discs[0].vx = x * v; discs[0].vy = y * v;
  const sunk = [];
  let first = null;
  slide(discs, {
    friction: .0032,
    onHit(a, b) {
      if (first !== null || a.n !== 0) return;
      first = b.n;
      if (s.shots) return;
      // Packed balls pass a hit straight through to the corners, so on the break the
      // rack also gets a push outwards. Its scatter comes from the shot itself.
      const rnd = random(m);
      for (const c of discs) {
        if (c.n === 0) continue;
        const ox = c.x - 25 + (rnd() - .5) * 6, oy = c.y - 30, len = Math.sqrt(ox * ox + oy * oy) || 1, k = v * (.12 + .3 * rnd());
        c.vx += ox / len * k; c.vy += oy / len * k;
      }
    },
    after(b) {
      for (const [px, py, r] of POOL.pockets) {
        if ((b.x - px) * (b.x - px) + (b.y - py) * (b.y - py) < r * r) { b.out = true; sunk.push(b.n); return; }
      }
      if (b.y - 50 > 1.9 || b.y - 50 < -1.9) {
        if (b.x < POOL.r) { b.x = POOL.r; if (b.vx < 0) b.vx *= -.8; }
        if (b.x > POOL.w - POOL.r) { b.x = POOL.w - POOL.r; if (b.vx > 0) b.vx *= -.8; }
      }
      if (b.y < POOL.r) { b.y = POOL.r; if (b.vy < 0) b.vy *= -.8; }
      if (b.y > POOL.h - POOL.r) { b.y = POOL.h - POOL.r; if (b.vy > 0) b.vy *= -.8; }
    },
  }, tick);
  const balls = s.balls.map(() => null);
  for (const b of discs) if (!b.out) balls[b.n] = { x: b.x, y: b.y };
  return { balls, sunk, first };
}
const clear = (balls, x, y, skip) => balls.every((b, n) => !b || n === skip || (b.x - x) * (b.x - x) + (b.y - y) * (b.y - y) >= 4 * POOL.r * POOL.r);
function respot(balls, n) {
  let y = 25;
  while (!clear(balls, 25, y, n) && y < 96) y += .5;
  balls[n] = { x: 25, y };
}
const poolBase = {
  width: 3,
  undo: before => before.place, // a placed cue ball can be picked up again
  legal: () => null,
  check(s, m) {
    if (!s.place) return hasPower(s, m);
    const { x, y } = poolSpot(m);
    return m < 4096 && clear(s.balls, x, y, 0);
  },
};
// The closest place to x, y that the cue ball may go, as a move.
export function nearestSpot(s, x, y) {
  let best = 0, least = Infinity;
  for (let m = 0; m < 4096; m++) {
    const p = poolSpot(m), d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < least && clear(s.balls, p.x, p.y, 0)) { least = d; best = m; }
  }
  return best;
}
const placeCue = (s, m) => ({ ...s, place: false, foul: null, balls: s.balls.map((b, n) => n ? b : poolSpot(m)), last: null });

export const groupOf = n => n === 8 ? null : n < 8 ? 'solid' : 'stripe';
const onlyEightLeft = s => !!s.groups && !s.balls.some((b, n) => b && n && groupOf(n) === s.groups[s.turn]);
export const eightBall = {
  ...poolBase, name: '8 Ball',
  // Why it is a foul to hit ball n first, or null if it is fine.
  wrongFirst: (s, n) => onlyEightLeft(s) ? (n !== 8 ? 'The 8 had to be hit first' : null)
    : n === 8 ? 'The 8 was hit first'
    : s.groups && groupOf(n) !== s.groups[s.turn] ? 'The wrong ball was hit first' : null,
  init(seed = 0) {
    const rest = shuffle([2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15], random(seed + 1));
    // 8 in the middle, one of each kind in the back corners
    const order = [1, ...rest.slice(0, 3), 8, ...rest.slice(3)];
    order.splice(10, 0, 9);
    return { turn: 0, winner: null, balls: rack(order, [1, 2, 3, 4, 5], seed), groups: null, shots: 0, place: false, foul: null, last: null };
  },
  apply(s, m) {
    if (s.place) return placeCue(s, m);
    const { balls, sunk, first } = poolShot(s, m);
    const me = s.turn, onEight = onlyEightLeft(s);
    const foul = sunk.includes(0) ? 'The cue ball went in'
      : first === null ? 'No ball was hit' : eightBall.wrongFirst(s, first);
    let groups = s.groups, winner = null;
    if (sunk.includes(8)) {
      if (s.shots === 0) respot(balls, 8);
      else winner = onEight && !foul ? me : other(me);
    }
    const potted = sunk.filter(n => n && n !== 8);
    if (!groups && s.shots && !foul && potted.length) {
      const g = groupOf(potted[0]), rest = g === 'solid' ? 'stripe' : 'solid';
      groups = me === 0 ? [g, rest] : [rest, g];
    }
    const again = !foul && potted.some(n => !groups || groupOf(n) === groups[me]);
    return { turn: winner === null && !again ? other(me) : me, winner, balls, groups, shots: s.shots + 1, place: !!foul && winner === null, foul, last: m };
  },
};
export const nineBall = {
  ...poolBase, name: '9 Ball',
  wrongFirst(s, n) { const lowest = s.balls.findIndex((b, i) => i && b); return n === lowest ? null : `The ${lowest} had to be hit first`; },
  init(seed = 0) {
    const rest = shuffle([2, 3, 4, 5, 6, 7, 8], random(seed + 1));
    return { turn: 0, winner: null, balls: rack([1, ...rest.slice(0, 3), 9, ...rest.slice(3)], [1, 2, 3, 2, 1], seed), shots: 0, place: false, foul: null, last: null };
  },
  apply(s, m) {
    if (s.place) return placeCue(s, m);
    const { balls, sunk, first } = poolShot(s, m);
    const foul = sunk.includes(0) ? 'The cue ball went in' : first === null ? 'No ball was hit' : nineBall.wrongFirst(s, first);
    let winner = null;
    if (sunk.includes(9)) { if (foul) respot(balls, 9); else winner = s.turn; }
    const again = !foul && sunk.length > 0;
    return { turn: winner === null && !again ? other(s.turn) : s.turn, winner, balls, shots: s.shots + 1, place: !!foul, foul, last: m };
  },
};

// Games where both sides choose in secret, then everything happens at once.
// Whoever completes a round also chooses first for the next one, so each text
// carries one finished round and one hidden plan.

// ================================================================ Knockout
export const iceHalf = round => Math.max(12, 28 - 2 * Math.max(0, round - 1));
const pucksOf = (s, p) => range(4).map(i => i + p * 4).filter(i => s.pucks[i]);
export function knockoutRound(s, plan, tick) {
  const half = iceHalf(s.round);
  const discs = [0, 1].flatMap(p => pucksOf(s, p).map((i, k) => {
    const { x, y, power } = unpackShot(plan[p][k]), v = power * 1.5;
    return { i, x: s.pucks[i].x, y: s.pucks[i].y, vx: x * v, vy: y * v, r: 3 };
  }));
  const off = b => b.x < 32 - half || b.x > 32 + half || b.y < 32 - half || b.y > 32 + half;
  slide(discs, { friction: .026, bounce: 1, after(b) { if (off(b)) b.out = true; } }, tick);
  const pucks = Array(8).fill(null);
  // The ice shrinks afterwards, and anything left over the edge falls too.
  const next = iceHalf(s.round + 1);
  for (const b of discs) if (!b.out && Math.max(Math.abs(b.x - 32), Math.abs(b.y - 32)) <= next) pucks[b.i] = { x: b.x, y: b.y };
  return pucks;
}
export const knockout = {
  name: 'Knockout', width: 3,
  // A launch can be taken back until it sets the round going.
  undo: before => !before.plan[other(before.turn)].length || before.plan[before.turn].length + 1 < pucksOf(before, before.turn).length,
  init: () => ({
    turn: 0, winner: null, round: 0, plan: [[], []], last: null,
    pucks: range(8).map(i => ({ x: 14 + (i % 4) * 12, y: i < 4 ? 50 : 14 })),
  }),
  legal: () => null,
  check: () => true, // power 0 means stay put
  apply(s, m) {
    const plan = s.plan.map(p => p.slice());
    plan[s.turn].push(m);
    const full = p => plan[p].length >= pucksOf(s, p).length;
    if (!full(s.turn)) return { ...s, plan, last: null };
    if (!full(other(s.turn))) return { ...s, plan, turn: other(s.turn), last: null };
    const after = { ...s, pucks: knockoutRound(s, plan), plan: [[], []], round: s.round + 1, last: { plan } };
    const left = [0, 1].map(p => pucksOf(after, p).length);
    if (!left[0] || !left[1] || after.round >= 12) after.winner = byScore(left[0], left[1]);
    return after;
  },
};

// ================================================================ Paintball
export const paintball = {
  name: 'Paintball', width: 1, undo: before => before.plan.every(p => p === null),
  init: () => ({ turn: 0, winner: null, lives: [3, 3], plan: [null, null], round: 0, last: null }),
  legal: () => range(3).flatMap(hide => range(3).map(shoot => hide * 8 + shoot)),
  apply(s, m) {
    const plan = s.plan.slice();
    plan[s.turn] = m;
    if (plan[other(s.turn)] === null) return { ...s, plan, turn: other(s.turn), last: null };
    const hide = plan.map(p => p >> 3), shoot = plan.map(p => p & 7);
    const hit = [shoot[1] === hide[0], shoot[0] === hide[1]];
    const lives = s.lives.map((n, p) => n - (hit[p] ? 1 : 0));
    const over = lives.some(n => n === 0);
    return { turn: s.turn, winner: over ? byScore(lives[0], lives[1]) : null, lives, plan: [null, null], round: s.round + 1, last: { hide, shoot, hit } };
  },
};

// ================================================================ Shuffleboard
// A move is a shot plus where along the line the puck starts, 0 to 63.
export const LANE = { w: 30, h: 90, y: 84, r: 2.2, zones: [[8, 4], [18, 3], [30, 2], [50, 1]] };
export const puckPoints = b => b ? (LANE.zones.find(([y]) => b.y < y)?.[1] ?? 0) : 0;
const SHOT = 262144; // one more than the largest packed shot
export const laneStart = place => ({ x: 4 + place * 22 / 63, y: LANE.y });
export const packLane = (place, shot) => place * SHOT + shot;
export function shuffleShot(s, m, tick) {
  const { x, y, power } = unpackShot(m % SHOT), v = .25 + power * 1.75;
  const discs = s.pucks.flatMap((b, i) => b ? [{ i, who: b.who, x: b.x, y: b.y, vx: 0, vy: 0, r: LANE.r }] : []);
  discs.push({ i: s.pucks.length, who: s.turn, ...laneStart(Math.floor(m / SHOT)), vx: x * v, vy: y * v, r: LANE.r });
  slide(discs, { friction: .019, after(b) { if (b.x < 0 || b.x > LANE.w || b.y < 0 || b.y > LANE.h) b.out = true; } }, tick);
  const pucks = Array(s.pucks.length + 1).fill(null);
  for (const b of discs) if (!b.out && b.y < 76) pucks[b.i] = { who: b.who, x: b.x, y: b.y }; // short ones are cleared away
  return pucks;
}
export const laneScore = (s, p) => s.pucks.reduce((n, b) => n + (b?.who === p ? puckPoints(b) : 0), 0);
export const shuffleboard = {
  name: 'Shuffleboard', width: 4, undo: false,
  init: () => ({ turn: 0, winner: null, pucks: [], last: null }),
  legal: () => null,
  check: (s, m) => hasPower(s, m) && unpackShot(m % SHOT).y < -.2,
  apply(s, m) {
    const next = { turn: other(s.turn), winner: null, pucks: shuffleShot(s, m), last: m };
    if (next.pucks.length === 8) next.winner = byScore(laneScore(next, 0), laneScore(next, 1));
    return next;
  },
};

// ================================================================ Mini Golf
// 50 x 90 greens. blocks, sand and water are [x, y, width, height].
export const GREEN = { w: 50, h: 90, r: 1.2, most: 8 };
export const HOLES = [
  { tee: [25, 82], cup: [25, 12], blocks: [[14, 42, 22, 5]] },
  { tee: [10, 82], cup: [40, 10], blocks: [[0, 56, 32, 5], [18, 28, 32, 5]] },
  { tee: [25, 82], cup: [25, 10], blocks: [[0, 40, 19, 5], [31, 40, 19, 5]], sand: [[17, 18, 16, 10]] },
  { tee: [8, 82], cup: [8, 10], blocks: [[0, 44, 30, 5]], water: [[36, 24, 14, 12]] },
  { tee: [25, 82], cup: [25, 45], blocks: [[15, 52, 20, 4], [15, 42, 4, 10], [31, 42, 4, 10]] },
  { tee: [42, 82], cup: [10, 12], blocks: [[22, 50, 6, 6], [10, 34, 6, 6], [34, 30, 6, 6]], water: [[0, 60, 14, 10]], sand: [[18, 8, 10, 12]] },
];
const inside = (b, [x, y, w, h]) => b.x > x && b.x < x + w && b.y > y && b.y < y + h;
export function golfShot(s, m, tick) {
  const hole = HOLES[s.course[s.hole]], { x, y, power } = unpackShot(m), v = .08 + power * 1.45;
  const ball = { ...s.ball, vx: x * v, vy: y * v, r: GREEN.r };
  let end = null;
  slide([ball], {
    friction: .011,
    after(b) {
      const { r } = GREEN;
      if (b.x < r) { b.x = r; if (b.vx < 0) b.vx *= -.75; }
      if (b.x > GREEN.w - r) { b.x = GREEN.w - r; if (b.vx > 0) b.vx *= -.75; }
      if (b.y < r) { b.y = r; if (b.vy < 0) b.vy *= -.75; }
      if (b.y > GREEN.h - r) { b.y = GREEN.h - r; if (b.vy > 0) b.vy *= -.75; }
      for (const [bx, by, bw, bh] of hole.blocks) {
        const cx = Math.max(bx, Math.min(bx + bw, b.x)), cy = Math.max(by, Math.min(by + bh, b.y));
        const dx = b.x - cx, dy = b.y - cy, d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        let nx, ny;
        if (d2 > 0) {
          const d = Math.sqrt(d2);
          nx = dx / d; ny = dy / d;
          b.x = cx + nx * r; b.y = cy + ny * r;
        } else { // went right inside: leave by the nearest side
          const out = [b.x - bx, bx + bw - b.x, b.y - by, by + bh - b.y], k = out.indexOf(Math.min(...out));
          [nx, ny] = [[-1, 0], [1, 0], [0, -1], [0, 1]][k];
          b.x += nx * (out[k] + r); b.y += ny * (out[k] + r);
        }
        const into = b.vx * nx + b.vy * ny;
        if (into < 0) { b.vx -= 1.75 * into * nx; b.vy -= 1.75 * into * ny; }
      }
      b.drag = hole.sand?.some(a => inside(b, a)) ? .05 : undefined;
      if (hole.water?.some(a => inside(b, a))) { b.out = true; end = 'water'; return; }
      const dx = b.x - hole.cup[0], dy = b.y - hole.cup[1];
      if (dx * dx + dy * dy < 4 && b.vx * b.vx + b.vy * b.vy < 1) { b.out = true; end = 'cup'; }
    },
  }, tick);
  return { ball: { x: ball.x, y: ball.y }, end };
}
// Who plays which hole, in order. Pairing them up halves the number of texts.
const GOLF_ORDER = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [1, 2]];
const tee = (course, hole) => ({ x: HOLES[course[hole]].tee[0], y: HOLES[course[hole]].tee[1] });
export const golfScore = (s, p) => s.cards[p].reduce((a, b) => a + b, 0);
export const golf = {
  name: 'Mini Golf', width: 3, undo: false,
  init(seed = 0) {
    const course = shuffle(range(HOLES.length), random(seed + 5)).slice(0, 3);
    return { turn: 0, winner: null, course, step: 0, hole: 0, cards: [[], []], strokes: 0, ball: tee(course, 0), last: null };
  },
  legal: () => null,
  check: hasPower,
  apply(s, m) {
    const { ball, end } = golfShot(s, m), strokes = s.strokes + (end === 'water' ? 2 : 1);
    const last = { end, strokes };
    if (end !== 'cup' && strokes < GREEN.most) return { ...s, strokes, ball: end === 'water' ? s.ball : ball, last };
    const cards = s.cards.map(c => c.slice()), step = s.step + 1;
    cards[s.turn].push(Math.min(strokes, GREEN.most));
    const next = { ...s, cards, step, strokes: 0, last };
    if (step === GOLF_ORDER.length) return { ...next, ball, winner: byScore(golfScore(next, 1), golfScore(next, 0)) }; // fewest wins
    const [turn, hole] = GOLF_ORDER[step];
    return { ...next, turn, hole, ball: tee(s.course, hole) };
  },
};

// ================================================================ Tanks
// Height is measured up from the bottom. ground[x] is the height at x, 0 to 100.
export const FIELD = { w: 100, h: 70, gravity: .025, lives: 4 };
export const groundAt = (g, x) => {
  const c = Math.max(0, Math.min(99.999, x)), i = Math.floor(c);
  return g[i] + (g[i + 1] - g[i]) * (c - i);
};
export const tankAt = (s, p) => ({ x: s.tanks[p], y: groundAt(s.ground, s.tanks[p]) + 1.5 });
export function tankShot(s, m, tick) {
  const { x, y, power } = unpackShot(m), v = .3 + power * 1.45, tanks = [tankAt(s, 0), tankAt(s, 1)];
  // Screen directions point down, heights point up.
  const b = { x: tanks[s.turn].x + x * 3, y: tanks[s.turn].y + 1 - y * 3, vx: x * v, vy: -y * v };
  const near = (t, r) => (t.x - b.x) * (t.x - b.x) + (t.y - b.y) * (t.y - b.y) < r * r;
  let boom = false, direct = -1;
  for (let n = 0; n < 3000 && !boom; n++) {
    b.x += b.vx; b.y += b.vy; b.vx += s.wind; b.vy -= FIELD.gravity;
    tick?.(b);
    if (b.x < -30 || b.x > 130) break;
    direct = tanks.findIndex((t, p) => (p !== s.turn || n > 12) && near(t, 2.8));
    boom = direct >= 0 || (b.x >= 0 && b.x <= 100 && b.y <= groundAt(s.ground, b.x)) || b.y < 0;
  }
  return { x: b.x, y: b.y, boom, damage: tanks.map((t, p) => !boom ? 0 : p === direct ? 2 : near(t, 7) ? 1 : 0) };
}
const windFor = (seed, n) => Math.round((random(seed * 31 + n * 7919 + 3)() - .5) * 60) / 10000;
export const tanks = {
  name: 'Tanks', width: 3, undo: false,
  init(seed = 0) {
    const rnd = random(seed + 9), hills = range(4).map(() => [10 + rnd() * 80, 12 + rnd() * 16, 4 + rnd() * 13]);
    const ground = range(101).map(x => hills.reduce((h, [c, w, a]) => {
      const t = (x - c) / w;
      return h + a * Math.max(0, 1 - t * t);
    }, 9));
    return { turn: 0, winner: null, seed, ground, tanks: [8 + Math.floor(rnd() * 12), 80 + Math.floor(rnd() * 12)], lives: [4, 4], shots: 0, wind: windFor(seed, 0), aims: [null, null], last: null };
  },
  legal: () => null,
  check: hasPower,
  apply(s, m) {
    const hit = tankShot(s, m), ground = s.ground.slice();
    if (hit.boom) {
      for (let x = 0; x <= 100; x++) {
        const d = x - hit.x;
        if (d * d < 36) ground[x] = Math.max(2, ground[x] - .55 * Math.sqrt(36 - d * d));
      }
    }
    const lives = s.lives.map((n, p) => Math.max(0, n - hit.damage[p])), shots = s.shots + 1;
    const over = lives.includes(0) || shots >= 60;
    return { ...s, turn: other(s.turn), winner: over ? byScore(lives[0], lives[1]) : null, ground, lives, shots, aims: s.aims.map((a, p) => p === s.turn ? m : a), wind: windFor(s.seed, shots), last: { m, ...hit } };
  },
};

// ================================================================ Archery
// The link carries where the bow pointed; the wind is added here.
const ENDS = [0, 1, 1, 0];
const breeze = (seed, n) => {
  const rnd = random(seed * 17 + n * 4099 + 1);
  return { x: Math.round((rnd() - .5) * 18), y: Math.round((rnd() - .5) * 8) };
};
export const sum = list => list.reduce((a, b) => a + b, 0);
export const archery = {
  name: 'Archery', width: 2, undo: false,
  init: (seed = 0) => ({ turn: 0, winner: null, seed, shots: 0, marks: [[], []], points: [[], []], wind: breeze(seed, 0), last: null }),
  legal: () => null,
  apply(s, m) {
    const x = (m >> 6) + s.wind.x, y = (m & 63) + s.wind.y, d2 = (x - 32) * (x - 32) + (y - 32) * (y - 32);
    let pts = 0;
    for (let ring = 1; ring <= 10 && !pts; ring++) if (d2 <= 9 * ring * ring) pts = 11 - ring;
    const add = (lists, v) => lists.map((l, p) => p === s.turn ? [...l, v] : l);
    const points = add(s.points, pts), marks = add(s.marks, { x, y }), shots = s.shots + 1;
    const over = shots === 12;
    return {
      turn: over ? s.turn : ENDS[Math.floor(shots / 3)], winner: over ? byScore(sum(points[0]), sum(points[1])) : null,
      seed: s.seed, shots, marks, points, wind: breeze(s.seed, shots), last: { x, y, pts, by: s.turn },
    };
  },
};

// ================================================================ Darts
export const BOARD = { mid: 256, bull: 9, ring: 20, treble: [92, 110], double: [152, 170] };
const CLOCK = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const EDGES = [.158384, .509525, 1, 1.962611, 6.313752]; // tan of 9, 27, 45, 63, 81 degrees
export function dartScore(m) {
  const dx = Math.floor(m / 512) - BOARD.mid, dy = m % 512 - BOARD.mid, d = Math.sqrt(dx * dx + dy * dy);
  if (d <= BOARD.bull) return { pts: 50, name: 'Bullseye' };
  if (d <= BOARD.ring) return { pts: 25, name: '25' };
  if (d > BOARD.double[1]) return { pts: 0, name: 'Miss' };
  const ax = Math.abs(dx), ay = Math.abs(dy), k = EDGES.filter(t => ax > ay * t).length;
  const n = CLOCK[(dx >= 0 ? (dy < 0 ? k : 10 - k) : (dy < 0 ? 20 - k : 10 + k)) % 20];
  const times = d >= BOARD.double[0] ? 2 : d >= BOARD.treble[0] && d <= BOARD.treble[1] ? 3 : 1;
  return { pts: n * times, name: ['', '', 'Double ', 'Triple '][times] + n };
}
export const darts = {
  name: 'Darts', width: 3, undo: false,
  init: () => ({ turn: 0, winner: null, left: [101, 101], thrown: 0, base: 101, marks: [], last: null }),
  legal: () => null,
  apply(s, m) {
    const { pts, name } = dartScore(m), left = s.left.slice(), now = left[s.turn] - pts;
    const bust = now < 0, thrown = s.thrown + 1;
    left[s.turn] = bust ? s.base : now;
    const spot = { x: Math.floor(m / 512), y: m % 512 }, marks = [...(s.thrown ? s.marks : []), spot];
    const last = { ...spot, pts, name: bust ? 'Bust!' : name, by: s.turn };
    if (now === 0) return { ...s, winner: s.turn, left, marks, last };
    if (bust || thrown === 3) return { turn: other(s.turn), winner: null, left, thrown: 0, base: left[other(s.turn)], marks, last };
    return { ...s, left, thrown, marks, last };
  },
};

// ================================================================ Basketball
// One timed run each. The link carries where each shot came down; 4095 is the buzzer.
export const COURT = { seconds: 30, most: 60, buzzer: 4095 };
export function courtFor(seed, n) {
  const rnd = random(seed * 13 + n * 6007 + 2), a = rnd(), b = rnd();
  return { from: { x: 12 + Math.floor(a * 40), y: 78 }, hoop: { x: n < 5 ? 32 : 16 + Math.floor(b * 32), y: 24 } };
}
export const basketball = {
  name: 'Basketball', width: 2, undo: false,
  init: (seed = 0) => ({ turn: 0, winner: null, seed, shots: 0, score: [0, 0], last: null }),
  legal: () => null,
  check: (s, m) => m === COURT.buzzer || s.shots < COURT.most,
  apply(s, m) {
    if (m === COURT.buzzer) {
      return s.turn === 0 ? { ...s, turn: 1, shots: 0, last: null } : { ...s, winner: byScore(s.score[0], s.score[1]), last: null };
    }
    const { hoop } = courtFor(s.seed, s.shots), x = m >> 6, y = m & 63, d2 = (x - hoop.x) * (x - hoop.x) + (y - hoop.y) * (y - hoop.y);
    const pts = d2 <= 2 ? 3 : d2 <= 12 ? 2 : 0, score = s.score.slice();
    score[s.turn] += pts;
    return { ...s, shots: s.shots + 1, score, last: { x, y, pts } };
  },
};
