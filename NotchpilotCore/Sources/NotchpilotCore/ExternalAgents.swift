import Foundation

/// Agents that run outside the app (Claude Code or Codex in a terminal, an IDE, a script) and report to the notch
/// through the agent bridge. They are listed beside the engine's sessions, but the app only observes them: it
/// cannot send them messages, and their approvals go back through the hook that asked.
public enum ExternalAgent {
    /// Every id the app makes for an outside session or request starts with this, so routing never needs a lookup.
    public static let idPrefix = "ext:"

    public static func isExternal(_ id: String?) -> Bool { id?.hasPrefix(idPrefix) == true }

    public static func sessionID(source: String, session: String) -> String { "\(idPrefix)\(source):\(session)" }

    /// The provider instance id used for rows and badges: `claudeAgent-terminal` reads as "Claude · Terminal".
    public static func providerInstanceID(source: String) -> String {
        switch source {
        case "claude-code", "claude": "claudeAgent-terminal"
        case "codex": "codex-terminal"
        default: "\(source)-terminal"
        }
    }

    public static func displayName(source: String) -> String {
        switch source {
        case "claude-code", "claude": "Claude Code"
        case "codex": "Codex"
        case "mcp": "Agent"
        case "cli": "Terminal"
        default: source.prefix(1).uppercased() + source.dropFirst()
        }
    }
}

/// What an outside agent did, in the app's terms. Hook formats differ by agent; translators map them here.
public enum ExternalAgentEvent: Sendable, Equatable {
    case sessionStarted
    case prompt(String)
    case toolStarted(ExternalToolCall)
    case toolFinished(ExternalToolCall, failed: Bool)
    /// The agent is about to ask for permission. The hook waits for the user's answer.
    case permission(ExternalToolCall)
    case notification(String)
    case stopped(lastMessage: String?)
    /// The agent is idle at its prompt, waiting for the user. Claude Code says so a while after a turn ends, including
    /// a turn the user interrupted, which sends no `Stop`.
    case waitingForUser
    case sessionEnded
    case status(String)
}

public struct ExternalToolCall: Sendable, Equatable {
    /// The agent's own tool name, such as `Bash` or `mcp__github__create_issue`.
    public let name: String
    /// The single most telling value: a command line, a path, a URL, or the input as JSON.
    public let subject: String
    /// Everything the tool would run with, for the approval card. Never shortened.
    public let fullInput: String
    /// The agent's explanation, when it gave one.
    public let reason: String?

    public init(name: String, subject: String, fullInput: String, reason: String? = nil) {
        self.name = name
        self.subject = subject
        self.fullInput = fullInput
        self.reason = reason
    }
}

/// One event from one outside session.
public struct ExternalAgentSignal: Sendable, Equatable {
    public let source: String
    public let session: String
    public let cwd: String?
    /// Set when the event came from one of the agent's own helpers (a Claude Code subagent).
    public let helper: String?
    public let event: ExternalAgentEvent

    public init(source: String, session: String, cwd: String?, helper: String? = nil, event: ExternalAgentEvent) {
        self.source = source
        self.session = session
        self.cwd = cwd
        self.helper = helper
        self.event = event
    }

    public var sessionID: String { ExternalAgent.sessionID(source: source, session: session) }
}

// MARK: - Hook translation

/// Reads Claude Code and Codex hook payloads. Both agents use the same field names (`hook_event_name`,
/// `session_id`, `cwd`, `tool_name`, `tool_input`, `prompt`, `last_assistant_message`).
public enum HookTranslator {
    public static let supportedSources: Set<String> = ["claude-code", "codex"]

    public static func signal(source: String, payload: JSONValue) -> ExternalAgentSignal? {
        guard supportedSources.contains(source), let name = payload.text("hook_event_name"),
              let session = payload.text("session_id") else { return nil }
        let cwd = payload.text("cwd")
        let helper = payload.text("agent_type") ?? payload.text("agent_id")
        let event: ExternalAgentEvent
        switch name {
        case "SessionStart":
            event = .sessionStarted
        case "UserPromptSubmit":
            guard let prompt = payload.text("prompt") else { return nil }
            event = .prompt(prompt)
        case "PreToolUse":
            event = .toolStarted(toolCall(payload))
        case "PostToolUse":
            let response = payload["tool_response"]
            let failed = response?["success"]?.bool == false || response?["is_error"]?.bool == true
                || response?["interrupted"]?.bool == true
            event = .toolFinished(toolCall(payload), failed: failed)
        case "PermissionRequest":
            event = .permission(toolCall(payload))
        case "Notification":
            // Permission prompts arrive as PermissionRequest. An idle prompt means the turn is over, even one that was
            // interrupted and so never sent Stop.
            let type = payload.text("notification_type")
            if type == "idle_prompt" {
                event = .waitingForUser
            } else {
                guard type != "permission_prompt", let message = payload.text("message") else { return nil }
                event = .notification(message)
            }
        case "Stop":
            event = .stopped(lastMessage: payload.text("last_assistant_message"))
        case "SessionEnd":
            event = .sessionEnded
        default:
            return nil
        }
        return ExternalAgentSignal(source: source, session: session, cwd: cwd, helper: helper, event: event)
    }

