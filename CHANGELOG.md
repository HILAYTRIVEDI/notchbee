# Changelog

Notable changes to Notchbee. Versions follow [Semantic Versioning](https://semver.org).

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
