// Plays whole matches through the real screens, as two phones taking turns.
// Run `npm run playtest`, open http://localhost:8125/robot and read the report.
// Timers run in a worker, because browsers slow a page's own when its window is covered.
const clockwork = new Worker('/clockwork.js');
const due = new Map();
let timers = 1e6; // far from the browser's own numbers
clockwork.onmessage = e => { const run = due.get(e.data); due.delete(e.data); run?.(); };
const later = (f, ms, ...a) => { due.set(++timers, () => f(...a)); clockwork.postMessage([timers, ms]); return timers; };
const speed = 25, real = { now: performance.now.bind(performance), date: Date.now, later };
const forget = window.clearTimeout.bind(window);
window.clearTimeout = window.clearInterval = id => { if (!due.delete(id)) forget(id); };
const t0 = real.now(), d0 = real.date();
performance.now = () => t0 + (real.now() - t0) * speed;
Date.now = () => Math.round(d0 + (real.date() - d0) * speed);
window.setTimeout = (f, ms = 0, ...a) => real.later(f, ms / speed, ...a);
window.setInterval = (f, ms, ...a) => {
  const id = ++timers, again = () => { due.set(id, () => { again(); f(...a); }); clockwork.postMessage([id, ms / speed]); };
  again();
  return id;
};

const problems = [];
window.addEventListener('error', e => problems.push(`error: ${e.message} ${e.filename}:${e.lineno}`));
window.addEventListener('unhandledrejection', e => problems.push(`rejected: ${e.reason?.stack ?? e.reason}`));
const log = console.error;
console.error = (...a) => { problems.push(`console: ${a.map(x => x?.stack ?? x).join(' ')}`); log(...a); };

const { GAMES, CUPS, replay, seedOf, landing } = await import('/games.js');
const { fromFragment } = await import('/link.js');
const { touching } = await import('/rules-more.js');
const words = (await (await fetch('/words.txt')).text()).split('\n');
localStorage.clear();
history.replaceState(null, '', '/');
await import('/app.js');

