import AppKit
import NotchpilotCore
import SwiftUI

/// Settings → Actions: what agents may do on this Mac, and how they start subagents.
struct ActionsSettingsPage: View {
    let model: ServerSettingsModel
    @State private var userShortcuts: [String] = []
    @State private var shortcutsState: ShortcutsLoad = .loading
    @State private var confirmingRawScript = false

    private enum ShortcutsLoad: Equatable { case loading, loaded, failed(String) }

    private static let builtins: [(key: String, title: String, help: String)] = [
        ("open_app", "Open apps", "Launch or switch to an app."),
        ("open_url", "Open links", "Open a web address in your default browser."),
        ("reveal_in_finder", "Reveal in Finder", "Show a file or folder in Finder."),
        ("clipboard_get", "Read the clipboard", "Send what you last copied to the agent."),
        ("clipboard_set", "Write to the clipboard", "Put text on your clipboard."),
        ("frontmost_app", "See the front app", "Tell the agent which app and window title are in front."),
        ("finder_selection", "See Finder selection", "Tell the agent which files are selected in Finder."),
        ("media_control", "Control media", "Play, pause, skip and change volume."),
        ("notify", "Show notifications", "Post a notification on your Mac."),
    ]

    private var mac: [String: WireValue] {
        if case .object(let fields) = model.settings.values["macActions"] { return fields }
        return [:]
    }

    private var enabled: Bool {
        if case .bool(let value) = mac["enabled"] { return value }
        return true
    }

    private var rawScript: Bool {
        if case .bool(let value) = mac["rawAppleScript"] { return value }
        return false
    }

    private func builtinEnabled(_ key: String) -> Bool {
        if case .object(let fields) = mac["builtins"], case .bool(let value) = fields[key] { return value }
        return true
    }

    private var allowedShortcuts: [String] {
        if case .array(let values) = mac["shortcuts"] {
            return values.compactMap { if case .string(let name) = $0 { name } else { nil } }
        }
        return []
    }

    private var subagentMode: String {
        if case .object(let fields) = model.settings.values["subagents"], case .string(let mode) = fields["mode"] { return mode }
        return "sessions"
    }

    /// Always sends the whole `macActions` object: builtins merge per key and the shortcut list replaces.
    private func update(enabled: Bool? = nil, builtin: (String, Bool)? = nil, shortcuts: [String]? = nil, rawScript: Bool? = nil) {
        var builtins: [String: WireValue] = [:]
        for item in Self.builtins { builtins[item.key] = .bool(builtinEnabled(item.key)) }
        if let builtin { builtins[builtin.0] = .bool(builtin.1) }
        model.set("macActions", .object([
            "enabled": .bool(enabled ?? self.enabled),
            "builtins": .object(builtins),
            "shortcuts": .array((shortcuts ?? allowedShortcuts).map { .string($0) }),
            "rawAppleScript": .bool(rawScript ?? self.rawScript),
        ]))
    }

