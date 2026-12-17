// Screens for Sea Battle, Filler, Crazy 8 and the word games. Same shape as play-action.js.
// Letters and cards come from the rules. The only free text is in 20 Questions, and
// that is always written with textContent.
import * as M from './rules-more.js';
import { sound, pause } from './fx.js';

const other = p => 1 - p;
const range = n => Array.from({ length: n }, (_, i) => i);
const svg = (box, label, inner) => `<svg viewBox="${box}" aria-label="${label}">${inner}</svg>`;
const onTap = (root, fn) => {
  root.onclick = e => fn(e.target, e);
  root.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[role=button]')) { e.preventDefault(); fn(e.target, e); } };
};

// ================================================================ Sea Battle
const at = (c, o) => [o.x + c % 10 * o.k, o.y + Math.floor(c / 10) * o.k];
const shipShape = (cells, o, cls) => {
  const [x, y] = at(cells[0], o), down = cells.length > 1 && cells[1] - cells[0] === 10, long = cells.length * o.k - o.k * .24;
  return `<rect x="${x + o.k * .12}" y="${y + o.k * .12}" width="${down ? o.k * .76 : long}" height="${down ? long : o.k * .76}" rx="${o.k * .36}" class="ship ${cls}"/>`;
};
function water(o, { ships = [], seen, last, tap, label }) {
  const cells = range(100).map(c => {
    const [x, y] = at(c, o), v = seen?.[c], box = `<rect x="${x}" y="${y}" width="${o.k}" height="${o.k}" class="wave ${c === last ? 'lately' : ''}"/>`;
    const on = tap && !v;
    return on ? `<g class="tap" data-at="${c}" role="button" tabindex="0" aria-label="Row ${Math.floor(c / 10) + 1}, column ${c % 10 + 1}">${box}</g>` : box;
  }).join('');
  const marks = range(100).map(c => {
    const [x, y] = at(c, o), h = o.k / 2, r = o.k * .28;
    return seen?.[c] === 'miss' ? `<circle cx="${x + h}" cy="${y + h}" r="${o.k * .11}" class="splash"/>`
      : seen?.[c] === 'hit' ? `<path d="M${x + h - r} ${y + h - r}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}" class="burn"/>` : '';
  }).join('');
  return `<g aria-label="${label}">${cells}${ships.map(([cells, cls]) => shipShape(cells, o, cls)).join('')}${marks}</g>`;
}
const placed = moves => moves.map((m, i) => M.shipCells(m, M.FLEET[i]));
const BIG = { x: 0, y: 0, k: 10 }, SMALL = { x: 25, y: 108, k: 5 };
const seaBattle = {
  draw({ s, seat, mine, watching, local }) {
    const foe = other(seat), own = s.ships[seat];
    if (own.length < M.FLEET.length) {
      if (mine) local.fleet ??= M.randomFleet(Math.random);
      return svg('-1 -1 102 102', 'Your water', water(BIG, { ships: local.fleet ? placed(local.fleet).map(c => [c, `p${seat}`]) : [], label: 'Your fleet' }));
    }
    const mineMap = o => water(o, { ships: own.map(c => [c, `p${seat}`]), seen: s.seen[seat], last: s.turn === foe || watching ? s.last : null, label: 'Your water' });
    // Their ships are drawn only once sunk, or when the game is over.
    const theirs = s.ships[foe].filter(c => s.winner !== null || M.isSunk(s, foe, c)).map(c => [c, `p${foe} ${M.isSunk(s, foe, c) ? 'sunk' : ''}`]);
    const foeMap = o => water(o, { ships: theirs, seen: s.seen[foe], tap: mine && o === BIG, last: mine ? s.last : null, label: 'Their water' });
    return svg('-1 -1 102 168', 'Sea Battle', (watching ? mineMap(BIG) + foeMap(SMALL) : foeMap(BIG) + mineMap(SMALL))
      + `<text x="22" y="134" class="side">${watching ? 'Theirs' : 'Yours'}</text>`);
  },
  arm(el, { s, seat }, api) {
    if (s.ships[seat].length === M.FLEET.length) onTap(el, t => { const c = t.closest('[data-at]'); if (c) api.commit(+c.dataset.at); });
  },
  buttons: (s, { seat, local }) => s.ships[seat].length < M.FLEET.length
    ? [['Use this fleet', () => local.fleet, true], ['Shuffle', api => { local.fleet = M.randomFleet(Math.random); sound('tap'); api.repaint(); }]] : [],
  watch: (from, to) => from.ships[1].length === M.FLEET.length && to.last !== null,
  async animate(el, { s, seat }, to) {
    if (to.last === null) return;
    const hit = to.seen[other(s.turn)][to.last] === 'hit', ship = hit && to.ships[other(s.turn)].find(c => c.includes(to.last));
    sound(hit ? 'boom' : 'tap');
    if (ship && M.isSunk(to, other(s.turn), ship)) { el.querySelector('svg')?.insertAdjacentHTML('beforeend', '<text x="50" y="52" class="call">Sunk!</text>'); await pause(600); }
  },
  how: (s, seat) => s.ships[seat].length < M.FLEET.length ? 'Shuffle until you like your fleet. Ships never touch each other.'
    : `Tap their water to shoot.${s.last !== null && s.seen[other(seat)][s.last] === 'hit' ? ' Hit! Go again.' : ''}`,
  tally: (s, p) => s.ships[p].length < M.FLEET.length ? 'Not set' : `${s.ships[p].filter(c => !M.isSunk(s, p, c)).length} ships`,
  rules: 'Sink all ten ships. A hit lets you shoot again. When a ship sinks, the water around it is marked, because ships never touch.',
};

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
      return `<g><rect x="${x}" y="${y}" width="10.1" height="10.1" fill="${PAINT[s.cells[c]]}"/><path d="${MARK[s.cells[c]]}" transform="translate(${x + 5} ${y + 5})" class="mark ${who === null ? '' : 'faint'}"/>${who === null ? '' : `<circle cx="${x + 5}" cy="${y + 5}" r="1.5" class="owned p${who}"/>`}</g>`;
    }).join('');
    const pots = range(M.FILL.colors).map(c => {
      const on = legal.includes(c), x = 6.5 + c * 13.4;
      return `<g ${on ? `class="tap" data-at="${c}" role="button" tabindex="0"` : 'class="off"'} aria-label="${['Red', 'Yellow', 'Green', 'Blue', 'Purple', 'Grey'][c]}"><rect x="${x - 6}" y="75" width="12" height="14" class="hit"/><circle cx="${x}" cy="82" r="5.6" fill="${PAINT[c]}" class="pot"/><path d="${MARK[c]}" transform="translate(${x} 82)" class="mark"/></g>`;
    }).join('');
    return svg('0 0 80 90', 'Filler board', cells + pots);
  },
  arm(el, v, api) { onTap(el, t => { const c = t.closest('[data-at]'); if (c) api.commit(+c.dataset.at); }); },
  how: 'Pick a colour. Your corner turns that colour and takes every touching square of it.',
  tally: M.held,
  rules: 'You start in the bottom-left corner. Each turn you change colour and absorb the neighbours that match. You cannot pick either player\'s current colour. Most squares wins.',
};

