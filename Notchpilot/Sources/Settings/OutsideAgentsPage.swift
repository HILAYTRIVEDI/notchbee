import AppKit
import NotchpilotCore
import SwiftUI

/// Settings → Outside agents: lets Claude Code and Codex running in a terminal or an IDE show up in the notch,
/// ask for approvals there, and use the notch tools over MCP.
struct OutsideAgentsPage: View {
    let hub: ExternalAgentHub?
    @AppStorage(ExternalAgentHub.enabledKey) private var enabled = true
    @State private var connected: [HookInstaller.Agent: Bool] = [:]
    @State private var message: String?
    @State private var copied: String?

    /// The `notchbee` tool inside this app. Hooks and MCP configs point at it, so they follow the app if it moves
    /// only after Connect is pressed again.
    private var tool: String? {
        let path = Bundle.main.bundleURL.appending(path: "Contents/Helpers/notchbee").path
        return FileManager.default.isExecutableFile(atPath: path) ? path : nil
    }

    var body: some View {
        SettingsPage(title: "Outside agents",
                     subtitle: "Claude Code and Codex sessions you start in a terminal or an IDE.") {
            SettingsSection(title: "Bridge", footer: statusText) {
                SettingsRow(title: "Show outside agents in the notch",
                            help: "Their sessions, what they do, and their approval requests. Only apps you run can connect.",
                            showsDivider: false) {
                    Toggle("Show outside agents in the notch", isOn: $enabled)
                        .labelsHidden().toggleStyle(.switch).controlSize(.small).clickableCursor()
                }
            }
            SettingsSection(title: "Hooks", footer: "Connecting adds Notchbee's hooks to the agent's own settings file and keeps a backup beside it. Your other hooks stay as they are.") {
                ForEach(Array(HookInstaller.Agent.allCases.enumerated()), id: \.element) { index, agent in
                    hookRow(agent, showsDivider: index < HookInstaller.Agent.allCases.count - 1)
                }
            }
            SettingsSection(title: "Notch tools (MCP)", footer: "Gives an agent notch_status, notch_notify and notch_ask. Run the command once in a terminal.") {
                mcpRow("Claude Code", command: tool.map { "claude mcp add --scope user notchbee -- \(HookInstaller.shellQuote($0)) mcp" })
                mcpRow("Codex", command: tool.map { "codex mcp add notchbee -- \(HookInstaller.shellQuote($0)) mcp" })
                mcpRow("Other agents", command: tool.map { "\(HookInstaller.shellQuote($0)) mcp" }, showsDivider: false)
            }
            if let message {
                Label(message, systemImage: "exclamationmark.triangle.fill")
                    .font(.system(size: 11.5)).foregroundStyle(T3.warning)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .onAppear(perform: refresh)
        .onChange(of: enabled) { hub?.startIfEnabled() }
    }

    private var statusText: String {
        switch hub?.status {
        case .listening: "Listening for agents."
        case .failed(let reason): "Not listening: \(reason)"
        case .off, nil: "Off. Outside agents use their own prompts."
        }
    }

    private func hookRow(_ agent: HookInstaller.Agent, showsDivider: Bool) -> some View {
        let isConnected = connected[agent] == true
        let help = isConnected
            ? "Connected in \((agent.configPath as NSString).abbreviatingWithTildeInPath). Start a new session to pick it up."
            : agent.isPresent ? "Not connected." : "Not found on this Mac. You can still connect it for later."
        return SettingsRow(title: agent.displayName, help: help, showsDivider: showsDivider) {
            Button(isConnected ? "Disconnect" : "Connect") { toggle(agent, connect: !isConnected) }
                .disabled(tool == nil)
                .clickableCursor()
        }
    }

    private func mcpRow(_ title: String, command: String?, showsDivider: Bool = true) -> some View {
        SettingsRow(title: title, help: command, showsDivider: showsDivider) {
            Button(copied == title ? "Copied" : "Copy") {
                guard let command else { return }
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(command, forType: .string)
                copied = title
            }
            .disabled(command == nil)
            .clickableCursor()
        }
    }

    private func toggle(_ agent: HookInstaller.Agent, connect: Bool) {
        guard let tool else { return }
        let installer = HookInstaller(agent: agent, executable: tool)
        do {
            if connect { try installer.install() } else { try installer.uninstall() }
            message = connect && agent == .codex
                ? "Codex asks you to review and trust the new hooks the next time it starts." : nil
        } catch {
            message = String(describing: error)
        }
        refresh()
    }

    private func refresh() {
        guard let tool else {
            message = "The notchbee tool is missing from this copy of the app."
            return
        }
        for agent in HookInstaller.Agent.allCases {
            connected[agent] = HookInstaller(agent: agent, executable: tool).isInstalled()
        }
    }
}
