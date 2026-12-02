import Foundation
import Testing
@testable import NotchpilotCore

/// Subagents as real sub-sessions: tracked under their parent, never listed, named, and replied to.
struct SubagentSessionTests {
    private static let parentID = "parent-thread"

    private static func thread(_ id: String, title: String, parent: String? = nil, creationSource: String = "mcp") -> String {
        let lineage = parent.map {
            #"{"parentThreadId":"\#($0)","relationshipToParent":"subagent","rootThreadId":"\#($0)"}"#
        } ?? #"{"parentThreadId":null,"relationshipToParent":null,"rootThreadId":"\#(id)"}"#
        return """
        {"createdBy":"agent","creationSource":"\(creationSource)","id":"\(id)","projectId":"p1","title":"\(title)",
         "providerInstanceId":"claudeAgent","modelSelection":{"instanceId":"claudeAgent","model":"m"},
         "runtimeMode":"approval-required","interactionMode":"default","branch":null,"worktreePath":null,
         "pullRequests":[],"activeProviderThreadId":null,"lineage":\(lineage),
         "forkedFrom":null,"createdAt":"2026-11-19T17:13:54.365Z","updatedAt":"\(ISO8601DateFormatter().string(from: .now))",
         "archivedAt":null,"settledOverride":null,"settledAt":null,"snoozedUntil":null,"snoozedAt":null,
         "lastVisitedAt":null,"deletedAt":null}
        """
    }

    private static func shell(_ id: String, title: String, parent: String? = nil, status: String = "idle",
                              creationSource: String = "mcp") -> String {
        var json = thread(id, title: title, parent: parent, creationSource: creationSource)
        json.removeLast()
        return json + #","status":"\#(status)","activityRunStatus":null,"latestRunCompletedAt":null,"lastError":null,"pendingRuntimeRequest":null}"#
    }

    private static func snapshot(_ threads: [String]) throws -> T3Client.ShellSnapshot {
        let json = """
        {"snapshotSequence":1,"projects":[{"id":"p1","title":"Proj","workspaceRoot":"/tmp/p","repositoryName":"p",
         "archivedAt":null,"defaultModelSelection":null,"scripts":[],"createdAt":"2026-11-19T17:00:00.000Z",
         "updatedAt":"2026-11-19T17:00:00.000Z","deletedAt":null}],"threads":[\(threads.joined(separator: ","))]}
        """
        return try JSONDecoder().decode(T3Client.ShellSnapshot.self, from: Data(json.utf8))
    }

    private static func resynced(_ events: [AppEvent]) -> [SessionSummary] {
        events.compactMap { event -> [SessionSummary]? in
            if case .sessionsResynced(let sessions) = event { sessions } else { nil }
        }.first ?? []
    }

