import Foundation

public enum SubagentStatus: String, Sendable, Equatable {
    case running
    case done
    case failed
    case stopped

    init(wire: String?) {
        switch wire {
        case "completed": self = .done
        case "failed": self = .failed
        case "cancelled", "interrupted": self = .stopped
        default: self = .running
        }
    }
}

/// One `subagent` turn item: a child agent the parent started, natively or through delegate_task.
public struct SubagentInfo: Equatable, Sendable, Identifiable {
    /// The turn item id; stable across updates.
    public var id: String
    public var subagentId: String
    /// "provider_native" or "app_owned".
    public var origin: String
    public var driver: String
    public var providerInstanceId: String
    public var childThreadId: String?
    public var prompt: String
    /// The task title: the one an agent gave `delegate_task`, or the provider's agent path.
    public var title: String?
    public var progress: String?
    public var result: String?
    public var wireStatus: String
    public var startedAt: String?
    public var completedAt: String?
    public var updatedAt: String?
    /// The run (or provider turn) that started it. Only subagents from the same turn group together.
    public var turnID: String?
    /// Wire dedup markers: the body equals an earlier item's with the same `subagentId`.
    public var promptOmitted = false
    public var resultOmitted = false

    public init(id: String, subagentId: String, origin: String, driver: String = "", providerInstanceId: String = "",
                childThreadId: String? = nil, prompt: String = "", title: String? = nil, progress: String? = nil, result: String? = nil,
                wireStatus: String = "running", startedAt: String? = nil, completedAt: String? = nil,
                updatedAt: String? = nil, turnID: String? = nil, promptOmitted: Bool = false, resultOmitted: Bool = false) {
        self.id = id
        self.subagentId = subagentId
        self.origin = origin
        self.driver = driver
        self.providerInstanceId = providerInstanceId
        self.childThreadId = childThreadId
        self.prompt = prompt
        self.title = title
        self.progress = progress
        self.result = result
        self.wireStatus = wireStatus
        self.startedAt = startedAt
        self.completedAt = completedAt
        self.updatedAt = updatedAt
        self.turnID = turnID
        self.promptOmitted = promptOmitted
        self.resultOmitted = resultOmitted
    }

    public var status: SubagentStatus { SubagentStatus(wire: wireStatus) }

    /// A subagent the provider started on its own. It takes messages too: the first one promotes it to
    /// an app-owned sub-session (see `PromotedSubagent`), which then replaces it everywhere.
    public var isProviderNative: Bool { origin != "app_owned" }

    public var firstPromptLine: String {
        let line = prompt.split(whereSeparator: \.isNewline).lazy
            .map { $0.trimmingCharacters(in: .whitespaces) }.first { !$0.isEmpty } ?? ""
        return String(line.prefix(200))
    }

    /// What to call this subagent: its thread's title, then the item's title, then its prompt's first line.
    public func displayName(threadTitle: String? = nil) -> String {
        SubagentNaming.name(threadTitle: threadTitle, itemTitle: title, prompt: firstPromptLine)
    }

    public var hasBody: Bool {
        !prompt.isEmpty || result?.isEmpty == false || progress?.isEmpty == false
    }

    /// Elapsed time while running, total time once finished. `nil` without timestamps.
    public func elapsed(now: Date = .now) -> TimeInterval? {
        guard let start = startedAt.flatMap(TimelineFormat.date) else { return nil }
        if status == .running { return max(0, now.timeIntervalSince(start)) }
        guard let end = (completedAt ?? updatedAt).flatMap(TimelineFormat.date) else { return nil }
        return max(0, end.timeIntervalSince(start))
    }
}

/// A provider-native subagent cannot be messaged in place, so a message to it makes the engine promote it:
/// an app-owned sub-session under the same parent, seeded with the native agent's history. The twin's id is
/// derived from the native thread's, so both sides find it without a lookup.
public enum PromotedSubagent {
    static let prefix = "promoted:"

    /// The thread id the promoted twin of native thread `nativeThreadID` has (or will have).
    public static func threadID(for nativeThreadID: String) -> String { prefix + nativeThreadID }

    public static func isTwin(_ threadID: String) -> Bool { threadID.hasPrefix(prefix) }

    /// The native thread a twin replaces.
    public static func nativeThreadID(of twinID: String) -> String? {
        isTwin(twinID) ? String(twinID.dropFirst(prefix.count)) : nil
    }

    /// The first message of a promoted session opens with this block (the native agent's history for the
    /// model). It is context, not something the user typed, so views drop it.
    static let contextOpen = "<subagent_context>"
    static let contextClose = "</subagent_context>"

