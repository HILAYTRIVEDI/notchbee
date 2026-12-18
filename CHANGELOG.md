# Changelog

Notable changes to Notchbee. Versions follow [Semantic Versioning](https://semver.org).

## Unreleased

### Added

- Approval cards show where the agent is working: the repository, branch and, for a linked git worktree, its name, so two checkouts of one repository can be told apart. Terminal agents get this too, read from the folder's `.git` without running git.
- Risk tags on approval cards: **Safe** for reads, searches and test, lint or build runs, **Review** for anything that changes files, installs or commits, and **Risky** for deletes, force-pushes, hard resets, `sudo`, piping a download into a shell and database changes. Notchbee works this out on your Mac from the tool and the command. The tag is advice and approves nothing.
- "Always allow" rules. After you approve the same command in the same folder twice, its card offers **Always allow in <folder>**. From then on Notchbee approves that exact command, for that tool, in that folder, without asking. Risky commands and Mac actions never get a rule.
- **Settings → Approval rules** lists your rules and removes them. Rules are saved on your Mac in `approval-rules.json`.

### Changed

- Notchbee now runs on macOS 15 Sequoia and later, down from macOS 26. On macOS 15, dictation uses the on-device Parakeet model without the Apple Speech fallback, and the resolve toast's checkmark doesn't animate.

## 1.3.0 — 2026-12-15

### Added

- Outside agents: Claude Code and Codex sessions that you start in a terminal or an IDE now appear in the notch. You can see their prompts and tool calls, and answer their permission requests there. If Notchbee isn't running, or you don't answer, the agent asks in its own UI as before.
- **Settings → Outside agents**: connect or disconnect the hooks for Claude Code and Codex, and copy the command that adds Notchbee's MCP server.
- Session tags. Make your own tags, each with a colour, and give a session one from its right-click menu, its thread menu, or the New session screen. The sessions list groups sessions under collapsible tag headers, each showing a count and whether anything inside needs you. Untagged sessions come last. Chips beside the search filter the list to one tag, and so does typing `#name` in the search. A header's menu can resolve or archive every session under it. The collapsed notch names the tag, for example "Client A · Claude needs approval".
- **Settings → Tags**: create, rename, recolour, reorder and delete tags. Deleting a tag leaves its sessions untagged. Tags are saved on your Mac in `session-tags.json`.
- A `notchbee` command-line tool inside the app, with `setup`, `status`, `notify`, `ask` and `mcp`. The MCP server gives any agent `notch_status`, `notch_notify` and `notch_ask`.
- Website: docs pages at [notchbee.vercel.app/docs](https://notchbee.vercel.app/docs) and a new launch video.

### Fixed

- The notch kept glowing for a terminal session after you resolved it, after you interrupted its turn with Esc, or after a status line arrived once the turn had ended. Resolved sessions no longer light the notch, Claude Code's idle prompt now ends an interrupted turn, and status lines no longer mark a session as running.

### Security

- Outside agents connect through a Unix socket that only your user can open (folder `0700`, socket `0600`, with the client's user checked on every connection). No network port is opened.

## 1.2.0 — 2026-12-02

### Added

- Mac actions: agents can ask to open apps and links, reveal files in Finder, read or write the clipboard, see the front app and your Finder selection, control media, show notifications, and run the Shortcuts you allow. Every action waits for your approval in the notch, and the approval card shows exactly what will run.
- **Settings → Actions**: a master switch, a toggle for each built-in action, a list of your Shortcuts to allow, an off-by-default **Raw AppleScript** switch, and the subagents choice below.
- Subagents as sessions: each helper an agent starts is its own session that you can open and message. Sessions with helpers show "N agents" in the list and an agents strip in the thread, and you can message any agent, including Claude's and Codex's own, which Notchbee turns into a session on your first message once it has finished.
- A notice with an **Open Automation settings** button when macOS blocks an action from controlling an app, and a clear message when you message a built-in agent that is still working.

### Changed

- The notch stays open until you click outside it, press the chevron or press Esc. Moving the pointer away no longer closes it.
- Clicking anywhere on a session row opens it.
- Subagents now default to Notchbee sessions, so Claude's built-in Task and Agent subagents are replaced by Notchbee sessions. To switch back, choose **Provider's own (Claude/Codex built-in)** under **Settings → Actions → Subagents**.
- The Automation permission is asked by macOS the first time an action controls another app. Notchbee builds are ad-hoc signed, so macOS may ask again after each update.

### Fixed

- Hovering clickable areas showed a text cursor instead of the pointing hand. Buttons, rows and chips now show the pointing hand, and text fields keep the text cursor.
- Dragging a file from Finder to the composer no longer closes the notch when the drag starts outside it. It closes on release, and only after a plain click.
- Opening Settings or the update window closes the open notch, even while the pointer is still on it.
- A session no longer stays "running" because of a subagent the engine never closed, or one left over from before the engine restarted.
- The context block that seeds a promoted agent is hidden only on its first message.
- Sessions with many agents stay fast when the list refreshes.

### Security

- Approval for a Mac action always shows the full payload, verbatim and scrollable, and keeps the agent's reason apart from it. Banners and ⌘↵ never approve a Mac action.
- Raw AppleScript is off by default, asks for confirmation to enable, and can be approved only after you have scrolled to the end of the script or opened it in full.

## 1.1.0 — 2026-11-30

### Added

- Attachments in the composer: drag files onto the notch, paste an image or files copied in Finder with ⌘V, or use the paperclip. Attachments work for new sessions and replies, and sent attachments show in the thread.
- macOS notifications when an agent needs approval, asks a question, finishes or fails while the notch alert isn't visible, for example behind a full-screen app. Approval banners show the tool and a command preview. The **Approve** button requires authentication. Each event type can be turned off in **Settings → Notifications**, which also has a **Send Test** button.
- Usage in the notch: one pill per provider with the percentage left on its tightest subscription limit. Hover for Session and Weekly bars with reset times; click to open **Settings → Usage**.

### Changed

- Provider spend budgets, such as Claude's extra-usage budget, are shown separately from subscription limits on the Usage page.
- The Sounds settings say "session" instead of "thread", matching the rest of the app.

### Fixed

- **Settings → Notifications** explains when macOS has blocked notifications and links to System Settings.

## 1.0.1 — 2026-11-26

### Changed

- Added the app icon: the notch with its glowing edge and a bee. The disk image uses it as its volume icon.

## 1.0.0 — 2026-11-26

First public release.

### Added

- Notch panel with live status for every agent session: running, waiting for you, or finished.
- Full threads with streaming replies, folded work logs, plans, to-dos and diffs.
- New sessions in a scratch space or any project, with provider, model and permission mode chosen up front. **Open folder…** adds any folder as a project.
- Model switching mid-thread and provider `/` commands and skills in the composer.
- Tool approvals in the notch, accepted with ⌘↵.
- Workspace actions: branch status and switching, commit, open a pull request, open in editor.
- Usage page with provider quotas and spend, read locally.
- On-device dictation with Core ML speech models and an Apple Speech fallback, dictation into any app (⌃⌘J) and voice commands (⌃⌥⌘V).
- Providers: Codex, Claude (Agent SDK), Cursor (SDK), OpenCode, and Grok, Antigravity, Kiro, Pi, Muse and fx through the Agent Client Protocol.
- Bundled local engine, a patched fork of T3 Code 0.1.9, listening only on loopback behind a one-time secret.
- Sparkle updates from GitHub Releases.

### Privacy

- No telemetry, analytics or crash reporting. A build-time check blocks reporting code in the engine.
- The Claude and Cursor SDKs are downloaded only after consent, verified against pinned SHA-512 hashes and installed unmodified.

### Known limitations

- Builds are ad-hoc signed and not notarized. macOS asks you to approve the first launch.
- Apple Silicon and macOS 26 or later only.