    static func toolCall(_ payload: JSONValue) -> ExternalToolCall {
        let name = payload.text("tool_name") ?? "Tool"
        let input = payload["tool_input"] ?? .null
        let subject = input.text("command") ?? input.text("file_path") ?? input.text("notebook_path")
            ?? input.text("path") ?? input.text("url") ?? input.text("pattern") ?? input.text("query")
            ?? input.text("prompt") ?? input.compactText
        let full: String = if let command = input.text("command"), input.object?.count ?? 0 <= 2 {
            command
        } else {
            input.compactText
        }
        return ExternalToolCall(name: name, subject: String(subject.prefix(2_000)), fullInput: full,
                                reason: input.text("description"))
    }
}

// MARK: - Session tracking

/// Builds session rows and timelines from signals. Pure state: the app feeds it signals and applies the events
/// it returns.
public struct ExternalAgentTracker: Sendable {
    public struct Session: Sendable, Equatable {
        /// The agent family and its own session id, as the signals that built this session gave them.
        public let source: String
        public let key: String
        public var summary: SessionSummary
        public var entries: [ConversationEntry] = []
        public var lastEvent: Date
        /// Open tool rows by tool name and subject, so a finish can close its start.
        var openTools: [String: String] = [:]
    }

    /// Entries kept per session. Older ones drop off: the full history lives in the agent's own transcript.
    public static let entryLimit = 300

    public private(set) var sessions: [String: Session] = [:]
    private var sequence = 0
    /// Finds the git checkout of an agent's folder, so its row and approvals show the repository, branch and
    /// worktree. Replaceable in tests.
    public var locate: @Sendable (String) -> GitLocation? = { GitLocation.resolve($0) }

    public init() {}

    public var summaries: [SessionSummary] {
        sessions.values.map(\.summary).sorted { ($0.lastActivity ?? .distantPast) > ($1.lastActivity ?? .distantPast) }
    }

    public func entries(for id: String) -> [ConversationEntry]? { sessions[id]?.entries }

    /// The live session a request without a session id most likely comes from: the one heard from most recently
    /// whose folder is `cwd` or contains it. An MCP server started by an agent knows its folder, not the agent's
    /// session id.
    public func session(near cwd: String?) -> Session? {
        guard let cwd = cwd.map(Self.normalized), !cwd.isEmpty else { return nil }
        return sessions.values
            .filter { session in
                guard let path = session.summary.workspacePath.map(Self.normalized) else { return false }
                return cwd == path || cwd.hasPrefix(path.hasSuffix("/") ? path : path + "/")
            }
            .max { $0.lastEvent < $1.lastEvent }
    }

    private static func normalized(_ path: String) -> String {
        let standard = (path as NSString).standardizingPath
        return standard.count > 1 && standard.hasSuffix("/") ? String(standard.dropLast()) : standard
    }

