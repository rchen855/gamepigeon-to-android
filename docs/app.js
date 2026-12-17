import { GAMES, replay, play, countOf, seedOf, canUndo, landing, material, inCheck } from './games.js';
import { modeOf } from './modes.js';
import { toFragment, fromFragment, merge, newId, cleanNumber, messageText, smsHref } from './link.js';
import { TEXT_GAMES, readReply, writeTurn, takeReplies } from './text.js';
import { draw as boards, captured, mustJump } from './boards.js';
import { PREVIEW, after, lastRun } from './hints.js';
import { random } from './rules-action.js';
import { randomFleet } from './rules-more.js';
import { ACTION } from './play-action.js';
import { MORE, PICTURES, loadWords, ready } from './play-more.js';
import { press, pause, sound, celebrate, muted, setMuted, shout, calm } from './fx.js';

const app = document.getElementById('app');
// Inside the Android app `phone` talks to Google Messages and games are played by
// plain text. ?text turns on the same mode in a browser, for development.
const phone = window.VolleyPhone ?? null;
const textMode = !!phone || location.search === '?text';
// The folder the site lives in. Each game also has its own page under it, only so
// that its link shows that game's card in the chat.
const ROOT = new URL('.', import.meta.url);
const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

// ---- what each game looks like and says. See play-action.js for the fields.
const board = (code, how, rules, tally, more) => ({ draw: v => boards[code]({ ...v, over: !v.mine }), how, rules, tally, ...more });
// Mancala: drop the seeds one at a time, as a hand would.
async function sow(el, v, to) {
  const { s } = v, pits = s.pits.slice(), hops = to.laps.reduce((n, l) => n + l.length, 0), wait = Math.min(150, 5000 / hops);
  const show = last => { el.innerHTML = boards.mc({ ...v, s: { ...s, pits, last } }); };
  for (const [from, ...drops] of calm ? [] : to.laps) {
    pits[from] = 0;
    show(from);
    await pause(wait);
    for (const at of drops) { if (!el.isConnected) return; pits[at]++; show(at); sound('click'); await pause(wait); }
  }
  if (to.took) { sound('sunk'); await shout(el, `Captured ${to.took}!`); } else if (to.turn === s.turn && to.winner === null) { sound('sunk'); await shout(el, 'Free turn!'); }
}
const lead = (s, p) => { const n = material(s, p) - material(s, 1 - p); return n > 0 ? `+${n}` : ''; };
const UI = {
  c4: board('c4', 'Tap a column, or slide to the one you want and let go.', 'Take turns dropping discs. First to line up four wins: across, down or diagonally.'),
  ch: board('ch', (s, seat) => inCheck(s, seat) ? 'You are in check! Move the king, block it, or take the attacker.' : s.last === null ? 'Tap or drag a piece to move it.' : 'Your move. Tap or drag a piece.', 'Checkmate the king. To castle, move the king two squares. A pawn that reaches the far side becomes any piece you choose. Stalemate, or the same position three times, is a draw.', lead, { draw: v => boards.ch({ ...v, over: !v.mine }) + captured(v.s, v.seat) }),
  ck: board('ck', (s, seat, v) => s.chain !== null ? 'Keep jumping!' : mustJump(v.legal) ? 'You have to jump. The marked pieces can.' : 'Tap or drag a piece to move it.', 'Move diagonally and jump over their pieces to take them. If you can jump, you must, unless you picked Relaxed. Reach the far side to crown a king, which also moves backwards.', (s, p) => s.board.filter(x => x?.who === p).length),
  rv: board('rv', 'Tap a gold dot to place a disc. The number is how many it flips.', 'Trap their discs between two of yours, in any direction, to flip them. If you cannot move, your turn is skipped. Most discs at the end wins.', (s, p) => countOf(s.board, p)),
  db: board('db', 'Tap between two dots, or slide to the line you want and let go.', 'Close the fourth side of a box to claim it and go again. Most boxes wins.', (s, p) => countOf(s.boxes, p)),
  mc: board('mc', 'Tap one of your pits, along the bottom. Press and hold to see where the last seed lands.', 'Seeds are dropped one by one around the board. End in your store, on the right, to go again. End in an empty pit of yours to capture the seeds opposite. Most seeds wins. In Avalanche nothing is captured: if your last seed lands on others, you pick them all up and keep going.', (s, p) => s.pits[p * 7 + 6], { animate: sow }),
  gm: board('gm', (s, seat, v) => v.sel === null ? 'Tap a spot, or slide to it.' : 'Place it there, or pick another spot.', 'First to line up five wins: across, down or diagonally.', undefined, { buttons: (s, { sel }) => sel === null ? [] : [['Place here', sel, true]] }),
  ...ACTION, ...MORE,
};
const SHELVES = [
  ['Favourites', ['p8', 'cp', 'wh', 'bs', 'c4', 'gf']],
  ['Aim and shoot', ['p9', 'dt', 'ar', 'bb', 'tk', 'ko', 'sb', 'pb']],
  ['Words and cards', ['an', 'wb', 'tq', 'c8']],
  ['Board games', ['ch', 'ck', 'rv', 'mc', 'db', 'fl', 'gm']],
];

