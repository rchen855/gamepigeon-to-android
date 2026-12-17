// Screens for the aiming games. Each entry may have:
//   draw(v)             the board. v = { s, seat, mine, watching, seed, local }
//   arm(el, v, api)     hooks up the controls when it is this player's turn
//   animate(el, v, to, m)  shows a move happening, from v.s to the state `to`
//   watch(from, to)     false for moves with nothing to see
//   how, tally, rules, buttons, result   words around the board
// Positions only ever come from the rules, never as text from a link.
import * as R from './rules-action.js';
import { PONG, pongSpot, draw as boards } from './boards.js';
import { checkout, lastWhere } from './hints.js';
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
// A row of boxes per player, filled in as the game goes: [label, values] for each.
const scorecard = (v, count, valuesOf) => v.states ? `<div class="scorecard">${[v.seat, other(v.seat)].map(p => `<p><i class="p${p}"></i>${range(count).map(i => { const n = valuesOf(p)[i]; return `<b>${n ?? ''}</b>`; }).join('')}</p>`).join('')}</div>` : '';
const crossAt = (x, y, r = 1.5) => { const d = `M${n2(x - r)} ${n2(y - r)}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`; return `<path d="${d}" class="cross-edge"/><path d="${d}" class="cross-mark"/>`; };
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
// After a foul the cue ball sits here until the shot is played, and can be moved as
// often as you like. It starts where it was left, or behind the line if it was potted.
const inHand = (s, local) => local.spot ??= R.nearestSpot(s, s.balls[0]?.x ?? 25, s.balls[0]?.y ?? 75);
function drawPool({ s, mine, local }) {
  const balls = mine && s.place ? s.balls.map((b, n) => n ? b : R.poolSpot(inHand(s, local))) : s.balls;
  const holes = R.POOL.pockets.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" class="hole"/>`).join('');
  return svg('-4 -4 58 108', 'Pool table', `<rect x="-4" y="-4" width="58" height="108" rx="3" class="wood"/><rect width="50" height="100" class="cloth"/>
    <path d="M0 75H50" class="mid"/>${holes}${aimLine}<g class="discs">${balls.map((b, n) => b ? ball(b, n) : '').join('')}</g><g class="over"></g>`);
}
// Where the cue ball first touches something, for the aiming line.
function firstTouch(balls, x, y, radius = R.POOL.r, w = 50, h = 100) {
  const c = balls[0], gap = 2 * radius;
  let best = Infinity, hit = null;
  balls.forEach((b, n) => {
    if (!b || !n) return;
    const dx = b.x - c.x, dy = b.y - c.y, along = dx * x + dy * y, off2 = dx * dx + dy * dy - along * along;
    if (along <= 0 || off2 >= gap * gap) return;
    const d = along - Math.sqrt(gap * gap - off2);
    if (d < best) { best = d; hit = { n, x: b.x, y: b.y }; }
  });
  const wall = (p, v, hi) => v > 0 ? (hi - radius - p) / v : v < 0 ? (radius - p) / v : Infinity;
  const edge = Math.max(0, Math.min(wall(c.x, x, w), wall(c.y, y, h)));
  return edge < best ? { d: edge, hit: null } : { d: best, hit };
}
const pool = {
  together: true, // placing the cue ball and the shot are sent as one turn
  draw: drawPool,
  arm(el, { s, local }, api) {
    const aim = el.querySelector('.aiming'), over = el.querySelector('.over'), cue = el.querySelector('[data-d="0"]');
    let power = 0, grip = null;
    const c = s.place ? R.poolSpot(inHand(s, local)) : s.balls[0], balls = s.balls.map((b, n) => n ? b : c);
    local.aim ??= { x: 0, y: -1 };
    const show = () => {
      // Draw exactly the direction that will be sent, not the raw finger angle.
      const { x, y } = R.unpackShot(R.packShot(local.aim.x, local.aim.y, 1)), { d, hit } = firstTouch(balls, x, y), gx = c.x + x * d, gy = c.y + y * d, wrong = hit && api.game.wrongFirst(s, hit.n);
      let after = '';
      if (hit && !wrong) {
        const nx = (hit.x - gx) / (2 * R.POOL.r), ny = (hit.y - gy) / (2 * R.POOL.r);
        after = `<path d="M${n2(hit.x)} ${n2(hit.y)}l${n2(nx * 9)} ${n2(ny * 9)}" class="after"/>`;
      }
      const back = 2 + power * 11;
      aim.innerHTML = `<path d="M${n2(c.x)} ${n2(c.y)}L${n2(gx)} ${n2(gy)}" class="guide"/><circle cx="${n2(gx)}" cy="${n2(gy)}" r="1.35" class="ghost-ball ${wrong ? 'bad' : ''}"/>${after}
        <path d="M${n2(c.x - x * back)} ${n2(c.y - y * back)}l${n2(-x * 30)} ${n2(-y * 30)}" class="stick"/>`;
      over.innerHTML = (wrong ? crossAt(hit.x, hit.y) : '')
        + (s.place ? `<circle cx="${n2(c.x)}" cy="${n2(c.y)}" r="${grip ? 4.2 : 2.6}" class="in-hand"/>` : '');
    };
    aimAround(el, c, local.aim, v => { local.aim = v; show(); }, s.place ? {
      grab(p) { // a finger-sized area around the ball picks it up
        grip = Math.hypot(p.x - c.x, p.y - c.y) < 5 ? { x: c.x - p.x, y: c.y - p.y } : null;
        if (grip) show();
        return grip;
      },
      drag(p) {
        const spot = R.nearestSpot(s, p.x + grip.x, p.y + grip.y);
        if (spot === local.spot) return;
        local.spot = spot;
        Object.assign(c, R.poolSpot(spot));
        cue.setAttribute('transform', `translate(${n2(c.x)} ${n2(c.y)})`);
        show();
      },
      drop() { if (grip) { grip = null; sound('click'); show(); } },
    } : {});
    powerBar(el, p => { power = p; show(); }, p => {
      const shot = R.packShot(local.aim.x, local.aim.y, Math.max(p, 1 / 63));
      api.commit(s.place ? [local.spot, shot] : shot); // the placing goes along with the shot
    });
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
    if (s.place) return `${foulNote(s, seat)}Drag the cue ball anywhere, as often as you like. ${CUE_HELP}`;
    const mine = s.groups?.[seat], left = mine && s.balls.some((b, n) => b && n && R.groupOf(n) === mine);
    return `${!s.shots ? 'Your break. ' : ''}${!mine ? 'Pot any ball but the 8 to claim solids or stripes.' : left ? `You are ${GROUP[mine].toLowerCase()}.` : 'Now sink the 8!'} ${CUE_HELP}`;
  },
  tally: (s, p) => s.groups ? `${GROUP[s.groups[p]]} ${s.balls.filter((b, n) => b && n && R.groupOf(n) === s.groups[p]).length}` : 'Open',
  rules: 'Pot all your solids or stripes, then the 8. You keep shooting while you pot your own. Hitting the wrong ball first, hitting nothing, or potting the white is a foul, and the other player places the white anywhere. Potting the 8 early loses.',
};
const nine = {
  ...pool,
  how(s, seat) {
    if (s.place) return `${foulNote(s, seat)}Drag the cue ball anywhere, as often as you like. ${CUE_HELP}`;
    return `${!s.shots ? 'Your break. ' : ''}Hit the ${s.balls.findIndex((b, n) => n && b)} first. ${CUE_HELP}`;
  },
  rules: 'Always hit the lowest number on the table first. Pot anything after that and you shoot again. Whoever pots the 9 on a legal shot wins, even early. After a foul the other player places the white anywhere.',
};

