import { GAMES, replay, play, countOf } from './games.js';
import { toFragment, fromFragment, merge, newId, messageText, smsHref } from './link.js';
import { TEXT_GAMES, readReply, writeTurn, takeReplies } from './text.js';
import { draw, PONG, pongSpot } from './boards.js';

const app = document.getElementById('app');
// Inside the Android app `phone` talks to Google Messages and games are played by
// plain text. ?text turns on the same mode in a browser, for development.
const phone = window.VolleyPhone ?? null;
const textMode = !!phone || location.search === '?text';
const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause = ms => new Promise(r => setTimeout(r, ms));

const HOW = {
  cp: 'Pull back anywhere on the table and let go. Two balls a turn; sink both and you shoot again.',
  c4: 'Drop discs. First to line up four wins.',
  ch: 'Tap a piece, then a square. Pawns become queens.',
  ck: 'Captures are forced, and jumps can chain.',
  rv: 'Trap their discs between yours to flip them.',
  db: 'Draw lines. Close a box to claim it and go again.',
  mc: 'Sow seeds around. End in your store to go again.',
  gm: 'Line up five. Tap a spot, then tap again to place.',
};

// ---- storage: { code, moves, seat, sent, to, when }, plus { text, name, sentAt, oops } in text mode
// seat: which player this phone is. sent: how many moves the other side has.
const KEY = 'volley:';
const load = id => { try { return JSON.parse(localStorage.getItem(KEY + id)); } catch { return null; } };
let storageOk = true;
function save(id, g) {
  g.when = Date.now();
  try { localStorage.setItem(KEY + id, JSON.stringify(g)); } catch { storageOk = false; }
}
// Tell the Android app whose texts it may keep. Everyone else's are ignored.
const watchFriends = () => phone?.watch(JSON.stringify([...new Set(allGames().filter(g => g.text && g.name).map(g => g.name.trim().toLowerCase()))]));
const allGames = () => Object.keys(localStorage).filter(k => k.startsWith(KEY))
  .map(k => ({ id: k.slice(KEY.length), ...load(k.slice(KEY.length)) }))
  .filter(g => GAMES[g.code] && Array.isArray(g.moves))
  .sort((a, b) => b.when - a.when);

let current = null; // id of the game on screen
let run = 0; // goes up on every screen change so old animations stop

function statusOf(g, s) {
  if (s.winner === 'draw') return 'Draw';
  if (s.winner !== null) return s.winner === g.seat ? 'You won' : 'You lost';
  return s.turn === g.seat ? 'Your move' : g.sent < g.moves.length ? 'Ready to send' : 'Waiting for them';
}
function button(text, cls, fn) {
  return Object.assign(document.createElement('button'), { textContent: text, className: cls, onclick: fn });
}

// ---- home
const DEMO = {
  cp: [], c4: [3, 3, 2, 4, 4, 2], ch: [], ck: [], rv: [], db: [0, 31, 30, 5, 12, 40], mc: [2, 1], gm: [84, 85, 71, 97, 98],
};
const thumb = code => {
  const s = replay(GAMES[code], DEMO[code]).at(-1);
  return `<span class="thumb g-${code}" aria-hidden="true">${draw[code]({ s, legal: [], seat: 0, sel: null, over: true })}</span>`;
};

