# Notchbee QA checklist

This checklist records macOS 26.3 and Xcode 26.6 test results. The replay and reducer coverage uses synthetic fixtures.

| Check | Status | Evidence or remaining check |
| --- | --- | --- |
| Idle, running, done, error and disconnected states | PASS | Reducer tests and synthetic streams covered state transitions, completion, error handling and hover sizing. |
| Approval, sessions, voice and dictating states | PASS | Reducer, backend and controller tests covered state priority, approval queues, sessions and transitions into and out of voice. |
| Hover expand and collapse on a physical notch | PASS | The old 223 × 32 pt frame missed center entry from below. The installed Release expanded from 223 × 42 to 531 × 632 pt on entry from below and returned to compact on exit. Verified with cursor warps, WindowServer bounds and cropped screenshots. |
| Transparent corners and camera exclusion | PASS | Geometry regression test rejects points in the rounded corner, camera housing and outside the compact frame. |
| Transparent corners pass a real click to the app underneath | NEEDS-HUMAN | Click through a rounded corner into a scratch window. Synthetic event posting was unavailable. |
| Idle CPU | PASS | The installed app sampled at 0.0–0.1% CPU after model warm-up with the pointer outside the notch. |
| Sessions list and search, Active/Archived/All | NEEDS-HUMAN | Fixture decoding and archive state passed. Exercise the list, search and filters with scratch rows in the UI. |
| Thread timeline | PASS | Fixture replay and reducer tests covered streaming text and tools, ordering and visibility subscriptions. |
| Composer | PASS | AppKit editor tests covered caret placement and undo. Sent a prompt to a scratch Fake thread and checked the resulting timeline. |
| Composer mic button | PASS | Exercised the controller start/stop wired to the button, partial replacement, permission denial and final editor text. The physical click and mic check is below. |
| New thread | PASS | Sent AppKit clicks to the actual notch panel in a hosted test with the editor focused. The live server ran the first prompt for Codex and Claude and the Thread view received both replies. Both prompts began with a whitespace-only line. Archived and deleted the scratch threads. Physical clicks in the installed Release remain a manual check. |
| Stop thread | PASS | Stopped the scratch run and checked interrupted status and approval withdrawal. |
| Archive and unarchive | PASS | Checked both transitions on the scratch thread and reducer behavior for an open archived thread. |
| Rename | PASS | Renamed the scratch thread and checked the projected title. |
| Delete | PASS | Deleted the scratch thread and checked that the row and selected thread cleared. |
| Thread controls in the live UI | NEEDS-HUMAN | Exercise buttons, confirmation dialogs and the picker flow against a disposable live thread. Integration coverage used a Fake backend. |
| Approve, deny and stale approval | PASS | Fake backend exercised both decisions. Synthetic fixtures covered stale approval, correlated command text and multiple requests. The isolated websocket fixture accepted an approval after reconnect. |
| Approval shortcuts, ⌘↩ and Esc | NEEDS-HUMAN | Check ⌘↩ with pointer over the approval panel and with no composer editing. Check Esc collapses or cancels without approving, while an out-of-scope shortcut reaches the foreground app. |
| Voice command review and manual Send | PASS | Push-to-talk test held the draft in review without sending, then submitted to the scratch backend. Against the live server, routed a `new thread` transcript from a scratch Claude thread, submitted the reviewed draft and received the reply in the Thread view. |
| Speech download, persistence and reuse | PASS | Started with an empty cache. One real pinned download installed 13 files, about 595 MiB, in the 0700 Models directory. Three captures through the production controller and Parakeet with synthesized PCM returned the expected transcript. Captures 2 and 3 reached the audio source in 1.49 ms and 0.37 ms. No model preparation or download recurred. A fresh engine loaded the verified cache without downloading. |
| Cancel during preparation and verify installed files | PASS | Regression tests confirmed the next capture joins the existing job. Relative-path verification accepts a valid compiled bundle through macOS path aliases and rejects tampering or a symlink. |
| Raw dictation | PASS | Mode-selection logic and real Parakeet transcript on fixture audio passed. Live TextEdit insertion is tracked below. |
| Clean dictation | PASS | Tests covered the T3 cleanup request and raw-text fallback for an empty response, failure or timeout. |
| Agent dictation | PASS | Tests covered limiting context and correlating the answer to the dispatched message and run. Live review, Send and Insert Result are tracked below. |
| Clipboard restoration | PASS | Tests covered preserving all items and types, restoring after paste failure, and preserving clipboard changes made during paste. |
| Secure-field refusal | PASS | Tests covered secure role, subrole and Secure Keyboard Entry. |
| Live dictation into TextEdit and physical microphone | NEEDS-HUMAN | Opened a scratch TextEdit document. AX returned -25211 and CGEvent posting permission was unavailable. Exercise Raw insertion, Clean success, Agent review and result insertion, then force clipboard paste and check restoration. Try the mic button and verify a real secure field refuses recording. |
| Settings and hotkeys | NEEDS-HUMAN | Check recorder validation, Raw/Clean/Agent modifier variants, menu show/hide, startup expansion, login item and per-app paste overrides through the UI. |
| Reconnect and resync via fixture | PASS | Isolated replay fixture dropped the websocket with code 1012. Notchpilot reconnected and received and resolved a fresh approval. Reducer tests covered resync. |
| M1 hardware verification | NEEDS-HUMAN | Repeat the live server and CoreML checks on an M1 Mac. This run used an M2. |
| No-notch pill | PASS | Synthetic notchless display test covered anchoring below the menu bar, fitted size and hit-testing. |
| Multi-display and physical no-notch display | NEEDS-HUMAN | One display was present. Attach an external display, move focus between screens and Spaces, and check placement, pill hover and fullscreen. |