const wait = ms => new Promise(r => real.later(r, ms));
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const rnd = Math.random, any = list => list[Math.floor(rnd() * list.length)];
const fire = (node, type, x, y, extra = {}) => node.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, clientX: x, clientY: y, ...extra }));
const click = (node, x, y) => {
  const r = node.getBoundingClientRect();
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x ?? r.left + r.width / 2, clientY: y ?? r.top + r.height / 2 }));
};
async function until(test, what, most = 20000) {
  const end = real.now() + most;
  while (!test()) { if (real.now() > end) throw new Error(`stuck waiting for ${what}: "${$('.status')?.textContent}"`); await wait(4); }
}
const id = () => location.hash.slice(2);
const saved = () => JSON.parse(localStorage.getItem(`volley:${id()}`));
const stateNow = () => { const g = saved(); return replay(GAMES[g.code], g.moves, seedOf(id())).at(-1); };
const drag = (dx, dy) => {
  const s = $('.board svg'), r = s.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  fire(s, 'pointerdown', x, y); fire(s, 'pointermove', x + dx / 2, y + dy / 2); fire(s, 'pointermove', x + dx, y + dy); fire(s, 'pointerup', x + dx, y + dy);
};
const pull = down => () => { const a = (down ? .15 + rnd() * .7 : rnd() * 2) * Math.PI, l = 30 + rnd() * 160; drag(Math.cos(a) * l, Math.sin(a) * l); };
const middle = n => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
const pieces = () => { // chess and checkers, by tapping and by dragging
  const pick = $$('.promote button');
  if (pick.length) return click(any(pick));
  if (rnd() < .5) return taps();
  const m = any(GAMES[saved().code].legal(stateNow())), from = $(`.board [data-at="${m >> 6}"]`), a = middle(from), to = $(`.board [data-sq="${saved().code === 'ch' ? landing(stateNow().board, m).to : m & 63}"]`);
  // half the time to the right square, else somewhere random
  const good = rnd() < .5, b = middle(good ? to : any($$('.board rect'))), n = saved().moves.length;
  fire(from, 'pointerdown', ...a); fire(from, 'pointermove', a[0] + 9, a[1] + 9); fire(from, 'pointermove', ...b); fire(from, 'pointerup', ...b);
  if (good && saved().moves.length === n && !$('.promote')) problems.push(`${saved().code}: dragging to a legal square did nothing`);
  if (!$('.board').inert && $('.board .lifted')) problems.push(`${saved().code}: a dragged piece was left behind`);
};
const taps = () => {
  const c = $$('.board [data-at]'), to = c.filter(n => n.querySelector('.hint,.ring')), code = saved().code;
  if (['ch', 'ck'].includes(code) || rnd() < .2) return click(any(to.length && rnd() < .9 ? to : c)); // as a screen reader would
  // slide onto it from somewhere else; now and then off the board, which must do nothing
  const s = $('.board svg'), off = rnd() < .08, a = middle(any(c)), b = off ? [-40, -40] : middle(any(c)), n = saved().moves.length;
  fire(s, 'pointerdown', ...a); fire(s, 'pointermove', ...b); fire(s, 'pointerup', ...b);
  if (off && saved().moves.length !== n) problems.push(`${code}: sliding off the board should cancel`);
  if (code === 'gm' && $('.choices .main') && rnd() < .7) click($('.choices .main'));
};
const pool = () => {
  const { place } = stateNow();
  { // line up a random ball with a random pocket
    const { balls } = stateNow(), g = saved(), need = g.code === 'p9' ? [balls.findIndex((b, n) => n && b)] : balls.flatMap((b, n) => n && b ? [n] : []);
    const b = balls[any(need)], [px, py] = any([[0, 0], [50, 0], [0, 100], [50, 100]]), d = Math.hypot(b.x - px, b.y - py) || 1;
    const s = $('.board svg'), m = s.getScreenCTM();
    if (place) for (let i = 0; i < 3; i++) { // move the cue ball about; nothing may be played yet
      const n = saved().moves.length, from = middle($('[data-d="0"]')), r = s.getBoundingClientRect(), x = r.left + r.width * rnd(), y = r.top + r.height * rnd();
      fire(s, 'pointerdown', ...from); fire(s, 'pointermove', x, y); fire(s, 'pointerup', x, y);
      if (saved().moves.length !== n) problems.push(`${saved().code}: placing the cue ball played a move`);
      if (Math.hypot(middle($('[data-d="0"]'))[0] - from[0], middle($('[data-d="0"]'))[1] - from[1]) < .5 && Math.hypot(x - from[0], y - from[1]) > 60) problems.push(`${saved().code}: the cue ball did not move`);
    }
    const at = new DOMPoint(b.x + (b.x - px) / d * 2.7, b.y + (b.y - py) / d * 2.7).matrixTransform(m);
    fire(s, 'pointerdown', at.x, at.y); fire(s, 'pointerup', at.x, at.y);
    const bar = $('.cue-bar'), r = bar.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 20, n = saved().moves.length;
    fire(bar, 'pointerdown', x, y); fire(bar, 'pointermove', x, y + 60); fire(bar, 'pointermove', x, y); fire(bar, 'pointerup', x, y);
    if (saved().moves.length !== n) problems.push(`${g.code}: sliding the bar back up should cancel`);
    fire(bar, 'pointerdown', x, y); fire(bar, 'pointermove', x, y + r.height * (.15 + rnd() * .5)); return fire(bar, 'pointerup', x, y);
  }
};
const steady = async () => { const s = $('.board svg'), r = s.getBoundingClientRect(), x = r.left + r.width * (.3 + rnd() * .4), y = r.top + r.height * (.45 + rnd() * .35); fire(s, 'pointerdown', x, y); await wait(10); fire(s, 'pointermove', x + 4, y - 6); await wait(10); fire(s, 'pointerup', x + 4, y - 6); };
const form = text => { $('.ask input').value = text; $('.ask input').dispatchEvent(new Event('input', { bubbles: true })); $('.ask').requestSubmit(); };