// ---- storage: { code, moves, seat, sent, to, when, name }, plus { clock } in timed
// games and { text, sentAt, oops } in text mode.
// seat: which player this phone is. sent: how many moves the other side has.
const KEY = 'volley:';
const load = id => { try { return JSON.parse(localStorage.getItem(KEY + id)); } catch { return null; } };
let storageOk = true;
function save(id, g) {
  g.when = Date.now();
  try { localStorage.setItem(KEY + id, JSON.stringify(g)); } catch { storageOk = false; }
}
const stored = () => { try { return Object.keys(localStorage).filter(k => k.startsWith(KEY)); } catch { return []; } };
const allGames = () => stored().map(k => ({ id: k.slice(KEY.length), ...load(k.slice(KEY.length)) }))
  .filter(g => Object.hasOwn(GAMES, g.code) && Array.isArray(g.moves)).sort((a, b) => b.when - a.when);
const modeIn = (id, game) => game.modes ? modeOf(seedOf(id), game.modes.length) : 0;
const statesOf = (g, id) => replay(GAMES[g.code], g.moves, seedOf(id));
// Tell the Android app whose texts it may keep. Everyone else's are ignored.
const watchFriends = () => phone?.watch(JSON.stringify([...new Set(allGames().filter(g => g.text && g.name).map(g => g.name.trim().toLowerCase()))]));

// This phone's own number, put in links so the other side can answer in one tap.
const ME = 'volley-me';
const myNumber = () => { try { return localStorage.getItem(ME) || ''; } catch { return ''; } };
const setAddress = (hash, push) => {
  if (textMode || location.pathname + location.hash === ROOT.pathname + hash) return;
  // Browsers refuse if this happens too often. The address is only a convenience.
  try { history[push ? 'pushState' : 'replaceState'](null, '', ROOT.pathname + hash); } catch { /* keep the old address */ }
};

let current = null; // id of the game on screen
let run = 0; // goes up on every screen change so old animations stop
let keys = null; // where typed letters go
document.addEventListener('keydown', e => { if (keys && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|TEXTAREA/.test(e.target.tagName) && !document.querySelector('dialog[open]')) keys(e); });

const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls ?? '', textContent: text ?? '' });
const button = (text, cls, fn) => Object.assign(el('button', cls, text), { onclick: fn, type: 'button' });

let toastTimer = 0;
function toast(text, bad = false) {
  let box = document.querySelector('.toast');
  if (!box) { box = el('div'); box.setAttribute('role', 'status'); document.body.append(box); }
  box.className = `toast ${bad ? 'bad' : ''}`;
  box.textContent = text;
  void box.offsetWidth; // restart the little entrance
  box.classList.add('show');
  if (bad) sound('bad');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('show'), 2200);
}

function help(code) {
  const d = el('dialog', 'help'), close = button('Got it', 'main', () => d.close());
  const mute = button('', 'link', () => { setMuted(!muted()); name(); });
  const name = () => { mute.textContent = `Sound is ${muted() ? 'off' : 'on'}`; };
  name();
  d.append(el('h2', '', GAMES[code].name), el('p', '', UI[code].rules), close, mute);
  d.onclick = e => { if (e.target === d) d.close(); };
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}

// Wins so far against the same friend: [you, them], or null for someone new.
const friendOf = g => cleanNumber(g.to || '').replace(/\D/g, '').slice(-10) || (g.name || '').trim().toLowerCase();
function record(g) {
  const who = friendOf(g), wins = [0, 0];
  if (!who) return null;
  for (const o of allGames()) if (friendOf(o) === who) {
    try { const { winner } = statesOf(o, o.id).at(-1); if (winner === 0 || winner === 1) wins[winner === o.seat ? 0 : 1]++; } catch { /* one that no longer opens */ }
  }
  return wins;
}

function statusOf(g, s) {
  if (s.winner === 'draw') return 'Draw';
  if (s.winner !== null) return s.winner === g.seat ? 'You won' : 'You lost';
  if (s.turn === g.seat) return 'Your move';
  return g.sent < g.moves.length ? 'Ready to send' : 'Waiting for them';
}

