// Screens for the aiming games. Each entry may have:
//   draw(v)             the board. v = { s, seat, mine, watching, seed, local }
//   arm(el, v, api)     hooks up the controls when it is this player's turn
//   animate(el, v, to, m)  shows a move happening, from v.s to the state `to`
//   watch(from, to)     false for moves with nothing to see
//   how, tally, rules, buttons, result   words around the board
// Positions only ever come from the rules, never as text from a link.
import * as R from './rules-action.js';
import { PONG, pongSpot, draw as boards } from './boards.js';
import { playback, pause, sound, sling, steady, aimAround, powerBar, calm } from './fx.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const n2 = x => Math.round(x * 100) / 100;
const svg = (box, label, inner) => `<svg viewBox="${box}" aria-label="${label}">${inner}</svg>`;
const aimLine = '<g class="aiming"></g>';
const shotOf = p => R.packShot(-p.dx, -p.dy, p.power);

// Runs a shot once to record it, then plays the recording.
function record(run) {
  const frames = [];
  run(discs => frames.push(discs.map(b => ({ ...b }))));
  return frames;
}
async function replayDiscs(el, frames, key, options) {
  const group = el.querySelector('.discs');
  let gone = 0, busy = 0;
  await playback(frames.length, i => {
    let out = 0, moving = 0;
    for (const b of frames[i]) {
      const node = group?.querySelector(`[data-d="${key(b)}"]`);
      if (b.out) out++; else if (b.vx || b.vy) moving++;
      if (!node) continue;
      node.setAttribute('transform', `translate(${n2(b.x)} ${n2(b.y)})`);
      node.classList.toggle('out', !!b.out);
    }
    if (out > gone) sound('sunk'); else if (moving > busy) sound('click');
    gone = out; busy = moving;
  }, options);
}
const callOut = (el, x, y, text) => {
  el.querySelector('svg')?.insertAdjacentHTML('beforeend', `<text x="${n2(x)}" y="${n2(y)}" class="call">${text}</text>`);
  return pause(calm ? 300 : 650);
};
const arrow = (x, y, dx, dy, len) => {
  const d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, ex = x + ux * len, ey = y + uy * len;
  return `<path class="arrow" d="M${n2(x)} ${n2(y)}L${n2(ex)} ${n2(ey)}M${n2(ex - ux * 2 - uy * 1.5)} ${n2(ey - uy * 2 + ux * 1.5)}L${n2(ex)} ${n2(ey)}L${n2(ex - ux * 2 + uy * 1.5)} ${n2(ey - uy * 2 - ux * 1.5)}"/>`;
};

