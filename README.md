# Volley

GamePigeon-style games between Android and iPhone, played through Google Messages.
No Apple device, server, account or subscription.

It does **not** connect to GamePigeon itself. That turned out to be impossible
without an Apple device; [FEASIBILITY.md](FEASIBILITY.md) has the evidence and the
alternatives.

## How a turn works

1. Open Volley, pick a game, make your move.
2. Tap **Send in Messages**. Google Messages opens with the text already written.
   Press send.
3. Your friend taps the link, watches your move, plays theirs, and sends it back.
   They need nothing installed.

Games: Cup Pong, Four in a Row, Chess, Checkers, Reversi, Dots & Boxes, Mancala, Gomoku.

## Put it online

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
| `docs/app.js` | Screens, saved games, sending |

To add a game, add it to `GAMES` in `games.js` and draw it in `boards.js`, then give
it a line in `HOW` and `DEMO` in `app.js`. Don't change the rules or key of a game
people are already playing: old links are replayed through the current rules.

## Limits

- Both players have to trust each other a little. Illegal moves are refused, but
  someone determined could forge a perfect Cup Pong throw.
- Games with secrets, such as Sea Battle, would need extra work, because the link
  contains everything.
- Saved games live in the browser. If you clear it, reopen the latest link.