    /// Applies `signal` and returns what the notch must hear. Permission requests update the row only: the hub
    /// raises the approval itself, because it owns the waiting connection.
    public mutating func apply(_ signal: ExternalAgentSignal, at now: Date = .now) -> [AppEvent] {
        let id = signal.sessionID
        if case .sessionEnded = signal.event {
            guard sessions.removeValue(forKey: id) != nil else { return [] }
            return [.sessionRemoved(sessionId: id)]
        }
        var session = sessions[id] ?? Self.newSession(signal, at: now)
        session.lastEvent = now
        session.summary.lastActivity = now
        session.summary.updatedAt = now
        let firstFolder = session.summary.workspacePath == nil
        if firstFolder, let cwd = signal.cwd {
            session.summary.workspacePath = cwd
            session.summary.project = Self.folderName(cwd)
        }
        // The branch can change under a running agent: look again at the start of each turn and at each approval.
        if let folder = session.summary.workspacePath, firstFolder || Self.refreshesGit(signal.event) {
            let git = locate(folder)
            session.summary.repository = git?.name
            session.summary.branch = git?.branch
            session.summary.worktree = git?.worktree
        }
        var events: [AppEvent] = []
        let stamp = Self.timestamp(now)
        switch signal.event {
        case .sessionStarted, .sessionEnded:
            break
        case .prompt(let text):
            if session.summary.title == Self.defaultTitle(signal) || session.entries.isEmpty {
                session.summary.title = Self.title(from: text) ?? session.summary.title
            }
            session.summary.status = .running
            session.summary.isSettled = false
            append(.init(id: nextID(), kind: .user, text: text, timestamp: stamp), to: &session, events: &events, id: id)
        case .toolStarted(let call):
            session.summary.status = .running
            let entryID = nextID()
            session.openTools[call.name + "\u{0}" + call.subject] = entryID
            append(toolEntry(call, id: entryID, stamp: stamp, helper: signal.helper, running: true),
                   to: &session, events: &events, id: id)
        case .toolFinished(let call, let failed):
            let key = call.name + "\u{0}" + call.subject
            let entryID = session.openTools.removeValue(forKey: key) ?? nextID()
            var entry = toolEntry(call, id: entryID, stamp: stamp, helper: signal.helper, running: false)
            if let index = session.entries.firstIndex(where: { $0.id == entryID }) {
                entry = toolEntry(call, id: entryID, stamp: session.entries[index].timestamp, helper: signal.helper,
                                  running: false)
                entry.detail?.endTimestamp = stamp
            }
            entry.detail?.failed = failed
            entry.status = failed ? "failed" : "completed"
            append(entry, to: &session, events: &events, id: id)
        case .permission:
            session.summary.status = .running
        case .notification(let message):
            append(.init(id: nextID(), kind: .notice, text: message, timestamp: stamp), to: &session, events: &events, id: id)
        case .stopped(let message):
            session.openTools.removeAll()
            if let message {
                append(.init(id: nextID(), kind: .assistant, text: message, timestamp: stamp),
                       to: &session, events: &events, id: id)
            }
            if signal.helper == nil {
                session.summary.status = .completed
                session.summary.latestTurnEndedAt = now
            }
        case .waitingForUser:
            // Only ends a turn that is still marked as running; a waiting approval keeps it open.
            if session.summary.status == .running, session.summary.pendingRuntimeRequest == nil, signal.helper == nil {
                session.openTools.removeAll()
                session.summary.status = .completed
                session.summary.latestTurnEndedAt = now
            }
        case .status(let text):
            // A progress line, not a sign of work: it can come from a script after the turn has ended, and marking the
            // session running then would leave the notch glowing. Tool hooks already mark a working turn as running.
            append(.init(id: nextID(), kind: .activity, text: text, timestamp: stamp), to: &session, events: &events, id: id)
        }
        sessions[id] = session
        // The row goes first so the reducer has the session before any entry or completion refers to it.
        return [.sessionUpdated(session.summary)] + events
    }

    /// Clears the pending-request badge once the approval it marked is answered or gone.
    public mutating func setPendingRequest(_ request: SessionSummary.PendingRuntimeRequest?, for id: String) -> AppEvent? {
        guard var session = sessions[id], session.summary.pendingRuntimeRequest != request else { return nil }
        session.summary.pendingRuntimeRequest = request
        sessions[id] = session
        return .sessionUpdated(session.summary)
    }

    public mutating func setSettled(_ settled: Bool, for id: String) -> AppEvent? {
        guard var session = sessions[id], session.summary.isSettled != settled else { return nil }
        session.summary.isSettled = settled
        sessions[id] = session
        return .sessionUpdated(session.summary)
    }

    public mutating func remove(_ id: String) -> AppEvent? {
        sessions.removeValue(forKey: id) == nil ? nil : .sessionRemoved(sessionId: id)
    }

    /// Ends what has gone quiet. A running session that has said nothing for `stalled` was most likely closed
    /// without a SessionEnd (a killed terminal): it is shown as stopped. Anything quiet for `forget` is dropped.
    public mutating func expire(now: Date = .now, stalled: TimeInterval = 30 * 60,
                                forget: TimeInterval = 12 * 60 * 60) -> [AppEvent] {
        var events: [AppEvent] = []
        for (id, var session) in sessions {
            let quiet = now.timeIntervalSince(session.lastEvent)
            if quiet > forget {
                sessions[id] = nil
                events.append(.sessionRemoved(sessionId: id))
            } else if quiet > stalled, session.summary.status == .running, session.summary.pendingRuntimeRequest == nil {
                session.summary.status = .interrupted
                sessions[id] = session
                events.append(.sessionUpdated(session.summary))
            }
        }
        return events
    }