// ---- home
const fleetDemo = () => { const f = randomFleet(random(4)), g = randomFleet(random(9)); return [...f, ...g, 11, 23, 35, 47, 52, 64, 71, 88, 90, 6, 18]; };
const DEMO = { c4: [3, 3, 2, 4, 4, 2], db: [0, 13, 12, 3, 5, 18, 8], mc: [2, 1], gm: [84, 85, 71, 97, 98], ar: [2080, 1700, 2400], dt: [256 * 512 + 156, 220 * 512 + 270, 300 * 512 + 200] };
const CROP = { p8: '12 10 26 20', p9: '12 10 26 20', sb: '-3 -3 36 36', gf: '-2 -2 54 52', bs: '-1 -1 102 102', cp: '0 0 74 70', bb: '0 4 64 60', fl: '0 0 80 70', ar: '-6 -6 76 76' };
const thumbs = {};
// A picture of each game, also used by tools/cards.html for the chat cards.
export function picture(code) {
  let art = PICTURES[code];
  if (!art) {
    const demo = code === 'bs' ? fleetDemo() : DEMO[code] ?? [];
    let s = GAMES[code].init(7);
    try { for (const m of demo) s = play(GAMES[code], s, m); } catch { /* a demo move the rules refuse is just left out */ }
    art = UI[code].draw({ s, seat: 0, mine: false, watching: code === 'bs', legal: [], sel: null, seed: 7, local: {} });
    if (CROP[code]) art = art.replace(/viewBox="[^"]*"/, `viewBox="${CROP[code]}"`);
  }
  return art;
}
const thumb = code => thumbs[code] ??= `<span class="thumb g-${code}" aria-hidden="true">${picture(code)}</span>`;

function home(note = '', to = '', name = '') {
  run++;
  current = keys = null;
  setAddress('');
  watchFriends();
  // Games opened and left without a move are not worth keeping.
  for (const g of allGames()) if (!g.moves.length && !g.clock) localStorage.removeItem(KEY + g.id);
  const games = allGames().flatMap(g => { try { return [{ g, s: statesOf(g, g.id).at(-1) }]; } catch { return []; } });
  const rank = ({ g, s }) => s.winner !== null ? 3 : s.turn === g.seat ? 0 : g.sent < g.moves.length ? 1 : 2;
  const live = games.filter(x => x.s.winner === null).sort((a, b) => rank(a) - rank(b)), over = games.filter(x => x.s.winner !== null);
  app.className = 'home';
  app.innerHTML = `
    <header><h1>Volley</h1>${games.length ? '' : `<p>${textMode ? 'Play here. Your friend gets the board as a text and replies with a number.' : 'Pick a game, take your turn and text it. Your friend needs no app, on Android or iPhone.'}</p>`}</header>
    ${phone && !phone.canListen() ? listenCard : ''}
    <p class="note" role="alert" hidden></p>
    ${live.length ? '<section><h2>Your games</h2><ul class="games live"></ul></section>' : ''}
    <div class="shelves"></div>
    ${over.length ? `<details class="done"><summary>Finished games (${over.length})</summary><ul class="games"></ul></details>` : ''}`;
  if (note) { app.querySelector('.note').textContent = note; app.querySelector('.note').hidden = false; }
  app.querySelector('.listen')?.addEventListener('click', () => phone.askToListen());

  const row = ({ g, s }) => {
    const li = el('li', rank({ g, s }) < 2 ? 'ready' : ''), open = button('', 'open', () => show(g.id, { push: true })), text = el('span', 'words');
    open.innerHTML = thumb(g.code);
    text.append(el('b', '', GAMES[g.code].name + (g.name || g.to ? ` with ${g.name || g.to}` : '')), el('span', '', statusOf(g, s)));
    open.append(text);
    const drop = button('Remove', 'drop', () => {
      if (!drop.dataset.sure) {
        drop.dataset.sure = 1; drop.textContent = 'Sure?';
        setTimeout(() => { delete drop.dataset.sure; drop.textContent = 'Remove'; }, 3000);
        return;
      }
      localStorage.removeItem(KEY + g.id);
      home('', to, name);
    });
    drop.setAttribute('aria-label', `Remove ${GAMES[g.code].name}`);
    li.append(open, drop);
    return li;
  };
  app.querySelector('.live')?.append(...live.map(row));
  app.querySelector('.done ul')?.append(...over.map(row));

  const shelves = app.querySelector('.shelves');
  if (name || to) shelves.append(el('h2', 'with', `Next game with ${name || to}`));
  for (const [title, codes] of SHELVES) {
    const on = codes.filter(c => !textMode || TEXT_GAMES.includes(c));
    if (!on.length) continue;
    const part = el('section'), pick = el('div', 'pick');
    for (const c of on) {
      const b = button('', '', () => start(c, to, name, true));
      b.dataset.new = c;
      b.innerHTML = thumb(c);
      b.append(el('span', '', GAMES[c].name));
      pick.append(b);
    }
    part.append(el('h2', '', title), pick);
    shelves.append(part);
  }
}

const listenCard = `<div class="note"><b>Let Volley pick up replies</b><br>Turn on notification access and Volley will read your friend's move by itself. It only keeps texts from people you are playing, and the app has no internet access. Without it, you can type their move in.
  <button class="plain listen">Open settings</button>
  <small>If Android says the setting is restricted: open Volley's App info, tap the three dots, then "Allow restricted settings".</small></div>`;

