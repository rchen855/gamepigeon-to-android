# Can GamePigeon work in Google Messages?

**No.** An iPhone running the real GamePigeon cannot exchange moves with Google
Messages, and no Android code can change that. The games are not the obstacle:
their format is already understood. The obstacle is that GamePigeon's data only
travels over iMessage, and Apple only lets devices it recognises onto iMessage.

Checked December 2026. Each step says how strong its evidence is.

## The argument

For a move to get from GamePigeon to Google Messages, one of these must be true:

- **A.** The iPhone puts the move into an SMS or RCS message.
- **B.** The Android phone receives iMessages.
- **C.** Something on the iPhone side converts one into the other.

### What a GamePigeon move is

GamePigeon is an iMessage extension. Each turn is an `MSMessage`, Apple's object
for interactive messages. Its `url` property "encodes data to be transmitted with
the message" and is delivered "to the extension running on the recipient's device"
([Apple: MSMessage.url][msurl]).

OpenPigeon, which plays against real GamePigeon, documents the contents
([Integration.md][op]):

```
data:?ver=52&data=<scrambled text>
```

The scrambling reorders characters using a generator seeded only by the text's
length. There is no key. Unscrambled, it is a query string with fields such as
`game`, `sender`, `player1`, `player2`, `winner`, and the moves themselves.

So the whole game rides inside the message. If the bytes reached an Android phone,
they could be read. *Evidence: OpenPigeon's documentation and source. I had no
iPhone to capture a message and confirm it myself.*

### A fails: the data is never put into SMS or RCS

- An `MSMessage` is addressed to the same extension on the other device. SMS and
  RCS have no such thing as an iMessage extension. *(Apple's documentation
  describes the delivery; that it has no SMS/RCS equivalent is my inference.)*
- Guides that describe the Android side agree that nothing playable arrives, just
  fallback text at most ([fone.tips][fone], [Cupie][cupie]). *Weak sources: both
  are SEO-style sites, and neither shows a raw message.*
- rustpush, the open iMessage implementation used by OpenBubbles, refuses the
  combination outright: `panic!("SMS doesn't support balloons!")`
  ([messages.rs line 369][rp]). "Balloon" is the internal name for these messages.

You can check this one: have a friend send you a GamePigeon game while you use
Google Messages, and look at what arrives. If there is no `data:` payload, there is
nothing for any Android app to decode.

### B fails: iMessage needs an Apple device's identity

To receive iMessages a client must register with Apple. The request carries
`validation-data`, which is derived from Apple hardware identifiers
([user.rs line 1104][rpuser]). rustpush gets it in one of two ways: from
identifiers extracted from a real Mac, or from a relay running on an Apple device.

Beeper Mini tried to do without in December 2023. Apple blocked it within days and
said it was stopping "techniques that exploit fake credentials"
([MacRumors][beeper]). Forging identifiers is possible in principle, but Apple can
switch it off whenever it likes and may lock the account, so I did not build on it.

*Evidence: strong. It is in working source code and in Apple's own statement.*

### C fails: it needs an iPhone

A converter would have to run on an Apple device. That is hosting, which you ruled
out. GamePigeon also offers no way for another app to feed it moves that I found.

### Google Messages could not host it either

Even with the data in hand, there is nowhere in Google Messages to plug in:

- I found no public extension or plug-in interface for Google Messages.
- The Android permission for registering as an RCS client is granted only to an app
  that "is a system app AND is in the Default SMS Role" ([AOSP manifest][aosp]). An
  app you install cannot get it.
- What Android does allow is opening the user's SMS app with a message already
  written ([common intents][intents]). Volley is built on that.

Google appears to be working on its own games, code-named "Midnight". They have only
been seen in beta code, are unannounced, and nothing suggests they will talk to
GamePigeon ([Android Authority][midnight]).

## What does work

| | Plays real GamePigeon | In Google Messages | Apple device | Cost |
|---|---|---|---|---|
| **Volley app** (text mode) | No, its own games | Yes | None | Free, no hosting |
| **Volley website** (link mode) | No, its own games | Yes | None | Free static hosting |
| OpenBubbles, self-hosted with a **borrowed Mac** | Yes | No, separate app | Once, for setup | Free |
| OpenBubbles Hosted | Yes | No, separate app | None of yours | $16.99/month, [currently full][ob] |

### The borrowed Mac

This may be what you want if real GamePigeon matters more than Google Messages.
OpenBubbles' site says "one-time access to a Mac **or** an always-online iPhone is
required", and that you can "self-host without your Android number for free"
([openbubbles.app][ob]). So a friend's or school's Mac, used once with permission,
can replace the subscription.

The catches: friends message your Apple Account email and not your phone number, it
lives in OpenBubbles and not Google Messages, and Apple could still break it. I have
not tested it.

## Doing it with no hosting at all

| Idea | Result |
|---|---|
| Run the website from the phone | The friend's phone cannot normally reach yours |
| Send the game as an HTML file | iPhone previews it without running scripts ([Broadcom][html], [Hostsmith][html2]) |
| Forge an Apple device identity | Faking credentials to a service that has refused them; Apple blocks it. Not attempted |
| Simulate an iPhone on Android | It would still need an Apple identity to join iMessage, so it fails at B |
| Make an iPhone app | Needs Apple's developer programme, and the friend has to install it |
| **Play by plain text** | **Works on paper and in tests: an iPhone can always send and receive texts** |

Text mode is the last one. The Android app holds the game and the rules, sends the
board as emoji, and reads the number that comes back. It uses Android's notification
access, so it does not care whether the chat is SMS or RCS. *I have not run it on a
phone: that Google Messages puts the sender, text and Reply button in its
notification in the standard way is an assumption to check first.*

## Why link mode looks the way it does

GamePigeon's useful idea is that **the message is the game**: no server, no account.
Volley keeps that and changes the container, from an iMessage-only object to a web
link, which every messaging app can carry.

- The link holds the list of moves. The receiving phone replays them through the
  same rules and rejects anything illegal.
- The moves sit after `#`, which browsers do not send to the web server.
- Early turns fit in one 160-character SMS. Long matches and word games take a few
  parts, so it works without RCS but is better with it.

OpenPigeon's code was read for research only. Its licence forbids using it in a
competing app, so nothing from it, or from GamePigeon, is used here.

[html]: https://knowledge.broadcom.com/external/article/421252/unable-to-open-isolated-html-attachments.html
[html2]: https://hostsmith.net/blog/open-html-file-on-iphone/
[msurl]: https://developer.apple.com/documentation/messages/msmessage/url
[op]: https://github.com/OpenBubbles/openpigeon/blob/aeade0ee61e76ad6086cb8334821e6b02d925721/Integration.md
[rp]: https://github.com/OpenBubbles/rustpush/blob/b3c96c23e1aae78d1229ebaccb12027624f1eaff/src/imessage/messages.rs#L369
[rpuser]: https://github.com/OpenBubbles/rustpush/blob/b3c96c23e1aae78d1229ebaccb12027624f1eaff/src/ids/user.rs#L1104
[beeper]: https://www.macrumors.com/2023/12/10/apple-confirms-it-shut-down-beeper-mini/
[aosp]: https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/core/res/AndroidManifest.xml
[intents]: https://developer.android.com/guide/components/intents-common
[midnight]: https://www.androidauthority.com/google-messages-in-app-gaming-3735732/
[ob]: https://openbubbles.app/
[fone]: https://fone.tips/imessage-games-on-android/
[cupie]: https://cupie.app/tools/gamepigeon-for-android