// ================================================================ pool
const INK = ['#fff', '#f2c230', '#2b62c9', '#d63a2f', '#6b3fa0', '#ec7a1c', '#1f8a4c', '#8c2332', '#1b1b1b'];
const ball = (b, n) => {
  const color = INK[n > 8 ? n - 8 : n];
  return `<g data-d="${n}" transform="translate(${n2(b.x)} ${n2(b.y)})"><circle r="1.35" fill="${n > 8 ? '#fff' : color}" class="rim"/>`
    + (n > 8 ? `<rect x="-1.25" y="-.65" width="2.5" height="1.3" rx=".4" fill="${color}"/>` : '')
    + (n ? `<circle r=".72" fill="#fff"/><text y=".4" class="num">${n}</text>` : '') + '</g>';
};
function drawPool({ s, mine }) {
  const holes = R.POOL.pockets.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" class="hole"/>`).join('');
  return svg('-4 -4 58 108', 'Pool table', `<rect x="-4" y="-4" width="58" height="108" rx="3" class="wood"/><rect width="50" height="100" class="cloth"/>
    <path d="M0 75H50" class="mid"/>${holes}${aimLine}<g class="discs">${s.balls.map((b, n) => b ? ball(b, n) : '').join('')}</g>`)
    + (mine && s.place ? '<p class="hint-line">Tap the table to place the cue ball.</p>' : '');
}
// Where the cue ball first touches something, for the aiming line.
function firstTouch(balls, x, y) {
  const c = balls[0], gap = 2 * R.POOL.r;
  let best = Infinity, hit = null;
  balls.forEach((b, n) => {
    if (!b || !n) return;
    const dx = b.x - c.x, dy = b.y - c.y, along = dx * x + dy * y, off2 = dx * dx + dy * dy - along * along;
    if (along <= 0 || off2 >= gap * gap) return;
    const d = along - Math.sqrt(gap * gap - off2);
    if (d < best) { best = d; hit = b; }
  });
  const wall = (p, v, hi) => v > 0 ? (hi - R.POOL.r - p) / v : v < 0 ? (R.POOL.r - p) / v : Infinity;
  const edge = Math.max(0, Math.min(wall(c.x, x, 50), wall(c.y, y, 100)));
  return edge < best ? { d: edge, hit: null } : { d: best, hit };
}
const pool = {
  draw: drawPool,
  arm(el, { s, local }, api) {
    const root = el.querySelector('svg'), aim = el.querySelector('.aiming');
    if (s.place) {
      root.style.cursor = 'pointer';
      root.onclick = e => {
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(root.getScreenCTM().inverse());
        const unit = (v, span) => Math.max(0, Math.min(63, Math.round((v - 2) * 63 / span)));
        const m = unit(p.x, 46) * 64 + unit(p.y, 96);
        if (api.game.check(s, m)) api.commit(m);
        else api.toast('Too close to another ball. Try a clear spot.', true);
      };
      return;
    }
    let power = 0;
    const c = s.balls[0];
    local.aim ??= { x: 0, y: -1 };
    const show = () => {
      // Draw exactly the direction that will be sent, not the raw finger angle.
      const { x, y } = R.unpackShot(R.packShot(local.aim.x, local.aim.y, 1)), { d, hit } = firstTouch(s.balls, x, y), gx = c.x + x * d, gy = c.y + y * d;
      let after = '';
      if (hit) {
        const nx = (hit.x - gx) / (2 * R.POOL.r), ny = (hit.y - gy) / (2 * R.POOL.r);
        after = `<path d="M${n2(hit.x)} ${n2(hit.y)}l${n2(nx * 9)} ${n2(ny * 9)}" class="after"/>`;
      }
      const back = 2 + power * 11;
      aim.innerHTML = `<path d="M${n2(c.x)} ${n2(c.y)}L${n2(gx)} ${n2(gy)}" class="guide"/><circle cx="${n2(gx)}" cy="${n2(gy)}" r="1.35" class="ghost-ball"/>${after}
        <path d="M${n2(c.x - x * back)} ${n2(c.y - y * back)}l${n2(-x * 30)} ${n2(-y * 30)}" class="stick"/>`;
    };
    aimAround(el, c, local.aim, v => { local.aim = v; show(); });
    powerBar(el, p => { power = p; show(); }, p => api.commit(R.packShot(local.aim.x, local.aim.y, Math.max(p, 1 / 63))));
    show();
  },
  async animate(el, { s }, to, m) {
    if (s.place) return;
    sound('click');
    await replayDiscs(el, record(t => R.poolShot(s, m, t)), b => b.n, { speed: 1.6, most: 5 });
    if (to.foul) await callOut(el, 25, 50, 'Foul');
  },
};
const CUE_HELP = 'Tap to aim, then pull the bar to shoot.';
const GROUP = { solid: 'Solids', stripe: 'Stripes' };
const foulNote = (s, seat) => s.foul ? (s.turn === seat ? `Foul: ${s.foul.toLowerCase()}. ` : '') : '';
const eight = {
  ...pool,
  how(s, seat) {
    if (s.place) return `${foulNote(s, seat)}You get the cue ball in hand.`;
    const mine = s.groups?.[seat], left = mine && s.balls.some((b, n) => b && n && R.groupOf(n) === mine);
    return `${!s.shots ? 'Your break. ' : ''}${!mine ? 'Pot any ball but the 8 to claim solids or stripes.' : left ? `You are ${GROUP[mine].toLowerCase()}.` : 'Now sink the 8!'} ${CUE_HELP}`;
  },
  tally: (s, p) => s.groups ? `${GROUP[s.groups[p]]} ${s.balls.filter((b, n) => b && n && R.groupOf(n) === s.groups[p]).length}` : 'Open',
  rules: 'Pot all your solids or stripes, then the 8. You keep shooting while you pot your own. Hitting the wrong ball first, hitting nothing, or potting the white is a foul, and the other player places the white anywhere. Potting the 8 early loses.',
};
const nine = {
  ...pool,
  how(s, seat) {
    if (s.place) return `${foulNote(s, seat)}You get the cue ball in hand.`;
    return `${!s.shots ? 'Your break. ' : ''}Hit the ${s.balls.findIndex((b, n) => n && b)} first. ${CUE_HELP}`;
  },
  rules: 'Always hit the lowest number on the table first. Pot anything after that and you shoot again. Whoever pots the 9 on a legal shot wins, even early. After a foul the other player places the white anywhere.',
};

