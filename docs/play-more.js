// Screens for Sea Battle, Filler, Crazy 8 and the word games. Same shape as play-action.js.
// Letters and cards come from the rules. The only free text is in 20 Questions, and
// that is always written with textContent.
import * as M from './rules-more.js';
import { allWords } from './solver.js';
import { sound, pause, shout, calm, press } from './fx.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const svg = (box, label, inner) => `<svg viewBox="${box}" aria-label="${label}">${inner}</svg>`;
const onTap = (root, fn) => {
  root.onclick = e => fn(e.target, e);
  root.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[role=button]')) { e.preventDefault(); fn(e.target, e); } };
};

// ================================================================ Sea Battle
const at = (c, o, n) => [o.x + c % n * o.k, o.y + Math.floor(c / n) * o.k];
const shipShape = (cells, o, n, cls) => {
  const [x, y] = at(cells[0], o, n), down = cells.length > 1 && cells[1] - cells[0] === n, long = cells.length * o.k - o.k * .24;
  return `<rect x="${x + o.k * .12}" y="${y + o.k * .12}" width="${down ? o.k * .76 : long}" height="${down ? long : o.k * .76}" rx="${o.k * .36}" class="ship ${cls}"/>`;
};
function water(o, n, { ships = [], seen, last, tap, label }) {
  const cells = range(n * n).map(c => {
    const [x, y] = at(c, o, n), v = seen?.[c], box = `<rect x="${x}" y="${y}" width="${o.k}" height="${o.k}" class="wave ${c === last ? 'lately' : ''}"/>`;
    const on = tap && !v;
    return on ? `<g class="tap" data-at="${c}" role="button" tabindex="0" aria-label="Row ${Math.floor(c / n) + 1}, column ${c % n + 1}">${box}</g>` : box;
  }).join('');
  const marks = range(n * n).map(c => {
    const [x, y] = at(c, o, n), h = o.k / 2, r = o.k * .28;
    return seen?.[c] === 'miss' ? `<circle cx="${x + h}" cy="${y + h}" r="${o.k * .11}" class="splash"/>`
      : seen?.[c] === 'hit' ? `<path d="M${x + h - r} ${y + h - r}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}" class="burn"/>` : '';
  }).join('');
  return `<g aria-label="${label}">${cells}${ships.map(([cells, cls]) => shipShape(cells, o, n, cls)).join('')}${marks}</g>`;
}
const setting = (s, seat) => s.ships[seat].length < s.fleet.length;
// Their fleet as little boats: filled while afloat, crossed out once sunk.
const toFind = (s, foe) => `<g class="to-find" aria-label="Their ships still afloat: ${s.ships[foe].filter(c => !M.isSunk(s, foe, c)).map(c => c.length).join(', ')}">${s.ships[foe].map((cells, i) => {
  const y = 109 + i * 5, w = cells.length * 4.4 - .6, sunk = M.isSunk(s, foe, cells);
  return `<rect x="80" y="${y}" width="${w}" height="3.4" rx="1.7" class="${sunk ? 'gone-ship' : `p${foe}`}"/>${sunk ? `<path d="M79 ${y + 1.7}h${w + 2}" class="strike"/>` : ''}`;
}).join('')}</g>`;
const seaBattle = {
  draw({ s, seat, mine, watching, local }) {
    const foe = other(seat), own = s.ships[seat], n = s.size, BIG = { x: 0, y: 0, k: 100 / n }, SMALL = { x: 25, y: 108, k: 50 / n };
    if (setting(s, seat)) {
      if (mine) local.fleet ??= M.randomFleet(Math.random, s);
      const ships = (local.fleet ?? []).map((m, i) => `<g data-ship="${i}" tabindex="0" role="button" aria-label="Ship of ${s.fleet[i]}. Arrow keys move it, Enter turns it.">${shipShape(M.shipCells(m, s.fleet[i], n), BIG, n, `p${seat}`)}</g>`).join('');
      return svg('-1 -1 102 102', 'Your water', water(BIG, n, { label: 'Your water' }) + ships);
    }
    const mineMap = o => water(o, n, { ships: own.map(c => [c, `p${seat}`]), seen: s.seen[seat], last: s.turn === foe || watching ? s.last : null, label: 'Your water' });
    // Their ships are drawn only once sunk, or when the game is over.
    const theirs = s.ships[foe].filter(c => s.winner !== null || M.isSunk(s, foe, c)).map(c => [c, `p${foe} ${M.isSunk(s, foe, c) ? 'sunk' : ''}`]);
    const foeMap = o => water(o, n, { ships: theirs, seen: s.seen[foe], tap: mine && o === BIG, last: mine ? s.last : null, label: 'Their water' });
    return svg('-1 -1 102 168', 'Sea Battle', (watching ? mineMap(BIG) + foeMap(SMALL) : foeMap(BIG) + mineMap(SMALL))
      + `<text x="22" y="134" class="side">${watching ? 'Theirs' : 'Yours'}</text>${watching ? '' : toFind(s, foe)}`);
  },
  arm(el, v, api) { if (setting(v.s, v.seat)) arrange(el, v, api); else target(el, v, api); },
  buttons: (s, { seat, local }) => setting(s, seat)
    ? [['Ready', () => local.fleet, true], ['Shuffle', api => { local.fleet = M.randomFleet(Math.random, s); sound('tap'); api.repaint(); }]] : [],
  watch: (from, to) => from.ships[1].length === from.fleet.length && to.last !== null,
  async animate(el, { s }, to) {
    if (to.last === null) return;
    const foe = other(s.turn), hit = to.seen[foe][to.last] === 'hit', ship = hit && to.ships[foe].find(c => c.includes(to.last));
    sound(hit ? 'boom' : 'tap');
    if (ship && M.isSunk(to, foe, ship)) await shout(el, 'Sunk!');
  },
  how: (s, seat) => setting(s, seat) ? 'Drag your ships into place, and tap one to turn it. They cannot touch each other.'
    : `Tap their water to shoot, or slide to aim and let go.${s.last !== null && s.seen[other(seat)][s.last] === 'hit' ? ' Hit! Go again.' : ''}`,
  tally: (s, p) => setting(s, p) ? 'Not set' : `${s.ships[p].filter(c => !M.isSunk(s, p, c)).length} ships`,
  rules: 'Place your ships, then take turns shooting. A hit lets you shoot again. When a ship sinks, the water around it is marked, because ships never touch. Sink them all to win.',
};
const cellUnder = (svg, n) => e => {
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return { x: p.x * n / 100, y: p.y * n / 100 };
};
const grabPointer = (svg, e) => { try { svg.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } };
function arrange(el, { s, local }, api) {
  const svg = el.querySelector('svg'), n = s.size, all = n * n, k = 100 / n, where = cellUnder(svg, n);
  let held = null;
  const put = (i, m) => { local.fleet = local.fleet.map((o, j) => j === i ? m : o); sound('click'); };
  const again = i => { api.repaint(); el.querySelector(`[data-ship="${i}"]`)?.focus({ focusVisible: false }); };
  const move = (m, dx, dy, long) => { // kept inside the board
    const down = m >= all, x = m % n + dx, y = Math.floor(m % all / n) + dy;
    return Math.max(0, Math.min(n - (down ? 1 : long), x)) + Math.max(0, Math.min(n - (down ? long : 1), y)) * n + (down ? all : 0);
  };
  const turn = i => { // about its own middle if there is room, else the nearest place that fits
    const m = local.fleet[i], long = s.fleet[i], middle = o => M.shipCells(o, long, n)[Math.floor((long - 1) / 2)], mid = middle(m), side = m < all ? all : 0;
    if (long === 1) return;
    const best = range(all).map(c => c + side).filter(o => M.canBerth(s, local.fleet, i, o))
      .map(o => ({ o, d: Math.hypot(middle(o) % n - mid % n, Math.floor(middle(o) / n) - Math.floor(mid / n)) })).sort((a, b) => a.d - b.d)[0];
    if (!best || best.d > 3) return api.toast('No room to turn it there.', true);
    put(i, best.o);
    again(i);
  };
  svg.onpointerdown = e => {
    const g = e.target.closest('[data-ship]');
    if (!g || held) return;
    const i = +g.dataset.ship;
    held = { id: e.pointerId, g, i, from: where(e), m: local.fleet[i], moved: false, ok: true };
    grabPointer(svg, e);
  };
  svg.onpointermove = e => {
    if (!held || e.pointerId !== held.id) return;
    const p = where(e), dx = p.x - held.from.x, dy = p.y - held.from.y;
    if (!held.moved && Math.hypot(dx, dy) < .3) return;
    held.moved = true;
    const was = local.fleet[held.i], to = move(was, Math.round(dx), Math.round(dy), s.fleet[held.i]);
    if (to !== held.m) sound('click');
    held.m = to;
    held.ok = M.canBerth(s, local.fleet, held.i, to);
    held.g.setAttribute('transform', `translate(${(to % n - was % n) * k} ${(Math.floor(to % all / n) - Math.floor(was % all / n)) * k})`);
    held.g.classList.toggle('bad', !held.ok);
  };
  svg.onpointerup = e => {
    if (!held || e.pointerId !== held.id) return;
    const { i, m, moved, ok } = held;
    held = null;
    if (!moved) return turn(i);
    if (ok) put(i, m); else api.toast('Ships cannot touch.', true);
    api.repaint();
  };
  svg.onpointercancel = e => { if (held && e.pointerId === held.id) { held = null; api.repaint(); } };
  svg.onkeydown = e => {
    const g = e.target.closest('[data-ship]'), step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!g || (!step && e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    const i = +g.dataset.ship;
    if (!step) return turn(i);
    for (let d = 1; d < n; d++) { // past anything in the way
      const to = move(local.fleet[i], step[0] * d, step[1] * d, s.fleet[i]);
      if (to !== local.fleet[i] && M.canBerth(s, local.fleet, i, to)) { put(i, to); return again(i); }
    }
  };
}
// Squares are small, so a finger can slide to the right one before letting go.
function target(el, { s }, api) {
  const svg = el.querySelector('svg'), n = s.size, k = 100 / n, where = cellUnder(svg, n);
  let id = null, cell = null;
  svg.insertAdjacentHTML('beforeend', '<g class="cross"></g>');
  const cross = svg.querySelector('.cross');
  const look = e => {
    const { x, y } = where(e), cx = Math.floor(x), cy = Math.floor(y), c = cy * n + cx;
    cell = cx >= 0 && cy >= 0 && cx < n && cy < n && svg.querySelector(`[data-at="${c}"]`) ? c : null;
    cross.innerHTML = cell === null ? '' : `<rect x="${cx * k}" y="0" width="${k}" height="100"/><rect x="0" y="${cy * k}" width="100" height="${k}"/><rect x="${cx * k}" y="${cy * k}" width="${k}" height="${k}" class="spot"/>`;
  };
  svg.onpointerdown = e => { if (id !== null || where(e).y > n) return; id = e.pointerId; grabPointer(svg, e); look(e); };
  svg.onpointermove = e => { if (e.pointerId === id) look(e); };
  svg.onpointerup = e => { if (e.pointerId !== id) return; id = null; cross.innerHTML = ''; if (cell !== null) api.commit(cell); };
  svg.onpointercancel = e => { if (e.pointerId !== id) return; id = null; cross.innerHTML = ''; };
  svg.onkeydown = e => { const g = e.target.closest('[data-at]'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); api.commit(+g.dataset.at); } };
}

