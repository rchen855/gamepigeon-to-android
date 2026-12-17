// Sound, motion and the two aiming controls shared by the action games.
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const pause = ms => new Promise(r => setTimeout(r, ms));
// Resolves on the next screen frame, or soon after if the page is hidden and
// frames have stopped, so nothing can hang.
const frame = () => new Promise(r => { requestAnimationFrame(r); setTimeout(r, 60); });

// Calls draw(0 .. count-1) at the pace the shot was worked out, sped up if it is long.
export async function playback(count, draw, { speed = 2, most = 4 } = {}) {
  if (!count) return;
  if (calm) return draw(count - 1);
  const t0 = performance.now(), pace = Math.max(speed, count / (most * 60));
  for (let i = -1; i < count - 1;) {
    const now = Math.min(count - 1, Math.floor((performance.now() - t0) / 16.7 * pace));
    if (now > i) draw(i = now);
    if (i < count - 1) await frame();
  }
}

const MUTE = 'volley-mute';
export const muted = () => { try { return localStorage.getItem(MUTE) === '1'; } catch { return false; } };
export const setMuted = on => { try { localStorage.setItem(MUTE, on ? '1' : '0'); } catch { /* not saved */ } };
let audio = null;
const NOTES = {
  tap: [[520, 0]], click: [[900, 0]], throw: [[300, 0]], boom: [[110, 0], [70, .06]], bad: [[200, 0], [150, .09]],
  sunk: [[660, 0], [990, .08]], win: [[523, 0], [659, .12], [784, .24], [1047, .36]], lose: [[392, 0], [330, .16], [262, .32]],
};
export function sound(name) {
  if (!name || muted()) return;
  try {
    audio ??= new AudioContext();
    if (audio.state !== 'running') audio.resume(); // allowed only once the player has tapped
    for (const [pitch, wait] of NOTES[name]) {
      const tone = audio.createOscillator(), volume = audio.createGain(), at = audio.currentTime + wait;
      tone.type = 'triangle';
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(.12, at);
      volume.gain.exponentialRampToValueAtTime(.001, at + .16);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + .17);
    }
  } catch { /* no sound on this browser */ }
  if (['tap', 'sunk', 'win', 'boom'].includes(name)) navigator.vibrate?.(name === 'tap' ? 10 : 30); // Android only
}
// A word over the board, like "Captured!". Goes away by itself.
export function shout(el, text) {
  const b = Object.assign(document.createElement('b'), { className: 'shout', textContent: text });
  el.append(b);
  return pause(calm ? 300 : 750).then(() => b.remove());
}
export function celebrate() {
  if (calm) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  for (let i = 0; i < 50; i++) {
    const bit = document.createElement('i');
    bit.style.cssText = `left:${Math.random() * 100}%;animation-delay:${Math.random() * .5}s;animation-duration:${1.6 + Math.random()}s;background:var(--${['p0', 'p1', 'gold', 'cream'][i % 4]})`;
    box.append(bit);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3200);
}

// ---- aiming. Positions are in the drawing's own units.
const pointIn = svg => e => {
  const m = svg.getScreenCTM();
  return m ? new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()) : null;
};
const hold = (svg, e) => { try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } };

