import Foundation
import Testing
@testable import NotchpilotCore

struct SubagentTests {
    private static let parentID = "parent-thread"
    private static let childID = "child-thread"

    private static func thread(_ id: String, title: String = "Weather", parent: String? = nil, creationSource: String = "web") -> String {
        let lineage = parent.map {
            #"{"parentThreadId":"\#($0)","relationshipToParent":"subagent","rootThreadId":"\#($0)"}"#
        } ?? #"{"parentThreadId":null,"relationshipToParent":null,"rootThreadId":"\#(id)"}"#
        return """
        {"createdBy":"user","creationSource":"\(creationSource)","id":"\(id)","projectId":"p1","title":"\(title)",
         "providerInstanceId":"claudeAgent","modelSelection":{"instanceId":"claudeAgent","model":"m"},
         "runtimeMode":"approval-required","interactionMode":"default","branch":null,"worktreePath":null,
         "pullRequests":[],"activeProviderThreadId":null,"lineage":\(lineage),
         "forkedFrom":null,"createdAt":"2026-11-19T17:13:54.365Z","updatedAt":"\(ISO8601DateFormatter().string(from: .now))",
         "archivedAt":null,"settledOverride":null,"settledAt":null,"snoozedUntil":null,"snoozedAt":null,
         "lastVisitedAt":null,"deletedAt":null}
        """
    }

    private static func shell(_ id: String, title: String = "Weather", parent: String? = nil, status: String = "idle",
                              pending: String = "null", creationSource: String = "web") -> String {
        var json = thread(id, title: title, parent: parent, creationSource: creationSource)
        json.removeLast()
        return json + #","status":"\#(status)","activityRunStatus":null,"latestRunCompletedAt":null,"lastError":null,"pendingRuntimeRequest":\#(pending)}"#
    }

    private static func item(_ id: String, subagent: String, status: String = "running", prompt: String = "Check Paris weather\\nthen summarize",
                             result: String = "null", extra: String = "", started: String = "2026-11-19T17:14:00.000Z",
                             run: String = "run-1", child: String = #""child-thread""#) -> String {
        """
        {"type":"subagent","id":"\(id)","subagentId":"\(subagent)","origin":"provider_native","driver":"claudeAgent",
         "providerInstanceId":"claudeAgent","childThreadId":\(child),"prompt":"\(prompt)","result":\(result),
         "runId":"\(run)","status":"\(status)","startedAt":"\(started)","updatedAt":"2026-11-19T17:14:30.000Z",
         "completedAt":null\(extra)}
        """
    }

    private static func item(_ json: String) throws -> T3Client.TurnItem {
        try JSONDecoder().decode(T3Client.TurnItem.self, from: Data(json.utf8))
    }