// ================================================================ Cup Pong
const cupLanding = p => { // the tee is 20 units short of row 0
  const y = Math.min(63, Math.round(p.dy * 1.9)), x = Math.round(32 - (p.dx / p.dy) * (y + 20));
  return Math.max(0, Math.min(63, x)) * 64 + y;
};
const cupPong = {
  draw: v => boards.cp({ ...v, over: !v.mine }),
  arm(el, v, api) {
    const aim = el.querySelector('#aim'), b = el.querySelector('#ball');
    sling(el, {
      max: 33,
      show(p) {
        if (!p || p.dy <= 3) { b.removeAttribute('transform'); aim.removeAttribute('d'); return; }
        const k = Math.min(1, 10 / p.len);
        b.setAttribute('transform', `translate(${n2(p.dx * k)} ${n2(p.dy * k)})`);
        aim.setAttribute('d', `M${PONG.tee.x} ${PONG.tee.y}l${n2(-p.dx / p.len * 12)} ${n2(-p.dy / p.len * 12)}`);
      },
      fire: p => p.dy > 3 ? api.commit(cupLanding(p)) : api.repaint(),
    });
  },
  async animate(el, v, to) {
    const { x, y, hit } = to.last, end = pongSpot(x, y);
    await lob(el.querySelector('#ball'), PONG.tee, end, 2.4, 620);
    sound(hit >= 0 ? 'sunk' : 'tap');
    await callOut(el, end.x, Math.max(10, end.y - 6), hit >= 0 ? 'Sunk!' : 'Miss');
  },
  how: s => `${s.ball ? 'Second ball. ' : ''}Pull back anywhere and let go. Pull further to throw further.`,
  tally: (s, p) => `${s.cups[p].filter(Boolean).length} left`,
  rules: 'Two balls a turn at the other player\'s ten cups. Sink both and you throw again. First to clear every cup wins.',
};
async function lob(group, from, to, r, time) {
  sound('throw');
  group.innerHTML = `<circle r="${r}" class="ball"/>`;
  const dot = group.firstChild, steps = Math.round(time / 16.7);
  group.removeAttribute('transform');
  await playback(steps, i => {
    const t = steps > 1 ? i / (steps - 1) : 1, up = Math.sin(Math.PI * t);
    dot.setAttribute('cx', n2(from.x + (to.x - from.x) * t));
    dot.setAttribute('cy', n2(from.y + (to.y - from.y) * t - up * 14));
    dot.setAttribute('r', n2(r + up * r * .6));
  }, { speed: 1 });
}

// ================================================================ Knockout
const penguin = (p, i, who, now) => `<g data-d="${i}" transform="translate(${n2(p.x)} ${n2(p.y)})"><circle r="3" class="p${who} rim"/>${now ? '<circle r="3.8" class="now"/>' : ''}
  <circle r="1.9" cy=".5" fill="#fff"/><circle cx="-.7" cy="-.4" r=".42"/><circle cx=".7" cy="-.4" r=".42"/><path d="M-.6 .4h1.2l-.6 .9z" fill="#f4a530"/></g>`;