// ================================================================ Crazy 8
const SUITS = ['♠', '♥', '♣', '♦'].map(x => `${x}︎`), SUIT_NAMES = ['spades', 'hearts', 'clubs', 'diamonds'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const card = (c, extra = '', cls = '') => `<button class="card ${c % 2 ? 'red' : ''} ${cls}" ${extra} aria-label="${RANKS[M.rankOf(c)]} of ${SUIT_NAMES[M.suitOf(c)]}"><b>${RANKS[M.rankOf(c)]}</b><span>${SUITS[M.suitOf(c)]}</span></button>`;
const crazy8 = {
  draw({ s, seat, mine, legal, local }) {
    const hand = s.hands[seat].slice().sort((a, b) => M.suitOf(a) - M.suitOf(b) || a - b), can = new Set(legal.filter(m => m !== M.DRAW && m !== M.PASS).map(m => m & 63));
    const count = s.hands[other(seat)].length;
    const called = M.rankOf(s.top) === 7 ? `<p class="called">Suit is now <b class="${s.suit % 2 ? 'red' : ''}">${SUITS[s.suit]} ${SUIT_NAMES[s.suit]}</b></p>` : '';
    return `<div class="felt"><p class="backs" aria-label="They hold ${count} cards">${'<i></i>'.repeat(Math.min(count, 14))}</p>
      <div class="middle"><button class="card back" data-draw ${legal.includes(M.DRAW) ? '' : 'disabled'} aria-label="Draw a card"><small>${legal.includes(M.DRAW) ? 'Draw' : s.pile.length}</small></button>${card(s.top, 'disabled', 'top')}</div>${called}
      ${mine && local.eight !== undefined ? `<div class="suits" role="group" aria-label="Choose a suit">${SUITS.map((x, q) => `<button data-suit="${q}" class="${q % 2 ? 'red' : ''}" aria-label="${SUIT_NAMES[q]}">${x}</button>`).join('')}</div>` : ''}
      <div class="hand">${hand.map(c => card(c, `data-card="${c}" ${mine && !can.has(c) ? 'aria-disabled="true"' : ''}`, can.has(c) ? 'can' : mine ? 'cannot' : '')).join('')}</div></div>`;
  },
  arm(el, { legal, local }, api) {
    el.onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.draw !== undefined) return api.commit(M.DRAW);
      if (b.dataset.suit !== undefined) return api.commit(local.eight + 64 * +b.dataset.suit);
      const c = +b.dataset.card;
      if (!legal.some(m => m !== M.DRAW && m !== M.PASS && (m & 63) === c)) return api.toast('Match the suit or the number, or play an 8.', true);
      if (M.rankOf(c) === 7) { local.eight = local.eight === c ? undefined : c; api.repaint(); } else api.commit(c);
    };
  },
  buttons: s => s.drew ? [['Keep it and pass', M.PASS]] : [],
  async animate(el, { s }, to, m) { sound(m === M.DRAW ? 'click' : 'tap'); if (m !== M.DRAW && m !== M.PASS && [1, 11].includes(M.rankOf(m & 63))) sound('sunk'); },
  how: (s, seat, v) => v.local.eight !== undefined ? 'Choose the new suit.' : s.drew ? 'You can play the card you drew, or keep it.'
    : M.crazy8.legal(s)[0] === M.DRAW ? 'Nothing fits. Tap the pile to draw.' : `Match the ${SUIT_NAMES[s.suit]} or the ${RANKS[M.rankOf(s.top)]}, or play an 8.`,
  tally: (s, p) => `${s.hands[p].length} ${s.hands[p].length === 1 ? 'card' : 'cards'}`,
  rules: 'Match the top card\'s suit or number. An 8 goes on anything and lets you choose the suit. A 2 makes them draw two and a queen skips them, so you go again. First to empty their hand wins.',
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
  api.toast(`${word.toUpperCase()} +${M.wordPoints(word)}`);
  api.commit([...moves, END_OF[code]]);
  return true;
}
const lists = ({ s, seat }) => s.winner === null ? '' : `<div class="lists">${[seat, other(seat)].map(p => `<div><h3>${p === seat ? 'You' : 'Them'}: ${M.wordScore(s, p)}</h3><p>${
  s.words[p].slice().sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).map(w => `<span class="${s.words[other(p)].includes(w) ? '' : 'only'}">${w}</span>`).join(' ') || 'No words'}</p></div>`).join('')}</div>`;