// ================================================================ Filler
// Every colour also has its own mark, so it can be played without telling colours apart.
export const PAINT = ['#e5533d', '#f2b632', '#4aa564', '#3f87d9', '#9a5fc4', '#33424d'];
const MARK = ['M-1.6 0h3.2', 'M0 -1.8l1.7 3h-3.4z', 'M-1.4 -1.4l2.8 2.8m0 -2.8l-2.8 2.8', 'M-1.5 -1.5h3v3h-3z', 'M0 -1.7v3.4m-1.7 -1.7h3.4', 'M1.6 0a1.6 1.6 0 1 1 -3.2 0a1.6 1.6 0 1 1 3.2 0'];
const filler = {
  draw({ s, seat, legal }) {
    const { w, h } = M.FILL;
    // The viewer always starts bottom left.
    const turn = c => seat === 1 ? w * h - 1 - c : c;
    const cells = range(w * h).map(v => {
      const c = turn(v), x = v % w * 10, y = Math.floor(v / w) * 10, who = s.owner[c];
      return `<g class="${s.got.includes(c) ? 'got' : ''}"><rect x="${x}" y="${y}" width="10.1" height="10.1" fill="${PAINT[s.cells[c]]}"/><path d="${MARK[s.cells[c]]}" transform="translate(${x + 5} ${y + 5})" class="mark ${who === null ? '' : 'faint'}"/>${who === null ? '' : `<circle cx="${x + 5}" cy="${y + 5}" r="1.5" class="owned p${who}"/>`}</g>`;
    }).join('');
    const pots = range(M.FILL.colors).map(c => {
      const on = legal.includes(c), x = 6.5 + c * 13.4;
      return `<g ${on ? `class="tap" data-at="${c}" role="button" tabindex="0"` : 'class="off"'} aria-label="${['Red', 'Yellow', 'Green', 'Blue', 'Purple', 'Grey'][c]}"><rect x="${x - 6}" y="75" width="12" height="14" class="hit"/><circle cx="${x}" cy="82" r="5.6" fill="${PAINT[c]}" class="pot"/>${on ? `<text x="${x}" y="83.7" class="gain-n">+${M.filler.apply(s, c).got.length}</text>` : `<path d="${MARK[c]}" transform="translate(${x} 82)" class="mark"/>`}</g>`;
    }).join('');
    return svg('0 0 80 90', 'Filler board', cells + pots);
  },
  arm(el, v, api) {
    onTap(el, (t, e) => { const c = t.closest('[data-at]'); if (c && (e.type === 'keydown' || e.detail === 0)) api.commit(+c.dataset.at); });
    const root = el.querySelector('svg');
    root.insertAdjacentHTML('beforeend', '<g class="preview"></g>');
    press(root, {
      hover(color) { // outlines the squares that colour would take
        root.lastChild.innerHTML = color === null ? '' : M.filler.apply(v.s, color).got.map(c => { const q = v.seat === 1 ? M.FILL.w * M.FILL.h - 1 - c : c; return `<rect x="${q % M.FILL.w * 10 + .6}" y="${Math.floor(q / M.FILL.w) * 10 + .6}" width="8.8" height="8.8" rx="1" class="would"/>`; }).join('');
      },
      choose: c => api.commit(c),
    });
  },
  how: 'Pick a colour. The number is how many squares it takes. Press and hold to see which.',
  tally: M.held,
  rules: 'You start in the bottom-left corner. Each turn you change colour and absorb the neighbours that match. You cannot pick either player\'s current colour. Most squares wins.',
};