## 1.2

| Check | Status | Evidence or remaining check |
| --- | --- | --- |
| 1.2: Mac action approval card | NEEDS-HUMAN | Ask an agent to open a URL. The card reads "Mac action · Open URL", shows the URL in full in a monospaced block, shows the agent's reason on its own line, and Deny and Approve work. A long payload scrolls inside its own block (about 120 pt). In the thread view the whole card is visible, Approve and Deny stay pinned below the block and never scroll away, and the footer grows to about 60% of the panel for it. Check with a long URL or clipboard text and with several pending cards. |
| 1.2: Each built-in action | NEEDS-HUMAN | Approve each once: open app, open URL, reveal in Finder, clipboard read, clipboard write, front app, Finder selection, media control, notification. Check the result in the thread and that turning a built-in off in **Settings → Actions** removes it. |
| 1.2: Shortcuts | NEEDS-HUMAN | **Settings → Actions** lists your Shortcuts and shows the empty state with none. Only ticked Shortcuts can be run, and each run still asks for approval. Before the server settings load (or while disconnected) every control is disabled under a "Loading…" or failure notice with Try again. Toggling one built-in sends only that key. If `shortcuts list` hangs, after 5 s the page shows "Couldn't load your Shortcuts" with Try again and no `shortcuts` process is left running. |
| 1.2: Denied Automation | NEEDS-HUMAN | Deny Notchbee under System Settings → Privacy & Security → Automation, run an action that controls that app, and check the thread shows the notice with **Open Automation settings**. |
| 1.2: Raw AppleScript gating | NEEDS-HUMAN | With Raw AppleScript on (the switch asks for confirmation), Approve stays disabled until the script block is scrolled to its end, or the whole script fits the block, and the card has been on screen for at least 1 second. **Show full script** only enlarges the block (it stays inside its own scroll area) and does not enable Approve by itself. A very long script needs a scroll to the end after expanding. ⌘↵ does nothing, the banner has no Approve button, and the hover row shows Review, not Approve. |
| 1.2: Mac action banners | NEEDS-HUMAN | With the notch hidden, a Mac action banner names the action and says to review it in the notch, and has no Approve button. |
| 1.2: Subagents, Codex | NEEDS-HUMAN | Start a Codex task that spawns helpers. The list shows "N agents", the agents strip appears, a helper opens as a thread, and a message to it is answered. |
| 1.2: Subagents, Claude | NEEDS-HUMAN | With **Subagents** set to Notchbee sessions, Claude's helpers appear as sessions. Switch to Provider's own and check Claude uses its built-in Task agents. |
| 1.2: Promotion | NEEDS-HUMAN | Message a finished provider-native agent: it becomes a Notchbee session and its seed context is hidden on the first message only. Messaging one that is still running shows "This agent is still working. Message it after it finishes." |
| 1.2: Parent status | NEEDS-HUMAN | A parent shows running while a helper runs, then goes idle after the helper ends, also after restarting the app. |
| 1.2: Notch stays open | NEEDS-HUMAN | An open notch stays open when the pointer leaves, and closes on a click outside, the chevron or Esc. Opening Settings from the gear, with the pointer still on the notch, or Check for Updates closes it, and the pointing hand does not stay stuck afterwards. |
| 1.2: Drag into the composer | NEEDS-HUMAN | Drag a file from Finder onto the open notch composer: the notch stays open. A plain click outside still closes it. |
| 1.2: Pointer cursor | NEEDS-HUMAN | The pointing hand shows over session rows, the hover card, buttons, chips, the agents strip, subagent rows, tabs, pills, menus, markdown links and Approve, Deny and Reply. Text fields show the text cursor, and the arrow returns on leaving. |

## Build and installation

- `xcodebuild build` passed.
- `xcodebuild test` passed 10 tests.
- `swift test --package-path NotchpilotCore` passed 41 tests.
- The Release build passed using the requested DerivedData directory. The installed bundle passed strict signature verification and retained hardened runtime and the audio-input entitlement. Notchpilot was left running in Live mode.