const found = ({ s, seat, mine }) => mine ? `<p class="found">${s.words[seat].length ? s.words[seat].slice(-6).reverse().join(', ') : 'Find your first word'}</p>` : '';
const wordy = {
  seconds: M.ROUND_SECONDS, quiet: true, needsWords: true,
  how: (s, seat) => seat === 1 ? `They scored ${M.wordScore(s, 0)}. Beat it!` : 'Find as many words as you can.',
  tally: (s, p) => M.wordScore(s, p),
};

const wordHunt = {
  ...wordy, buzzer: M.DONE,
  draw: v => `<div class="tiles">${[...v.s.letters].map((l, i) => `<button class="tile" data-i="${i}">${l.toUpperCase()}</button>`).join('')}<svg class="trail" viewBox="0 0 4 4" aria-hidden="true"><polyline/></svg></div>${found(v)}${lists(v)}`,
  arm(el, { s, seat }, api) {
    const box = el.querySelector('.tiles'), line = el.querySelector('polyline'), buttons = [...el.querySelectorAll('.tile')];
    let path = [], dragging = false, id = null;
    const show = () => {
      buttons.forEach((b, i) => b.classList.toggle('on', path.includes(i)));
      line.setAttribute('points', path.map(i => `${i % 4 + .5},${(i >> 2) + .5}`).join(' '));
    };
    const submit = () => {
      const word = path.map(i => s.letters[i]).join(''), moves = path;
      path = []; show();
      offer(api, seat, s, word, moves, 'wh');
    };
    const under = e => {
      // Only the middle of a tile counts, so diagonals are easy to draw.
      const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 4, y = (e.clientY - r.top) / r.height * 4, cx = Math.floor(x), cy = Math.floor(y);
      if (cx < 0 || cx > 3 || cy < 0 || cy > 3 || Math.hypot(x - cx - .5, y - cy - .5) > .42) return null;
      return cy * 4 + cx;
    };
    const visit = i => {
      if (i === null || path.at(-1) === i) return;
      if (path.length > 1 && path.at(-2) === i) path.pop(); // slide back to undo
      else if (!path.includes(i) && (!path.length || M.touching(path.at(-1), i))) { path.push(i); sound('click'); } else return;
      show();
    };
    box.onpointerdown = e => {
      if (id !== null) return;
      id = e.pointerId; dragging = false;
      try { box.setPointerCapture(id); } catch { /* pointer already gone */ }
      const r = box.getBoundingClientRect(), i = Math.min(3, Math.max(0, Math.floor((e.clientY - r.top) / r.height * 4))) * 4 + Math.min(3, Math.max(0, Math.floor((e.clientX - r.left) / r.width * 4)));
      // Tapping works too: tap letters one by one, and the last one again to finish.
      if (path.length && path.at(-1) === i) { box.dataset.again = '1'; return; }
      delete box.dataset.again;
      if (path.length && (path.includes(i) || !M.touching(path.at(-1), i))) path = [];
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
  rules: `Slide across touching letters to spell words, in any direction. You have ${M.ROUND_SECONDS} seconds, and longer words are worth far more. Your friend gets the same board.`,
};

const anagrams = {
  ...wordy, buzzer: M.DONE,
  draw(v) {
    const { s, mine, local } = v;
    local.order ??= range(s.letters.length); local.path ??= [];
    const used = mine ? local.path : [];
    return `<div class="slots" aria-live="polite">${range(6).map(i => `<span>${used[i] === undefined ? '' : s.letters[used[i]].toUpperCase()}</span>`).join('')}</div>
      <div class="rack">${local.order.map(i => `<button class="tile" data-i="${i}" ${used.includes(i) ? 'disabled' : ''}>${s.letters[i].toUpperCase()}</button>`).join('')}</div>
      ${mine ? '<div class="keys"><button class="plain" data-k="shuffle">Shuffle</button><button class="plain" data-k="back">Delete</button><button class="main" data-k="enter">Enter</button></div>' : ''}${found(v)}${lists(v)}`;
  },
  arm(el, { s, seat, local }, api) {
    const add = i => { if (i !== undefined && !local.path.includes(i)) { local.path.push(i); sound('click'); api.repaint(); } };
    const enter = () => { const p = local.path; local.path = []; if (!offer(api, seat, s, p.map(i => s.letters[i]).join(''), p, 'an')) api.repaint(); };
    const act = { shuffle() { local.order.sort(() => Math.random() - .5); api.repaint(); }, back() { local.path.pop(); api.repaint(); }, enter };
    // Act on touch-down: waiting for a full click loses letters when typing fast.
    el.onpointerdown = e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      e.preventDefault();
      if (b.dataset.k) act[b.dataset.k](); else if (b.dataset.i) add(+b.dataset.i);
    };
    el.onclick = e => { // keyboard and screen readers arrive here with no pointer
      const b = e.target.closest('button');
      if (e.detail !== 0 || !b) return;
      if (b.dataset.k) act[b.dataset.k](); else if (b.dataset.i) add(+b.dataset.i);
    };
    api.onKey(e => {
      if (e.key === 'Backspace') act.back();
      else if (e.key === 'Enter' && !e.target.closest?.('button')) enter();
      else if (/^[a-z]$/i.test(e.key)) add(range(6).find(i => s.letters[i] === e.key.toLowerCase() && !local.path.includes(i)));
    });
  },
  rules: `Make words from six letters in ${M.ROUND_SECONDS} seconds. Longer is better, and there is always at least one word that uses all six.`,
};

const BITE = { w: 8, h: 10 };
const cellsOf = b => [...b.s].map((l, k) => ({ l, x: b.x + (b.down ? 0 : k), y: b.y + (b.down ? k : 0) }));
function spreadOut(blocks) { // tall blocks first, three to a row with room between
  const order = range(blocks.length).sort((a, b) => !!blocks[b].down - !!blocks[a].down), out = [];
  order.forEach((i, n) => { out[i] = { ...blocks[i], x: n % 3 * 3, y: Math.floor(n / 3) * 3 }; });
  return out;
}
const wordBites = {
  ...wordy, buzzer: M.BITE_DONE,
  draw(v) {
    const { s, mine, local } = v;
    local.blocks ??= spreadOut(s.blocks);
    const last = v.s.winner !== null;
    return (last ? '' : `<div class="bites">${local.blocks.map((b, i) => `<div class="bite ${b.down ? 'down' : ''}" data-b="${i}" ${mine ? 'tabindex="0" role="button"' : ''} aria-label="${b.s.toUpperCase()}"
      style="left:${b.x * 100 / BITE.w}%;top:${b.y * 100 / BITE.h}%;width:${(b.down ? 1 : b.s.length) * 100 / BITE.w}%;height:${(b.down ? b.s.length : 1) * 100 / BITE.h}%">${[...b.s].map(l => `<span>${l.toUpperCase()}</span>`).join('')}</div>`).join('')}</div>`) + found(v) + lists(v);
  },
  arm(el, { s, seat, local }, api) {
    const box = el.querySelector('.bites');
    let drag = null;
    const free = (b, i, x, y) => {
      const me = cellsOf({ ...b, x, y });
      return me.every(c => c.x >= 0 && c.y >= 0 && c.x < BITE.w && c.y < BITE.h)
        && !local.blocks.some((o, j) => j !== i && cellsOf(o).some(c => me.some(d => d.x === c.x && d.y === c.y)));
    };
    // Every full line of letters through the moved block, both ways.
    const linesThrough = b => {
      const grid = new Map(local.blocks.flatMap(cellsOf).map(c => [`${c.x},${c.y}`, c.l])), seen = new Set(), words = [];
      for (const c of cellsOf(b)) for (const [dx, dy] of [[1, 0], [0, 1]]) {
        let { x, y } = c, w = '';
        while (grid.has(`${x - dx},${y - dy}`)) { x -= dx; y -= dy; }
        const start = `${x},${y},${dx}`;
        if (seen.has(start)) continue;
        seen.add(start);
        for (; grid.has(`${x},${y}`); x += dx, y += dy) w += grid.get(`${x},${y}`);
        if (w.length >= 3 && w.length <= 9) words.push(w);
      }
      return words;
    };
    const drop = (i, x, y) => {
      const b = local.blocks[i];
      let best = null;
      for (let cy = 0; cy < BITE.h; cy++) for (let cx = 0; cx < BITE.w; cx++) {
        const d = Math.hypot(cx - x, cy - y);
        if (d < 1.6 && (!best || d < best.d) && free(b, i, cx, cy)) best = { d, x: cx, y: cy };
      }
      if (best) { b.x = best.x; b.y = best.y; sound('click'); }
      const fresh = linesThrough(b).filter(w => dictionary.has(w) && !s.words[seat].includes(w));
      if (!fresh.length) return api.repaint();
      const moves = [...new Set(fresh)].flatMap(w => [...[...w].map(l => l.charCodeAt(0) - 97), M.BITE_END]);
      sound('sunk');
      api.toast([...new Set(fresh)].map(w => `${w.toUpperCase()} +${M.wordPoints(w)}`).join('  '));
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
  rules: `Drag the blocks together to spell words across or down. A word counts as soon as it is made, and you can reuse blocks. You have ${M.ROUND_SECONDS} seconds.`,
};

// ================================================================ 20 Questions
const tidy = t => t.normalize('NFKD').toLowerCase().replace(/[‘’]/g, '\'').replace(/\s+/g, ' ')
  .split('').filter(c => M.CHARS.includes(c)).join('').trimStart();
const twenty = {
  draw({ s, seat, mine }) {
    const asking = mine && s.phase !== 'answer';
    return `<p class="secret"></p><ol class="log"></ol>${asking ? `<form class="ask"><label>${s.phase === 'secret' ? 'Your secret' : `Question ${s.log.length + 1}`}<input type="text" maxlength="${M.LONGEST[s.phase]}" autocomplete="off" enterkeyhint="done" placeholder="${s.phase === 'secret' ? 'a penguin' : 'Is it alive?'}"></label><button class="main">${s.phase === 'secret' ? 'Keep it secret' : 'Ask'}</button></form>` : ''}`;
  },
  arm(el, { s, local }, api) {
    const form = el.querySelector('form');
    if (!form) return;
    const input = form.querySelector('input');
    input.value = local.text ?? '';
    input.oninput = () => { local.text = input.value; };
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
const little = (x, y, turn, l, suit, red) => `<g transform="translate(${x} ${y}) rotate(${turn})"><rect x="-14" y="-20" width="28" height="40" rx="3" fill="#fff" stroke="#0003"/><text y="-2" class="t-l" style="fill:${red ? '#d03a2c' : '#1c2b29'}">${l}</text><text y="14" class="t-l" style="fill:${red ? '#d03a2c' : '#1c2b29'}">${suit}</text></g>`;
export const PICTURES = {
  wh: svg('0 0 80 80', '', [...'WORDHUNTPLAYGAME'].map((l, i) => tile(1 + i % 4 * 20, 1 + (i >> 2) * 20, l, i < 4 ? '#f4c95d' : undefined)).join('')),
  an: svg('0 0 80 80', '', [...'LISTEN'].map((l, i) => tile(10 + i % 3 * 21, 18 + Math.floor(i / 3) * 24, l, i % 2 ? '#f4c95d' : undefined)).join('')),
  wb: svg('0 0 80 80', '', [['B', 4, 30], ['I', 21, 30], ['T', 38, 30], ['E', 55, 30], ['S', 55, 47], ['A', 12, 56], ['O', 30, 8], ['N', 47, 8]].map(([l, x, y], i) => tile(x, y, l, i < 4 ? '#f4c95d' : undefined)).join('')),
  tq: svg('0 0 80 80', '', '<rect x="8" y="10" width="64" height="46" rx="12" fill="#f6efe0"/><path d="M22 52l-4 18l20 -15z" fill="#f6efe0"/><text x="40" y="43" class="t-l" style="font-size:30px">20?</text>'),
  c8: svg('0 0 80 80', '', little(24, 44, -14, 'K', SUITS[0]) + little(56, 44, 14, '5', SUITS[3], true) + little(40, 38, 0, '8', SUITS[1], true)),
};
export const MORE = { bs: seaBattle, fl: filler, c8: crazy8, wh: wordHunt, an: anagrams, wb: wordBites, tq: twenty };