// ================================================================ Crazy 8
const COLORS = ['red', 'yellow', 'green', 'blue'], SHAPES = ['●', '▲', '■', '◆'], SIGNS = { skip: '⊘', reverse: '⇄' };
const cardName = c => `${M.isWild(c) ? 'wild' : COLORS[M.colorOf(c)]} ${M.faceOf(c)}`;
// Each colour has its own shape, so it can be played without telling colours apart.
// called: the colour a wild on the pile stands for.
const card = (c, extra = '', cls = '', called = null) => {
  const color = M.colorOf(c) ?? called, face = M.faceOf(c);
  return `<button class="card ${color === null ? 'wild' : `c${color}`} ${cls}" ${extra} aria-label="${cardName(c)}"><i>${color === null ? SHAPES.join('') : SHAPES[color]}</i><b>${SIGNS[face] ?? face}</b></button>`;
};
const crazy8 = {
  draw({ s, seat, mine, legal, local }) {
    const hand = s.hands[seat].slice().sort((a, b) => a - b), can = new Set(legal.filter(m => m < M.DRAW).map(m => m % M.WILDS));
    const count = s.hands[other(seat)].length, draw = legal.includes(M.DRAW);
    const news = s.chain ? `<p class="called">Add a ${M.faceOf(s.top)}, or draw ${s.chain}</p>` : M.isWild(s.top) ? `<p class="called">Colour is now <b class="c${s.color}">${SHAPES[s.color]} ${COLORS[s.color]}</b></p>` : '';
    return `<div class="felt"><p class="backs" aria-label="They hold ${count} cards">${'<i></i>'.repeat(Math.min(count, 14))}</p>
      <div class="middle"><button class="card back ${draw ? 'can' : ''}" data-draw ${draw ? '' : 'disabled'} aria-label="${draw ? `Draw ${s.chain || 'a card'}` : 'The pile'}"><b>${draw ? `Draw${s.chain ? ` ${s.chain}` : ''}` : s.pile.length}</b></button>${card(s.top, 'disabled', 'top', s.color)}</div>${news}
      ${mine && local.wild !== undefined ? `<div class="suits" role="group" aria-label="Choose a colour">${SHAPES.map((x, q) => `<button data-suit="${q}" class="c${q}" aria-label="${COLORS[q]}">${x}</button>`).join('')}</div>` : ''}
      <div class="hand">${hand.map(c => card(c, `data-card="${c}" ${mine && !can.has(c) ? 'aria-disabled="true"' : ''}`, `${can.has(c) ? 'can' : mine ? 'cannot' : ''} ${local.wild === c ? 'up' : ''} ${mine && s.drew && c === s.hands[seat].at(-1) ? 'drawn' : ''}`)).join('')}</div></div>`;
  },
  arm(el, { s, legal, local }, api) {
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.draw !== undefined) return api.commit(M.DRAW);
      if (b.dataset.suit !== undefined) return api.commit(local.wild + M.WILDS * +b.dataset.suit);
      const c = +b.dataset.card;
      if (!legal.some(m => m < M.DRAW && m % M.WILDS === c)) return api.toast(s.chain ? `Only another ${M.faceOf(s.top)} can go on that.` : 'Match the colour or the symbol, or play an 8.', true);
      if (M.isWild(c)) { local.wild = local.wild === c ? undefined : c; api.repaint(); } else api.commit(c);
    };
  },
  buttons: s => s.drew ? [['Keep it and pass', M.PASS]] : [],
  async animate(el, { s, seat }, to, m) {
    sound(m >= M.DRAW ? 'click' : 'tap');
    if (m >= M.DRAW) return;
    const played = m % M.WILDS, from = el.querySelector(`[data-card="${played}"]`) ?? el.querySelector('.backs'), pile = el.querySelector('.top');
    if (from && pile && !calm) { // the card flies to the pile
      const a = from.getBoundingClientRect(), b = pile.getBoundingClientRect(), box = document.createElement('div');
      box.innerHTML = card(played, 'disabled', 'flying');
      const fly = box.firstChild;
      pile.before(fly);
      fly.style.cssText = `left:${pile.offsetLeft}px;top:${pile.offsetTop}px;transform:translate(${a.left - b.left}px,${a.top - b.top}px)`;
      if (from.dataset.card) from.style.visibility = 'hidden';
      void fly.offsetWidth; // start from there
      fly.style.transform = 'none';
      await pause(280);
    }
    const mine = s.turn === seat, face = M.faceOf(played);
    if (to.hurt) { sound('boom'); await shout(el, `${to.hurt.who === seat ? 'You draw' : 'They draw'} ${to.hurt.n}`); }
    else if (to.winner === null && to.turn === s.turn) { sound('sunk'); await shout(el, `${mine ? 'They are' : 'You are'} skipped`); }
    else if (to.hands[s.turn].length === 1) await shout(el, face === '8' ? 'An 8, and one card left!' : 'One card left!');
  },
  how: (s, seat, v) => v.local.wild !== undefined ? 'Choose the new colour.' : s.drew ? 'You can play the card you drew, or keep it.'
    : s.chain ? `Pass it on with a ${M.faceOf(s.top)}, or draw ${s.chain}.`
    : M.crazy8.legal(s)[0] === M.DRAW ? 'Nothing fits. Tap the pile to draw.' : `Match the ${COLORS[s.color]} or the ${M.faceOf(s.top)}, or play an 8.`,
  tally: (s, p) => `${s.hands[p].length} ${s.hands[p].length === 1 ? 'card' : 'cards'}`,
  rules: 'Match the top card\'s colour or symbol. An 8 or a +4 goes on anything and lets you choose the colour. Skip ⊘ and reverse ⇄ give you another go. A +2 or +4 makes them draw and miss their turn, unless they can pass it on with one of their own. First to empty their hand wins.',
};