    private static func item(origin: String = "app_owned", title: String?, prompt: String, child: String) -> T3Client.TurnItem {
        let titleJSON = title.map { #""\#($0)""# } ?? "null"
        let json = """
        {"type":"subagent","id":"i-\(child)","subagentId":"s-\(child)","origin":"\(origin)","driver":"codex",
         "providerInstanceId":"codex","childThreadId":"\(child)","prompt":"\(prompt)","title":\(titleJSON),"result":null,
         "runId":"run-1","status":"running","startedAt":"2026-11-19T17:14:00.000Z","updatedAt":"2026-11-19T17:14:30.000Z",
         "completedAt":null}
        """
        return try! JSONDecoder().decode(T3Client.TurnItem.self, from: Data(json.utf8))
    }

    // MARK: Hidden from the top level, grouped under the parent

    @Test func childrenAreNotTopLevelSessionsButGroupUnderTheirParent() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Trip planning", status: "running"),
            Self.shell("c1", title: "Surat weather", parent: Self.parentID, status: "running"),
            Self.shell("c2", title: "Hotel prices", parent: Self.parentID, status: "completed"),
            Self.shell("other", title: "Unrelated"),
        ]), enrichment: false))
        let sessions = Self.resynced(events)

        #expect(Set(sessions.map(\.id)) == [Self.parentID, "other"])
        let parent = try #require(sessions.first { $0.id == Self.parentID })
        #expect(Set(parent.subagents.map(\.id)) == ["c1", "c2"])
        #expect(parent.agentsLabel == "2 agents" && parent.runningSubagents == 1)
        #expect(parent.subagents.allSatisfy { $0.parentSessionID == Self.parentID && !$0.isProviderNative })
        #expect(Set(parent.subagents.map(\.title)) == ["Surat weather", "Hotel prices"])
        #expect(sessions.first { $0.id == "other" }?.subagents.isEmpty == true)

        // The reducer keeps only the top level in `sessions`.
        let state = reduce(state: StateSnapshot(), event: .sessionsResynced(sessions))
        #expect(state.sessions.map(\.id).sorted() == ["other", Self.parentID])
    }

    @Test func aChildUpdateRefreshesTheParentRowAndNeverAddsARow() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Trip planning"),
            Self.shell("c1", title: "Surat weather", parent: Self.parentID, status: "running"),
        ]), enrichment: false))
        let finished = try JSONDecoder().decode(
            T3Client.ThreadShell.self,
            from: Data(Self.shell("c1", title: "Surat weather", parent: Self.parentID, status: "completed").utf8))
        let updates = projection.apply(.threadUpdated(finished, archived: false, sequence: 2))
        let sessions = updates.compactMap { event -> SessionSummary? in
            if case .sessionUpdated(let session) = event { session } else { nil }
        }
        #expect(sessions.map(\.id) == [Self.parentID])
        #expect(sessions.first?.subagents.first?.status == .completed)
    }

    @Test func grandchildrenGroupUnderTheListedAncestor() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Top"),
            Self.shell("c1", title: "Child", parent: Self.parentID),
            Self.shell("g1", title: "Grandchild", parent: "c1"),
        ]), enrichment: false))
        let parent = try #require(Self.resynced(events).first)
        #expect(Set(parent.subagents.map(\.id)) == ["c1", "g1"])
        #expect(parent.subagents.allSatisfy { $0.parentSessionID == Self.parentID })
    }

    @Test func providerNativeChildrenAreFlaggedNativeButTakeMessages() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Top"),
            Self.shell("n1", title: "Native", parent: Self.parentID, creationSource: "provider"),
        ]), enrichment: false))
        let parent = try #require(Self.resynced(events).first)
        #expect(parent.subagents.first?.isProviderNative == true)
        let open = OpenSubagent(child: try #require(parent.subagents.first), parent: parent)
        #expect(open.info.isProviderNative && open.info.childThreadId == "n1")
        // Promotion makes the open view the app-owned twin of the same agent.
        #expect(open.promoted.info.origin == "app_owned" && !open.promoted.info.isProviderNative)
        #expect(open.promoted.info.childThreadId == "promoted:n1" && open.promoted.parentThreadID == Self.parentID)
    }

    // MARK: Naming

    @Test func namingPrefersTheThreadTitleThenTheItemTitleThenThePrompt() {
        #expect(SubagentNaming.name(threadTitle: "Surat weather", itemTitle: "x", prompt: "p") == "Surat weather")
        #expect(SubagentNaming.name(threadTitle: "Subagent", itemTitle: "Hotel prices", prompt: "p") == "Hotel prices")
        #expect(SubagentNaming.name(threadTitle: nil, itemTitle: nil, prompt: "Check Paris\nthen sum") == "Check Paris")
        #expect(SubagentNaming.name(threadTitle: "", itemTitle: "", prompt: "") == "Subagent")
        #expect(SubagentNaming.name(threadTitle: nil, itemTitle: nil, prompt: "  \n ") == "Subagent")
    }

    @Test func aPlaceholderThreadTitleLosesToThePromptButBeatsNothing() {
        #expect(SubagentNaming.isGeneric("Trip subagent 2") && SubagentNaming.isGeneric("Subagent"))
        #expect(!SubagentNaming.isGeneric("Subagent runner for tests"))
        #expect(SubagentNaming.name(threadTitle: "Trip subagent 2", itemTitle: nil, prompt: "Look up hotels") == "Look up hotels")
        #expect(SubagentNaming.name(threadTitle: "Trip subagent 2", itemTitle: nil, prompt: "") == "Trip subagent 2")
    }

    @Test func aCodexAgentPathReadsAsATitle() {
        #expect(SubagentNaming.clean("/root/surat_weather") == "Surat weather")
        #expect(SubagentNaming.name(threadTitle: nil, itemTitle: "/root/hotel-prices", prompt: "") == "Hotel prices")
        #expect(SubagentNaming.clean("Fix /etc/hosts please") == "Fix /etc/hosts please")
    }

    @Test func codexRowsWithAnEmptyPromptTakeTheirTitleFromTheItemOrThread() throws {
        // Codex starts a subagent with no prompt and the agent path as its title; the item's title was never read.
        let item = Self.item(origin: "provider_native", title: "/root/surat_weather", prompt: "", child: "n1")
        let info = try #require(item.subagent)
        #expect(info.firstPromptLine.isEmpty && info.title == "/root/surat_weather")
        #expect(info.displayName() == "Surat weather")
        #expect(item.entry?.text == "Surat weather")
        // The thread's own title wins when it says more.
        #expect(info.displayName(threadTitle: "Surat weather forecast") == "Surat weather forecast")
        let bare = try #require(Self.item(title: nil, prompt: "", child: "n2").subagent)
        #expect(bare.displayName() == "Subagent")
    }

    @Test func aChildsTitleFallsBackToTheParentsTimeline() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Trip planning"),
            Self.shell("n1", title: "Subagent", parent: Self.parentID, creationSource: "provider"),
        ]), enrichment: false))
        let json = """
        {"thread":\(Self.thread(Self.parentID, title: "Trip planning")),"runs":[],"runtimeRequests":[],
         "turnItems":[],"checkpoints":[],"messages":[]}
        """
        var detail = try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.utf8))
        detail = try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.replacingOccurrences(
            of: #""turnItems":[]"#,
            with: #""turnItems":[{"type":"subagent","id":"i1","subagentId":"s1","origin":"provider_native","driver":"codex","providerInstanceId":"codex","childThreadId":"n1","prompt":"","title":"/root/surat_weather","result":null,"runId":"r","status":"running","startedAt":"2026-11-19T17:14:00.000Z","updatedAt":"2026-11-19T17:14:30.000Z","completedAt":null}]"#).utf8))
        let events = projection.apply(.detailSnapshot(detail), detailThreadID: Self.parentID)
        let parent = events.compactMap { event -> SessionSummary? in
            if case .sessionUpdated(let session) = event { session } else { nil }
        }.last
        #expect(parent?.subagents.first?.title == "Surat weather")
    }

    // MARK: Replies go to the child

    @Test func openingAChildThenRepliesTargetTheChildThread() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Trip planning"),
            Self.shell("c1", title: "Surat weather", parent: Self.parentID, status: "running"),
        ]), enrichment: false))
        let parent = try #require(Self.resynced(events).first)
        let child = try #require(parent.subagents.first)

        var state = reduce(state: StateSnapshot(), event: .sessionsResynced([parent]))
        state = reduce(state: state, event: .openSubagent(OpenSubagent(child: child, parent: parent)))
        let open = try #require(state.openSubagent)
        #expect(state.openThreadID == "c1" && open.parentThreadID == Self.parentID && !open.info.isProviderNative)
        #expect(open.name(in: state.sessions) == "Surat weather")

        // The composer sends to the open thread, and the request carries the child's id.
        let sessionID = try #require(state.openThreadID)
        let message = T3Client.DispatchMessage(threadId: sessionID, text: "also check Surat tomorrow", attachments: [])
        let encoded = try JSONSerialization.jsonObject(with: JSONEncoder().encode(message)) as? [String: Any]
        #expect(encoded?["threadId"] as? String == "c1")
        #expect(JSONSerialization.isValidJSONObject(encoded as Any))

        // Back returns to the parent.
        state = reduce(state: state, event: .openThread(Self.parentID))
        #expect(state.openThreadID == Self.parentID && state.openSubagent == nil)
    }

    // MARK: Promotion of provider-native children

    private static func nativeFixture() throws -> T3Client.Projection {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try snapshot([
            shell(parentID, title: "Top"),
            shell("n1", title: "/root/surat_weather", parent: parentID, creationSource: "provider"),
            shell("n2", title: "/root/rajkot", parent: parentID, creationSource: "provider"),
        ]), enrichment: false))
        return projection
    }

    @Test func aMessageToANativeChildGoesToItSoTheEnginePromotesIt() throws {
        let projection = try Self.nativeFixture()
        #expect(projection.messageTarget(for: "n1") == "n1")
        #expect(projection.messageTarget(for: "not-a-thread") == "not-a-thread")
    }

    @Test func onceTheTwinExistsMessagesGoToItAndItReplacesTheNativeChild() throws {
        var projection = try Self.nativeFixture()
        let twin = try JSONDecoder().decode(
            T3Client.ThreadShell.self,
            from: Data(Self.shell("promoted:n1", title: "Surat weather", parent: Self.parentID, status: "running").utf8))
        let updates = projection.apply(.threadUpdated(twin, archived: false, sequence: 2))

        #expect(projection.messageTarget(for: "n1") == "promoted:n1")
        // Idempotent: asking again, or for the twin itself, never creates a second one.
        #expect(projection.messageTarget(for: "n1") == projection.messageTarget(for: "n1"))
        #expect(projection.messageTarget(for: "promoted:n1") == "promoted:n1")
        #expect(projection.messageTarget(for: "n2") == "n2")

        let parent = try #require(updates.compactMap { event -> SessionSummary? in
            if case .sessionUpdated(let session) = event, session.id == Self.parentID { session } else { nil }
        }.last)
        // One entry for the agent: the twin, not the native thread; the other native child stays.
        #expect(Set(parent.subagents.map(\.id)) == ["promoted:n1", "n2"])
        #expect(parent.subagents.first { $0.id == "promoted:n1" }?.isProviderNative == false)
        #expect(parent.agentsLabel == "2 agents")
    }

    @Test func theOpenNativeChildMovesToItsTwinOnceThePromotionLands() throws {
        var projection = try Self.nativeFixture()
        var events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell(Self.parentID, title: "Top"),
            Self.shell("n1", title: "/root/surat_weather", parent: Self.parentID, creationSource: "provider"),
        ]), enrichment: false))
        let before = try #require(Self.resynced(events).first)
        var state = reduce(state: StateSnapshot(), event: .sessionsResynced([before]))
        state = reduce(state: state, event: .openSubagent(OpenSubagent(child: try #require(before.subagents.first), parent: before)))
        #expect(state.openThreadID == "n1")

        let twin = try JSONDecoder().decode(
            T3Client.ThreadShell.self,
            from: Data(Self.shell("promoted:n1", title: "Surat weather", parent: Self.parentID, status: "running").utf8))
        events = projection.apply(.threadUpdated(twin, archived: false, sequence: 3))
        for event in events { state = reduce(state: state, event: event) }
        #expect(state.openThreadID == "promoted:n1")
        #expect(state.openSubagent?.info.origin == "app_owned" && state.openSubagent?.parentThreadID == Self.parentID)
    }

    @Test func aPromotedTwinReplacesTheNativeRowInTheParentsTimeline() throws {
        func entry(_ id: String, origin: String, child: String, at second: Int) throws -> ConversationEntry {
            let json = """
            {"type":"subagent","id":"i-\(id)","subagentId":"s-\(id)","origin":"\(origin)","driver":"codex",
             "providerInstanceId":"codex","childThreadId":"\(child)","prompt":"","title":"/root/\(id)","result":null,
             "runId":"run-1","status":"completed","startedAt":"2026-11-19T17:14:\(String(format: "%02d", second)).000Z",
             "updatedAt":"2026-11-19T17:14:\(String(format: "%02d", second)).000Z","completedAt":null}
            """
            return try #require(try JSONDecoder().decode(T3Client.TurnItem.self, from: Data(json.utf8)).entry)
        }
        var conversation = ThreadConversation([
            try entry("a", origin: "provider_native", child: "n1", at: 1),
            try entry("b", origin: "provider_native", child: "n2", at: 2),
        ])
        func rows() -> [Int] {
            conversation.timelineRows.compactMap { row in if case .subagents(let group) = row { group.items.count } else { nil } }
        }
        #expect(rows() == [2])

        // The twin lands after the native row: a partial rebuild would miss the row above it.
        conversation.upsert(try entry("c", origin: "app_owned", child: "promoted:n1", at: 3))
        #expect(rows() == [2])
        let children = conversation.subagents.compactMap(\.childThreadId)
        #expect(Set(children) == ["n2", "promoted:n1"])
        // Starting from the full entries gives the same rows.
        #expect(ThreadConversation(conversation.entries).subagents.compactMap(\.childThreadId) == children)
    }

    @Test func theContextBlockOfAPromotedSessionNeverShowsAsWhatTheUserTyped() {
        let raw = "<subagent_context>\nYou are \"Surat weather\".\n</subagent_context>\n\nand Rajkot?"
        #expect(PromotedSubagent.strippingContext(from: raw) == "and Rajkot?")
        #expect(PromotedSubagent.strippingContext(from: "plain message") == "plain message")
        #expect(PromotedSubagent.nativeThreadID(of: "promoted:n1") == "n1")
        #expect(PromotedSubagent.nativeThreadID(of: "n1") == nil)
    }
}
