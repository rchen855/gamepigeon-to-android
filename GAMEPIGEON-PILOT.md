# Test GamePigeon interoperability on Linq Hobby for $0

**Proposal for review.** Can an Android player and an iPhone friend finish one game of Four in a Row in the original GamePigeon extension? Either player can start. Both must be able to take turns. No live exchange has been verified.

**Start with step 1.** Confirm that Linq permits this use on Hobby before writing integration code.

## What the players would do

1. The Android player opens Volley, signs in if needed, and picks Four in a Row.
2. Volley offers a short invitation with a shared game number and a one-time code. The player shares it through a channel they already use.
3. The iPhone friend texts the code to that number in Apple Messages. This starts the conversation. The proposed service replies with a playable GamePigeon invitation.
4. The friend moves in GamePigeon. The Android player opens the match in Volley and plays the next turn. They continue until both see the same result.

The iPhone friend would play in a separate conversation with the game number. The Android player would keep their existing phone number. They would need no Apple account, keyboard setup, notification access, or extra messaging app. The friend would need no browser or new app beyond GamePigeon.

This proposal changes one assumption in [the feasibility review](FEASIBILITY.md). A provider would handle iMessage and could operate Apple hardware. Neither the Android player nor the Volley team would run it. The existing [text and link modes](README.md) would keep working without a provider.

## 1. Verify the free plan before building

[Linq's CLI page](https://linqapp.com/cli) lists a free shared line for personal projects. Its [pricing FAQ](https://linqapp.com/pricing) limits Hobby to 20 lifetime contacts and lists no outbound messaging. The proposed flow assumes a reply is possible after a friend texts first. Confirm that assumption.

[Linq's app card guide](https://docs.linqapp.com/channel/imessage/guides/messaging/imessage-apps/) requires an iMessage extension you own. Volley does not own GamePigeon. The [OpenPigeon example](https://github.com/time-attack/OpenPigeon/blob/86c649174f3521d79a7c7eda58725c99286804b7/examples/linq-express-bot.ts) skips incoming invitations and sends unchanged game state. It does not establish Hobby eligibility or a playable return turn.

Ask Linq for a written answer to each question. Record the date and a public source or redacted answer.

- [ ] Can a Hobby line reply to an incoming text with an interactive iMessage app card? How does the shared line route a new contact to our project?
- [ ] Does Linq permit and support exchanges with the original GamePigeon extension, App Store ID 1124197642? Does its publisher need to authorize this use?
- [ ] Can Hobby receive the next move as structured app data and return a legal move to the same match? Which identifiers remain stable across turns?
- [ ] Can two testers complete a match without a card on file, paid trial, temporary credits, paid hosting, or a plan upgrade?

**Stop if any required capability costs money or lacks permission.** Mark unanswered questions as blocked. Never use another publisher's credentials or claim ownership of its extension. Keep the existing Volley modes available.

## 2. Prove one round trip on a test line

Proceed only after step 1 passes. Use one consenting iPhone tester with GamePigeon installed. Explain that the test uses one lifetime contact. Use a developer machine for the first test.

1. Activate the free Hobby line through the [official CLI](https://linqapp.com/cli). Verify the plan and billing status. Keep provider credentials on the developer machine.
2. Have the tester send the code first. Verify that the correct project receives the message. Confirm that a plain reply reaches that conversation.
3. Use the provider-approved method to reply with a Four in a Row invitation. Have the tester tap it. Verify that the original GamePigeon extension opens a playable board.
4. Ask the tester to play a column. Check that the incoming event identifies the match and contains enough state to reconstruct that move.
5. Use [Volley's rules](docs/games.js) to validate the move and choose a legal reply. Return the reply through the approved method. Have the tester reopen the game and play again.
6. Compare the board and next player after each move. Stop if a turn creates a blank board, opens a browser, or only shows a preview.

If the friend must send the game first, test that route only if Linq documents how to continue it. [Linq's update method](https://docs.linqapp.com/channel/imessage/api/resources/messages/methods/update_app_card/) rejects incoming cards as update targets. One working direction is enough.

## 3. Build the smallest integration after the round trip passes

| Order | Work | How to check it |
| --- | --- | --- |
| 1 | Add a separate service for the provider connection. Verify incoming event signatures before processing messages. Keep credentials out of the app and repository. | Reject an invalid signature. Process a repeated event only once. |
| 2 | Bind each invitation to the expected friend and Android account. Expire unused codes after ten minutes. Consume each code once. | Send two invitations to the same friend. Accept them in reverse order. Reject a wrong sender or reused code. |
| 3 | Store the provider line, conversation, match identifier, players, and last accepted turn together. Require a matching account for every move. | Reopen two games with the same friend. A late reply must update only its own match. |
| 4 | Translate approved game state into moves for `GAMES.c4`. Validate with `play` and rebuild with `replay` in [docs/games.js](docs/games.js). Keep the existing link format unchanged. | Check column order, player order, full columns, wins, and draws against agreed test positions. |
| 5 | Add an optional game inbox to [Android](android/). Show whose turn it is, the board, and whether a move is pending. Refresh on open. | Deny notification access and reopen Volley. The correct board must appear without reading Google Messages. |
| 6 | Add tests under [test](test/) and run `npm test`. Keep live tests separate from the default test suite. | Run the suite without credentials. Check that the current text and link modes still work. |

## 4. Record the result for reviewers

Complete one real match. Close and reopen Volley halfway through. Compare the final boards and winner on both phones. Confirm the total cost again.

| Evidence | Result |
| --- | --- |
| Hobby eligibility and permission to use GamePigeon | Unconfirmed |
| First sender, app versions, and setup steps | Untested |
| Playable invitation and two-way moves in the same match | Untested |
| Correct board after reopening and matching final result | Untested |
| Total cost to the team and both players | Unverified |

Post only redacted results. Omit phone numbers, codes, tokens, message contents, and game URLs. A successful personal test would still leave the 20-contact limit in place. Review that limit before proposing a public release.