// ================================================================ words
let dictionary = null, loading = null;
export const ready = () => dictionary !== null;
export function loadWords() {
  return loading ??= fetch(new URL('words.txt', import.meta.url))
    .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then(t => { dictionary = new Set(t.split('\n')); })
    .catch(e => { loading = null; throw e; });
}
const END_OF = { wh: M.END, an: M.END, wb: M.BITE_END };
// Says whether a word counts, and sends it if so.
function offer(api, seat, s, word, moves, code) {
  if (word.length < 3) { if (word.length) api.toast('Words need three letters.', true); return false; }
  if (s.words[seat].includes(word)) { api.toast(`${word.toUpperCase()} already found`, true); return false; }
  if (!dictionary.has(word)) { api.toast(`${word.toUpperCase()} is not in the list`, true); return false; }
  sound('sunk');
  api.toast(`${word.toUpperCase()} +${M.wordPoints(word, s)}`);
  api.commit([...moves, END_OF[code]]);
  return true;
}
const longest = (a, b) => b.length - a.length || (a < b ? -1 : 1);
const lists = ({ s, seat }) => s.winner === null ? '' : `<div class="lists">${[seat, other(seat)].map(p => `<div><h3>${p === seat ? 'You' : 'Them'}: ${s.words[p].length} ${s.words[p].length === 1 ? 'word' : 'words'}</h3><p>${
  s.words[p].slice().sort(longest).map(w => `<span class="${s.words[other(p)].includes(w) ? '' : 'only'}">${w}</span>`).join(' ') || 'No words'}</p></div>`).join('')}</div>
  <div class="missed"><button type="button" class="plain" data-missed>Show words you both missed</button></div>`;