function home(note = '') {
  run++;
  current = null;
  watchFriends();
  const games = allGames();
  app.className = 'home';
  app.innerHTML = `
    <header><h1>Volley</h1><p>${textMode ? 'Play here. Your friend gets the board as a text and replies with a number.' : 'Play your turn, then text it. Your friend needs no app, on Android or iPhone.'}</p></header>
    ${phone && !phone.canListen() ? listenCard : ''}
    ${note ? `<p class="note" role="alert">${note}</p>` : ''}
    ${games.length ? '<section><h2>Your games</h2><ul class="games"></ul></section>' : ''}
    <section><h2>Start a game</h2><div class="pick">${Object.entries(GAMES).filter(([code]) => !textMode || TEXT_GAMES.includes(code)).map(([code, g]) =>
      `<button data-new="${code}">${thumb(code)}<span>${g.name}</span></button>`).join('')}</div></section>`;
  app.querySelector('.listen')?.addEventListener('click', () => phone.askToListen());
  const list = app.querySelector('.games');
  for (const g of games) {
    let s;
    try { s = replay(GAMES[g.code], g.moves).at(-1); } catch { continue; }
    const li = document.createElement('li');
    li.innerHTML = '<button class="open"><b></b><span></span></button>';
    li.querySelector('b').textContent = GAMES[g.code].name + (g.name || g.to ? ` with ${g.name || g.to}` : '');
    li.querySelector('span').textContent = statusOf(g, s);
    li.classList.toggle('ready', s.winner === null && (s.turn === g.seat || g.sent < g.moves.length));
    li.querySelector('.open').onclick = () => show(g.id);
    const drop = button('Remove', 'drop', () => {
      if (!drop.dataset.sure) { drop.dataset.sure = 1; drop.textContent = 'Sure?'; return; }
      localStorage.removeItem(KEY + g.id);
      home();
    });
    li.append(drop);
    list.append(li);
  }
  app.querySelectorAll('[data-new]').forEach(b => { b.onclick = () => start(b.dataset.new); });
}

const listenCard = `<div class="note"><b>Let Volley pick up replies</b><br>Turn on notification access and Volley will read your friend's move by itself. It only keeps texts from people you are playing, and the app has no internet access. Without it, you can type their move in.
  <button class="plain listen">Open settings</button>
  <small>If Android says the setting is restricted: open Volley's App info, tap the three dots, then "Allow restricted settings".</small></div>`;

function start(code, to = '', name = '') {
  const id = newId();
  const g = { code, moves: [], seat: 0, sent: 0, to };
  if (textMode) Object.assign(g, { text: true, name });
  save(id, g);
  show(id, null, '', g);
  scrollTo(0, 0);
}