    private static func snapshot(thread: String? = nil, items: [String], requests: [String] = []) throws -> T3Client.ThreadProjection {
        let json = """
        {"thread":\(thread ?? Self.thread(parentID)),"runs":[],"runtimeRequests":[\(requests.joined(separator: ","))],
         "turnItems":[\(items.joined(separator: ","))],"checkpoints":[],"messages":[]}
        """
        return try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.utf8))
    }

    // MARK: Decoding

    @Test func decodesASubagentItem() throws {
        let decoded = try Self.item(Self.item("i1", subagent: "s1", extra: #","progress":"Fetching""#))
        let info = try #require(decoded.subagent)
        #expect(info.subagentId == "s1" && info.childThreadId == "child-thread")
        #expect(info.origin == "provider_native" && info.isProviderNative)
        #expect(info.firstPromptLine == "Check Paris weather")
        #expect(info.progress == "Fetching" && info.result == nil)
        #expect(info.status == .running && info.turnID == "run-1")
        let entry = try #require(decoded.entry)
        #expect(entry.kind == .subagent && entry.text == "Check Paris weather")
    }

    @Test func aNullChildThreadAndAppOwnedOriginDecode() throws {
        let json = Self.item("i2", subagent: "s2", status: "completed", result: #""Sunny""#, child: "null")
            .replacingOccurrences(of: "provider_native", with: "app_owned")
        let info = try #require(try Self.item(json).subagent)
        #expect(info.childThreadId == nil && !info.isProviderNative)
        #expect(info.result == "Sunny" && info.status == .done)
    }

    @Test func omittedBodiesAreRestoredFromTheEarlierItemInASnapshot() throws {
        let full = Self.item("i1", subagent: "s1", result: #""Sunny""#)
        // The later update drops both bodies; it can arrive before the full one in the array.
        let deduped = Self.item("i1b", subagent: "s1", status: "completed", prompt: "",
                                result: "null", extra: #","promptOmitted":true,"resultOmitted":true"#)
        var projection = T3Client.Projection()
        _ = projection.apply(.detailSnapshot(try Self.snapshot(items: [deduped, full])), detailThreadID: Self.parentID)
        let entries = try #require(projection.details[Self.parentID]).conversation.entries
        let restored = try #require(entries.first { $0.id == "activity:i1b" }?.detail?.subagent)
        #expect(restored.prompt.hasPrefix("Check Paris weather"))
        #expect(restored.result == "Sunny")
        #expect(restored.status == .done)
    }

    @Test func liveUpdatesNeverBlankThePromptOrResult() throws {
        var projection = T3Client.Projection()
        let first = Self.item("i1", subagent: "s1", result: #""Sunny""#)
        _ = projection.apply(.detailSnapshot(try Self.snapshot(items: [first])), detailThreadID: Self.parentID)
        let update = try Self.item(Self.item("i1", subagent: "s1", status: "completed", prompt: "", result: "null",
                                             extra: #","promptOmitted":true,"resultOmitted":true"#))
        _ = projection.apply(.detailEvent(.item(update)), detailThreadID: Self.parentID)
        let info = try #require(projection.details[Self.parentID]?.conversation.entries.first?.detail?.subagent)
        #expect(info.prompt.hasPrefix("Check Paris weather") && info.result == "Sunny" && info.status == .done)
    }

    // MARK: Grouping

    private func entry(_ id: String, status: String = "running", turn: String = "run-1", at second: Int) throws -> ConversationEntry {
        let stamp = String(format: "2026-11-19T17:14:%02d.000Z", second)
        return try #require(try Self.item(Self.item(id, subagent: id, status: status, started: stamp, run: turn)).entry)
    }

    private func message(_ id: String, at second: Int) -> ConversationEntry {
        ConversationEntry(id: id, kind: .assistant, text: "hi", timestamp: String(format: "2026-11-19T17:14:%02d.000Z", second))
    }

    @Test func consecutiveSubagentsFromOneTurnShareARowWithStatusCounts() throws {
        let entries = [try entry("a", at: 1), try entry("b", status: "completed", at: 2),
                       try entry("c", status: "failed", at: 3), try entry("d", at: 4)]
        let rows = ConversationTimeline.rows(entries)
        guard rows.count == 1, case .subagents(let group) = rows[0] else { Issue.record("Expected one group, got \(rows)"); return }
        #expect(group.items.count == 4 && group.running == 2 && group.failed == 1)
        #expect(group.title == "4 subagents" && group.statusText == "2 running · 1 failed")
    }

    @Test func groupSummaryReadsAllDoneOrFailed() throws {
        let done = SubagentGroup(id: "g", entries: [try entry("a", status: "completed", at: 1)])
        #expect(done.title == "1 subagent" && done.statusText == "all done" && !done.isRunning)
        let failed = SubagentGroup(id: "g", entries: [try entry("a", status: "completed", at: 1), try entry("b", status: "failed", at: 2)])
        #expect(failed.statusText == "1 failed")
    }

    @Test func aMessageOrANewTurnSplitsGroups() throws {
        let entries = [try entry("a", at: 1), try entry("b", at: 2), message("m", at: 3),
                       try entry("c", at: 4), try entry("d", turn: "run-2", at: 5)]
        let rows = ConversationTimeline.rows(entries)
        #expect(rows.count == 4)
        guard case .subagents(let first) = rows[0], case .subagents(let second) = rows[2],
              case .subagents(let third) = rows[3] else { Issue.record("Unexpected rows \(rows)"); return }
        #expect(first.items.count == 2 && second.items.count == 1 && third.items.count == 1)
    }

    @Test func updatingASubagentUpdatesItsGroupRowLive() throws {
        var conversation = ThreadConversation([try entry("a", at: 1), try entry("b", at: 2)])
        conversation.upsert(try entry("b", status: "completed", at: 2))
        conversation.upsert(try entry("c", at: 3))
        #expect(conversation.timelineRows.count == 1)
        guard case .subagents(let group) = conversation.timelineRows[0] else { Issue.record("Expected a group"); return }
        #expect(group.items.count == 3 && group.running == 2)
        #expect(group.id == "activity:a")
    }

    // MARK: Approvals

    private static let request = """
    {"id":"req-1","kind":"command","status":"pending","responseCapability":{"type":"live","providerSessionId":"s1"},
     "createdAt":"2026-11-19T17:14:00.000Z","resolvedAt":null,"decision":null}
    """

    private static func shellSnapshot(_ threads: [String]) throws -> T3Client.ShellSnapshot {
        let json = """
        {"snapshotSequence":1,"projects":[{"id":"p1","title":"Proj","workspaceRoot":"/tmp/p","repositoryName":"p",
         "archivedAt":null,"defaultModelSelection":null,"scripts":[],"createdAt":"2026-11-19T17:00:00.000Z",
         "updatedAt":"2026-11-19T17:00:00.000Z","deletedAt":null}],"threads":[\(threads.joined(separator: ","))]}
        """
        return try JSONDecoder().decode(T3Client.ShellSnapshot.self, from: Data(json.utf8))
    }

    @Test func aSubagentApprovalSurfacesOnTheParentAndRespondsToTheChild() throws {
        var projection = T3Client.Projection()
        let pending = #"{"id":"req-1","kind":"command"}"#
        let events = projection.apply(.shellSnapshot(try Self.shellSnapshot([
            Self.shell(Self.parentID, title: "Weather run"),
            Self.shell(Self.childID, title: "Paris lookup", parent: Self.parentID, status: "running",
                       pending: pending, creationSource: "provider"),
        ]), enrichment: false))
        // The child never gets a row of its own.
        let sessions = events.compactMap { event -> [SessionSummary]? in
            if case .sessionsResynced(let sessions) = event { sessions } else { nil }
        }.first
        #expect(sessions?.map(\.id) == [Self.parentID])
        // The shell says the child needs an approval, so its detail gets subscribed.
        #expect(projection.approvalThreads == [Self.childID])

        let detail = try Self.snapshot(thread: Self.thread(Self.childID, title: "Paris lookup", parent: Self.parentID,
                                                           creationSource: "provider"),
                                       items: [], requests: [Self.request])
        let detailEvents = projection.apply(.detailSnapshot(detail), detailThreadID: Self.childID)
        let approval = try #require(detailEvents.compactMap { event -> ApprovalRequest? in
            if case .approvalRequested(let request) = event { request } else { nil }
        }.first)
        #expect(approval.threadId == Self.childID)
        #expect(approval.parentThreadId == Self.parentID)
        #expect(approval.sessionThreadId == Self.parentID)
        #expect(approval.sessionName == "Weather run")
        #expect(approval.subagentName == "Paris lookup")
        #expect(approval.concerns(Self.parentID) && approval.concerns(Self.childID) && !approval.concerns("other"))

        // The parent's row and the notch treat the request as the parent's.
        var state = StateSnapshot()
        state = reduce(state: state, event: .sessionsResynced(sessions ?? []))
        state = reduce(state: state, event: .approvalRequested(approval))
        #expect(state.uiState == .needsApproval)
        #expect(state.pendingApprovals.filter { $0.concerns(Self.parentID) }.count == 1)
        state = reduce(state: state, event: .sessionRemoved(sessionId: Self.parentID))
        #expect(state.pendingApprovals.isEmpty)
    }

    @Test func aRunningChildKeepsItsParentRunning() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.shellSnapshot([
            Self.shell(Self.parentID, status: "completed"),
            Self.shell(Self.childID, parent: Self.parentID, status: "running"),
        ]), enrichment: false))
        let sessions = events.compactMap { event -> [SessionSummary]? in
            if case .sessionsResynced(let sessions) = event { sessions } else { nil }
        }.first
        #expect(sessions?.first?.status == .running)

        // When the child finishes the parent's row is refreshed.
        let finished = try JSONDecoder().decode(T3Client.ThreadShell.self,
                                                from: Data(Self.shell(Self.childID, parent: Self.parentID, status: "completed").utf8))
        let updates = projection.apply(.threadUpdated(finished, archived: false, sequence: 2))
        guard case .sessionUpdated(let parent)? = updates.first else { Issue.record("Expected a parent update"); return }
        #expect(parent.id == Self.parentID && parent.status == .completed)
    }

    @Test func subagentUserInputsCarryTheirParentToo() throws {
        let question = UserInputRequest(id: "q", threadId: Self.childID, sessionName: "Weather run", questions: [],
                                        parentThreadId: Self.parentID, subagentName: "Paris lookup")
        #expect(question.sessionThreadId == Self.parentID && question.concerns(Self.parentID))
        var state = reduce(state: StateSnapshot(), event: .userInputRequested(question))
        #expect(state.uiState == .needsInput)
        state = reduce(state: state, event: .sessionRemoved(sessionId: Self.parentID))
        #expect(state.pendingUserInputs.isEmpty)
    }

    @Test func openingASubagentAndGoingBack() throws {
        let info = try #require(try Self.item(Self.item("i1", subagent: "s1")).subagent)
        var state = reduce(state: StateSnapshot(), event: .openThread(Self.parentID))
        state = reduce(state: state, event: .openSubagent(OpenSubagent(info: info, parentThreadID: Self.parentID, parentTitle: "Weather")))
        #expect(state.openThreadID == Self.childID && state.openSubagent?.parentTitle == "Weather" && state.panelTab == .thread)
        state = reduce(state: state, event: .openThread(Self.parentID))
        #expect(state.openThreadID == Self.parentID && state.openSubagent == nil)
    }
}