// ================================================================ Cup Pong
// A flick: the line of the swipe is the line of the throw, its length is the distance.
const cupLanding = p => { // the tee is 20 units short of row 0
  const y = Math.max(0, Math.min(63, Math.round(-p.dy * 1.35))), x = Math.round(32 + (p.dx / -p.dy) * (y + 20));
  return Math.max(0, Math.min(63, x)) * 64 + y;
};
const upward = { max: 48, min: 5, meter: false, start: { dx: 0, dy: -1 } };
const cupPong = {
  draw: v => boards.cp({ ...v, over: !v.mine, missed: v.states && lastWhere(v.states, s => s.last?.by === v.seat && s.last.hit < 0)?.last }),
  arm(el, v, api) {
    const b = el.querySelector('#ball'), line = el.querySelector('#aim');
    sling(el, {
      ...upward,
      show(p) {
        // The line shows the direction. How far is up to the swipe.
        line.setAttribute('d', p && p.dy < -5 ? `M${PONG.tee.x} ${PONG.tee.y}L${n2(PONG.tee.x + p.dx / -p.dy * 86)} 4` : '');
        if (p) b.setAttribute('transform', `translate(${n2(p.dx)} ${n2(p.dy)})`); else b.removeAttribute('transform');
      },
      fire: p => p.dy < -5 ? api.commit(cupLanding(p)) : api.repaint(),
    });
  },
  async animate(el, v, to) {
    const { x, y, hit } = to.last, end = pongSpot(x, y);
    await lob(el.querySelector('#ball'), PONG.tee, end, 2.4, 620);
    sound(hit >= 0 ? 'sunk' : 'tap');
    await callOut(el, end.x, Math.max(10, end.y - 6), hit >= 0 ? 'Sunk!' : 'Miss');
  },
  how: s => `${s.ball ? 'Second ball. ' : ''}Flick the ball at a cup. Swipe further to throw further.`,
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
const ownPucks = (s, p) => range(4).map(i => i + p * 4).filter(i => s.pucks[i]);
const planArrow = (p, m) => { const { x, y, power } = R.unpackShot(m); return m % 64 ? arrow(p.x + x * 3.4, p.y + y * 3.4, x, y, 3 + power * 9) : ''; };
// Whether this penguin would end up in the water if nothing got in its way.
const falls = (s, i, m) => !R.knockoutRound({ ...s, pucks: s.pucks.map((p, j) => j === i ? p : null) }, i < 4 ? [[m], []] : [[], [m]])[i];
const planArt = (s, own, plan) => plan.map((m, k) => planArrow(s.pucks[own[k]], m) + (falls(s, own[k], m) ? crossAt(s.pucks[own[k]].x, s.pucks[own[k]].y, 2) : '')).join('');
const knockout = {
  batch: true, // all of a player's launches are sent in one go
  draw({ s, seat, mine, watching, local }) {
    const half = R.iceHalf(s.round), own = ownPucks(s, seat);
    if (mine) local.plan ??= own.map(() => 0);
    // Only your own plan is ever drawn.
    const plan = watching ? [] : mine ? local.plan : s.plan[seat];
    const next = R.iceHalf(s.round + 1);
    return svg('0 0 64 64', 'Ice floe', `<rect width="64" height="64" rx="3" class="sea"/><rect x="${32 - half}" y="${32 - half}" width="${half * 2}" height="${half * 2}" rx="2" class="ice"/>
      ${next < half ? `<rect x="${32 - next}" y="${32 - next}" width="${next * 2}" height="${next * 2}" class="crack"/>` : ''}
      <g class="discs">${s.pucks.map((p, i) => p ? penguin(p, i, i < 4 ? 0 : 1, mine && own.includes(i) && !plan[own.indexOf(i)]) : '').join('')}</g><g class="plans">${mine ? planArt(s, own, plan) : plan.map((m, k) => planArrow(s.pucks[own[k]], m)).join('')}</g>`);
  },
  arm(el, { s, seat, local }, api) {
    const own = ownPucks(s, seat), root = el.querySelector('svg'), plans = el.querySelector('.plans');
    const spot = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(root.getScreenCTM().inverse());
    const redraw = () => { plans.innerHTML = planArt(s, own, local.plan); };
    let id = null, k = -1;
    const steer = p => {
      const { x, y } = s.pucks[own[k]], dx = p.x - x, dy = p.y - y, len = Math.hypot(dx, dy);
      local.plan[k] = len < 4 ? 0 : R.packShot(dx, dy, Math.min(1, (len - 3) / 24)); // back onto the penguin: stay put
      redraw();
    };
    root.style.touchAction = 'none';
    root.onpointerdown = e => {
      if (id !== null) return;
      const p = spot(e), near = own.map((i, n) => [Math.hypot(s.pucks[i].x - p.x, s.pucks[i].y - p.y), n]).sort((a, b) => a[0] - b[0])[0];
      if (!near || near[0] > 8) return;
      id = e.pointerId; k = near[1];
      try { root.setPointerCapture(id); } catch { /* pointer already gone */ }
      sound('click');
    };
    root.onpointermove = e => { if (e.pointerId === id) steer(spot(e)); };
    root.onpointerup = e => { if (e.pointerId !== id) return; id = null; api.repaint(); };
    root.onpointercancel = root.onpointerup;
    // Keys: Tab picks a penguin, arrows turn it and change its power.
    own.forEach((i, n) => {
      const node = el.querySelector(`[data-d="${i}"]`);
      node.setAttribute('tabindex', '0');
      node.setAttribute('role', 'button');
      node.setAttribute('aria-label', `Penguin ${n + 1}. Arrow keys aim and set power.`);
      node.onkeydown = e => {
        const step = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .08], ArrowDown: [0, -.08] }[e.key];
        if (!step) return;
        e.preventDefault();
        const u = local.plan[n] ? R.unpackShot(local.plan[n]) : { x: 0, y: i < 4 ? -1 : 1, power: .3 }, a = Math.atan2(u.y, u.x) + step[0];
        local.plan[n] = R.packShot(Math.cos(a), Math.sin(a), Math.max(0, Math.min(1, u.power + step[1])));
        redraw();
      };
    });
  },
  buttons: (s, { local }) => [['Launch', () => local.plan.slice(), true], ...(local.plan?.some(m => m % 64) ? [['Clear', api => { local.plan = local.plan.map(() => 0); api.repaint(); }]] : [])],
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
  how: (s, seat) => `${s.round && !s.plan[seat].length && !s.plan[other(seat)].length ? 'Round done. Next one: ' : ''}Drag from each penguin to aim it, then launch. An X means it will fall in unless something stops it.`,
  tally: (s, p) => `${s.pucks.filter((x, i) => x && (i < 4) === (p === 0)).length} left`,
  rules: 'You both choose launches in secret, then every penguin goes at once. Knock theirs off the ice and stay on yourself. The ice shrinks as the game goes on.',
};