const PLAY = {
  p8: pool, p9: pool,
  cp() { // at a cup that is still there, with a shaky hand
    const s = stateNow(), c = any(CUPS.filter((_, i) => s.cups[s.turn][i])), x = c.x2 / 2 + (rnd() - .5) * 8, y = c.y + (rnd() - .5) * 8, scale = $('.board svg').getScreenCTM().a;
    drag((x - 32) * (y / 1.35) / (y + 20) * scale, -y / 1.35 * scale);
  },
  gf: pull(false), ar: steady, dt: () => drag((rnd() - .5) * 220, -60 - rnd() * 200), bb: () => drag((rnd() - .5) * 120, -60 - rnd() * 130),
  ko() {
    for (const n of $$('.discs [tabindex]')) if (rnd() < .85) {
      const r = n.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, s = $('.board svg');
      fire(s, 'pointerdown', x, y); fire(s, 'pointermove', x + (rnd() - .5) * 260, y + (rnd() - .5) * 260); fire(s, 'pointerup', x, y);
    }
    click($('.choices .main'));
  },
  tk() {
    const s = $('.board svg'), r = s.getBoundingClientRect(), x = r.left + r.width * rnd(), y = r.top + r.height * rnd() * .6, bar = $('.range input');
    fire(s, 'pointerdown', x, y); fire(s, 'pointerup', x, y);
    bar.value = 15 + rnd() * 48; bar.dispatchEvent(new Event('input', { bubbles: true }));
    click($('.choices .main'));
  },
  sb() {
    const s = $('.board svg'), m = s.getScreenCTM(), p = (x, y) => new DOMPoint(x, y).matrixTransform(m), a = p(15, 84), b = p(rnd() * 30, 84), c = p(rnd() * 30, 5), bar = $('.cue-bar'), r = bar.getBoundingClientRect();
    fire(s, 'pointerdown', a.x, a.y); fire(s, 'pointermove', b.x, b.y); fire(s, 'pointerup', b.x, b.y);
    fire(s, 'pointerdown', c.x, c.y); fire(s, 'pointerup', c.x, c.y);
    fire(bar, 'pointerdown', r.left + 9, r.top + 9); fire(bar, 'pointermove', r.left + 9, r.top + 9 + r.height * (.3 + rnd() * .35)); fire(bar, 'pointerup', r.left + 9, r.top + 9);
  },
  pb() { if (!$('[data-hide]')) return; click(any($$('[data-hide]'))); click(any($$('[data-shoot]'))); click($('.choices .main')); },
  ch: pieces, ck: pieces,
  bs() {
    const svg = $('.board svg');
    if (!$('.choices .main')) { // shoot, sliding there from another square, and now and then off the board
      const a = middle(any($$('[data-at]'))), b = rnd() < .1 ? [-50, -50] : middle(any($$('[data-at]'))), n = saved().moves.length;
      fire(svg, 'pointerdown', ...a); fire(svg, 'pointermove', ...b); fire(svg, 'pointerup', ...b);
      if (b[0] < 0 && saved().moves.length !== n) problems.push('bs: sliding off the board should cancel');
      return;
    }
    if (rnd() < .5) click($$('.choices button')[1]);
    for (let i = 0; i < 12; i++) { // push ships about and turn them
      const g = any($$('[data-ship]')), a = middle(g);
      fire(g, 'pointerdown', ...a);
      if (rnd() < .5) fire(g, 'pointermove', a[0] + (rnd() - .5) * 200, a[1] + (rnd() - .5) * 200);
      fire(g, 'pointerup', ...a);
    }
    click($('.choices .main'));
    if ($('.choices .main')) problems.push('bs: the arranged fleet was refused');
  },
  c8() {
    if ($('.suits')) return click(any($$('.suits button')));
    const can = $$('.hand .can');
    if (can.length) return click(any(can));
    click($('[data-draw]:not(:disabled)') ?? $('.choices button'));
  },
  wh() {
    const { letters, w: wide, words: had } = stateNow(), near = (a, b) => touching(a, b, wide);
    const find = (w, path) => path.length === w.length ? path : [...letters.keys()].filter(i => letters[i] === w[path.length] && !path.includes(i) && (!path.length || near(path.at(-1), i))).reduce((hit, i) => hit ?? find(w, [...path, i]), null);
    let path = null;
    for (let n = 0; n < 4000 && !path; n++) { const w = any(words); if (w.length < 6 && !had.flat().includes(w)) path = find(w, []); }
    path ??= [5, 6, 7];
    const box = $('.tiles'), at = i => middle($(`.tile[data-i="${i}"]`));
    fire(box, 'pointerdown', ...at(path[0])); for (const i of path.slice(1)) fire(box, 'pointermove', ...at(i)); fire(box, 'pointerup', ...at(path.at(-1)));
  },
  an() {
    const { letters } = stateNow(), fits = w => { const l = [...letters]; return w.length <= l.length && [...w].every(c => { const i = l.indexOf(c); if (i < 0) return false; l.splice(i, 1); return true; }); };
    let w = 'zzz';
    for (let n = 0; n < 3000; n++) { const c = any(words); if (fits(c)) { w = c; break; } }
    for (const c of w) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: c, bubbles: true }));
    const back = $('[data-back]');
    if (back && rnd() < .05) return fire(back, 'pointerdown', 0, 0);
    if (rnd() < .5) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    else fire($('[data-k=enter]'), 'pointerdown', 0, 0);
  },
  wb() {
    const b = any($$('.bite')), r = b.getBoundingClientRect(), x = r.left + 8, y = r.top + 8, dx = (rnd() - .5) * 300, dy = (rnd() - .5) * 300;
    fire(b, 'pointerdown', x, y); fire($('.bites'), 'pointermove', x + dx, y + dy); fire($('.bites'), 'pointerup', x + dx, y + dy);
  },
  tq() { if ($('.ask')) form(any(['A Duck', 'Is it “alive”?', '<b>bold</b> & loud?', "isn't it big", 'Ünïcode café'])); else click($$('.choices button')[rnd() < .04 ? 3 : Math.floor(rnd() * 3)]); },
};

