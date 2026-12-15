import Foundation

/// Adds and removes Notchbee's hooks in an agent's own hook config: `~/.claude/settings.json` for Claude Code and
/// `~/.codex/hooks.json` for Codex. Both use `{"hooks": {Event: [{matcher, hooks: [{type, command, …}]}]}}`.
/// Only entries whose command runs `notchbee hook` are touched; everything else is kept as it was.
public struct HookInstaller: Sendable {
    public enum Agent: String, Sendable, CaseIterable {
        case claudeCode = "claude-code"
        case codex

        public var displayName: String {
            switch self {
            case .claudeCode: "Claude Code"
            case .codex: "Codex"
            }
        }

        /// Where the agent reads user-level hooks.
        public var configPath: String {
            let home = NSHomeDirectory()
            switch self {
            case .claudeCode:
                let base = ProcessInfo.processInfo.environment["CLAUDE_CONFIG_DIR"].flatMap { $0.isEmpty ? nil : $0 }
                    ?? home + "/.claude"
                return base + "/settings.json"
            case .codex:
                let base = ProcessInfo.processInfo.environment["CODEX_HOME"].flatMap { $0.isEmpty ? nil : $0 }
                    ?? home + "/.codex"
                return base + "/hooks.json"
            }
        }

        /// Whether the agent looks installed: its config folder exists.
        public var isPresent: Bool {
            FileManager.default.fileExists(atPath: (configPath as NSString).deletingLastPathComponent)
        }
    }

    public enum InstallError: Error, CustomStringConvertible {
        case unreadable(String)
        case notAnObject(String)

        public var description: String {
            switch self {
            case .unreadable(let path): "\(path) is not valid JSON. Fix or move it, then try again."
            case .notAnObject(let path): "\(path) does not hold a JSON object."
            }
        }
    }

    /// Events that only report: they run in the background so the agent never waits on the notch.
    public static let reportingEvents = ["SessionStart", "UserPromptSubmit", "PreToolUse", "PostToolUse",
                                         "Notification", "Stop", "SessionEnd"]
    /// Asks the notch and waits for the answer. Without one, the agent shows its own prompt.
    public static let approvalEvent = "PermissionRequest"
    /// How long the agent lets the approval hook run, in seconds. The tool gives up a little sooner.
    public static let approvalTimeout = 600
    static let marker = " hook "

    public let agent: Agent
    /// The `notchbee` executable the hooks run.
    public let executable: String
    public let path: String

    public init(agent: Agent, executable: String, path: String? = nil) {
        self.agent = agent
        self.executable = executable
        self.path = path ?? agent.configPath
    }

    /// The command each hook runs, quoted for `sh`.
    public var command: String { "\(Self.shellQuote(executable)) hook \(agent.rawValue)" }

    public func isInstalled() -> Bool {
        guard let root = try? read(), let hooks = root["hooks"] as? [String: Any] else { return false }
        return hooks[Self.approvalEvent].map { Self.groups($0).contains(where: Self.isOurs) } ?? false
    }

    /// Writes the hooks, replacing any earlier Notchbee entries (for example, from an app at another path).
    /// The previous file is kept beside it as `.notchbee-backup` the first time.
    public func install() throws {
        var root = try read()
        var hooks = Self.removingOurs(from: root["hooks"] as? [String: Any] ?? [:])
        for event in Self.reportingEvents {
            let handler: [String: Any] = ["type": "command", "command": command, "async": true, "timeout": 10]
            hooks[event, default: [Any]()] = Self.groups(hooks[event]) + [Self.group(event: event, handler: handler)]
        }
        let approval: [String: Any] = ["type": "command", "command": command, "timeout": Self.approvalTimeout]
        hooks[Self.approvalEvent] = Self.groups(hooks[Self.approvalEvent])
            + [Self.group(event: Self.approvalEvent, handler: approval)]
        root["hooks"] = hooks
        try write(root)
    }

    /// Removes Notchbee's entries and any event list left empty.
    public func uninstall() throws {
        guard FileManager.default.fileExists(atPath: path) else { return }
        var root = try read()
        guard let hooks = root["hooks"] as? [String: Any] else { return }
        let remaining = Self.removingOurs(from: hooks)
        if remaining.isEmpty { root["hooks"] = nil } else { root["hooks"] = remaining }
        try write(root)
    }

    // MARK: file

    private func read() throws -> [String: Any] {
        guard let data = FileManager.default.contents(atPath: path) else { return [:] }
        if data.allSatisfy({ $0 == 0x20 || $0 == 0x0A || $0 == 0x0D || $0 == 0x09 }) { return [:] }
        guard let value = try? JSONSerialization.jsonObject(with: data) else { throw InstallError.unreadable(path) }
        guard let object = value as? [String: Any] else { throw InstallError.notAnObject(path) }
        return object
    }

    private func write(_ root: [String: Any]) throws {
        let folder = (path as NSString).deletingLastPathComponent
        try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
        let backup = path + ".notchbee-backup"
        if FileManager.default.fileExists(atPath: path), !FileManager.default.fileExists(atPath: backup) {
            try? FileManager.default.copyItem(atPath: path, toPath: backup)
        }
        var data = try JSONSerialization.data(withJSONObject: root,
                                              options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        data.append(UInt8(ascii: "\n"))
        try data.write(to: URL(filePath: path), options: .atomic)
    }

    // MARK: entries

    private static func group(event: String, handler: [String: Any]) -> [String: Any] {
        // SessionStart, UserPromptSubmit, Stop and SessionEnd take no matcher; tool events match every tool.
        let toolEvents: Set<String> = ["PreToolUse", "PostToolUse", "PermissionRequest", "Notification"]
        var group: [String: Any] = ["hooks": [handler]]
        if toolEvents.contains(event) { group["matcher"] = "*" }
        return group
    }

    private static func groups(_ value: Any?) -> [Any] { value as? [Any] ?? [] }

    private static func isOurs(_ group: Any) -> Bool {
        guard let handlers = (group as? [String: Any])?["hooks"] as? [Any] else { return false }
        return handlers.contains { handler in
            guard let command = (handler as? [String: Any])?["command"] as? String else { return false }
            return isNotchbeeCommand(command)
        }
    }

    static func isNotchbeeCommand(_ command: String) -> Bool {
        command.contains("notchbee") && command.contains(marker)
    }

    private static func removingOurs(from hooks: [String: Any]) -> [String: Any] {
        var result: [String: Any] = [:]
        for (event, value) in hooks {
            guard let list = value as? [Any] else {
                result[event] = value
                continue
            }
            let kept = list.filter { !isOurs($0) }
            if !kept.isEmpty { result[event] = kept }
        }
        return result
    }

    public static func shellQuote(_ text: String) -> String {
        let safe = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "/._-+:@"))
        if !text.isEmpty, text.unicodeScalars.allSatisfy(safe.contains) { return text }
        return "'" + text.replacingOccurrences(of: "'", with: "'\\''") + "'"
    }
}
