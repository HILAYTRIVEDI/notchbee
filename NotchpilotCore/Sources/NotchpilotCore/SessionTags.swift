import Foundation

/// A label the user makes to group sessions, such as "Client A". A session has at most one.
public struct SessionTag: Identifiable, Sendable, Equatable, Hashable, Codable {
    public enum Color: String, Sendable, Codable, CaseIterable {
        case red, orange, yellow, green, teal, blue, purple, pink
    }

    public let id: String
    public var name: String
    public var color: Color

    public init(id: String = UUID().uuidString.lowercased(), name: String, color: Color) {
        self.id = id
        self.name = name
        self.color = color
    }
}

/// Tags, their order, and which session wears which. Kept by the app on this Mac, keyed by session id, so it works
/// for the engine's sessions and for outside agents alike and never touches engine data.
public struct SessionTagStore: Sendable, Equatable, Codable {
    public static let maxNameLength = 32
    /// The id `collapsed` uses for the untagged section.
    public static let untaggedID = "untagged"

    /// In the order the user set: sections follow it.
    public private(set) var tags: [SessionTag] = []
    /// Session id → tag id.
    public private(set) var assignments: [String: String] = [:]
    /// Collapsed sections: tag ids, and `untaggedID`.
    public private(set) var collapsed: Set<String> = []

    public init() {}

    public func tag(id: String?) -> SessionTag? { id.flatMap { id in tags.first { $0.id == id } } }
    public func tag(for sessionID: String) -> SessionTag? { tag(id: assignments[sessionID]) }
    public func tag(named name: String) -> SessionTag? {
        let key = Self.clean(name)
        return tags.first { $0.name.compare(key, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame }
    }

    /// The next color no tag uses yet, so new tags look different by default.
    public var suggestedColor: SessionTag.Color {
        let used = Set(tags.map(\.color))
        return SessionTag.Color.allCases.first { !used.contains($0) }
            ?? SessionTag.Color.allCases[tags.count % SessionTag.Color.allCases.count]
    }

    // MARK: editing

    /// Adds a tag, or returns the one that already has this name. `nil` for a blank name.
    @discardableResult
    public mutating func create(name: String, color: SessionTag.Color? = nil) -> SessionTag? {
        let name = Self.clean(name)
        guard !name.isEmpty else { return nil }
        if let existing = tag(named: name) { return existing }
        let tag = SessionTag(name: name, color: color ?? suggestedColor)
        tags.append(tag)
        return tag
    }

    /// Renames a tag. Refused when the name is blank or another tag already has it.
    @discardableResult
    public mutating func rename(_ id: String, to name: String) -> Bool {
        let name = Self.clean(name)
        guard !name.isEmpty, let index = tags.firstIndex(where: { $0.id == id }) else { return false }
        if let other = tag(named: name), other.id != id { return false }
        tags[index].name = name
        return true
    }

    public mutating func setColor(_ color: SessionTag.Color, for id: String) {
        guard let index = tags.firstIndex(where: { $0.id == id }) else { return }
        tags[index].color = color
    }

    public mutating func move(fromOffsets source: IndexSet, toOffset destination: Int) {
        let moving = source.sorted().map { tags[$0] }
        var rest = tags.enumerated().filter { !source.contains($0.offset) }.map(\.element)
        let insertAt = destination - source.filter { $0 < destination }.count
        rest.insert(contentsOf: moving, at: max(0, min(insertAt, rest.count)))
        tags = rest
    }

    /// Moves a tag one place up (`-1`) or down (`1`).
    public mutating func move(_ id: String, by offset: Int) {
        guard let index = tags.firstIndex(where: { $0.id == id }) else { return }
        let target = index + offset
        guard tags.indices.contains(target) else { return }
        tags.swapAt(index, target)
    }

    /// Deletes a tag. Its sessions become untagged; the sessions themselves are untouched.
    public mutating func delete(_ id: String) {
        tags.removeAll { $0.id == id }
        assignments = assignments.filter { $0.value != id }
        collapsed.remove(id)
    }

    /// Tags a session, or with `nil` untags it. An unknown tag id untags it too.
    public mutating func assign(_ tagID: String?, to sessionID: String) {
        if let tagID, tag(id: tagID) != nil { assignments[sessionID] = tagID } else { assignments[sessionID] = nil }
    }

    public mutating func forget(_ sessionID: String) { assignments[sessionID] = nil }

    public mutating func setCollapsed(_ collapsed: Bool, for sectionID: String) {
        if collapsed { self.collapsed.insert(sectionID) } else { self.collapsed.remove(sectionID) }
    }

    static func clean(_ name: String) -> String {
        let single = name.split(whereSeparator: \.isWhitespace).joined(separator: " ")
        return String(single.prefix(maxNameLength))
    }

    // Decoding drops what no longer makes sense, so a hand-edited or older file cannot break the list.
    private enum CodingKeys: String, CodingKey { case tags, assignments, collapsed }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        var seen = Set<String>()
        tags = (try container.decodeIfPresent([SessionTag].self, forKey: .tags) ?? []).filter { seen.insert($0.id).inserted }
        let ids = Set(tags.map(\.id))
        assignments = (try container.decodeIfPresent([String: String].self, forKey: .assignments) ?? [:])
            .filter { ids.contains($0.value) }
        collapsed = (try container.decodeIfPresent(Set<String>.self, forKey: .collapsed) ?? [])
            .filter { ids.contains($0) || $0 == Self.untaggedID }
    }
}