const found = ({ s, seat, mine }) => mine ? `<p class="found">${s.words[seat].length ? s.words[seat].slice(-6).reverse().join(', ') : 'Find your first word'}</p>` : '';
const wordy = code => ({
  seconds: code === 'an' ? 60 : 80, quiet: true, needsWords: true,
  how: (s, seat) => seat === 1 ? `They scored ${M.wordScore(s, 0)}. Beat it!` : 'Find as many words as you can.',
  tally: (s, p) => M.wordScore(s, p),
  fill(el, { s }) {
    const b = el.querySelector('[data-missed]');
    if (b) b.onclick = async () => {
      b.disabled = true;
      b.textContent = 'Looking...';
      try { await loadWords(); } catch { b.disabled = false; b.textContent = 'The word list did not load. Try again'; return; }
      await pause(30); // let the button repaint before the search
      const left = allWords(code, s, dictionary).filter(w => !s.words.some(l => l.includes(w))).sort(longest), p = document.createElement('p');
      p.textContent = left.length ? `${left.slice(0, 80).join(' ')}${left.length > 80 ? ` and ${left.length - 80} more` : ''}` : 'Nothing. You found every word!';
      b.replaceWith(p);
    };
  },
});

// The tiles in the order they are shown, after some quarter turns. A fresh angle is the
// best way to spot another word.
function facing({ s: { w }, local }) {
  let order = range(w * w);
  for (let k = 0; k < (local?.turns ?? 0) % 4; k++) order = range(w * w).map(i => order[(w - 1 - i % w) * w + Math.floor(i / w)]);
  return order;
}
const wordHunt = {
  ...wordy('wh'), buzzer: M.DONE,
  draw: v => `${v.mine ? '<p class="spelling"><b></b></p>' : ''}<div class="tiles w${v.s.w}">${facing(v).map(i => [v.s.letters[i], i]).map(([l, i]) => l ? `<button class="tile" data-i="${i}">${l.toUpperCase()}</button>` : '<span></span>').join('')}<svg class="trail" viewBox="0 0 ${v.s.w} ${v.s.w}" aria-hidden="true"><polyline/></svg></div>${v.mine ? '<button type="button" class="plain turn-board">↻ Turn the board</button>' : ''}${found(v)}${lists(v)}`,
  arm(el, v, api) {
    const { s, seat, local } = v, shown = facing(v), where = i => shown.indexOf(i); // square on screen -> tile, and back
    el.querySelector('.turn-board').onclick = () => { local.turns = (local.turns ?? 0) + 1; sound('tap'); api.repaint(); };
    const box = el.querySelector('.tiles'), line = el.querySelector('polyline'), say = el.querySelector('.spelling b'), buttons = [...el.querySelectorAll('.tile')], { w } = s, most = w - 1;
    let path = [], dragging = false, id = null;
    const show = () => {
      // Says whether the letters so far make a word, before the finger is lifted.
      const word = path.map(i => s.letters[i]).join(''), kind = word.length < 3 || !dictionary.has(word) ? '' : s.words[seat].includes(word) ? 'old' : 'good';
      buttons.forEach(b => b.classList.toggle('on', path.includes(+b.dataset.i)));
      box.dataset.kind = say.className = kind;
      say.textContent = kind === 'good' ? `${word.toUpperCase()} +${M.wordPoints(word, s)}` : word.toUpperCase();
      line.setAttribute('points', path.map(where).map(i => `${i % w + .5},${Math.floor(i / w) + .5}`).join(' '));
    };
    const submit = () => {
      const word = path.map(i => s.letters[i]).join(''), moves = path;
      path = []; show();
      offer(api, seat, s, word, moves, 'wh');
    };
    const under = e => {
      // Only the middle of a tile counts, so diagonals are easy to draw.
      const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * w, y = (e.clientY - r.top) / r.height * w, cx = Math.floor(x), cy = Math.floor(y);
      if (cx < 0 || cx > most || cy < 0 || cy > most || Math.hypot(x - cx - .5, y - cy - .5) > .42) return null;
      return s.letters[shown[cy * w + cx]] ? shown[cy * w + cx] : null;
    };
    const visit = i => {
      if (i === null || path.at(-1) === i) return;
      if (path.length > 1 && path.at(-2) === i) path.pop(); // slide back to undo
      else if (!path.includes(i) && (!path.length || M.touching(path.at(-1), i, w))) { path.push(i); sound('click'); } else return;
      show();
    };
    box.onpointerdown = e => {
      if (id !== null) return;
      id = e.pointerId; dragging = false;
      try { box.setPointerCapture(id); } catch { /* pointer already gone */ }
      const r = box.getBoundingClientRect(), i = shown[Math.min(most, Math.max(0, Math.floor((e.clientY - r.top) / r.height * w))) * w + Math.min(most, Math.max(0, Math.floor((e.clientX - r.left) / r.width * w)))];
      if (!s.letters[i]) { path = []; return show(); } // a hole; sliding on from it still works
      // Tapping works too: tap letters one by one, and the last one again to finish.
      if (path.length && path.at(-1) === i) { box.dataset.again = '1'; return; }
      delete box.dataset.again;
      if (path.length && (path.includes(i) || !M.touching(path.at(-1), i, w))) path = [];
      visit(i);
    };
    box.onpointermove = e => { if (e.pointerId !== id) return; const i = under(e); if (i !== null && i !== path.at(-1)) { dragging = true; visit(i); } };
    box.onpointerup = e => { if (e.pointerId !== id) return; id = null; if (dragging || box.dataset.again) submit(); delete box.dataset.again; };
    box.onpointercancel = e => { if (e.pointerId !== id) return; id = null; path = []; show(); };
    box.onkeydown = e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      const i = +e.target.dataset.i;
      if (path.length && path.at(-1) === i) submit(); else visit(i);
    };
  },
  rules: `Slide across touching letters to spell words, in any direction. The word turns green when it counts. You have 80 seconds, and longer words are worth far more. Your friend gets the same board.`,
};