// Drag anywhere and let go: backwards like a slingshot, or forwards as a flick.
// show(drag) draws the aim, or clears it when null; fire(drag) shoots. Letting go
// near the start cancels. meter: false hides the power bar.
export function sling(el, { max, min = 3, show, fire, start = { dx: 0, dy: 1 }, meter: bar = true }) {
  const svg = el.querySelector('svg'), point = pointIn(svg), meter = document.createElement('div');
  meter.className = 'power';
  meter.innerHTML = '<i></i>';
  if (bar) el.append(meter);
  let notch = 0;
  let id = null, from = null, pull = null, keys = null, done = false;
  const set = p => {
    pull = p && p.len >= min ? p : null;
    const step = pull ? Math.round(pull.power * 12) : 0;
    if (bar && step !== notch) navigator.vibrate?.(4); // a faint click as the power changes
    notch = step;
    meter.classList.toggle('on', !!pull);
    meter.firstChild.style.height = `${pull ? pull.power * 100 : 0}%`;
    show(pull);
  };
  const make = (dx, dy) => { const len = Math.hypot(dx, dy); return { dx, dy, len, power: Math.min(1, len / max) }; };
  const shoot = () => { const p = pull; set(null); if (p && !done) { done = true; fire(p); } };
  svg.style.touchAction = 'none';
  svg.onpointerdown = e => { if (id !== null || done) return; from = point(e); if (!from) return; id = e.pointerId; keys = null; hold(svg, e); };
  svg.onpointermove = e => { if (e.pointerId !== id) return; const p = point(e); if (p) set(make(p.x - from.x, p.y - from.y)); };
  svg.onpointerup = e => { if (e.pointerId !== id) return; id = null; shoot(); };
  svg.onpointercancel = e => { if (e.pointerId !== id) return; id = null; set(null); };
  // Arrow keys turn the shot and change its power, Enter shoots.
  svg.tabIndex = 0;
  svg.setAttribute('role', 'application');
  svg.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', ' ', 'Escape'].includes(e.key) || done) return;
    e.preventDefault();
    if (e.key === 'Escape') { keys = null; return set(null); }
    if (e.key === 'Enter' || e.key === ' ') return shoot();
    keys ??= { turn: Math.atan2(start.dy, start.dx), len: max / 2 };
    const fine = e.shiftKey ? .2 : 1;
    if (e.key === 'ArrowLeft') keys.turn -= .05 * fine;
    if (e.key === 'ArrowRight') keys.turn += .05 * fine;
    if (e.key === 'ArrowUp') keys.len = Math.min(max, keys.len + max * .05 * fine);
    if (e.key === 'ArrowDown') keys.len = Math.max(min, keys.len - max * .05 * fine);
    set(make(Math.cos(keys.turn) * keys.len, Math.sin(keys.turn) * keys.len));
  };
}

// Press and hold: a sight floats above the finger and drifts. Let go to shoot.
export function steady(el, { w, h, lift, sway, show, fire }) {
  const svg = el.querySelector('svg'), point = pointIn(svg), t0 = performance.now();
  let id = null, at = null, done = false;
  const now = () => {
    const t = (performance.now() - t0) / 1000;
    return {
      x: Math.max(0, Math.min(w - 1, at.x + (Math.sin(t * 2.3) + Math.sin(t * 3.7) * .6) * sway)),
      y: Math.max(0, Math.min(h - 1, at.y + (Math.cos(t * 1.9) + Math.sin(t * 4.1) * .6) * sway)),
    };
  };
  const follow = async () => { while (at && !done && svg.isConnected) { show(now()); await frame(); } };
  const place = e => { const p = point(e); if (p) at = { x: p.x, y: p.y - lift }; };
  const stop = () => { id = null; at = null; show(null); };
  const shoot = () => { if (!at || done) return; const p = now(); done = true; stop(); fire(p); };
  svg.style.touchAction = 'none';
  svg.onpointerdown = e => { if (id !== null || done) return; const idle = !at; place(e); if (!at) return; id = e.pointerId; hold(svg, e); if (idle) follow(); };
  svg.onpointermove = e => { if (e.pointerId === id) place(e); };
  svg.onpointerup = e => { if (e.pointerId === id) shoot(); };
  svg.onpointercancel = e => { if (e.pointerId === id) stop(); };
  svg.tabIndex = 0;
  svg.setAttribute('role', 'application');
  svg.onkeydown = e => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (done || (!step && e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape')) return;
    e.preventDefault();
    if (e.key === 'Escape') return stop();
    if (!step) return shoot();
    const idle = !at;
    at ??= { x: w / 2, y: h / 2 };
    at.x += step[0] * w / 60; at.y += step[1] * h / 60;
    if (idle) follow();
  };
}

// Boards: a finger can slide to the right square, seeing what it would do, and play it
// by letting go. Sliding off the board calls it off.
export function press(svg, { hover, choose }) {
  let id = null, node = null;
  const look = n => {
    if (n === node) return;
    node?.classList.remove('aimed');
    node = n;
    node?.classList.add('aimed');
    hover(node ? +node.dataset.at : null);
  };
  const find = e => { const n = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-at]'); return n && svg.contains(n) ? n : null; };
  svg.style.touchAction = 'none';
  svg.onpointerdown = e => { if (id !== null) return; id = e.pointerId; hold(svg, e); look(find(e)); };
  svg.onpointermove = e => { if (e.pointerId === id) look(find(e)); };
  svg.onpointerup = e => { if (e.pointerId !== id) return; id = null; const n = node; look(null); if (n) choose(+n.dataset.at); };
  svg.onpointercancel = e => { if (e.pointerId === id) { id = null; look(null); } };
}

// Pool: the table only turns the stick. A tap points it at that spot; a drag turns it
// from where it is, at half speed, so small corrections are easy and the finger can
// stay clear of the ball being aimed at.
// grab(point) may claim a touch, for instance to move a puck; then drag(point) gets it,
// and drop() hears when it ends.
// limit(angle) keeps the aim inside what the game allows.
export function aimAround(el, center, aim, turn, { grab, drag, drop, limit = a => a } = {}) {
  const svg = el.querySelector('svg'), point = pointIn(svg);
  let id = null, down = null, last = 0, moved = false, angle = Math.atan2(aim.y, aim.x);
  let held = false;
  const set = a => { angle = limit(Math.atan2(Math.sin(a), Math.cos(a))); turn({ x: Math.cos(a), y: Math.sin(a) }); };
  const around = p => Math.atan2(p.y - center.y, p.x - center.x);
  svg.style.touchAction = 'none';
  svg.onpointerdown = e => {
    if (id !== null) return;
    const p = point(e);
    if (!p) return;
    held = !!grab?.(p);
    id = e.pointerId; moved = false; last = around(p); down = { x: e.clientX, y: e.clientY };
    hold(svg, e);
  };
  svg.onpointermove = e => {
    if (e.pointerId !== id) return;
    const p = point(e);
    if (!p) return;
    if (held) return drag(p);
    if (!moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) return; // still a tap
    const now = around(p);
    if (moved) set(angle + Math.atan2(Math.sin(now - last), Math.cos(now - last)) / 2);
    moved = true; last = now;
  };
  svg.onpointerup = e => {
    if (e.pointerId !== id) return;
    id = null;
    drop?.();
    const p = point(e);
    if (!held && !moved && p && Math.hypot(p.x - center.x, p.y - center.y) > .5) set(around(p));
  };
  svg.onpointercancel = e => { if (e.pointerId === id) { id = null; drop?.(); } };
  svg.tabIndex = 0;
  svg.setAttribute('role', 'application');
  svg.onkeydown = e => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!way) return;
    e.preventDefault();
    set(angle + way * (e.shiftKey ? .003 : .03));
  };
  return { nudge: by => set(angle + by) };
}

