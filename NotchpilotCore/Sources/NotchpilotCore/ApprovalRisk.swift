import Foundation

/// How careful to be with an approval. Rules on the user's Mac decide it, from the tool and the exact command;
/// nothing leaves the Mac. A tag is advice shown on the card, never a decision: only the user's own rules
/// approve anything on their own, and never a `risky` request.
public enum ApprovalRisk: String, Sendable, Equatable, Codable, CaseIterable {
    /// Reads, searches, and test, lint or build runs.
    case safe
    /// Writes files, installs packages, commits, or anything Notchbee doesn't recognise.
    case review
    /// Deletes, force-pushes, resets, runs as root, pipes a download into a shell, or touches a database schema.
    case risky

    public var label: String {
        switch self {
        case .safe: "Safe"
        case .review: "Review"
        case .risky: "Risky"
        }
    }

    public static func classify(_ request: ApprovalRequest) -> ApprovalRisk? {
        guard request.macAction == nil, request.canApprove, !request.command.isEmpty else { return nil }
        return classify(toolName: request.toolName, command: request.command)
    }

    public static func classify(toolName: String, command: String) -> ApprovalRisk {
        let tool = toolName.lowercased()
        if isShell(tool) { return shell(command) }
        if ["read", "file read", "grep", "glob", "ls", "list", "search", "view", "notebookread", "todowrite"]
            .contains(tool) { return .safe }
        return .review
    }

    static func isShell(_ tool: String) -> Bool {
        ["shell", "bash", "command", "exec", "exec_command", "local_shell", "run_command", "terminal"].contains(tool)
    }