const anagrams = {
  ...wordy('an'), buzzer: M.DONE,
  draw(v) {
    const { s, mine, local } = v;
    local.order ??= range(s.letters.length); local.path ??= [];
    const used = mine ? local.path : [];
    return `<div class="slots n${s.letters.length}" aria-live="polite">${range(s.letters.length).map(i => used[i] === undefined ? '<span></span>' : `<button class="tile" data-back="${i}" aria-label="Take back ${s.letters[used[i]].toUpperCase()}">${s.letters[used[i]].toUpperCase()}</button>`).join('')}</div>
      <div class="rack n${s.letters.length}">${local.order.map(i => `<button class="tile" data-i="${i}" ${used.includes(i) ? 'disabled' : ''}>${s.letters[i].toUpperCase()}</button>`).join('')}</div>
      ${mine ? '<div class="keys"><button class="plain" data-k="shuffle">Shuffle</button><button class="plain" data-k="clear">Clear</button><button class="plain" data-k="back">Delete</button><button class="main" data-k="enter">Enter</button></div>' : ''}${found(v)}${lists(v)}`;
  },
  arm(el, { s, seat, local }, api) {
    const add = i => { if (i !== undefined && !local.path.includes(i)) { local.path.push(i); sound('click'); api.repaint(); } };
    const enter = () => { const p = local.path; local.path = []; if (!offer(api, seat, s, p.map(i => s.letters[i]).join(''), p, 'an')) api.repaint(); };
    const act = { shuffle() { local.order.sort(() => Math.random() - .5); api.repaint(); }, clear() { local.path = []; api.repaint(); }, back() { local.path.pop(); api.repaint(); }, enter };
    const press = d => { if (d.k) act[d.k](); else if (d.back) { local.path.splice(+d.back, 1); sound('click'); api.repaint(); } else if (d.i) add(+d.i); };
    // Act on touch-down: waiting for a full click loses letters when typing fast.
    el.onpointerdown = e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.preventDefault();
      press(b.dataset);
    };
    el.onclick = e => { // keyboard and screen readers arrive here with no pointer
      const b = e.target.closest('button');
      if (e.detail !== 0 || !b) return;
      press(b.dataset);
    };
    api.onKey(e => {
      if (e.key === 'Backspace') act.back();
      else if (e.key === 'Enter' && !e.target.closest?.('button')) enter();
      else if (/^[a-z]$/i.test(e.key)) add(range(s.letters.length).find(i => s.letters[i] === e.key.toLowerCase() && !local.path.includes(i)));
    });
  },
  rules: 'Make words from the letters in 60 seconds. Tap a letter in your word to take it back. Longer is far better, and there is always at least one word that uses them all.',
};