    // MARK: helpers

    private mutating func nextID() -> String {
        sequence += 1
        return String(format: "ext-%08d", sequence)
    }

    private func toolEntry(_ call: ExternalToolCall, id: String, stamp: String, helper: String?, running: Bool) -> ConversationEntry {
        let tool = ToolClassifier.classify(call.name)
        var detail = ConversationDetail(tool: tool, title: call.subject, toolName: call.name)
        if tool == .fileChange { detail.files = [.init(path: call.subject)] }
        let text = helper.map { "\(call.name) · \($0)" } ?? call.name
        return ConversationEntry(id: id, kind: .tool, text: text, timestamp: stamp,
                                 status: running ? "inProgress" : "completed", detail: detail)
    }

    private func append(_ entry: ConversationEntry, to session: inout Session, events: inout [AppEvent], id: String) {
        if let index = session.entries.firstIndex(where: { $0.id == entry.id }) {
            session.entries[index] = entry
        } else {
            session.entries.append(entry)
            if session.entries.count > Self.entryLimit { session.entries.removeFirst(session.entries.count - Self.entryLimit) }
        }
        events.append(.conversationEntry(sessionID: id, entry: entry))
    }

    private static func refreshesGit(_ event: ExternalAgentEvent) -> Bool {
        switch event {
        case .sessionStarted, .prompt, .permission, .stopped: true
        default: false
        }
    }

    private static func newSession(_ signal: ExternalAgentSignal, at now: Date) -> Session {
        var summary = SessionSummary(id: signal.sessionID, title: defaultTitle(signal),
                                     providerInstanceId: ExternalAgent.providerInstanceID(source: signal.source),
                                     status: .idle)
        summary.lastActivity = now
        summary.updatedAt = now
        return Session(source: signal.source, key: signal.session, summary: summary, lastEvent: now)
    }

    static func defaultTitle(_ signal: ExternalAgentSignal) -> String {
        let agent = ExternalAgent.displayName(source: signal.source)
        guard let cwd = signal.cwd else { return agent }
        return "\(agent) in \(folderName(cwd))"
    }

    static func folderName(_ path: String) -> String {
        let name = (path as NSString).lastPathComponent
        return name.isEmpty ? path : name
    }

    /// The first non-blank line of a prompt, cut to a row's width.
    static func title(from prompt: String) -> String? {
        guard let line = prompt.split(whereSeparator: \.isNewline)
            .map({ $0.trimmingCharacters(in: .whitespaces) }).first(where: { !$0.isEmpty }) else { return nil }
        return line.count > 72 ? String(line.prefix(71)) + "…" : line
    }

    static func timestamp(_ date: Date) -> String {
        date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true))
    }
}

// MARK: - Questions

/// Reads an `ask` payload into the notch's question card, and turns the card's answer back into text.
/// Payload: `question` (required), `options` (strings or `{label, description}`), `header`, `multiSelect`,
/// `allowCustom` (default true when options are given; a question with no options is always free text).
public enum ExternalQuestion {
    public static let questionID = "answer"

    public static func parse(_ payload: JSONValue) -> UserInputQuestion? {
        guard let question = payload.text("question") else { return nil }
        let options: [UserInputOption] = (payload["options"]?.array ?? []).compactMap { value in
            if let label = value.string?.trimmingCharacters(in: .whitespacesAndNewlines), !label.isEmpty {
                return UserInputOption(label: label)
            }
            guard let label = value.text("label") else { return nil }
            return UserInputOption(label: label, description: value.text("description") ?? "")
        }
        return UserInputQuestion(
            id: questionID,
            header: payload.text("header") ?? "Question",
            question: question,
            options: Array(options.prefix(12)),
            multiSelect: payload["multiSelect"]?.bool ?? false,
            allowCustomAnswer: payload["allowCustom"]?.bool ?? true
        )
    }

    /// One line per chosen value, so a multi-select answer stays easy to read and to split.
    public static func text(of answers: [String: UserInputAnswer]) -> String? {
        switch answers[questionID] {
        case .single(let value): value
        case .multiple(let values): values.joined(separator: "\n")
        case nil: nil
        }
    }
}