// ================================================================ Paintball
const SPOTS = [18, 50, 82];
const bunker = (x, y, cls, extra = '') => `<g transform="translate(${x} ${y})" class="${cls}" ${extra}><rect x="-15" y="-13" width="30" height="26" class="hit"/><rect x="-10" y="-3" width="20" height="10" rx="2" class="cover"/></g>`;
const face = (x, y, who) => `<circle cx="${x}" cy="${y}" r="4.2" class="p${who} rim"/><circle cx="${x - 1.4}" cy="${y - .6}" r=".7"/><circle cx="${x + 1.4}" cy="${y - .6}" r=".7"/>`;
const PLACES = ['Left', 'Middle', 'Right'];
// What they did before is the only clue to what they will do next.
function pastHides(s, seat, states) {
  const hid = (states ?? []).filter((x, i) => i && x.round > states[i - 1].round).map(x => PLACES[x.last.hide[other(seat)]]).slice(-5);
  return hid.length ? `<p class="history">They hid: ${hid.map((h, i) => `<b class="${i === hid.length - 1 ? 'newest' : ''}">${h}</b>`).join(' ')}</p>` : '';
}
const paintball = {
  draw({ s, seat, mine, local, watching, states }) {
    const p = s.plan[seat], hide = mine ? local.hide : p === null || watching ? undefined : p >> 3, shoot = mine ? local.shoot : p === null || watching ? undefined : p & 7;
    const row = (y, kind, chosen, label) => SPOTS.map((x, i) => bunker(x, y, `bunker ${kind} ${chosen === i ? 'chosen' : ''} ${mine ? 'tap' : ''}`,
      mine ? `data-${kind}="${i}" role="button" tabindex="0" aria-pressed="${chosen === i}" aria-label="${label} ${i + 1}"` : '')).join('');
    return svg('0 0 100 84', 'Paintball field', `<rect width="100" height="84" rx="4" class="grass"/><text x="50" y="7" class="small">Shoot at</text><text x="50" y="80" class="small">Hide behind</text>
      ${row(22, 'shoot', shoot, 'Shoot at bunker')}${row(62, 'hide', hide, 'Hide behind bunker')}
      ${hide !== undefined ? face(SPOTS[hide], 55, seat) : ''}${shoot !== undefined ? `<g class="sight" transform="translate(${SPOTS[shoot]} 22)"><circle r="5.5"/><path d="M-8 0h16M0 -8v16"/></g>` : ''}<g class="paint"></g>`) + pastHides(s, seat, states);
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
  draw({ s, mine, local }) {
    if (mine) local.place ??= 32;
    let from = 0;
    const zones = R.LANE.zones.map(([y, pts]) => { const z = `<rect y="${from}" width="30" height="${y - from}" class="zone z${pts}"/><text x="15" y="${(from + y) / 2 + 2}" class="zone-n">${pts}</text>`; from = y; return z; }).join('');
    return svg('-3 -3 36 96', 'Shuffleboard lane', `<rect x="-3" y="-3" width="36" height="96" rx="3" class="wood"/><rect width="30" height="90" class="lane"/>${zones}<path d="M0 76H30" class="mid"/>${aimLine}
      <g class="discs">${s.pucks.map((b, i) => b ? puck(b, i) : '').join('')}${mine ? puck({ who: s.turn, ...R.laneStart(local.place) }, s.pucks.length) : ''}</g>`);
  },
  arm(el, { s, seat, local, states }, api) {
    const aim = el.querySelector('.aiming'), mine = el.querySelector(`[data-d="${s.pucks.length}"]`), at = R.laneStart(local.place);
    const before = lastWhere(states, (x, i) => i > 0 && states[i - 1].turn === seat); // my last shot
    let power = 0;
    local.aim ??= { x: 0, y: -1 };
    const show = () => {
      const { x, y } = R.unpackShot(R.packShot(local.aim.x, local.aim.y, 1));
      mine.setAttribute('transform', `translate(${n2(at.x)} ${n2(at.y)})`);
      const { d, hit } = firstTouch([at, ...s.pucks], x, y, R.LANE.r, R.LANE.w, 999), gx = at.x + x * d, gy = at.y + y * d, k = 10 / (2 * R.LANE.r);
      const bump = hit ? `<circle cx="${n2(gx)}" cy="${n2(gy)}" r="2.2" class="ghost-ball"/><path d="M${n2(hit.x)} ${n2(hit.y)}l${n2((hit.x - gx) * k)} ${n2((hit.y - gy) * k)}" class="after"/>` : '';
      aim.innerHTML = `<path d="M${n2(at.x)} ${n2(at.y)}L${n2(gx)} ${n2(gy)}" class="guide"/>${bump}${arrow(at.x + x * 3, at.y + y * 3, x, y, 6 + power * 22)}`;
    };
    aimAround(el, at, local.aim, v => { local.aim = v; show(); }, {
      limit: a => Math.max(-2.7, Math.min(-.44, a > Math.PI / 2 ? -Math.PI : a)),
      grab: p => p.y > 74, // the starting strip moves the puck
      drag(p) { local.place = Math.max(0, Math.min(63, Math.round((p.x - 4) * 63 / 22))); Object.assign(at, R.laneStart(local.place)); show(); },
    });
    powerBar(el, p => { power = p; show(); }, p => api.commit(R.packLane(local.place, R.packShot(local.aim.x, local.aim.y, Math.max(p, 1 / 63)))), before ? R.unpackShot(before.last % 262144).power : null);
    show();
  },
  async animate(el, { s }, to, m) {
    const group = el.querySelector('.discs');
    if (!group.querySelector(`[data-d="${s.pucks.length}"]`)) group.insertAdjacentHTML('beforeend', puck({ who: s.turn, ...R.laneStart(32) }, s.pucks.length));
    sound('throw');
    await replayDiscs(el, record(t => R.shuffleShot(s, m, t)), b => b.i, { speed: 1 });
  },
  how: s => `Puck ${Math.floor(s.pucks.length / 2) + 1} of 4. Slide the puck sideways, tap to aim, then pull the bar to shoot.${s.pucks.length > 1 ? ' The notch is your last power.' : ''}`,
  tally: R.laneScore,
  rules: 'Four pucks each, taking turns. A puck scores the number of the zone it stops in. Knock theirs off, but shoot too hard and yours falls off the end.',
};

// ================================================================ Mini Golf
const rects = (list, cls) => (list ?? []).map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" class="${cls}"/>`).join('');
const golf = {
  draw(v) {
    const { s } = v, h = R.HOLES[s.course[s.hole]];
    return svg('-2 -2 54 94', `Hole ${s.hole + 1}`, `<rect x="-2" y="-2" width="54" height="94" rx="3" class="wood"/><rect width="50" height="90" rx="1" class="green"/>
      ${rects(h.sand, 'sand')}${rects(h.water, 'water')}${rects(h.blocks, 'block')}<circle cx="${h.cup[0]}" cy="${h.cup[1]}" r="2" class="hole"/>
      <path d="M${h.cup[0]} ${h.cup[1]}v-8l5 2l-5 2" class="flag"/>${aimLine}<g class="discs"><g data-d="b" transform="translate(${n2(s.ball.x)} ${n2(s.ball.y)})"><circle r="1.2" class="ball"/></g></g>`) + scorecard(v, 3, p => p === s.turn && s.winner === null && s.strokes ? [...s.cards[p], `${s.strokes}…`] : s.cards[p]);
  },
  arm(el, { s }, api) {
    const aim = el.querySelector('.aiming');
    sling(el, {
      max: 34,
      show(p) { 
        if (!p) { aim.innerHTML = ''; return; }
        const m = shotOf(p), u = R.unpackShot(m), dots = [];
        // The line off the first walls, as if hit hard. How hard to hit it is the game.
        let far = 0, was = s.ball, wet = '';
        const { end } = R.golfShot(s, R.packShot(u.x, u.y, 1), ([b]) => {
          far += Math.hypot(b.x - was.x, b.y - was.y); was = { x: b.x, y: b.y };
          if (far < 46 && far > dots.length * 2.6 + 2) dots.push(`<circle cx="${n2(b.x)}" cy="${n2(b.y)}" r=".45" class="dotted"/>`);
        });
        if (end === 'water' && far < 46) wet = crossAt(was.x, was.y);
        aim.innerHTML = dots.join('') + arrow(s.ball.x, s.ball.y, u.x, u.y, 5 + p.power * 24) + wet;
      },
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
  how: s => `Hole ${s.hole + 1} of 3, stroke ${s.strokes + 1}. Pull back from the ball and let go. The dots show the line, not the distance.`,
  tally: (s, p) => `${R.golfScore(s, p)} ${R.golfScore(s, p) === 1 ? 'stroke' : 'strokes'}`,
  rules: 'Three holes each, fewest strokes wins. Sand slows the ball. Water costs a stroke and puts you back. A hole stops at 8 strokes.',
};

// ================================================================ Tanks
const tank = (x, y, who, aim) => `<g transform="translate(${n2(x)} ${n2(70 - y)})"><rect x="-3" y="-1" width="6" height="2.5" rx="1.2" class="p${who} rim"/><path d="M-1.8 -1a1.8 1.8 0 0 1 3.6 0z" class="p${who} rim"/><path d="M0 -1.6l${n2(aim.x * 4)} ${n2(aim.y * 4)}" class="barrel" data-barrel="${who}"/></g>`;
// Each tank remembers its last shot, so the next one is a correction, not a guess.
const lastAim = (s, p) => s.aims[p] === null ? { x: p ? -.7 : .7, y: -.7, power: .55 } : R.unpackShot(s.aims[p]);
const breeze = (x, y, w) => `<g class="wind"><text x="${x}" y="${y}">${w ? 'Wind' : 'No wind'}</text>${w ? arrow(x - Math.sign(w) * 6, y + 3.5, w, 0, 12 * Math.min(1, .35 + Math.abs(w) / .004)) : ''}</g>`;
const gunShot = ({ gun }) => R.packShot(gun.x, gun.y, Math.max(1 / 63, gun.power));
const tanks = {
  draw({ s, seat, mine, local, states }) {
    if (mine) local.gun ??= lastAim(s, s.turn);
    let trail = ''; // the shot this player took last time, to correct from
    let i = mine && states ? states.length - 1 : 0;
    while (i > 0 && states[i - 1].turn !== seat) i--;
    if (i > 0) {
      const path = [], end = states[i].last;
      R.tankShot(states[i - 1], end.m, b => path.push(`${n2(b.x)},${n2(70 - b.y)}`));
      trail = `<polyline points="${path.join(' ')}" class="old-shot"/>${end.boom ? crossAt(end.x, 70 - end.y, 1.2) : ''}`;
    }
    const hills = `M0 70${s.ground.map((h, x) => `L${x} ${n2(70 - h)}`).join('')}V70Z`;
    return svg('0 0 100 70', 'Tank battlefield', `<rect width="100" height="70" rx="3" class="sky"/><path d="${hills}" class="soil"/>${[0, 1].map(p => { const t = R.tankAt(s, p); return s.lives[p] ? tank(t.x, t.y, p, lastAim(s, p)) : ''; }).join('')}
      ${breeze(50, 7, s.wind)}${trail}${aimLine}<g class="shell"></g>`) + (mine ? `<div class="range"><span>Power</span><button type="button" data-power="-1" aria-label="Less power">−</button><input type="range" aria-label="Power" min="1" max="63" value="${Math.max(1, Math.round(local.gun.power * 63))}"><button type="button" data-power="1" aria-label="More power">+</button><b class="power-n"></b></div>
      <div class="range turn"><span>Angle</span><button type="button" data-turn="-1" aria-label="Turn the barrel left">◀</button><b class="angle-n"></b><button type="button" data-turn="1" aria-label="Turn the barrel right">▶</button></div>` : '');
  },
  arm(el, { s, local }) {
    const aim = el.querySelector('.aiming'), barrel = el.querySelector(`[data-barrel="${s.turn}"]`), range = el.querySelector('.range input'), t = R.tankAt(s, s.turn), way = s.turn ? -1 : 1;
    const show = () => {
      const m = gunShot(local), u = R.unpackShot(m), dots = [];
      barrel.setAttribute('d', `M0 -1.6l${n2(u.x * 4)} ${n2(u.y * 4)}`);
      el.querySelector('.power-n').textContent = Math.round(local.gun.power * 100);
      el.querySelector('.angle-n').textContent = `${Math.round(Math.atan2(-u.y, u.x * way) * 180 / Math.PI)}°`; // 0 is level, towards them
      // Only the first part of the flight: judging the rest is the game.
      R.tankShot(s, m, b => { if (dots.length < 18) dots.push(`<circle cx="${n2(b.x)}" cy="${n2(70 - b.y)}" r="${dots.length % 3 ? 0 : .6}"/>`); });
      aim.innerHTML = dots.join('');
    };
    const turner = aimAround(el, { x: t.x, y: 70 - t.y - 1 }, local.gun, v => { Object.assign(local.gun, v); show(); }, {
      limit: a => a > 0 ? (a > Math.PI / 2 ? -3.1 : -.04) : Math.max(-3.1, Math.min(-.04, a)), // never into the ground
    });
    range.oninput = () => { local.gun.power = range.value / 63; show(); };
    for (const b of el.querySelectorAll('.range button')) b.onclick = () => {
      if (b.dataset.turn) return turner.nudge(+b.dataset.turn * Math.PI / 180);
      range.value = +range.value + +b.dataset.power;
      range.oninput();
    };
    show();
  },
  buttons: (s, { local }) => [['Fire', () => gunShot(local), true]],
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
  how: s => `Tap or drag to aim, set the power, then fire.${s.shots > 1 ? ' The white line is your last shot, but the wind has changed.' : ' Mind the wind.'}`,
  tally: (s, p) => '♥︎'.repeat(s.lives[p]) || '0',
  rules: 'Take turns firing. A direct hit costs two lives, a near miss one, and you can hurt yourself. The wind changes after every shot.',
};

// ================================================================ Archery
const RINGS = ['#f6efe0', '#f6efe0', '#22302e', '#22302e', '#4d8fe0', '#4d8fe0', '#d8432f', '#d8432f', '#f4c95d', '#f4c95d'];
const sight = (p, r) => p ? `<g class="sight" transform="translate(${n2(p.x)} ${n2(p.y)})"><circle r="${r}"/><path d="M${-r * 1.5} 0h${r * 3}M0 ${-r * 1.5}v${r * 3}"/></g>` : '';
const archery = {
  draw(v) {
    const { s, mine } = v, { x, y } = s.wind, strength = Math.hypot(x, y);
    const mark = (m, who) => `<circle cx="${m.x}" cy="${m.y}" r="1.1" class="p${who} rim"/>`;
    return svg('-6 -6 76 88', 'Archery target', `<rect x="-6" y="-6" width="76" height="88" rx="4" class="sky"/>${RINGS.map((c, i) => `<circle cx="32" cy="32" r="${30 - i * 3}" fill="${c}" class="ring-line"/>`).join('')}
      ${s.marks.flatMap((l, p) => l.map(m => mark(m, p))).join('')}<g class="wind"><text x="${mine && strength ? 20 : 32}" y="74">${strength ? `Wind ${Math.round(strength)}` : 'No wind'}</text>${mine && strength ? arrow(43 - x / strength * 6, 73 - y / strength * 6, x, y, 12) : ''}</g>${aimLine}`) + scorecard(v, 6, p => s.points[p]);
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
const DART = '<path d="M0 -42v60" stroke="#dfe6e4" stroke-width="5" stroke-linecap="round"/><path d="M0 -12v26" stroke="#c9a24a" stroke-width="11" stroke-linecap="round"/><path d="M0 14l15 12v22l-15 -10l-15 10v-22z" fill="#37b6ff" stroke="#fff" stroke-width="2"/>';
const route = s => checkout(s.left[s.turn], 3 - s.thrown)?.names;
// The part of the board to go for next, outlined.
function bullseyeOn(s) {
  const name = route(s)?.[0] ?? 'Triple 20', n = NUMBERS.indexOf(+name.replace(/\D/g, ''));
  if (name === 'Bullseye' || name === '25') return `<circle r="${name === '25' ? BULL_RING : BULL}" class="go-for"/>`;
  return wedge(...(name[0] === 'D' ? [D0, D1] : name[0] === 'T' ? [T0, T1] : [T1, D0]), n, 'none').replace('<path', '<path class="go-for"');
}
const darts = {
  draw: ({ s, mine }) => svg('40 40 432 560', 'Dartboard', `<g transform="translate(256 256)">${DARTBOARD}${mine ? bullseyeOn(s) : ''}</g>${s.marks.map(m => `<circle cx="${m.x}" cy="${m.y}" r="7" class="dart"/>`).join('')}${mine ? `<g class="held-dart"><g transform="translate(256 545)">${DART}</g></g>` : ''}`),
  arm(el, v, api) {
    const held = el.querySelector('.held-dart');
    sling(el, {
      max: 320, min: 25, meter: false, start: { dx: 0, dy: -1 },
      show(p) { if (p) held.setAttribute('transform', `translate(${n2(p.dx)} ${n2(p.dy)})`); else held.removeAttribute('transform'); },
      fire(p) {
        if (p.dy > -25) return api.repaint();
        // A swipe this long, straight up, finds the bullseye. Everything else is relative to it.
        const at = v => Math.max(0, Math.min(511, Math.round(v)));
        api.commit(at(256 + p.dx * 1.2) * 512 + at(256 + (190 + p.dy) * 1.2));
      },
    });
  },
  async animate(el, v, to) {
    const { x, y, name } = to.last;
    sound('throw');
    el.querySelector('.held-dart')?.remove();
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.innerHTML = DART;
    el.querySelector('svg').append(g);
    await playback(18, i => { const t = (i + 1) / 18; g.setAttribute('transform', `translate(${n2(256 + (x - 256) * t)} ${n2(545 + (y - 545) * t)}) scale(${n2(1 - .65 * t)})`); }, { speed: 1 });
    g.remove();
    el.querySelector('svg')?.insertAdjacentHTML('beforeend', `<circle cx="${x}" cy="${y}" r="7" class="dart land"/>`);
    sound(to.last.pts >= 25 ? 'sunk' : 'tap');
    await callOut(el, Math.max(110, Math.min(400, x)), Math.max(80, y - 24), name);
  },
  how(s, seat) {
    const way = route(s), done = s.base - s.left[seat];
    return `Dart ${s.thrown + 1} of 3.${s.thrown ? ` ${done} so far this turn.` : ''} ${way ? `To win: ${way.join(', then ')}.` : `You need exactly ${s.left[seat]}.`} Swipe the dart up at the board.`;
  },
  tally: (s, p) => s.left[p],
  rules: 'Start at 101 and be first to land on exactly zero. The thin outer ring doubles a number and the inner ring triples it. Go below zero and that turn\'s score is undone.',
};

// ================================================================ Basketball
// The swipe's direction decides nearly everything. Its length only matters if it is far
// too short or too long, so it feels like a flick and not a measurement.
const hoopShot = (p, from, hoop) => {
  const up = from.y - hoop.y, short = Math.max(0, 16 - p.len) * .8 - Math.max(0, p.len - 46) * .4;
  const at = v => Math.max(0, Math.min(62, Math.round(v)));
  return at(from.x + p.dx / -p.dy * up) * 64 + at(hoop.y + short);
};
const missedHow = (dx, dy) => Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'Too far left' : 'Too far right') : dy > 0 ? 'Too soft' : 'Too hard';
const streak = states => { let n = 0; for (let i = (states?.length ?? 0) - 1; i > 0 && states[i].last?.pts; i--) n++; return n; };
const basketball = {
  seconds: R.COURT.seconds, buzzer: R.COURT.buzzer, quiet: true,
  draw({ s, mine, seed }) {
    const { from, hoop } = R.courtFor(seed, s.shots);
    return svg('0 0 64 92', 'Basketball court', `<rect width="64" height="92" rx="3" class="court"/><path d="M32 92V70M14 92a18 18 0 0 1 36 0" class="mid"/>
      <rect x="${hoop.x - 8}" y="${hoop.y - 14}" width="16" height="11" rx="1" class="glass"/><ellipse cx="${hoop.x}" cy="${hoop.y}" rx="4.4" ry="1.6" class="rim-hoop"/><path d="M${hoop.x - 4} ${hoop.y + 1}l1.6 6h4.8l1.6 -6" class="net"/>
      ${aimLine}<g class="shot">${mine ? `<circle cx="${from.x}" cy="${from.y}" r="3.4" class="orange"/>` : ''}</g>`);
  },
  arm(el, { s, seed }, api) {
    const shot = el.querySelector('.shot'), { from, hoop } = R.courtFor(seed, s.shots);
    sling(el, {
      ...upward, min: 4,
      show(p) { if (p) shot.setAttribute('transform', `translate(${n2(p.dx * .5)} ${n2(p.dy * .5)})`); else shot.removeAttribute('transform'); },
      fire: p => p.dy < -4 ? api.commit(hoopShot(p, from, hoop)) : api.repaint(),
    });
  },
  async animate(el, { s, seed }, to, m) {
    if (m === R.COURT.buzzer) return;
    const { from, hoop } = R.courtFor(seed, s.shots), { x, y, pts } = to.last;
    const g = el.querySelector('.shot');
    await lob(g, from, { x, y }, 2.6, 380);
    sound(pts ? 'sunk' : 'tap');
    el.querySelector('svg')?.insertAdjacentHTML('beforeend', `<text x="32" y="50" class="call">${pts === 3 ? 'Swish! +3' : pts ? '+2' : missedHow(x - hoop.x, y - hoop.y)}</text>`);
    await pause(220);
  },
  how: (s, seat, v) => streak(v.states) > 1 ? `${streak(v.states)} in a row!` : seat === 1 ? `They scored ${s.score[0]}. Beat it!` : 'Flick the ball at the hoop. Aim is everything.',
  tally: (s, p) => s.score[p],
  rules: `Score as much as you can in ${R.COURT.seconds} seconds. A basket is 2, dead centre is 3. After five shots the hoop starts to move. Then your friend gets the same shots.`,
};

export const ACTION = {
  cp: cupPong, p8: eight, p9: nine, ko: knockout, pb: paintball, sb: shuffleboard, gf: golf, tk: tanks, ar: archery, dt: darts, bb: basketball,
};
