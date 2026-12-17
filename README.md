# Volley

GamePigeon-style games between Android and iPhone, played through Google Messages.
No Apple device, server, account or subscription.

It does **not** connect to GamePigeon itself. That turned out to be impossible
without an Apple device; [FEASIBILITY.md](FEASIBILITY.md) has the evidence and the
alternatives.

There are two ways to play:

| | Android app (text mode) | Website (link mode) |
|---|---|---|
| Hosting | None | Any static host |
| What the iPhone needs | Nothing. They reply to a text | A browser |
| Games | Four in a Row, Checkers, Reversi, Mancala | All 25 |

## Android app

Your friend gets the board as a text and answers with a number:

```
Four in a Row - you are 🔵
1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣
⚪⚪⚪⚪⚪⚪⚪
⚪⚪⚪⚪⚪⚪⚪
⚪⚪⚪⚪⚪⚪⚪
⚪⚪⚪⚪⚪⚪⚪
⚪⚪⚪🔵⚪⚪⚪
⚪⚪🟠🟠⚪⚪⚪
Reply with a column, 1 to 7.
```

Build it with `python android/build.py`. That needs JDK 17 and the Android SDK's
platform 35 and build-tools 35 (set `ANDROID_HOME`). The result is
`android/out/volley.apk`. Keep `android/volley.keystore`: updates must be signed
with the same key.

On the phone:

1. Copy the APK over, open it and allow the install.
2. In Volley, tap **Open settings** and turn on notification access. If Android
   calls it a restricted setting: App info > three dots > Allow restricted settings.
3. Make a move, type your friend's name exactly as Google Messages shows it, then
   **Open in Messages** and press send.

When they reply, Volley reads the move from the Google Messages notification. If
their chat is open on screen Android shows no notification, so type the move in.

The app has no internet permission. It stores texts only from people you are
playing, and only until it has checked them for a move.

## Website: how a turn works

1. Open Volley, pick a game, make your move.
2. Choose your friend, add your own number once, and tap **Send**. Google Messages
   opens with the text already written. Press send.
3. The link is meant to show in the chat as a card with that game's name and picture.
   Your friend taps it, watches your move and plays theirs.
4. They tap **Send**. Because your number came in the link, their Messages opens on
   your conversation with the reply ready.

Your number is optional. It sits in the part of the link browsers do not send to the
web server, but anyone the link is forwarded to can read it.

The games:

- **Aim and shoot:** 8 Ball, 9 Ball, Cup Pong, Darts, Archery, Basketball, Mini Golf, Tanks, Knockout, Shuffleboard, Paintball
- **Words and cards:** Word Hunt, Anagrams, Word Bites, 20 Questions, Crazy 8
- **Boards:** Chess, Checkers, Reversi, Four in a Row, Mancala, Dots & Boxes, Sea Battle, Filler, Gomoku

Some have variations to pick before the first move: four Word Hunt maps, six or seven
letters in Anagrams, three sizes of Sea Battle and Dots & Boxes, Avalanche and mixed
starts in Mancala, and Checkers without forced jumps.

These are new versions written for Volley. The rules follow the familiar games, but
details such as physics, scoring and timing will differ from GamePigeon's.

## Put the website online

The link has to point somewhere both phones can reach. Any static host works. On
GitHub Pages:

1. Push this repository. On a free GitHub plan it must be public for Pages to work.
2. Settings > Pages > Deploy from a branch > `main`, folder `/docs`.
3. Open `https://rchen855.github.io/gamepigeon-to-android/` on your phone.
4. Optional: in Chrome's menu, choose **Add to Home screen**, then **Install**.

Hosting elsewhere? Change the `og:image` address in `docs/index.html`.

## Develop

```
npm start           # http://localhost:8123
npm test            # rules, links and text replies
npm run playtest    # a robot plays through the real screens
```

| File | Job |
|---|---|
| `docs/games.js` | List of games, and the rules of the first eight |
| `docs/modes.js` | Variations, carried by the first letter of a game's id |
| `docs/hints.js` | Previews under the finger, dart finishes, looking back |
| `docs/solver.js` | Finds the words nobody spotted |
| `docs/rules-action.js`, `rules-more.js` | Rules of the rest |
| `docs/play-action.js`, `play-more.js` | Their screens and controls |
| `docs/fx.js` | Sound, animation and aiming |
| `docs/words.txt` | Words of 3 to 10 letters from ENABLE, a public-domain list |
| `docs/link.js` | Packs a game into a link, checks links that arrive |
| `docs/boards.js` | Draws the first eight boards |
| `docs/text.js` | Draws boards as text, reads replies |
| `docs/app.js` | Screens, saved games, sending |
| `android/` | The app: shows `docs/` and talks to Google Messages |

The cards are made by `python tools/cards.py`: open http://localhost:8124/cards and wait
for "Done". Run it again after changing a board or `docs/index.html`. If you host
somewhere else, give it the address: `python tools/cards.py https://your.site/`.

For the robot, open http://localhost:8125/robot, run `robot()` in the browser console, and
read `robotReport` when it is finished. `robot(['p8'], 100)` plays one game for longer, and
`robot(['wh:2'])` plays a game's third variation.

To add a game: write its rules and list it in `GAMES` (`games.js`), draw it in one of the
`play-` files, put it on a shelf in `app.js`, and add it to `NAMES` in `tools/cards.py`
and `GAME_PAGES` in `sw.js`.

Two rules for rules:

- Both phones replay every move and must agree exactly. Use only `+ - * /` and
  `Math.sqrt` in physics, and take randomness from the seed. `npm test` checks this.
- Once people are playing, don't change a game's rules, the order of
  its variations or its two-letter code. Links
  are replayed through the current rules.

## Limits

- Both players have to trust each other a little. Illegal moves are refused, but the
  link holds everything, so someone determined could read a hidden fleet or fake a
  perfect shot or a high word score.
- Long matches make long links. Without RCS, a long game of pool can take several
  SMS parts per turn.
- Saved games live in the browser. If you clear it, reopen the latest link.