const BITE = { w: 8, h: 9 };
const cellsOf = b => [...b.s].map((l, k) => ({ l, x: b.x + (b.down ? 0 : k), y: b.y + (b.down ? k : 0) }));
function spreadOut(blocks) { // tall blocks first, three to a row with a gap between rows
  const order = range(blocks.length).sort((a, b) => !!blocks[b].down - !!blocks[a].down), out = [];
  order.forEach((i, n) => { out[i] = { ...blocks[i], x: n % 3 * 3, y: [0, 3, 5, 7][Math.floor(n / 3)] }; });
  return out;
}
// Every full line of letters on the board, across and down.
function linesOf(blocks) {
  const grid = new Map(blocks.flatMap(cellsOf).map(c => [`${c.x},${c.y}`, c.l])), lines = [];
  for (const key of grid.keys()) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    let [x, y] = key.split(',').map(Number), w = '';
    if (grid.has(`${x - dx},${y - dy}`)) continue; // not where the line starts
    const cells = [];
    for (; grid.has(`${x},${y}`); x += dx, y += dy) { w += grid.get(`${x},${y}`); cells.push(`${x},${y}`); }
    if (w.length >= 3 && w.length <= 9) lines.push({ w, cells });
  }
  return lines;
}
const wordBites = {
  ...wordy('wb'), buzzer: M.BITE_DONE,
  draw(v) {
    const { s, mine, local } = v;
    local.blocks ??= spreadOut(s.blocks);
    const last = s.winner !== null, good = new Set(mine && dictionary ? linesOf(local.blocks).filter(l => dictionary.has(l.w)).flatMap(l => l.cells) : []);
    return (last ? '' : `<div class="bites">${local.blocks.map((b, i) => `<div class="bite ${b.down ? 'down' : ''}" data-b="${i}" ${mine ? 'tabindex="0" role="button"' : ''} aria-label="${b.s.toUpperCase()}"
      style="left:${b.x * 100 / BITE.w}%;top:${b.y * 100 / BITE.h}%;width:${(b.down ? 1 : b.s.length) * 100 / BITE.w}%;height:${(b.down ? b.s.length : 1) * 100 / BITE.h}%">${cellsOf(b).map(c => `<span class="${good.has(`${c.x},${c.y}`) ? 'good' : ''}">${c.l.toUpperCase()}</span>`).join('')}</div>`).join('')}</div>${mine ? '<button type="button" class="plain turn-board">Spread the blocks out</button>' : ''}`) + found(v) + lists(v);
  },
  arm(el, { s, seat, local }, api) {
    const box = el.querySelector('.bites');
    let drag = null;
    el.querySelector('.turn-board').onclick = () => { local.blocks = spreadOut(s.blocks); sound('tap'); api.repaint(); };
    const free = (b, i, x, y) => {
      const me = cellsOf({ ...b, x, y });
      return me.every(c => c.x >= 0 && c.y >= 0 && c.x < BITE.w && c.y < BITE.h)
        && !local.blocks.some((o, j) => j !== i && cellsOf(o).some(c => me.some(d => d.x === c.x && d.y === c.y)));
    };
    const drop = (i, x, y) => {
      const b = local.blocks[i];
      let best = null;
      for (let cy = 0; cy < BITE.h; cy++) for (let cx = 0; cx < BITE.w; cx++) {
        const d = Math.hypot(cx - x, cy - y);
        if (d < 1.6 && (!best || d < best.d) && free(b, i, cx, cy)) best = { d, x: cx, y: cy };
      }
      if (best) { b.x = best.x; b.y = best.y; sound('click'); }
      const mine = new Set(cellsOf(b).map(c => `${c.x},${c.y}`));
      const fresh = linesOf(local.blocks).filter(l => l.cells.some(c => mine.has(c)) && dictionary.has(l.w) && !s.words[seat].includes(l.w)).map(l => l.w);
      if (!fresh.length) return api.repaint();
      const moves = [...new Set(fresh)].flatMap(w => [...[...w].map(l => l.charCodeAt(0) - 97), M.BITE_END]);
      sound('sunk');
      api.toast([...new Set(fresh)].map(w => `${w.toUpperCase()} +${M.wordPoints(w, s)}`).join('  '));
      api.commit(moves);
    };
    box.onpointerdown = e => {
      const node = e.target.closest('.bite');
      if (!node || drag) return;
      const r = box.getBoundingClientRect(), b = local.blocks[+node.dataset.b];
      drag = { id: e.pointerId, i: +node.dataset.b, node, k: r.width / BITE.w, x0: e.clientX, y0: e.clientY, x: b.x, y: b.y };
      node.classList.add('held');
      try { box.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    };
    box.onpointermove = e => { if (drag && e.pointerId === drag.id) drag.node.style.transform = `translate(${e.clientX - drag.x0}px,${e.clientY - drag.y0}px)`; };
    box.onpointerup = e => { if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; drop(d.i, d.x + (e.clientX - d.x0) / d.k, d.y + (e.clientY - d.y0) / d.k); };
    box.onpointercancel = e => { if (!drag || e.pointerId !== drag.id) return; drag = null; api.repaint(); };
    box.onkeydown = e => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], i = e.target.dataset.b;
      if (!step || i === undefined) return;
      e.preventDefault();
      const b = local.blocks[+i];
      for (let n = 1; n < 10; n++) if (free(b, +i, b.x + step[0] * n, b.y + step[1] * n)) { drop(+i, b.x + step[0] * n, b.y + step[1] * n); break; }
      el.querySelector(`[data-b="${i}"]`)?.focus();
    };
  },
  rules: 'Drag the blocks together to spell words across or down. A word turns green and counts as soon as it is made, and you can reuse blocks. You have 80 seconds.',
};

// ================================================================ 20 Questions
const tidy = t => t.normalize('NFKD').toLowerCase().replace(/[‘’]/g, '\'').replace(/\s+/g, ' ')
  .split('').filter(c => M.CHARS.includes(c)).join('').trimStart();