    public static func strippingContext(from text: String) -> String {
        guard text.hasPrefix(contextOpen), let end = text.range(of: contextClose) else { return text }
        return String(text[end.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func precedes(_ lhs: ConversationEntry, _ rhs: ConversationEntry) -> Bool {
        (lhs.timestamp, lhs.id) < (rhs.timestamp, rhs.id)
    }

    private static func stripped(_ entry: ConversationEntry) -> ConversationEntry {
        let text = strippingContext(from: entry.text)
        guard text != entry.text else { return entry }
        return ConversationEntry(id: entry.id, kind: entry.kind, text: text, timestamp: entry.timestamp,
                                 status: entry.status, streaming: entry.streaming, detail: entry.detail,
                                 attachments: entry.attachments)
    }

    /// Drops the context block from the first user message of a promoted thread, and from nothing else:
    /// a user who pastes the same tags into a later message, or into any other thread, sees them.
    public static func strippingFirstContext(in entries: [ConversationEntry], threadID: String) -> [ConversationEntry] {
        guard isTwin(threadID) else { return entries }
        var first: Int?
        for (index, entry) in entries.enumerated() where entry.kind == .user {
            if first.map({ precedes(entry, entries[$0]) }) ?? true { first = index }
        }
        guard let first else { return entries }
        var result = entries
        result[first] = stripped(entries[first])
        return result
    }

    /// The entry to show for a live `entry` arriving in thread `threadID`, given what the thread already has.
    public static func displayEntry(_ entry: ConversationEntry, threadID: String,
                                    existing: [ConversationEntry]) -> ConversationEntry {
        guard isTwin(threadID), entry.kind == .user else { return entry }
        let earlier = existing.contains { $0.kind == .user && $0.id != entry.id && precedes($0, entry) }
        return earlier ? entry : stripped(entry)
    }
}

extension SubagentInfo {
    /// This subagent as its promoted twin: app-owned, with the twin's thread.
    public var promoted: SubagentInfo {
        guard isProviderNative, let child = childThreadId else { return self }
        var twin = self
        let id = PromotedSubagent.threadID(for: child)
        twin.id = id
        twin.subagentId = id
        twin.origin = "app_owned"
        twin.childThreadId = id
        return twin
    }
}

/// Keeps the last full prompt and result per subagent so a deduped update never blanks them.
struct SubagentBodies {
    private struct Body { var prompt: String?; var result: String? }
    private var bodies: [String: Body] = [:]

    /// Remembers the bodies an item carries without touching it. Run over a snapshot before restoring.
    mutating func record(_ info: SubagentInfo) {
        var body = bodies[info.subagentId] ?? Body()
        if !info.promptOmitted, !info.prompt.isEmpty { body.prompt = info.prompt }
        if !info.resultOmitted, let result = info.result { body.result = result }
        bodies[info.subagentId] = body
    }

    /// Fills an omitted prompt or result from the remembered body.
    mutating func restore(_ info: inout SubagentInfo) {
        record(info)
        guard let body = bodies[info.subagentId] else { return }
        if info.promptOmitted, let prompt = body.prompt { info.prompt = prompt }
        if info.resultOmitted, let result = body.result { info.result = result }
    }
}

public struct SubagentGroup: Identifiable, Equatable, Sendable {
    /// The first entry's id: stable while the group grows.
    public let id: String
    public let entries: [ConversationEntry]

    public init(id: String, entries: [ConversationEntry]) {
        self.id = id
        self.entries = entries
    }

    public var items: [SubagentInfo] { entries.compactMap { $0.detail?.subagent } }
    public var running: Int { items.filter { $0.status == .running }.count }
    public var failed: Int { items.filter { $0.status == .failed }.count }
    public var stopped: Int { items.filter { $0.status == .stopped }.count }
    public var isRunning: Bool { running > 0 }

    /// "5 subagents"
    public var title: String { "\(items.count) subagent\(items.count == 1 ? "" : "s")" }

    /// "3 running", "all done" or "1 failed".
    public var statusText: String {
        var parts: [String] = []
        if running > 0 { parts.append("\(running) running") }
        if failed > 0 { parts.append("\(failed) failed") }
        if running == 0, stopped > 0 { parts.append("\(stopped) stopped") }
        return parts.isEmpty ? "all done" : parts.joined(separator: " · ")
    }
}

/// Picks the name a subagent shows. Never the bare word "Subagent" while anything better exists.
public enum SubagentNaming {
    public static let fallback = "Subagent"

    /// The thread's title first, then the item's title, then the prompt's first line.
    public static func name(threadTitle: String?, itemTitle: String?, prompt: String) -> String {
        let candidates = [threadTitle, itemTitle].compactMap { $0 }.map(clean).filter { !$0.isEmpty }
        if let named = candidates.first(where: { !isGeneric($0) }) { return named }
        let line = clean(prompt)
        if !line.isEmpty { return line }
        // The engine's own placeholder ("<parent> subagent 2") still says more than nothing.
        return candidates.first(where: { $0.lowercased() != fallback.lowercased() }) ?? fallback
    }

    /// Placeholders that say nothing about the task: "Subagent", and the engine's "<parent> subagent N".
    public static func isGeneric(_ title: String) -> Bool {
        let lowered = title.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if lowered.isEmpty || lowered == "subagent" || lowered == "agent" || lowered == "task" { return true }
        guard let range = lowered.range(of: #"\bsubagent \d+$"#, options: .regularExpression) else { return false }
        return range.upperBound == lowered.endIndex
    }

    /// Cleans one line of text: first line, trimmed, and an agent path such as `/root/surat_weather`
    /// reduced to its last part with the separators turned into spaces.
    public static func clean(_ text: String) -> String {
        var line = text.split(whereSeparator: \.isNewline).lazy
            .map { $0.trimmingCharacters(in: .whitespaces) }.first { !$0.isEmpty } ?? ""
        if line.hasPrefix("/"), !line.contains(" "), let last = line.split(separator: "/").last {
            line = String(last).replacingOccurrences(of: "_", with: " ").replacingOccurrences(of: "-", with: " ")
            if let first = line.first { line = first.uppercased() + line.dropFirst() }
        }
        return String(line.prefix(200))
    }
}