// MARK: - Grouping

/// One section of the sessions list.
public struct SessionGroup: Identifiable, Sendable, Equatable {
    /// What the header's dot shows: the most urgent thing in the section.
    public enum Attention: Int, Sendable, Comparable {
        case none, running, failed, waiting
        public static func < (lhs: Self, rhs: Self) -> Bool { lhs.rawValue < rhs.rawValue }
    }

    /// The tag id, or `SessionTagStore.untaggedID`.
    public let id: String
    /// `nil` for the untagged section.
    public let tag: SessionTag?
    public let sessions: [SessionSummary]
    public let attention: Attention
    public let isCollapsed: Bool
}

public enum SessionGrouping {
    /// Splits `sessions` (already filtered) into sections in the tags' order, untagged last. Sections with no
    /// sessions are left out. Inside a section, sessions waiting on the user come first, then the most recent.
    /// With no tags at all there is one untagged section, and the list shows no headers.
    public static func groups(_ sessions: [SessionSummary], store: SessionTagStore, waiting: Set<String>) -> [SessionGroup] {
        var buckets: [String: [SessionSummary]] = [:]
        for session in sessions {
            let key = store.tag(for: session.id)?.id ?? SessionTagStore.untaggedID
            buckets[key, default: []].append(session)
        }
        let order = store.tags.map { Optional($0) } + [nil]
        return order.compactMap { tag in
            let id = tag?.id ?? SessionTagStore.untaggedID
            guard let members = buckets[id], !members.isEmpty else { return nil }
            let sorted = members.sorted {
                (isWaiting($0, waiting) ? 1 : 0, $0.lastActivity ?? .distantPast, $0.id) >
                (isWaiting($1, waiting) ? 1 : 0, $1.lastActivity ?? .distantPast, $1.id)
            }
            return SessionGroup(id: id, tag: tag, sessions: sorted,
                                attention: members.map { attention(of: $0, waiting: waiting) }.max() ?? .none,
                                isCollapsed: store.collapsed.contains(id))
        }
    }

    public static func attention(of session: SessionSummary, waiting: Set<String>) -> SessionGroup.Attention {
        if isWaiting(session, waiting) { return .waiting }
        if !session.isSettled, session.hasRecentFailure() { return .failed }
        if session.status == .running { return .running }
        return .none
    }

    private static func isWaiting(_ session: SessionSummary, _ waiting: Set<String>) -> Bool {
        !session.isSettled && (waiting.contains(session.id) || session.pendingRuntimeRequest != nil)
    }

    /// Reads a `#name` word out of a search, for filtering by tag from the search field.
    /// Returns the matching tag and what is left of the search.
    public static func tagFilter(in search: String, store: SessionTagStore) -> (tag: SessionTag?, rest: String) {
        var rest: [Substring] = []
        var found: SessionTag?
        for word in search.split(separator: " ") {
            if found == nil, word.hasPrefix("#"), word.count > 1 {
                let key = word.dropFirst().lowercased()
                found = store.tags.first { $0.name.lowercased() == key }
                    ?? store.tags.first { $0.name.lowercased().replacingOccurrences(of: " ", with: "").hasPrefix(key) }
                if found != nil { continue }
            }
            rest.append(word)
        }
        return (found, rest.joined(separator: " "))
    }
}
