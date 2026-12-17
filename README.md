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
| Games | Four in a Row, Checkers, Reversi, Mancala | Those, plus Cup Pong, Chess, Dots & Boxes, Gomoku |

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
2. Tap **Send in Messages**. Google Messages opens with the text already written.
   Press send.
3. Your friend taps the link, watches your move, plays theirs, and sends it back.
   They need nothing installed.

Games: Cup Pong, Four in a Row, Chess, Checkers, Reversi, Dots & Boxes, Mancala, Gomoku.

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
npm start    # http://localhost:8123
npm test
```

| File | Job |
|---|---|
| `docs/games.js` | Rules. No screen code, fully deterministic |
| `docs/link.js` | Packs a game into a link, checks links that arrive |
| `docs/boards.js` | Draws boards |
| `docs/text.js` | Draws boards as text, reads replies |
| `docs/app.js` | Screens, saved games, sending |
| `android/` | The app: shows `docs/` and talks to Google Messages |

To add a game, add it to `GAMES` in `games.js` and draw it in `boards.js`, then give
it a line in `HOW` and `DEMO` in `app.js`. Don't change the rules or key of a game
people are already playing: old links are replayed through the current rules.

## Limits

- Both players have to trust each other a little. Illegal moves are refused, but
  someone determined could forge a perfect Cup Pong throw.
- Games with secrets, such as Sea Battle, would need extra work, because the link
  contains everything.
- Saved games live in the browser. If you clear it, reopen the latest link.