const planArrow = (p, m) => { const { x, y, power } = R.unpackShot(m); return m % 64 ? arrow(p.x + x * 3.4, p.y + y * 3.4, x, y, 3 + power * 9) : ''; };
const knockout = {
  draw({ s, seat, mine, watching }) {
    const half = R.iceHalf(s.round), now = mine ? R.nextPuck(s) : -1, own = range(4).map(i => i + seat * 4).filter(i => s.pucks[i]);
    // Only your own plan is ever drawn.
    const plans = watching ? '' : s.plan[seat].map((m, k) => planArrow(s.pucks[own[k]], m)).join('');
    const next = R.iceHalf(s.round + 1);
    return svg('0 0 64 64', 'Ice floe', `<rect width="64" height="64" rx="3" class="sea"/><rect x="${32 - half}" y="${32 - half}" width="${half * 2}" height="${half * 2}" rx="2" class="ice"/>
      ${next < half ? `<rect x="${32 - next}" y="${32 - next}" width="${next * 2}" height="${next * 2}" class="crack"/>` : ''}
      <g class="discs">${s.pucks.map((p, i) => p ? penguin(p, i, i < 4 ? 0 : 1, i === now) : '').join('')}</g>${plans}${aimLine}`);
  },
  arm(el, { s }, api) {
    const aim = el.querySelector('.aiming'), p0 = s.pucks[R.nextPuck(s)];
    sling(el, { max: 26, show(p) { aim.innerHTML = p ? planArrow(p0, shotOf(p)) : ''; }, fire: p => api.commit(shotOf(p)) });
  },
  buttons: () => [['Stay put', 0]],
  watch: (from, to) => to.round !== from.round,
  async animate(el, { s }, to) {
    if (to.round === s.round) return;
    const { plan } = to.last, root = el.querySelector('svg');
    el.querySelectorAll('.arrow,.now').forEach(a => a.remove());
    root.insertAdjacentHTML('beforeend', [0, 1].map(p => range(4).map(i => i + p * 4).filter(i => s.pucks[i]).map((i, k) => planArrow(s.pucks[i], plan[p][k])).join('')).join(''));
    await pause(calm ? 200 : 800);
    el.querySelectorAll('.arrow').forEach(a => a.remove());
    sound('throw');
    await replayDiscs(el, record(t => R.knockoutRound(s, plan, t)), b => b.i, { speed: 1 });
    await pause(300);
  },
  how(s, seat) {
    const left = s.pucks.filter((p, i) => p && (i < 4) === (seat === 0)).length;
    return `${s.round && !s.plan[seat].length && !s.plan[other(seat)].length ? 'Round done. Plan the next one: ' : ''}Penguin ${s.plan[seat].length + 1} of ${left}: pull back and let go to launch it.`;
  },
  tally: (s, p) => `${s.pucks.filter((x, i) => x && (i < 4) === (p === 0)).length} left`,
  rules: 'You both choose launches in secret, then every penguin goes at once. Knock theirs off the ice and stay on yourself. The ice shrinks as the game goes on.',
};