// The variation picked last time is offered first.
const MODE = 'volley-mode-';
const lastMode = code => { try { return Number(localStorage.getItem(MODE + code)) || 0; } catch { return 0; } };
function start(code, to = '', name = '', push = false, mode = lastMode(code)) {
  const { modes = [''] } = GAMES[code], id = newId(mode % modes.length, modes.length), g = { code, moves: [], seat: 0, sent: 0, to, name };
  if (textMode) g.text = true;
  save(id, g);
  show(id, { g, push });
}

// ---- one game. seenUpTo: replay moves from here on before handing over.
async function show(id, { seenUpTo = null, note = '', g = load(id), push = false } = {}) {
  const game = GAMES[g.code], ui = UI[g.code], seed = seedOf(id);
  let states;
  try { states = statesOf(g, id); } catch { return home('That saved game could not be opened.'); }
  const me = ++run, local = {};
  current = id;
  keys = null;
  setAddress(`#/${id}`, push); // so a refresh comes back to this game
  watchFriends();
  let sel = null, busy = false, watching = false, ticker = 0;
  const state = () => states.at(-1);

  app.className = 'play';
  app.innerHTML = `
    <nav><button type="button" class="back">All games</button><h1>${game.name}${game.modes ? `<small>${game.modes[modeIn(id, game)]}</small>` : ''}</h1><button type="button" class="ask-help" aria-label="How to play">?</button></nav>
    <p class="note" role="alert" hidden></p>
    <div class="score g-${g.code}"></div>
    <div class="timer" hidden><i></i><b></b></div>
    <div class="board g-${g.code}"></div>
    <p class="status" role="status"></p>
    <div class="actions"></div>`;
  scrollTo(0, 0);
  const $ = q => app.querySelector(q), box = $('.board');
  if (note) { $('.note').textContent = note; $('.note').hidden = false; }
  $('.back').onclick = () => home();
  $('.ask-help').onclick = () => help(g.code);

  const api = { game, commit, toast, repaint: () => { if (!busy) refresh(); }, onKey: fn => { keys = fn; } };
  // While something is being shown, the board and buttons do not respond.
  const setBusy = on => { busy = on; box.inert = on; if (on) keys = null; };
  for (const type of ['pointerdown', 'click', 'keydown']) box.addEventListener(type, e => { if (busy) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  const timed = s => ui.seconds && s.winner === null && s.turn === g.seat;
  // states: the game so far, up to what is being shown.
  const view = (s, mine) => ({ s, seat: g.seat, mine, watching, legal: mine ? game.legal(s) ?? [] : [], sel, seed, local, states: states.includes(s) ? states.slice(0, states.indexOf(s) + 1) : states });

  function paint(s = state(), fresh = false) {
    const waiting = timed(s) && !g.clock, mine = !busy && !waiting && s.winner === null && s.turn === g.seat, v = view(s, mine);
    box.classList.toggle('fresh', fresh);
    box.onclick = box.onkeydown = box.onpointerdown = box.onpointermove = box.onpointerup = box.onpointercancel = keys = null;
    if (waiting && !busy) readyScreen();
    else {
      box.innerHTML = ui.draw(v);
      ui.fill?.(box, v);
      if (mine && ui.arm) ui.arm(box, v, api);
      else if (mine) simpleTaps();
    }
    $('.score').innerHTML = [g.seat, 1 - g.seat].map(p =>
      `<span class="who ${s.winner === null && s.turn === p ? 'on' : ''}"><i class="p${p}"></i>${p === g.seat ? 'You' : 'Them'}<b>${ui.tally?.(s, p) ?? ''}</b></span>`).join('');
    return { mine, waiting, v };
  }

  // Timed games show nothing until the player is ready for the clock to run.
  function readyScreen() {
    box.innerHTML = '<div class="ready"><p></p><button type="button" class="main"></button></div>';
    const go = box.querySelector('button'), say = box.querySelector('p');
    say.textContent = `${ui.seconds} seconds on the clock`;
    const begin = () => { g.clock = { end: Date.now() + ui.seconds * 1000 }; save(id, g); sound('tap'); refresh(); };
    if (!ui.needsWords || ready()) { go.textContent = 'Start'; go.onclick = begin; return; }
    go.textContent = 'Loading words...';
    go.disabled = true;
    loadWords().then(() => me === run && refresh(), () => {
      if (me !== run) return;
      say.textContent = 'The word list did not load. Check your connection.';
      go.textContent = 'Try again'; go.disabled = false; go.onclick = () => refresh();
    });
  }
  function runClock() {
    const on = timed(state()) && g.clock;
    $('.timer').hidden = !on;
    if (!on) { clearInterval(ticker); ticker = 0; return; }
    const tick = () => {
      if (me !== run) return clearInterval(ticker);
      const left = Math.max(0, g.clock.end - Date.now());
      $('.timer i').style.width = `${left / ui.seconds / 10}%`;
      $('.timer b').textContent = Math.ceil(left / 1000);
      $('.timer').classList.toggle('soon', left < 10000);
      if (left || busy) return;
      clearInterval(ticker); ticker = 0;
      commit(ui.buzzer);
      toast('Time!');
    };
    if (!ticker) { ticker = setInterval(tick, 200); tick(); }
  }

  function refresh(fresh = false) {
    if (ui.needsWords && g.clock && timed(state()) && !ready()) { // reloaded halfway through a round
      loadWords().then(() => me === run && refresh(), () => me === run && toast('The word list did not load.', true));
      return;
    }
    const s = state(), { mine, waiting, v } = paint(s, fresh), over = s.winner !== null, unsent = g.sent < g.moves.length;
    const mineLast = states.at(-2)?.turn === g.seat, actions = $('.actions'), status = $('.status');
    actions.innerHTML = '';
    status.classList.toggle('big', over);
    const how = typeof ui.how === 'function' ? ui.how(s, g.seat, v) : ui.how;
    status.textContent = over ? `${statusOf(g, s)}${s.winner === g.seat ? '!' : '.'}`
      : mine || waiting ? how
      : unsent ? (mineLast ? 'Nice. Now send it.' : 'They go again. Send them the new board.')
      : g.text ? `Waiting for ${g.name || 'them'} to text a move.` : 'Sent. Their reply will come as a text. Tap the link in it.';
    if (over && s.why) status.append(el('small', '', s.why));
    const wins = over && record(g);
    if (wins && wins[0] + wins[1] > 1) status.append(el('small', '', `You ${wins[0]}, ${g.name || 'them'} ${wins[1]}`));
    if (game.modes && !g.moves.length && !g.clock && g.seat === 0) modePicker(actions);
    if (mine && local.promote !== undefined) promotionPicker(actions, status);
    if (mine && ui.buttons) {
      const row = el('div', 'choices');
      for (const [text, what, main] of ui.buttons(s, v)) {
        const b = button(text, main ? 'main' : 'plain', () => {
          if (busy) return;
          const m = typeof what === 'function' ? what(api) : what;
          if (m !== undefined) commit(m);
        });
        b.disabled = what === null;
        row.append(b);
      }
      if (row.children.length) actions.append(row);
    }
    if (g.text) {
      if (!mine && (unsent || !over)) textBox(actions, over, unsent);
      if (g.moves.length && !mineLast) {
        actions.append(button('Undo their move', 'plain', () => { g.moves.pop(); states.pop(); g.sent = Math.min(g.sent, g.moves.length); save(id, g); refresh(); }));
      }
    } else if (!mine && !waiting && mineLast) sendBox(actions, over, unsent);
    if (unsent && mineLast && canUndo(game, states.at(-2))) {
      actions.append(button('Undo', 'plain', () => {
        const plan = [];
        do { plan.unshift(g.moves.pop()); states.pop(); } while (ui.batch && state().plan[g.seat].length);
        if (ui.batch) local.plan = plan; // back on the board, ready to adjust
        sel = null;
        save(id, g);
        refresh();
      }));
    }
    // Their turn can be seen again for as long as it is the latest thing that happened.
    if (!g.clock && !ui.quiet && g.moves.length && !unsent && (over || !mineLast)) {
      const from = lastRun(states);
      if (states.slice(from, -1).some((x, i) => !ui.watch || ui.watch(x, states[from + i + 1]))) actions.append(button('Watch again', 'plain', () => show(id, { seenUpTo: from })));
    }
    if (over) {
      actions.append(button('Rematch', actions.querySelector('.main') ? 'plain' : 'main', () => start(g.code, g.to, g.name, false, modeIn(id, game))));
      actions.append(button('Play something else', 'plain', () => home('', g.to, g.name)));
    }
    if (ui.seconds) runClock();
  }

  // Which variation to play. Each one is a new game, because the id carries the choice.
  function modePicker(box) {
    const row = el('div', `modes ${game.modes.length > 3 ? 'two' : ''}`);
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Variation');
    game.modes.forEach((name, i) => {
      const b = button(name, '', () => {
        if (busy || i === modeIn(id, game)) return;
        try { localStorage.setItem(MODE + g.code, i); } catch { /* not remembered */ }
        localStorage.removeItem(KEY + id);
        start(g.code, g.to, g.name, false, i);
      });
      b.setAttribute('aria-pressed', i === modeIn(id, game));
      row.append(b);
    });
    box.append(row);
  }
  function promotionPicker(box, status) {
    const row = el('div', 'promote'), base = local.promote, back = state().turn === 0 ? 8 : -8;
    status.textContent = 'What should the pawn become?';
    ['Queen', 'Rook', 'Bishop', 'Knight'].forEach((name, i) => row.append(button(name, i ? 'plain' : 'main', () => commit(base + back * i))));
    box.append(row);
  }

  async function commit(input) {
    if (busy || me !== run) return;
    const list = [].concat(input), from = state(), fromView = view(from, false), added = [];
    try { for (const m of list) added.push(play(game, added.at(-1) ?? from, m)); } catch { toast('That move is not allowed.', true); return refresh(); }
    g.moves.push(...list); states.push(...added); sel = null;
    save(id, g);
    const next = state();
    if (!ui.seconds) for (const k of Object.keys(local)) delete local[k];
    if (ui.animate && (list.length === 1 || ui.batch || ui.together)) {
      setBusy(true);
      $('.actions').inert = true;
      try { await ui.animate(box, list.length > 1 ? view(added.at(-2), false) : fromView, next, list.at(-1)); } catch (e) { console.error(e); } // a drawing slip must not lose the turn
      if (me !== run) return;
      setBusy(false);
      $('.actions').inert = false;
    } else if (!ui.seconds) sound('tap');
    finish(next);
    refresh(true);
  }
  function finish(s) {
    if (s.winner === g.seat) { sound('win'); celebrate(); } else if (s.winner === 1 - g.seat) sound('lose');
  }

  function choose(at) {
    if (busy) return;
    if (g.code === 'ch' || g.code === 'ck') {
      const m = sel * 64 + at, s = state(), asking = local.promote !== undefined;
      delete local.promote;
      if (sel !== null && game.legal(s).includes(m)) {
        const { to, becomes } = g.code === 'ch' ? landing(s.board, m) : { to: at };
        if (to === at && becomes) { local.promote = m; return refresh(); }
        if (to === at) return commit(m);
      }
      sel = sel === at ? null : at;
      return void (asking ? refresh() : paint());
    }
    // Gomoku targets are small on a phone, so the first tap only previews.
    if (g.code === 'gm' && sel !== at) { sel = at; return refresh(); }
    commit(at);
  }
  // Chess and checkers pieces can also be dragged. A press that does not move is left
  // to the click that follows it.
  let drag = null, dragged = false, pressed = -1e9;
  function dragPieces() {
    const svg = box.querySelector('svg');
    svg.style.touchAction = 'none';
    box.onpointerdown = e => {
      dragged = false;
      const at = e.target.closest('[data-at]')?.dataset.at;
      if (!drag && at !== undefined && game.legal(state()).some(m => m >> 6 === +at)) drag = { id: e.pointerId, at: +at, x: e.clientX, y: e.clientY, on: false };
    };
    box.onpointermove = e => {
      if (!drag || e.pointerId !== drag.id) return;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
        drag.on = dragged = true;
        try { box.setPointerCapture(drag.id); } catch { /* pointer already gone */ }
        // The board is not redrawn until the finger lifts: iPhones lose track of a
        // touch when the thing it started on is replaced. A copy of the piece moves.
        const svg = box.querySelector('svg'), art = svg.querySelector(`[data-man="${drag.at}"]`);
        svg.querySelectorAll('.hint,.ring').forEach(n => n.remove());
        svg.querySelector('.sel')?.classList.remove('sel');
        const targets = new Set(game.legal(state()).filter(m => m >> 6 === drag.at).map(m => m & 63));
        for (const r of svg.querySelectorAll('[data-sq]')) if (targets.has(+r.dataset.sq)) {
          const full = state().board[+r.dataset.sq];
          svg.insertAdjacentHTML('beforeend', `<circle cx="${+r.getAttribute('x') + 5}" cy="${+r.getAttribute('y') + 5}" r="${full ? 4.5 : 1.4}" class="${full ? 'ring' : 'hint'}"/>`);
        }
        drag.ghost = art.cloneNode(true);
        drag.ghost.classList.add('lifted');
        art.style.opacity = .25;
        svg.append(drag.ghost);
      }
      const k = box.querySelector('svg').getScreenCTM().a;
      drag.ghost.setAttribute('transform', `translate(${(e.clientX - drag.x) / k} ${(e.clientY - drag.y) / k})`);
    };
    box.onpointerup = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { on, at } = drag;
      drag = null;
      if (!on) return;
      sel = at;
      const under = [...box.querySelectorAll('[data-sq]')].find(n => {
        const r = n.getBoundingClientRect();
        return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
      }), to = under && +under.dataset.sq;
      box.classList.add('dropped'); // it is already there, so no slide
      const before = g.moves.length;
      if (under && to !== at) choose(to);
      if (g.moves.length === before && local.promote === undefined) { sel = at; refresh(); } // not a legal square: back home, still picked
    };
    box.onpointercancel = e => { if (drag && e.pointerId === drag.id) { drag = null; paint(); } };
  }
  function simpleTaps() {
    box.classList.remove('dropped');
    if (g.code === 'ch' || g.code === 'ck') dragPieces();
    else {
      const root = box.querySelector('svg'), v = view(state(), true);
      root.insertAdjacentHTML('beforeend', '<g class="preview"></g>');
      const over = root.lastChild;
      press(root, {
        hover(at) { pressed = performance.now(); over.innerHTML = at === null ? '' : PREVIEW[g.code](v, at, after(g.code, v.s, at)); },
        choose(at) { pressed = performance.now(); choose(at); },
      });
    }
    box.onclick = e => {
      if (performance.now() - pressed < 600) return; // the press already did it
      if (dragged) { dragged = false; return; } // the end of a drag, not a tap
      const t = e.target.closest('[data-at]');
      if (t) choose(+t.dataset.at);
    };
    box.onkeydown = e => {
      const t = e.target.closest('[data-at]');
      if (!t || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      choose(+t.dataset.at);
      box.querySelector(`[data-at="${t.dataset.at}"]`)?.focus();
    };
  }

  function sendBox(box, over, unsent) {
    const message = () => messageText(game.name, ROOT.href + g.code + '/' + toFragment({ code: g.code, id, moves: g.moves, from: myNumber() }), over);
    const markSent = () => {
      if (g.sent === g.moves.length) return;
      g.sent = g.moves.length;
      save(id, g);
      setTimeout(() => me === run && refresh(), 600); // after the tap has opened Messages
    };
    const a = Object.assign(document.createElement('a'), { className: 'main', textContent: unsent ? 'Send' : 'Send again', onclick: markSent });
    const who = document.createElement('details'), title = document.createElement('summary');
    who.append(title);
    const aim = () => {
      a.href = smsHref(g.to, message(), isApple);
      title.textContent = cleanNumber(g.to) ? `To ${g.name || g.to}` : 'Send to';
    };
    const field = (label, hint, value, set) => {
      const l = document.createElement('label');
      l.innerHTML = `${label} <small>${hint}</small><input type="tel" autocomplete="${label === 'Your number' ? 'tel' : 'off'}">`;
      const input = l.querySelector('input');
      input.value = value;
      input.oninput = () => { set(input.value.replace(/[^+\d() -]/g, '')); aim(); };
      who.append(l);
    };
    // Chrome on Android can offer the phone's own contact picker.
    if (navigator.contacts?.select) {
      who.append(button('Choose from contacts', 'plain pick-one', async () => {
        try {
          const [c] = await navigator.contacts.select(['name', 'tel']);
          if (!c?.tel?.length) return;
          Object.assign(g, { to: c.tel[0], name: c.name?.[0] ?? '' });
          save(id, g);
          refresh();
        } catch { /* closed or refused */ }
      }));
    }
    field('Friend\'s number', '(optional, opens the right chat)', g.to, v => { g.to = v; delete g.name; save(id, g); });
    field('Your number', '(optional, lets them reply in one tap)', myNumber(), v => { try { localStorage.setItem(ME, v); } catch { /* not saved */ } });
    // Someone who was invited already has the number to answer, so nothing to fill in.
    who.open = !cleanNumber(g.to) || (g.seat === 0 && !myNumber());
    aim();
    box.append(...(who.open ? [who, a] : [a, who]));
    const extra = document.createElement('div');
    extra.className = 'extra';
    if (navigator.share) extra.append(button('Share', 'link', () => navigator.share({ text: message() }).then(markSent, () => {})));
    extra.append(button('Copy', 'link', async e => {
      const b = e.target;
      try { await navigator.clipboard.writeText(message()); b.textContent = 'Copied'; } catch { prompt('Copy this message:', message()); }
      markSent();
    }));
    box.append(extra);
    if (!storageOk) {
      box.append(Object.assign(document.createElement('p'), {
        className: 'note', textContent: 'This browser is not saving games (private mode?). Keep the text thread: the links still work.',
      }));
    }
  }

  // Text mode: send the board itself, then wait for a number.
  function textBox(box, over, unsent) {
    const text = writeTurn(g.code, states);
    const field = (label, hint, key, type) => {
      const l = document.createElement('label');
      l.innerHTML = `${label} <small>${hint}</small><input type="${type}" autocomplete="off">`;
      const input = l.querySelector('input');
      input.value = g[key] || '';
      input.oninput = () => { g[key] = input.value; save(id, g); };
      box.append(l);
    };
    const markSent = () => { g.sent = g.moves.length; g.sentAt = Date.now(); delete g.oops; save(id, g); watchFriends(); refresh(); };
    const openMessages = () => {
      if (phone) phone.compose(g.to.replace(/[^+\d]/g, ''), text);
      else location.href = smsHref(g.to, text, isApple);
      markSent();
    };
    if (g.oops) {
      box.append(Object.assign(document.createElement('p'), { className: 'note', textContent: `They sent "${g.oops}", which is not a legal move. Send the board again to remind them.` }));
    }
    if (!unsent) {
      const l = document.createElement('label');
      l.innerHTML = 'Type their move <small>(if it was not picked up)</small><input type="text" autocomplete="off" enterkeyhint="done">';
      const input = l.querySelector('input');
      const use = button('Play their move', 'plain', () => {
        const m = readReply(g.code, state(), input.value);
        if (!Number.isInteger(m)) { use.textContent = 'Not a legal move'; return; }
        commit(m);
      });
      box.append(l, use);
    } else {
      field('Friend\'s name', '(exactly as Google Messages shows it)', 'name', 'text');
      field('Their number', '(optional, stays on this phone)', 'to', 'tel');
      // Answering their last notification sends without leaving Volley.
      if (phone?.canReply(g.name || '')) {
        box.append(button('Send now', 'main', e => {
          if (phone.reply(g.name, text)) markSent();
          else { e.target.remove(); openMessages(); }
        }));
      }
    }
    box.append(button(unsent ? 'Open in Messages' : 'Send the board again', unsent && !phone?.canReply(g.name || '') ? 'main' : 'plain', openMessages));
    const look = document.createElement('details');
    look.innerHTML = '<summary>See the text</summary><pre></pre>';
    look.querySelector('pre').textContent = text;
    box.append(look);
  }

  // Play back what the other side did since this phone last looked.
  if (seenUpTo !== null && seenUpTo < g.moves.length && !ui.quiet) {
    const steps = [];
    for (let n = seenUpTo; n < g.moves.length; n++) if (!ui.watch || ui.watch(states[n], states[n + 1])) steps.push(n);
    if (steps.length) {
      watching = true;
      setBusy(true);
      $('.status').textContent = 'Watch their turn...';
      $('.actions').append(button('Skip', 'plain', () => show(id)));
      for (const n of steps) {
        paint(states[n]);
        await pause(n === steps[0] ? 500 : 200);
        if (me !== run) return;
        if (ui.animate) {
          try { await ui.animate(box, view(states[n], false), states[n + 1], g.moves[n]); } catch (e) { console.error(e); }
          if (me !== run) return;
        }
        paint(states[n + 1], true);
        await pause(ui.animate ? 150 : 350);
        if (me !== run) return;
      }
      watching = false;
      setBusy(false);
    }
    if (state().winner !== null) finish(state());
  }
  refresh();
}

// ---- arriving from a text
function openLink() {
  const hash = location.hash, kept = /^#\/([a-z0-9]{8})$/.exec(hash)?.[1];
  if (kept && kept === current) return;
  if (kept && Object.hasOwn(GAMES, load(kept)?.code)) return show(kept);
  if (hash.length < 2 || kept) {
    // Opened a game's own page without a game in the link: start one.
    const code = location.pathname.slice(ROOT.pathname.length).split('/')[0];
    return Object.hasOwn(GAMES, code) ? start(code) : home();
  }
  let link;
  try { link = fromFragment(hash); } catch {
    return home('That game link is incomplete or damaged. Ask for it to be sent again.');
  }
  const saved = load(link.id), what = merge(saved, link), { code, id, moves, from } = link;
  if (what === 'new') {
    // Whoever moved last sent this, so this phone is the other player.
    const states = statesOf(link, id), them = states.at(-2).turn;
    let seen = moves.length;
    while (seen > 0 && states[seen - 1].turn === them) seen--;
    const g = { code, moves, seat: 1 - them, sent: moves.length, to: from, name: '' };
    save(id, g);
    return show(id, { seenUpTo: seen, g });
  }
  if (what === 'update') {
    const g = { ...saved, moves, sent: moves.length, to: from || saved.to };
    save(id, g);
    return show(id, { seenUpTo: saved.moves.length, g });
  }
  show(id, { note: what === 'old' ? '' : 'That link does not match the moves saved on this phone, so it was ignored.' });
}
// ---- replies collected by the Android app
window.volleyCheck = () => {
  if (!phone) return;
  let inbox;
  try { inbox = JSON.parse(phone.takeInbox()); } catch { return; }
  const games = allGames(), had = new Map(games.map(g => [g.id, g.moves.length]));
  const changed = takeReplies(games, inbox, replay);
  for (const { id, ...g } of changed) save(id, g);
  const here = changed.find(g => g.id === current);
  if (here) show(here.id, { seenUpTo: had.get(here.id) });
  else if (current === null) home();
};
window.volleyBack = () => { if (current === null) return false; home(); return true; };
if (textMode) {
  home();
  window.volleyCheck();
} else {
  addEventListener('hashchange', openLink);
  openLink();
}
if (!phone && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(new URL('sw.js', ROOT)).catch(() => {}); // only needed offline