    var body: some View {
        SettingsPage(title: "Actions", subtitle: "What agents can do on your Mac, and how they start helpers.") {
            SettingsSection(
                title: "Mac actions",
                footer: "Every action needs your approval in the notch each time it runs. Nothing runs on its own."
            ) {
                SettingsRow(title: "Let agents ask to do things on this Mac",
                            help: "Open apps and links, read the clipboard, run Shortcuts and more.", showsDivider: false) {
                    Toggle("Mac actions", isOn: Binding(get: { enabled }, set: { update(enabled: $0) }))
                        .labelsHidden().toggleStyle(.switch).controlSize(.small).clickableCursor()
                }
            }

            SettingsSection(title: "Built-in actions") {
                ForEach(Array(Self.builtins.enumerated()), id: \.element.key) { index, item in
                    SettingsRow(title: item.title, help: item.help, showsDivider: index < Self.builtins.count - 1) {
                        Toggle(item.title, isOn: Binding(get: { builtinEnabled(item.key) }, set: { update(builtin: (item.key, $0)) }))
                            .labelsHidden().toggleStyle(.switch).controlSize(.small).clickableCursor()
                    }
                }
            }
            .disabled(!enabled)
            .opacity(enabled ? 1 : 0.5)

            shortcutsSection
                .disabled(!enabled)
                .opacity(enabled ? 1 : 0.5)

            SettingsSection(
                title: "Advanced",
                footer: "Raw AppleScript can do almost anything on your Mac. When an agent asks to run a script, you must read all of it before you can approve."
            ) {
                SettingsRow(title: "Raw AppleScript",
                            help: "Let an agent write and run its own AppleScript, after you approve it. Off by default.",
                            showsDivider: false) {
                    Toggle("Raw AppleScript", isOn: Binding(get: { rawScript }, set: { value in
                        if value { confirmingRawScript = true } else { update(rawScript: false) }
                    }))
                    .labelsHidden().toggleStyle(.switch).controlSize(.small).clickableCursor()
                }
            }
            .disabled(!enabled)
            .opacity(enabled ? 1 : 0.5)

            SettingsSection(
                title: "Subagents",
                footer: "Choose how agents hand work to helpers. Switch back to the provider's own if you prefer Claude's or Codex's built-in behavior."
            ) {
                SettingsRow(title: "Subagents",
                            help: subagentMode == "sessions"
                                ? "Each helper is its own \(Product.name) session you can open and message."
                                : "Helpers are the provider's built-in ones. They can't be messaged until they finish.",
                            showsDivider: false) {
                    Picker("Subagents", selection: Binding(get: { subagentMode }, set: { model.set("subagents", .object(["mode": .string($0)])) })) {
                        Text("\(Product.name) sessions (can be messaged)").tag("sessions")
                        Text("Provider's own (Claude/Codex built-in)").tag("provider")
                    }
                    .labelsHidden().frame(width: 280).clickableCursor()
                }
            }

            SettingsSection(title: "macOS permission") {
                SettingsRow(
                    title: "Automation",
                    help: "The first time an action controls another app, macOS asks to allow \(Product.name). If you said no, or macOS asks again after an update, change it in System Settings.",
                    showsDivider: false
                ) {
                    Button("Open Automation settings") { Self.openAutomationSettings() }.clickableCursor()
                }
            }
            SettingsStatusLine(model: model)
        }
        .task { await loadShortcuts() }
        .alert("Allow raw AppleScript?", isPresented: $confirmingRawScript) {
            Button("Allow", role: .destructive) { update(rawScript: true) }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("An agent will be able to ask to run any AppleScript it writes. You still approve each script, and you must read all of it first. Only turn this on if you are comfortable reviewing scripts.")
        }
    }

    private var shortcutsSection: some View {
        let names = (userShortcuts + allowedShortcuts.filter { !userShortcuts.contains($0) })
        return SettingsSection(
            title: "Shortcuts",
            footer: "Tick the Shortcuts agents may ask to run. Each run still needs your approval."
        ) {
            switch shortcutsState {
            case .loading:
                SettingsRow(title: "Loading your Shortcuts…", showsDivider: false) { ProgressView().controlSize(.small) }
            case .failed(let message):
                SettingsRow(title: "Couldn't list your Shortcuts", help: message, showsDivider: false) {
                    Button("Try again") { Task { await loadShortcuts() } }.clickableCursor()
                }
            case .loaded where names.isEmpty:
                SettingsRow(title: "No Shortcuts yet",
                            help: "Create one in the Shortcuts app and it will appear here.", showsDivider: false) {
                    Button("Open Shortcuts") {
                        NSWorkspace.shared.open(URL(fileURLWithPath: "/System/Applications/Shortcuts.app"))
                    }.clickableCursor()
                }
            case .loaded:
                ForEach(Array(names.enumerated()), id: \.element) { index, name in
                    SettingsRow(title: name, help: userShortcuts.contains(name) ? nil : "Not found in your Shortcuts",
                                showsDivider: index < names.count - 1) {
                        Toggle(name, isOn: Binding(
                            get: { allowedShortcuts.contains(name) },
                            set: { on in
                                var list = allowedShortcuts.filter { $0 != name }
                                if on { list.append(name) }
                                update(shortcuts: list)
                            }
                        ))
                        .labelsHidden().toggleStyle(.switch).controlSize(.small).clickableCursor()
                    }
                }
            }
        }
    }

    private func loadShortcuts() async {
        shortcutsState = .loading
        let result = await Task.detached(priority: .userInitiated) { Self.listShortcuts() }.value
        switch result {
        case .success(let names):
            userShortcuts = names
            shortcutsState = .loaded
        case .failure(let error):
            shortcutsState = .failed(error.message)
        }
    }

    private struct ListFailure: Error { let message: String }

    /// Runs `/usr/bin/shortcuts list` off the main thread.
    private nonisolated static func listShortcuts() -> Result<[String], ListFailure> {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/bin/shortcuts")
        process.arguments = ["list"]
        let output = Pipe()
        process.standardOutput = output
        process.standardError = Pipe()
        do { try process.run() } catch { return .failure(.init(message: "The Shortcuts tool could not be started.")) }
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else {
            return .failure(.init(message: "macOS could not list your Shortcuts."))
        }
        let names = String(decoding: data, as: UTF8.self).split(whereSeparator: \.isNewline)
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        return .success(names.sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending })
    }

    static func openAutomationSettings() {
        guard let url = URL(string: UserNotice.automationSettingsURL) else { return }
        NSWorkspace.shared.open(url)
    }
}