    /// The worst part wins: `pnpm test && rm -rf dist` is risky.
    static func shell(_ command: String) -> ApprovalRisk {
        let text = command.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return .review }
        if riskyPatterns.contains(where: { text.range(of: $0, options: [.regularExpression, .caseInsensitive]) != nil }) ||
            text.range(of: #"\bgit\s+branch\s+(.*\s)?-D\b"#, options: .regularExpression) != nil { return .risky }
        // `2>&1` and `> /dev/null` only move output around.
        let lower = text.lowercased()
            .replacingOccurrences(of: #"\d*>&\d"#, with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\d*>{1,2}\s*/dev/null"#, with: " ", options: .regularExpression)
        // Command substitution and redirects into files can hide anything: never call them safe.
        let opaque = lower.contains("$(") || lower.contains("`") || lower.range(of: #"(^|[^0-9&>])>{1,2}\s*[^&\s]"#, options: .regularExpression) != nil
        let parts = lower.components(separatedBy: CharacterSet(charactersIn: ";|&\n"))
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let risks = parts.map(part)
        if risks.contains(.risky) { return .risky }
        if opaque || risks.contains(.review) { return .review }
        return .safe
    }

    private static func part(_ command: String) -> ApprovalRisk {
        var words = command.split(separator: " ").map(String.init)
        // Leading `VAR=value` assignments and `cd dir` don't change what the command does.
        while let first = words.first, first.contains("="), !first.hasPrefix("-") { words.removeFirst() }
        guard let program = words.first.map({ URL(filePath: $0).lastPathComponent }) else { return .safe }
        let rest = Array(words.dropFirst())
        let sub = rest.first(where: { !$0.hasPrefix("-") }) ?? ""
        if ["sudo", "doas", "su", "dd", "mkfs", "shutdown", "reboot", "diskutil"].contains(program) { return .risky }
        if readOnlyPrograms.contains(program) { return .safe }
        switch program {
        case "cd", "pushd", "popd", "true", "export": return .safe
        case "git": return gitRisk(sub, rest)
        case "npm", "pnpm", "yarn", "bun":
            if ["test", "t", "lint", "build", "typecheck", "check", "ls", "list", "outdated", "why", "view"].contains(sub) { return .safe }
            if sub == "run" || sub == "run-script", let script = rest.dropFirst().first(where: { !$0.hasPrefix("-") }),
               safeScripts.contains(where: { script == $0 || script.hasPrefix($0 + ":") }) { return .safe }
            return .review
        case "npx", "pnpx", "bunx": return ["tsc", "eslint", "prettier", "vitest", "jest", "playwright"].contains(sub) &&
            !rest.contains("--fix") && !rest.contains("--write") ? .safe : .review
        case "swift": return ["test", "build"].contains(sub) ? .safe : .review
        case "cargo": return ["test", "build", "check", "clippy", "fmt"].contains(sub) && !(sub == "fmt" && !rest.contains("--check")) ? .safe : .review
        case "go": return ["test", "build", "vet", "list", "version", "env"].contains(sub) ? .safe : .review
        case "pytest", "jest", "vitest", "tsc", "eslint", "mypy", "ruff", "swiftlint", "rspec":
            return rest.contains("--fix") || rest.contains("--write") ? .review : .safe
        case "python", "python3": return rest.first == "-m" && ["pytest", "unittest", "mypy"].contains(rest.dropFirst().first ?? "") ? .safe : .review
        case "make": return ["test", "check", "lint", "build"].contains(sub) ? .safe : .review
        case "xcodebuild": return rest.contains("test") || rest.contains("build") || rest.contains("-list") ? .safe : .review
        case "rm":
            let flags = rest.filter { $0.hasPrefix("-") }.joined()
            return flags.contains("r") || flags.contains("R") ? .risky : .review
        default: return .review
        }
    }

    private static func gitRisk(_ sub: String, _ rest: [String]) -> ApprovalRisk {
        switch sub {
        case "status", "diff", "log", "show", "blame", "rev-parse", "ls-files", "remote", "describe", "shortlog", "grep":
            return .safe
        case "branch", "tag", "stash":
            return rest.count <= 1 || rest.allSatisfy({ ["-a", "-r", "-v", "-vv", "--list", "list", "show"].contains($0) || $0 == sub }) ? .safe : .review
        case "push":
            return rest.contains(where: { $0 == "-f" || $0.hasPrefix("--force") || $0.hasPrefix("+") || $0 == "--delete" || $0 == "-d" })
                ? .risky : .review
        case "reset": return rest.contains("--hard") ? .risky : .review
        case "clean": return .risky
        case "checkout", "restore": return rest.contains(".") || rest.contains("--") ? .risky : .review
        default: return .review
        }
    }

    private static let readOnlyPrograms: Set<String> = [
        "ls", "pwd", "cat", "head", "tail", "less", "wc", "grep", "rg", "ag", "fd", "find", "tree", "stat", "file",
        "which", "whoami", "echo", "printf", "date", "env", "sort", "uniq", "diff", "jq", "du", "df", "uname", "sw_vers",
    ]

    private static let safeScripts = ["test", "lint", "build", "typecheck", "check", "format:check", "tsc"]

    private static let riskyPatterns = [
        #"\brm\s+(-\w+\s+)*-\w*r"#,                         // rm -r, rm -rf, rm -f -r
        #"(curl|wget)[^|]*\|\s*(sudo\s+)?(ba|z)?sh\b"#,     // curl … | sh
        #"\bgit\s+push\b.*(\s--force|\s-f\b|\s\+)"#,
        #"\bgit\s+reset\s+--hard\b"#,
        #"\bgit\s+clean\s+-[a-z]*f"#,
        #"\bdrop\s+(table|database|schema)\b"#,
        #"\btruncate\s+table\b"#,
        #"\b(migrate|migration|db:push|db:reset|prisma\s+migrate|rails\s+db:|alembic\s+(upgrade|downgrade))\b"#,
        #"\bchmod\s+(-r\s+)?777\b"#,
        #"\bkill(all)?\s+-9\b"#,
        #">\s*/dev/(disk|sd)"#,
        #"\b(npm|pnpm|yarn)\s+publish\b"#,
    ]
}

/// "Always allow" rules the user made, and the approvals they're built from. Saved on this Mac.
/// A rule matches one tool and one exact command in one folder. Mac actions and risky requests never get one.
public struct ApprovalRuleBook: Codable, Sendable, Equatable {
    public struct Rule: Codable, Sendable, Equatable, Identifiable, Hashable {
        public var id: String { "\(folder)\u{1F}\(tool)\u{1F}\(command)" }
        public let folder: String
        public let tool: String
        public let command: String
        public let created: Date

        public init(folder: String, tool: String, command: String, created: Date = .now) {
            self.folder = folder
            self.tool = tool
            self.command = command
            self.created = created
        }

        /// "pnpm test in notchbee"
        public var folderName: String { URL(filePath: folder).lastPathComponent }
    }

    /// Approvals needed before the card offers "Always allow".
    public static let suggestAfter = 2

    public private(set) var rules: [Rule] = []
    /// How many times each (folder, tool, command) was approved by hand. Capped, oldest dropped first.
    private var approvals: [String: Int] = [:]
    private var order: [String] = []
    private static let historyLimit = 500

    public init() {}

    /// Approving the same thing again and again is the signal: count it.
    public mutating func recordApproval(of request: ApprovalRequest, folder: String?) {
        guard let key = Self.key(request, folder: folder) else { return }
        if approvals[key] == nil {
            order.append(key)
            if order.count > Self.historyLimit { approvals.removeValue(forKey: order.removeFirst()) }
        }
        approvals[key, default: 0] += 1
    }

    /// Whether to offer "Always allow" on this card.
    public func suggestsRule(for request: ApprovalRequest, folder: String?) -> Bool {
        guard let key = Self.key(request, folder: folder), rule(for: request, folder: folder) == nil else { return false }
        return approvals[key, default: 0] >= Self.suggestAfter
    }

    /// The rule that approves `request` without asking, if one does. Risky requests never match.
    public func rule(for request: ApprovalRequest, folder: String?) -> Rule? {
        guard let folder, Self.key(request, folder: folder) != nil else { return nil }
        let command = Self.normalized(request.command)
        return rules.first { $0.folder == folder && $0.tool == request.toolName && $0.command == command }
    }

    @discardableResult
    public mutating func allow(_ request: ApprovalRequest, folder: String?, at now: Date = .now) -> Rule? {
        guard let folder, Self.key(request, folder: folder) != nil else { return nil }
        if let existing = rule(for: request, folder: folder) { return existing }
        let rule = Rule(folder: folder, tool: request.toolName, command: Self.normalized(request.command), created: now)
        rules.append(rule)
        return rule
    }

    public mutating func remove(_ id: Rule.ID) { rules.removeAll { $0.id == id } }

    /// Nil when this request can never have a rule. Only shell commands and safe reads qualify: a file edit's
    /// "command" is just its paths, so a rule for it would allow any change to those files.
    static func key(_ request: ApprovalRequest, folder: String?) -> String? {
        guard let folder, !folder.isEmpty, let risk = ApprovalRisk.classify(request), risk != .risky,
              risk == .safe || ApprovalRisk.isShell(request.toolName.lowercased()) else { return nil }
        return "\(folder)\u{1F}\(request.toolName)\u{1F}\(normalized(request.command))"
    }

    static func normalized(_ command: String) -> String {
        command.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    private enum CodingKeys: String, CodingKey { case rules, approvals, order }
}

public extension ApprovalRequest {
    /// The listed session this request belongs to, for its repository, branch, worktree and folder.
    func session(in sessions: [SessionSummary]) -> SessionSummary? {
        sessions.first { $0.id == sessionThreadId }
    }
}

public extension SessionSummary {
    /// "notchbee · feature/auth · worktree auth-2": where an agent is working, so two checkouts of one
    /// repository can be told apart on an approval card. Nil when nothing is known.
    var locationLabel: String? {
        let repository = repository ?? project
        let worktreeLabel = worktree.flatMap { $0 == branch || $0 == repository ? nil : "worktree \($0)" }
        let parts = [repository, branch, worktreeLabel].compactMap { $0?.isEmpty == false ? $0 : nil }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}