const IDEAS = ['Is it a person?', 'Is it alive?', 'Is it a place?', 'Can you hold it?', 'Is it in most homes?', 'Is it bigger than a car?', 'Can you eat it?', 'Does it use electricity?', 'Is it found outdoors?', 'Is it made of metal?'];
const ideas = s => { const asked = new Set(s.log.map(l => l.q)); return s.log.length >= 17 ? [] : IDEAS.filter(q => !asked.has(tidy(q))).slice(0, 3); };
const twenty = {
  draw({ s, seat, mine }) {
    const asking = mine && s.phase !== 'answer';
    return `<p class="secret"></p><ol class="log"></ol>${asking ? `<form class="ask"><label>${s.phase === 'secret' ? 'Your secret' : `Question ${s.log.length + 1}`}<input type="text" maxlength="${M.LONGEST[s.phase]}" autocomplete="off" enterkeyhint="done" placeholder="${s.phase === 'secret' ? 'a penguin' : 'Is it alive?'}"></label><button class="main">${s.phase === 'secret' ? 'Keep it secret' : 'Ask'}</button>${s.phase === 'ask' ? `<div class="chips">${ideas(s).map(q => `<button type="button" class="plain" data-idea>${q}</button>`).join('')}</div>` : ''}</form>` : ''}`;
  },
  arm(el, { s, local }, api) {
    const form = el.querySelector('form');
    if (!form) return;
    const input = form.querySelector('input');
    input.value = local.text ?? '';
    input.oninput = () => { local.text = input.value; };
    // These fill the box in, ready to change or send.
    form.querySelectorAll('[data-idea]').forEach(b => { b.onclick = () => { input.value = local.text = b.textContent; input.focus(); }; });
    form.onsubmit = e => {
      e.preventDefault();
      const text = tidy(input.value).trimEnd().slice(0, M.LONGEST[s.phase]);
      if (!text) return api.toast(s.phase === 'secret' ? 'Type something for them to guess.' : 'Type a question first.', true);
      local.text = '';
      api.commit([...[...text].map(c => M.CHARS.indexOf(c)), M.STOP]);
    };
  },
  // Filled in with textContent, because these words come from the other player.
  fill(el, { s, seat }) {
    const secret = el.querySelector('.secret'), log = el.querySelector('.log');
    secret.textContent = s.secret && (seat === 0 || s.winner !== null) ? `The secret ${s.winner === null ? 'is' : 'was'}: ${s.secret}` : '';
    secret.hidden = !secret.textContent;
    s.log.forEach(({ q, a }) => {
      const li = document.createElement('li'), b = document.createElement('b');
      li.textContent = q[0].toUpperCase() + q.slice(1);
      b.textContent = a === null ? '' : M.ANSWERS[a];
      b.className = `a${a}`;
      li.append(b);
      log.append(li);
    });
    log.scrollTop = log.scrollHeight;
  },
  buttons: s => s.phase === 'answer' ? M.ANSWERS.map((text, m) => [text, m, m === 3]) : [],
  watch: () => false,
  how: (s, seat) => s.phase === 'secret' ? 'Think of a person, place or thing.' : s.phase === 'answer' ? 'Answer truthfully. If they named it, tap You got it!'
    : s.log.length ? `${20 - s.log.length} questions left. Name it to win.` : 'They are thinking of something. Ask a yes or no question.',
  tally: (s, p) => p === 1 ? `${20 - s.log.filter(l => l.a !== null).length} left` : '',
  rules: 'One of you thinks of something. The other has twenty questions, answered yes, no or sometimes, to work out what it is. A guess counts as a question.',
};

// ---- small pictures for the menu, for games whose board is not a drawing
const tile = (x, y, l, fill = '#f6efe0') => `<rect x="${x}" y="${y}" width="17" height="17" rx="3" fill="${fill}"/><text x="${x + 8.5}" y="${y + 12.8}" class="t-l">${l}</text>`;
const PAINTS = ['#cf3f2c', '#b07d00', '#23804a', '#2a69b8'];
const little = (x, y, turn, l, q) => `<g transform="translate(${x} ${y}) rotate(${turn})"><rect x="-15" y="-21" width="30" height="42" rx="4" fill="${PAINTS[q]}" stroke="#fff" stroke-width="2"/><text y="8" class="t-l" style="fill:#fff;font-size:21px">${l}</text></g>`;
export const PICTURES = {
  wh: svg('0 0 80 80', '', [...'WORDHUNTPLAYGAME'].map((l, i) => tile(1 + i % 4 * 20, 1 + (i >> 2) * 20, l, i < 4 ? '#f4c95d' : undefined)).join('')),
  an: svg('0 0 80 80', '', [...'LISTEN'].map((l, i) => tile(10 + i % 3 * 21, 18 + Math.floor(i / 3) * 24, l, i % 2 ? '#f4c95d' : undefined)).join('')),
  wb: svg('0 0 80 80', '', [['B', 4, 30], ['I', 21, 30], ['T', 38, 30], ['E', 55, 30], ['S', 55, 47], ['A', 12, 56], ['O', 30, 8], ['N', 47, 8]].map(([l, x, y], i) => tile(x, y, l, i < 4 ? '#f4c95d' : undefined)).join('')),
  tq: svg('0 0 80 80', '', '<rect x="8" y="10" width="64" height="46" rx="12" fill="#f6efe0"/><path d="M22 52l-4 18l20 -15z" fill="#f6efe0"/><text x="40" y="43" class="t-l" style="font-size:30px">20?</text>'),
  c8: svg('0 0 80 80', '', little(22, 46, -16, '+2', 3) + little(58, 46, 16, '5', 2) + little(40, 38, 0, '8', 0)),
};
export const MORE = { bs: seaBattle, fl: filler, c8: crazy8, wh: wordHunt, an: anagrams, wb: wordBites, tq: twenty };