async function match(code, most, mode) {
  const phones = [{}, {}], report = { code, turns: 0, moves: 0, longest: 0 };
  let who = 0;
  localStorage.clear();
  $('.back')?.click();
  await until(() => $(`[data-new=${code}]`), 'menu');
  click($(`[data-new=${code}]`));
  await until(() => $('.board'), 'game');
  const modes = $$('.modes button');
  if (modes.length) { const b = modes[mode ?? Math.floor(rnd() * modes.length)]; report.mode = b.textContent; click(b); await wait(5); }
  for (; report.turns < most; report.turns++) {
    let acts = 0;
    while (!$('a.main')) {
      if ($('.status').classList.contains('big')) break;
      if ($('.ready .main')) { await until(() => $('.ready .main')?.textContent === 'Start', 'word list'); click($('.ready .main')); await wait(5); continue; }
      if (rnd() < .95) await until(() => !$('.board').inert, 'animation'); // now and then, poke it mid-animation
      if ($('a.main') || $('.status.big') || $('.ready') || ($('.board').inert && !['c4', 'ko', 'pb'].includes(code))) continue;
      const before = saved()?.moves.length;
      await (PLAY[code] ?? taps)();
      if (++acts > 20000) throw new Error(`no end to the turn: "${$('.status').textContent}"`);
      await wait(code === 'wh' || code === 'an' || code === 'wb' ? 25 : 3);
      if (saved().moves.length !== before) await until(() => $('a.main') || $('.status.big') || $('.ready') || !document.querySelector('.call') || $('.timer:not([hidden])'), 'animation');
      await until(() => document.querySelector('.actions') && ($('a.main') || $('.status').textContent), 'screen');
      if (document.documentElement.scrollWidth > innerWidth + 1) problems.push(`${code}: page is wider than the screen`);
    }
    const undo = $$('.actions button').find(b => b.textContent === 'Undo');
    if (undo && rnd() < .12) {
      const n = saved().moves.length;
      click(undo);
      if (code === 'ko' ? saved().moves.length >= n || !$('.plans .arrow') && 0 : saved().moves.length !== n - 1) problems.push(`${code}: undo did not take back one move`);
      report.undone = (report.undone ?? 0) + 1;
      report.turns--;
      continue;
    }
    const g = saved(), a = $('a.main'), st = stateNow();
    if (!a) { report.end = $('.status').textContent; throw new Error(`${code}: finished with no way to tell the other player`); }
    const text = decodeURIComponent(a.href.split('body=')[1]), hash = text.slice(text.indexOf('#')), link = fromFragment(hash);
    if (JSON.stringify(link.moves) !== JSON.stringify(g.moves)) problems.push(`${code}: link does not match the game`);
    if (st.winner === null && st.turn === g.seat) problems.push(`${code}: offered to send while it is still this player's turn`);
    report.longest = Math.max(report.longest, text.length);
    report.moves = g.moves.length;
    a.addEventListener('click', e => e.preventDefault());
    click(a);
    const mine = $('.status').textContent;
    phones[who] = { ...localStorage };
    who = 1 - who;
    localStorage.clear();
    for (const [k, v] of Object.entries(phones[who])) localStorage.setItem(k, v);
    await wait(170); // let the sender's screen settle, and stay under the browser's limit on address changes
    location.hash = hash;
    await until(() => id().length === 8 && saved()?.moves.length === g.moves.length, 'link to open');
    if (rnd() < .3 && $('.actions button')?.textContent === 'Skip') click($('.actions button'));
    await until(() => !/Watch/.test($('.status').textContent) && ($('.status').textContent || $('.ready')), 'replay');
    const again = $$('.actions button').find(b => b.textContent === 'Watch again');
    if (again && rnd() < .2) {
      const n = saved().moves.length, said = $('.status').textContent;
      click(again);
      await until(() => !/Watch/.test($('.status').textContent) && $('.status').textContent, 'second replay');
      if (saved().moves.length !== n || $('.status').textContent !== said) problems.push(`${code}: watching again changed the game: "${said}" / "${$('.status').textContent}"`);
      report.rewatched = (report.rewatched ?? 0) + 1;
    }
    if (saved().seat !== who) problems.push(`${code}: wrong seat after opening the link`);
    if (st.winner !== null) {
      const theirs = $('.status').textContent;
      if (!(mine === 'Draw.' && theirs === 'Draw.') && !(mine === 'You won!' && theirs === 'You lost.') && !(mine === 'You lost.' && theirs === 'You won!')) problems.push(`${code}: results disagree: ${mine} / ${theirs}`);
      report.end = `${mine} / ${theirs}`;
      break;
    }
  }
  return report;
}
// A code can name a variation, like 'wh:2'.
window.robot = async (codes = Object.keys(GAMES), most = 40) => {
  const out = [];
  for (const what of codes) {
    const [code, mode] = what.split(':');
    problems.length = 0;
    let r;
    const t = real.now();
    try { r = await match(code, most, mode && +mode); } catch (e) { r = { code, failed: e.message }; }
    if (problems.length) r.problems = [...new Set(problems)].slice(0, 5);
    r.seconds = Math.round((real.now() - t) / 100) / 10;
    out.push(r);
    window.robotReport = out;
  }
  return out;
};
window.robotReady = true;