// The bar beside the table: pull down for power, let go to shoot, slide back up to cancel.
// mark: a notch to show, such as the power used last time.
export function powerBar(el, change, shoot, mark = null) {
  const bar = document.createElement('div');
  bar.className = 'cue-bar';
  bar.innerHTML = `<i></i>${mark === null ? '' : `<u style="--at:${mark}"></u>`}<b></b>`;
  bar.tabIndex = 0;
  bar.setAttribute('role', 'slider');
  bar.setAttribute('aria-label', 'Power. Enter shoots.');
  bar.setAttribute('aria-orientation', 'vertical');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  el.append(bar);
  let id = null, from = 0, power = 0, done = false;
  const set = p => {
    power = Math.max(0, Math.min(1, p));
    bar.style.setProperty('--power', power);
    bar.setAttribute('aria-valuenow', Math.round(power * 100));
    bar.lastChild.textContent = power ? `${Math.round(power * 100)}` : 'Pull';
    change(power);
  };
  const fire = () => { if (done || power < .04) return set(0); done = true; const p = power; set(0); shoot(p); };
  bar.onpointerdown = e => { if (id !== null || done) return; id = e.pointerId; from = e.clientY; hold(bar, e); set(0); };
  bar.onpointermove = e => { if (e.pointerId === id) set((e.clientY - from) / (bar.clientHeight * .7)); };
  bar.onpointerup = e => { if (e.pointerId !== id) return; id = null; fire(); };
  bar.onpointercancel = e => { if (e.pointerId !== id) return; id = null; set(0); };
  bar.onkeydown = e => {
    const step = { ArrowDown: .05, ArrowUp: -.05 }[e.key];
    if (!step && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (step) set(power + step); else fire();
  };
  set(0);
}