// ---- one game. seenUpTo: replay moves from here on before handing over.
async function show(id, seenUpTo = null, note = '', g = load(id)) {
  const me = ++run, game = GAMES[g.code], states = replay(game, g.moves);
  current = id;
  watchFriends();
  let sel = null, busy = false;
  const state = () => states.at(-1);

  app.className = 'play';
  app.innerHTML = `
    <nav><button class="back">All games</button><h1>${game.name}</h1></nav>
    <p class="note" role="alert" hidden></p>
    <div class="score g-${g.code}"></div>
    <div class="board g-${g.code}"></div>
    <p class="status" role="status"></p>
    <div class="actions"></div>`;
  const $ = q => app.querySelector(q);
  if (note) { $('.note').textContent = note; $('.note').hidden = false; }
  $('.back').onclick = () => home();

  function paint(s = state()) {
    const mine = !busy && s.winner === null && s.turn === g.seat;
    $('.board').innerHTML = draw[g.code]({ s, legal: mine ? game.legal(s) ?? [] : [], seat: g.seat, sel, over: !mine });
    $('.score').innerHTML = [g.seat, 1 - g.seat].map(p =>
      `<span class="who ${s.winner === null && s.turn === p ? 'on' : ''}"><i class="p${p}"></i>${p === g.seat ? 'You' : 'Them'}<b>${tally(g.code, s, p)}</b></span>`).join('');
    if (mine && g.code === 'cp') armThrow($('.board svg'), commit);
    return mine;
  }

  function refresh() {
    const s = state(), mine = paint(), over = s.winner !== null, unsent = g.sent < g.moves.length;
    const mineLast = states.at(-2)?.turn === g.seat;
    const box = $('.actions');
    box.innerHTML = '';
    $('.status').textContent = over ? `${statusOf(g, s)}${s.winner === g.seat ? '!' : '.'}`
      : mine ? (s.ball ? 'Second ball. ' : unsent && mineLast ? 'You go again. ' : '') + HOW[g.code]
      : unsent ? (mineLast ? 'Nice. Now send it.' : 'They go again. Send them the new board.')
      : g.text ? `Waiting for ${g.name || 'them'} to text a move.` : 'Sent. Their reply will come as a text; tap the link in it.';
    if (g.text) {
      if (!mine && (unsent || !over)) textBox(box, over, unsent);
      if (g.moves.length && !mineLast) {
        box.append(button('Undo their move', 'plain', () => { g.moves.pop(); states.pop(); g.sent = Math.min(g.sent, g.moves.length); save(id, g); refresh(); }));
      }
    } else if (!mine && mineLast) sendBox(box, over, unsent);
    if (unsent && mineLast && game.undo) {
      box.append(button('Undo', 'plain', () => { g.moves.pop(); states.pop(); sel = null; save(id, g); refresh(); }));
    }
    if (over) box.append(button('Rematch', 'plain', () => start(g.code, g.to, g.name)));
  }

  async function commit(m) {
    if (busy) return;
    const next = play(game, state(), m);
    g.moves.push(m); states.push(next); sel = null;
    save(id, g);
    if (g.code === 'cp') {
      busy = true;
      await flyBall($('.board svg'), next.last);
      if (me !== run) return;
      busy = false;
    }
    refresh();
  }

  function choose(el) {
    if (!el || busy) return;
    const at = +el.dataset.at;
    if (g.code === 'ch' || g.code === 'ck') {
      const m = sel * 64 + at;
      if (sel !== null && game.legal(state()).includes(m)) return commit(m);
      sel = sel === at ? null : at;
      return paint();
    }
    // Gomoku targets are small on a phone, so the first tap only previews.
    if (g.code === 'gm' && sel !== at) { sel = at; return paint(); }
    commit(at);
  }
  $('.board').onclick = e => choose(e.target.closest('[data-at]'));
  $('.board').onkeydown = e => {
    const t = e.target.closest('[data-at]');
    if (!t || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    choose(t);
    $(`.board [data-at="${t.dataset.at}"]`)?.focus();
  };

  function sendBox(box, over, unsent) {
    const url = location.origin + location.pathname + toFragment({ code: g.code, id, moves: g.moves });
    const text = messageText(game.name, url, over);
    const markSent = () => {
      if (g.sent === g.moves.length) return;
      g.sent = g.moves.length;
      save(id, g);
      setTimeout(() => me === run && refresh(), 600); // after the tap has opened Messages
    };
    const label = document.createElement('label');
    label.innerHTML = 'Friend\'s number <small>(optional, stays on this phone)</small><input type="tel" autocomplete="off">';
    const input = label.querySelector('input');
    const a = Object.assign(document.createElement('a'), {
      className: 'main', textContent: unsent ? 'Send in Messages' : 'Send again', onclick: markSent,
    });
    const aim = () => { a.href = smsHref(input.value, text, isApple); };
    input.value = g.to;
    input.oninput = () => { g.to = input.value.replace(/[^+\d() -]/g, ''); save(id, g); aim(); };
    aim();
    box.append(label, a);
    if (navigator.share) {
      box.append(button('Share another way', 'plain', () => navigator.share({ text }).then(markSent, () => {})));
    }
    box.append(button('Copy message', 'plain', async e => {
      const b = e.target;
      try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { prompt('Copy this message:', text); }
      markSent();
    }));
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
  if (seenUpTo !== null && seenUpTo < g.moves.length) {
    busy = true;
    $('.status').textContent = 'Watch their turn...';
    for (let n = seenUpTo; n < g.moves.length; n++) {
      paint(states[n]);
      await pause(n === seenUpTo ? 500 : 250);
      if (me !== run) return;
      if (g.code === 'cp') await flyBall($('.board svg'), states[n + 1].last);
      if (me !== run) return;
      paint(states[n + 1]);
      await pause(350);
      if (me !== run) return;
    }
    busy = false;
  }
  refresh();
}

function tally(code, s, p) {
  if (code === 'cp') return `${s.cups[p].filter(Boolean).length} left`;
  if (code === 'rv') return countOf(s.board, p);
  if (code === 'db') return countOf(s.boxes, p);
  if (code === 'mc') return s.pits[p * 7 + 6];
  if (code === 'ck') return s.board.filter(x => x?.who === p).length;
  return '';
}

// ---- Cup Pong: pull back like a slingshot
function landing(dx, dy) { // pull in board units; dy > 0 is toward the thrower
  const y = Math.min(63, Math.round(dy * 1.9));
  const x = Math.round(32 - (dx / dy) * (y + 20)); // the tee is 20 units short of row 0
  return Math.max(0, Math.min(63, x)) * 64 + y;
}
function armThrow(el, done) {
  const aim = el.querySelector('#aim'), ball = el.querySelector('#ball');
  let from = null, pull = null;
  const point = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(el.getScreenCTM().inverse());
  const reset = () => { from = pull = null; ball.removeAttribute('transform'); aim.removeAttribute('d'); };
  el.onpointerdown = e => {
    if (from) return;
    from = point(e);
    try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  };
  el.onpointermove = e => {
    if (!from) return;
    const p = point(e), dx = p.x - from.x, dy = p.y - from.y, len = Math.hypot(dx, dy) || 1, k = Math.min(1, 10 / len);
    pull = { dx, dy };
    ball.setAttribute('transform', `translate(${dx * k} ${dy * k})`);
    aim.setAttribute('d', dy > 3 ? `M${PONG.tee.x} ${PONG.tee.y}l${-dx / len * 12} ${-dy / len * 12}` : '');
  };
  el.onpointerup = () => {
    const p = pull;
    reset();
    if (p && p.dy > 3) { el.onpointerdown = null; done(landing(p.dx, p.dy)); }
  };
  el.onpointercancel = reset;
}
async function flyBall(el, { x, y, hit }) {
  const ball = el.querySelector('#ball'), to = pongSpot(x, y), from = PONG.tee, time = calm ? 1 : 650, t0 = performance.now();
  ball.innerHTML = '<circle r="2.4" class="ball"/>';
  const dot = ball.firstChild;
  let flying = true;
  requestAnimationFrame(function step(now) {
    if (!flying) return;
    const t = Math.max(0, Math.min(1, (now - t0) / time)), lift = Math.sin(Math.PI * t);
    dot.setAttribute('cx', from.x + (to.x - from.x) * t);
    dot.setAttribute('cy', from.y + (to.y - from.y) * t - lift * 14);
    dot.setAttribute('r', 2.4 + lift * 1.6);
    requestAnimationFrame(step);
  });
  await pause(time); // a timer, not frames, so a hidden tab cannot get stuck
  flying = false;
  dot.setAttribute('cx', to.x); dot.setAttribute('cy', to.y); dot.setAttribute('r', 2.4);
  ball.insertAdjacentHTML('beforeend', `<text x="${to.x}" y="${Math.max(10, to.y - 6)}" class="call">${hit >= 0 ? 'Sunk!' : 'Miss'}</text>`);
  await pause(600);
}

// ---- arriving from a text
function openLink() {
  if (location.hash.length < 2) return home();
  const hash = location.hash;
  history.replaceState(null, '', location.pathname);
  let link;
  try { link = fromFragment(hash); } catch {
    return home('That game link is incomplete or damaged. Ask for it to be sent again.');
  }
  const saved = load(link.id), what = merge(saved, link), { code, id, moves } = link;
  if (what === 'new') {
    // Whoever moved last sent this, so this phone is the other player.
    const states = replay(GAMES[code], moves), them = states.at(-2).turn;
    let seen = moves.length;
    while (seen > 0 && states[seen - 1].turn === them) seen--;
    const g = { code, moves, seat: 1 - them, sent: moves.length, to: '' };
    save(id, g);
    return show(id, seen, '', g);
  }
  if (what === 'update') {
    const g = { ...saved, moves, sent: moves.length };
    save(id, g);
    return show(id, saved.moves.length, '', g);
  }
  show(id, null, what === 'old' ? '' : 'That link does not match the moves saved on this phone, so it was ignored.');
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
  if (here) show(here.id, had.get(here.id));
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
if (!phone && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