// ================================================================ Paintball
const SPOTS = [10, 30, 50, 70, 90];
const bunker = (x, y, cls, extra = '') => `<g transform="translate(${x} ${y})" class="${cls}" ${extra}><rect x="-9" y="-12" width="18" height="24" class="hit"/><rect x="-7" y="-3" width="14" height="10" rx="2" class="cover"/></g>`;
const face = (x, y, who) => `<circle cx="${x}" cy="${y}" r="4.2" class="p${who} rim"/><circle cx="${x - 1.4}" cy="${y - .6}" r=".7"/><circle cx="${x + 1.4}" cy="${y - .6}" r=".7"/>`;
const paintball = {
  draw({ s, seat, mine, local, watching }) {
    const p = s.plan[seat], hide = mine ? local.hide : p === null || watching ? undefined : p >> 3, shoot = mine ? local.shoot : p === null || watching ? undefined : p & 7;
    const row = (y, kind, chosen, label) => SPOTS.map((x, i) => bunker(x, y, `bunker ${kind} ${chosen === i ? 'chosen' : ''} ${mine ? 'tap' : ''}`,
      mine ? `data-${kind}="${i}" role="button" tabindex="0" aria-pressed="${chosen === i}" aria-label="${label} ${i + 1}"` : '')).join('');
    return svg('0 0 100 84', 'Paintball field', `<rect width="100" height="84" rx="4" class="grass"/><text x="50" y="7" class="small">Shoot at</text><text x="50" y="80" class="small">Hide behind</text>
      ${row(22, 'shoot', shoot, 'Shoot at bunker')}${row(62, 'hide', hide, 'Hide behind bunker')}
      ${hide !== undefined ? face(SPOTS[hide], 55, seat) : ''}${shoot !== undefined ? `<g class="sight" transform="translate(${SPOTS[shoot]} 22)"><circle r="5.5"/><path d="M-8 0h16M0 -8v16"/></g>` : ''}<g class="paint"></g>`);
  },
  arm(el, { local }, api) {
    const pick = e => {
      const b = e.target.closest('.bunker');
      if (!b || (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      const [kind, i] = b.dataset.hide !== undefined ? ['hide', b.dataset.hide] : ['shoot', b.dataset.shoot];
      local[kind] = +i;
      sound('click');
      api.repaint();
      el.querySelector(`[data-${kind}="${i}"]`)?.focus({ focusVisible: e.type === 'keydown' });
    };
    const root = el.querySelector('svg');
    root.onclick = pick;
    root.onkeydown = pick;
  },
  buttons: (s, { local }) => [['Lock in', local.hide === undefined || local.shoot === undefined ? null : local.hide * 8 + local.shoot, true]],
  watch: (from, to) => to.round !== from.round,
  async animate(el, { s, seat }, to) {
    if (to.round === s.round) return;
    const { hide, shoot, hit } = to.last, foe = other(seat), paint = el.querySelector('.paint');
    el.querySelectorAll('.sight,.chosen').forEach(n => n.classList.remove('sight', 'chosen'));
    paint.innerHTML = face(SPOTS[hide[foe]], 15, foe) + face(SPOTS[hide[seat]], 55, seat);
    await pause(500);
    sound('throw');
    paint.insertAdjacentHTML('beforeend', `<circle cx="${SPOTS[shoot[seat]]}" cy="18" r="6" class="splat p${seat}"/><circle cx="${SPOTS[shoot[foe]]}" cy="58" r="6" class="splat p${foe}"/>`);
    sound(hit[foe] ? 'sunk' : 'tap');
    await callOut(el, 50, 42, hit[seat] && hit[foe] ? 'Both hit!' : hit[foe] ? 'You got them!' : hit[seat] ? 'They got you!' : 'Both missed');
    await pause(500);
  },
  how: s => `${s.round && s.plan.every(p => p === null) ? 'Next round. ' : ''}Pick where to hide and where to shoot.`,
  tally: (s, p) => '♥︎'.repeat(s.lives[p]),
  rules: 'You both choose in secret where to hide and where to shoot. Shoot the bunker they chose and they lose a life. Three hits and they are out.',
};

// ================================================================ Shuffleboard
const puck = (b, i) => `<g data-d="${i}" transform="translate(${n2(b.x)} ${n2(b.y)})"><circle r="2.2" class="p${b.who} rim"/><circle r="1.2" class="groove"/></g>`;
const shuffleboard = {
  draw({ s, mine }) {
    let from = 0;
    const zones = R.LANE.zones.map(([y, pts]) => { const z = `<rect y="${from}" width="30" height="${y - from}" class="zone z${pts}"/><text x="15" y="${(from + y) / 2 + 2}" class="zone-n">${pts}</text>`; from = y; return z; }).join('');
    return svg('-3 -3 36 96', 'Shuffleboard lane', `<rect x="-3" y="-3" width="36" height="96" rx="3" class="wood"/><rect width="30" height="90" class="lane"/>${zones}<path d="M0 76H30" class="mid"/>${aimLine}
      <g class="discs">${s.pucks.map((b, i) => b ? puck(b, i) : '').join('')}${mine ? puck({ who: s.turn, ...R.LANE.start }, s.pucks.length) : ''}</g>`);
  },
  arm(el, { s }, api) {
    const aim = el.querySelector('.aiming'), { x, y } = R.LANE.start;
    sling(el, {
      max: 34,
      show(p) { const u = p && R.unpackShot(shotOf(p)); aim.innerHTML = p && u.y < -.2 ? arrow(x, y - 3, u.x, u.y, 6 + p.power * 22) : ''; },
      fire(p) { const m = shotOf(p); if (api.game.check(s, m)) api.commit(m); else { api.toast('Pull down to slide the puck up the lane.', true); api.repaint(); } },
    });
  },
  async animate(el, { s }, to, m) {
    const group = el.querySelector('.discs');
    if (!group.querySelector(`[data-d="${s.pucks.length}"]`)) group.insertAdjacentHTML('beforeend', puck({ who: s.turn, ...R.LANE.start }, s.pucks.length));
    sound('throw');
    await replayDiscs(el, record(t => R.shuffleShot(s, m, t)), b => b.i, { speed: 1 });
  },
  how: s => `Puck ${Math.floor(s.pucks.length / 2) + 1} of 4. Pull down and let go. Too hard and it falls off the end.`,
  tally: R.laneScore,
  rules: 'Four pucks each, taking turns. A puck scores the number of the zone it stops in. Knock theirs off, but slide too far and yours is gone.',
};

// ================================================================ Mini Golf
const rects = (list, cls) => (list ?? []).map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" class="${cls}"/>`).join('');
const golf = {
  draw({ s }) {
    const h = R.HOLES[s.course[s.hole]];
    return svg('-2 -2 54 94', `Hole ${s.hole + 1}`, `<rect x="-2" y="-2" width="54" height="94" rx="3" class="wood"/><rect width="50" height="90" rx="1" class="green"/>
      ${rects(h.sand, 'sand')}${rects(h.water, 'water')}${rects(h.blocks, 'block')}<circle cx="${h.cup[0]}" cy="${h.cup[1]}" r="2" class="hole"/>
      <path d="M${h.cup[0]} ${h.cup[1]}v-8l5 2l-5 2" class="flag"/>${aimLine}<g class="discs"><g data-d="b" transform="translate(${n2(s.ball.x)} ${n2(s.ball.y)})"><circle r="1.2" class="ball"/></g></g>`);
  },
  arm(el, { s }, api) {
    const aim = el.querySelector('.aiming');
    sling(el, {
      max: 34,
      show(p) { if (!p) { aim.innerHTML = ''; return; } const u = R.unpackShot(shotOf(p)); aim.innerHTML = arrow(s.ball.x, s.ball.y, u.x, u.y, 5 + p.power * 24); },
      fire(p) { const m = shotOf(p); api.commit(m % 64 ? m : m + 1); },
    });
  },
  async animate(el, { s }, to, m) {
    sound('click');
    const frames = record(t => R.golfShot(s, m, t));
    await replayDiscs(el, frames.map(f => f.map(b => ({ ...b, out: false }))), () => 'b', { speed: 1.2, most: 3 });
    const end = to.last.end, b = frames.at(-1)[0];
    if (end === 'cup') { sound('sunk'); await callOut(el, 25, 45, to.last.strokes === 1 ? 'Hole in one!' : `In for ${to.last.strokes}!`); }
    else if (end === 'water') { sound('bad'); await callOut(el, Math.max(10, Math.min(40, b.x)), b.y, 'Splash! +1'); }
    else if (to.strokes === 0) await callOut(el, 25, 45, 'Picked up at 8');
  },
  how: s => `Hole ${s.hole + 1} of 3, stroke ${s.strokes + 1}. Pull back and let go.`,
  tally: (s, p) => `${R.golfScore(s, p)} ${R.golfScore(s, p) === 1 ? 'stroke' : 'strokes'}`,
  rules: 'Three holes each, fewest strokes wins. Sand slows the ball. Water costs a stroke and puts you back. A hole stops at 8 strokes.',
};

// ================================================================ Tanks
const tank = (x, y, who) => `<g transform="translate(${n2(x)} ${n2(70 - y)})"><rect x="-3" y="-1" width="6" height="2.5" rx="1.2" class="p${who} rim"/><path d="M-1.8 -1a1.8 1.8 0 0 1 3.6 0z" class="p${who} rim"/><path d="M0 -2l${who ? -3 : 3} -1.6" class="barrel"/></g>`;
const breeze = (x, y, w) => `<g class="wind"><text x="${x}" y="${y}">${w ? 'Wind' : 'No wind'}</text>${w ? arrow(x - Math.sign(w) * 6, y + 3.5, w, 0, 12 * Math.min(1, .35 + Math.abs(w) / .004)) : ''}</g>`;
const tanks = {
  draw({ s }) {
    const hills = `M0 70${s.ground.map((h, x) => `L${x} ${n2(70 - h)}`).join('')}V70Z`;
    return svg('0 0 100 70', 'Tank battlefield', `<rect width="100" height="70" rx="3" class="sky"/><path d="${hills}" class="soil"/>${[0, 1].map(p => { const t = R.tankAt(s, p); return s.lives[p] ? tank(t.x, t.y, p) : ''; }).join('')}
      ${breeze(50, 7, s.wind)}${aimLine}<g class="shell"></g>`);
  },
  arm(el, { s }, api) {
    const aim = el.querySelector('.aiming');
    sling(el, {
      max: 40,
      start: { dx: s.turn ? 1 : -1, dy: 1 },
      show(p) {
        if (!p) { aim.innerHTML = ''; return; }
        // Only the first part of the flight: judging the rest is the game.
        const dots = [], m = shotOf(p);
        R.tankShot(s, m % 64 ? m : m + 1, b => { if (dots.length < 18) dots.push(`<circle cx="${n2(b.x)}" cy="${n2(70 - b.y)}" r="${dots.length % 3 ? 0 : .6}"/>`); });
        aim.innerHTML = dots.join('');
      },
      fire(p) { const m = shotOf(p); api.commit(m % 64 ? m : m + 1); },
    });
  },
  async animate(el, { s, seat }, to, m) {
    const path = [], shell = el.querySelector('.shell');
    R.tankShot(s, m, b => path.push([b.x, b.y]));
    sound('throw');
    await playback(path.length, i => { shell.innerHTML = `<circle cx="${n2(path[i][0])}" cy="${n2(70 - path[i][1])}" r="1" class="ball"/>`; }, { speed: 1 });
    const { x, y, boom, damage } = to.last;
    shell.innerHTML = boom ? `<circle cx="${n2(x)}" cy="${n2(70 - y)}" r="7" class="boom"/>` : '';
    if (boom) sound('boom');
    const hurt = damage[0] && damage[1] ? 'Both hit!' : damage[0] || damage[1] ? `${damage[seat] ? 'You were' : 'They were'} hit!` : boom ? 'Missed' : 'Gone!';
    await callOut(el, 50, 24, hurt);
  },
  how: 'Pull back from your tank and let go. Mind the wind.',
  tally: (s, p) => '♥︎'.repeat(s.lives[p]) || '0',
  rules: 'Take turns firing. A direct hit costs two lives, a near miss one, and you can hurt yourself. The wind changes after every shot.',
};

// ================================================================ Archery
const RINGS = ['#f6efe0', '#f6efe0', '#22302e', '#22302e', '#4d8fe0', '#4d8fe0', '#d8432f', '#d8432f', '#f4c95d', '#f4c95d'];
const sight = (p, r) => p ? `<g class="sight" transform="translate(${n2(p.x)} ${n2(p.y)})"><circle r="${r}"/><path d="M${-r * 1.5} 0h${r * 3}M0 ${-r * 1.5}v${r * 3}"/></g>` : '';
const archery = {
  draw({ s, mine }) {
    const { x, y } = s.wind, strength = Math.hypot(x, y);
    const mark = (m, who) => `<circle cx="${m.x}" cy="${m.y}" r="1.1" class="p${who} rim"/>`;
    return svg('-6 -6 76 88', 'Archery target', `<rect x="-6" y="-6" width="76" height="88" rx="4" class="sky"/>${RINGS.map((c, i) => `<circle cx="32" cy="32" r="${30 - i * 3}" fill="${c}" class="ring-line"/>`).join('')}
      ${s.marks.flatMap((l, p) => l.map(m => mark(m, p))).join('')}<g class="wind"><text x="${mine && strength ? 20 : 32}" y="74">${strength ? `Wind ${Math.round(strength)}` : 'No wind'}</text>${mine && strength ? arrow(43 - x / strength * 6, 73 - y / strength * 6, x, y, 12) : ''}</g>${aimLine}`);
  },
  arm(el, v, api) {
    const aim = el.querySelector('.aiming');
    steady(el, { w: 64, h: 64, lift: 14, sway: 1.5, show(p) { aim.innerHTML = sight(p, 3); }, fire: p => api.commit(Math.round(p.x) * 64 + Math.round(p.y)) });
  },
  async animate(el, v, to) {
    const { x, y, pts } = to.last;
    sound('throw');
    await pause(calm ? 0 : 250);
    el.querySelector('svg')?.insertAdjacentHTML('beforeend', `<circle cx="${x}" cy="${y}" r="1.4" class="p${v.s.turn} rim land"/>`);
    sound(pts >= 9 ? 'sunk' : 'tap');
    await callOut(el, Math.max(6, Math.min(58, x)), Math.max(2, Math.min(60, y - 4)), pts || 'Miss');
  },
  how: s => `Arrow ${s.shots % 3 + 1} of 3. Press and hold, steady the sight, let go. The wind pushes the arrow.`,
  tally: (s, p) => R.sum(s.points[p]),
  rules: 'Six arrows each, the middle is worth 10. The arrow drifts the way the wind arrow points, so aim the other way. The wind changes every shot.',
};

// ================================================================ Darts
const wedge = (r0, r1, k, fill) => {
  const a = (k * 18 - 99) * Math.PI / 180, b = a + Math.PI / 10, at = (r, t) => `${n2(Math.cos(t) * r)} ${n2(Math.sin(t) * r)}`;
  return `<path d="M${at(r0, a)}L${at(r1, a)}A${r1} ${r1} 0 0 1 ${at(r1, b)}L${at(r0, b)}A${r0} ${r0} 0 0 0 ${at(r0, a)}Z" fill="${fill}"/>`;
};
const NUMBERS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const { treble: [T0, T1], double: [D0, D1], ring: BULL_RING, bull: BULL } = R.BOARD;
const DARTBOARD = `<circle r="205" fill="#14211f"/>` + NUMBERS.map((n, k) => {
  const [a, b] = k % 2 ? ['#f1e4c6', '#2f8a5b'] : ['#22302e', '#d8432f'], t = k * 18 * Math.PI / 180;
  return wedge(BULL_RING, T0, k, a) + wedge(T0, T1, k, b) + wedge(T1, D0, k, a) + wedge(D0, D1, k, b) + `<text x="${n2(Math.sin(t) * 188)}" y="${n2(-Math.cos(t) * 188 + 8)}" class="dart-n">${n}</text>`;
}).join('') + `<circle r="${BULL_RING}" fill="#2f8a5b"/><circle r="${BULL}" fill="#d8432f"/>`;
const darts = {
  draw: ({ s }) => svg('40 40 432 432', 'Dartboard', `<g transform="translate(256 256)">${DARTBOARD}</g>${s.marks.map(m => `<circle cx="${m.x}" cy="${m.y}" r="7" class="dart"/>`).join('')}${aimLine}`),
  arm(el, v, api) {
    const aim = el.querySelector('.aiming');
    steady(el, { w: 512, h: 512, lift: 85, sway: 11, show(p) { aim.innerHTML = sight(p, 20); }, fire: p => api.commit(Math.round(p.x) * 512 + Math.round(p.y)) });
  },
  async animate(el, v, to) {
    const { x, y, name } = to.last;
    sound('throw');
    await pause(calm ? 0 : 200);
    el.querySelector('svg')?.insertAdjacentHTML('beforeend', `<circle cx="${x}" cy="${y}" r="7" class="dart land"/>`);
    sound(to.last.pts >= 25 ? 'sunk' : 'tap');
    await callOut(el, Math.max(110, Math.min(400, x)), Math.max(80, y - 24), name);
  },
  how: (s, seat) => `Dart ${s.thrown + 1} of 3. You need exactly ${s.left[seat]}. Press and hold, then let go.`,
  tally: (s, p) => s.left[p],
  rules: 'Start at 101 and be first to land on exactly zero. The thin outer ring doubles a number and the inner ring triples it. Go below zero and that turn\'s score is undone.',
};

// ================================================================ Basketball
const REACH = 2.3;
const basketball = {
  seconds: R.COURT.seconds, buzzer: R.COURT.buzzer, quiet: true,
  draw({ s, mine, seed }) {
    const { from, hoop } = R.courtFor(seed, s.shots);
    return svg('0 0 64 92', 'Basketball court', `<rect width="64" height="92" rx="3" class="court"/><path d="M32 92V70M14 92a18 18 0 0 1 36 0" class="mid"/>
      <rect x="${hoop.x - 8}" y="${hoop.y - 14}" width="16" height="11" rx="1" class="glass"/><ellipse cx="${hoop.x}" cy="${hoop.y}" rx="4.4" ry="1.6" class="rim-hoop"/><path d="M${hoop.x - 4} ${hoop.y + 1}l1.6 6h4.8l1.6 -6" class="net"/>
      ${aimLine}<g class="shot">${mine ? `<circle cx="${from.x}" cy="${from.y}" r="3.4" class="orange"/>` : ''}</g>`);
  },
  arm(el, { s, seed }, api) {
    const aim = el.querySelector('.aiming'), { from } = R.courtFor(seed, s.shots);
    sling(el, {
      max: 34,
      show(p) { aim.innerHTML = p ? arrow(from.x, from.y - 4, -p.dx, -p.dy, 5 + p.power * 14) : ''; },
      fire(p) { const at = v => Math.max(0, Math.min(62, Math.round(v))); api.commit(at(from.x - p.dx * REACH) * 64 + at(from.y - p.dy * REACH)); },
    });
  },
  async animate(el, { s, seed }, to, m) {
    if (m === R.COURT.buzzer) return;
    const { from } = R.courtFor(seed, s.shots), { x, y, pts } = to.last;
    const g = el.querySelector('.shot');
    await lob(g, from, { x, y }, 2.6, 380);
    sound(pts ? 'sunk' : 'tap');
    el.querySelector('svg')?.insertAdjacentHTML('beforeend', `<text x="32" y="50" class="call">${pts === 3 ? 'Swish! +3' : pts ? '+2' : 'Miss'}</text>`);
    await pause(220);
  },
  how: (s, seat) => seat === 1 ? `They scored ${s.score[0]}. Beat it!` : 'Pull back from the ball and let go. How far you pull is how far it flies.',
  tally: (s, p) => s.score[p],
  rules: `Score as much as you can in ${R.COURT.seconds} seconds. A basket is 2, dead centre is 3. After five shots the hoop starts to move. Then your friend gets the same shots.`,
};

export const ACTION = {
  cp: cupPong, p8: eight, p9: nine, ko: knockout, pb: paintball, sb: shuffleboard, gf: golf, tk: tanks, ar: archery, dt: darts, bb: basketball,
};
