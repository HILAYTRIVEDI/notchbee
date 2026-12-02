import Foundation
import Testing
@testable import NotchpilotCore

/// Mac action approvals, the raw-script gate, the subagent index with its stale-running rule, and the
/// hidden-context rule for promoted threads.
struct MacActionTests {
    // MARK: Fixtures

    private static func thread(_ id: String, parent: String? = nil, updated: Date = .now) -> String {
        let lineage = parent.map {
            #"{"parentThreadId":"\#($0)","relationshipToParent":"subagent","rootThreadId":"\#($0)"}"#
        } ?? #"{"parentThreadId":null,"relationshipToParent":null,"rootThreadId":"\#(id)"}"#
        return """
        {"createdBy":"agent","creationSource":"mcp","id":"\(id)","projectId":"p1","title":"\(id)",
         "providerInstanceId":"claudeAgent","modelSelection":{"instanceId":"claudeAgent","model":"m"},
         "runtimeMode":"approval-required","interactionMode":"default","branch":null,"worktreePath":null,
         "pullRequests":[],"activeProviderThreadId":null,"lineage":\(lineage),
         "forkedFrom":null,"createdAt":"2026-11-19T17:13:54.365Z","updatedAt":"\(ISO8601DateFormatter().string(from: updated))",
         "archivedAt":null,"settledOverride":null,"settledAt":null,"snoozedUntil":null,"snoozedAt":null,
         "lastVisitedAt":null,"deletedAt":null}
        """
    }

    private static func shell(_ id: String, parent: String? = nil, status: String = "idle", updated: Date = .now) -> String {
        var json = thread(id, parent: parent, updated: updated)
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

    private static func parentSummary(_ events: [AppEvent], id: String = "parent") -> SessionSummary? {
        for event in events {
            if case .sessionsResynced(let sessions) = event, let found = sessions.first(where: { $0.id == id }) { return found }
        }
        return nil
    }

    private static func approvalItem(_ extra: String) throws -> T3Client.TurnItem {
        let json = """
        {"type":"approval_request","id":"a1","requestId":"r1","requestKind":"mcp-elicitation","status":"waiting",
         "appName":"Open URL","prompt":"URL: https://example.com/a%20b","reason":"to show the docs"\(extra)}
        """
        return try JSONDecoder().decode(T3Client.TurnItem.self, from: Data(json.utf8))
    }

    // MARK: macAction decoding

    @Test func decodesAMacActionVerbatim() throws {
        let item = try Self.approvalItem(#","macAction":{"label":"Open URL","payload":[{"label":"URL","value":"https://example.com/a%20b"}],"reason":"to show the docs","isRawScript":false}"#)
        let mac = try #require(item.macAction)
        #expect(mac.label == "Open URL")
        #expect(mac.payload == [MacActionField(label: "URL", value: "https://example.com/a%20b")])
        #expect(mac.reason == "to show the docs")
        #expect(mac.isRawScript == false)
    }

    @Test func aRawScriptKeepsEveryLineAndAnItemWithoutMacActionIsNotOne() throws {
        let script = "tell application \\\"Finder\\\"\\n  activate\\nend tell"
        let item = try Self.approvalItem(#","macAction":{"label":"Run AppleScript","payload":[{"label":"Script","value":"\#(script)"}],"isRawScript":true}"#)
        let mac = try #require(item.macAction)
        #expect(mac.isRawScript && mac.reason == nil)
        #expect(mac.payload.first?.value == "tell application \"Finder\"\n  activate\nend tell")
        #expect(try Self.approvalItem("").macAction == nil)
    }

    @Test func aMacActionWithAMissingOrMalformedPayloadDecodesToNilSoItCannotBeApproved() throws {
        for extra in [
            #","macAction":{"label":"Open URL","isRawScript":false}"#,
            #","macAction":{"label":"Open URL","payload":"oops","isRawScript":false}"#,
            #","macAction":{"label":"Open URL","payload":[{"label":"URL"}],"isRawScript":false}"#,
            #","macAction":{"label":"Open URL","payload":[],"isRawScript":"no"}"#,
            #","macAction":{"payload":[],"isRawScript":false}"#,
        ] {
            #expect(try Self.approvalItem(extra).macAction == nil, "\(extra)")
        }
    }

    @Test func aMissingIsRawScriptMeansRawScript() throws {
        let item = try Self.approvalItem(#","macAction":{"label":"Run AppleScript","payload":[{"label":"Script","value":"beep"}]}"#)
        #expect(item.macAction?.isRawScript == true)
    }

    @Test func hiddenCharactersAreShownEscapedNeverRaw() {
        let field = MacActionField(label: "Path", value: "a\u{202E}b\u{200B}c\u{7}d\ne\tf")
        #expect(field.displayValue == "a\\u{202E}b\\u{200B}c\\u{7}d\ne\tf")
        #expect(field.value.contains("\u{202E}"))
        #expect("plain text é 😀".revealingHiddenCharacters == "plain text é 😀")
    }

    @Test func aNoParameterActionHasAnEmptyPayload() throws {
        let item = try Self.approvalItem(#","macAction":{"label":"Read clipboard","payload":[],"isRawScript":false}"#)
        #expect(item.macAction?.payload.isEmpty == true)
    }

    @Test func theApprovalRequestCarriesTheMacActionAndNeverRebrandsIt() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("parent")]), enrichment: false))
        let json = """
        {"thread":\(Self.thread("parent")),"runs":[],
         "runtimeRequests":[{"id":"r1","kind":"mcp-elicitation","status":"pending","createdAt":"2026-11-19T17:14:00.000Z",
           "responseCapability":{"type":"live"},"providerTurnId":null,"nativeRequestRef":{"driver":"claudeAgent","nativeId":"mac-action:1","strength":"strong"},"decision":null}],
         "turnItems":[{"type":"approval_request","id":"a1","requestId":"r1","requestKind":"mcp-elicitation","status":"waiting",
           "appName":"Open URL","prompt":"URL: x","reason":"because T3 Code said so",
           "macAction":{"label":"Open URL","payload":[{"label":"URL","value":"https://t3.chat/x"}],"reason":"because T3 Code said so","isRawScript":false}}],
         "checkpoints":[],"messages":[]}
        """
        let detail = try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.utf8))
        let events = projection.apply(.detailSnapshot(detail), detailThreadID: "parent")
        let request = try #require(events.compactMap { event -> ApprovalRequest? in
            if case .approvalRequested(let request) = event { request } else { nil }
        }.first)
        #expect(request.macAction?.label == "Open URL")
        #expect(request.macAction?.reason == "because T3 Code said so")
        #expect(request.macAction?.payload.first?.value == "https://t3.chat/x")
        #expect(request.canApprove && !request.canApproveOutsideNotch)
    }

    @Test func aMacActionRequestWithoutItsPayloadCannotBeApproved() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("parent")]), enrichment: false))
        let json = """
        {"thread":\(Self.thread("parent")),"runs":[],
         "runtimeRequests":[{"id":"r1","kind":"mcp-elicitation","status":"pending","createdAt":"2026-11-19T17:14:00.000Z",
           "responseCapability":{"type":"live"},"providerTurnId":null,"nativeRequestRef":{"driver":"claudeAgent","nativeId":"mac-action:1","strength":"strong"},"decision":null}],
         "turnItems":[],"checkpoints":[],"messages":[]}
        """
        let detail = try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.utf8))
        let request = try #require(projection.apply(.detailSnapshot(detail), detailThreadID: "parent").compactMap { event -> ApprovalRequest? in
            if case .approvalRequested(let request) = event { request } else { nil }
        }.first)
        #expect(request.macAction == nil && !request.canApprove)
    }

    // MARK: Raw-script gate and notifications

    private func request(raw: Bool, mac: Bool = true, canApprove: Bool = true) -> ApprovalRequest {
        ApprovalRequest(id: "r1", threadId: "t", sessionName: "S", toolName: "MCP", command: "Run AppleScript",
                        canApprove: canApprove,
                        macAction: mac ? MacActionApproval(label: "Run AppleScript", payload: [.init(label: "Script", value: "beep")], isRawScript: raw) : nil)
    }

    private let t0 = Date(timeIntervalSince1970: 1_000)

    /// A gate whose card has been on screen since `t0`.
    private func shownGate(_ id: String = "r1") -> ScriptReviewGate {
        var gate = ScriptReviewGate()
        gate.appeared(id, at: t0)
        return gate
    }

    @Test func aRawScriptCannotBeApprovedUntilItsBlockIsReadAndShownForASecond() {
        var gate = shownGate()
        let raw = request(raw: true)
        #expect(!gate.canApprove(raw, now: t0.addingTimeInterval(5)))
        // Scrolled to the end elsewhere does not count.
        gate.reportScroll("other", contentHeight: 300, containerHeight: 120, offset: 180)
        #expect(!gate.canApprove(raw, now: t0.addingTimeInterval(5)))
        // Mid-script is not the end.
        gate.reportScroll("r1", contentHeight: 300, containerHeight: 120, offset: 50)
        #expect(!gate.canApprove(raw, now: t0.addingTimeInterval(5)))
        gate.reportScroll("r1", contentHeight: 300, containerHeight: 120, offset: 180)
        #expect(!gate.canApprove(raw, now: t0.addingTimeInterval(0.5)))
        #expect(gate.canApprove(raw, now: t0.addingTimeInterval(1.0)))
        // Scrolling back up un-reads it.
        gate.reportScroll("r1", contentHeight: 300, containerHeight: 120, offset: 0)
        #expect(!gate.canApprove(raw, now: t0.addingTimeInterval(5)))
        gate.reportScroll("r1", contentHeight: 300, containerHeight: 120, offset: 180)
        gate.forget("r1")
        #expect(!gate.canApprove(raw, now: t0.addingTimeInterval(5)))
    }

    @Test func aScriptThatFitsItsBlockCountsAsReadOnFirstLayout() {
        var gate = shownGate()
        gate.reportScroll("r1", contentHeight: 90, containerHeight: 90, offset: 0)
        #expect(gate.hasReachedEnd("r1"))
        #expect(gate.canApprove(request(raw: true), now: t0.addingTimeInterval(1)))
        var shorter = shownGate()
        shorter.reportScroll("r1", contentHeight: 40, containerHeight: 120, offset: 0)
        #expect(shorter.canApprove(request(raw: true), now: t0.addingTimeInterval(1)))
    }

    @Test func aZeroSizedLayoutNeverCountsAsTheEnd() {
        var gate = shownGate()
        for (content, container) in [(0.0, 0.0), (0.0, 120.0), (300.0, 0.0)] {
            gate.reportScroll("r1", contentHeight: content, containerHeight: container, offset: 0)
            #expect(!gate.hasReachedEnd("r1"))
            #expect(!gate.canApprove(request(raw: true), now: t0.addingTimeInterval(5)))
        }
    }

    @Test func theMinimumOnScreenTimeStartsOverWhenTheCardLeaves() {
        var gate = shownGate()
        gate.reportScroll("r1", contentHeight: 50, containerHeight: 120, offset: 0)
        gate.appeared("r1", at: t0.addingTimeInterval(0.9)) // already shown: does not restart
        #expect(gate.canApprove(request(raw: true), now: t0.addingTimeInterval(1)))
        gate.disappeared("r1")
        #expect(!gate.canApprove(request(raw: true), now: t0.addingTimeInterval(5)))
        gate.appeared("r1", at: t0.addingTimeInterval(10))
        #expect(!gate.canApprove(request(raw: true), now: t0.addingTimeInterval(10.5)))
        #expect(gate.canApprove(request(raw: true), now: t0.addingTimeInterval(11)))
    }

    @Test func prunedRequestsAreForgotten() {
        var gate = shownGate()
        gate.reportScroll("r1", contentHeight: 50, containerHeight: 120, offset: 0)
        gate.prune(keeping: ["other"])
        #expect(!gate.hasReachedEnd("r1"))
        #expect(!gate.canApprove(request(raw: true), now: t0.addingTimeInterval(5)))
    }

    @Test func theGateNeverOverridesAnUnapprovableOrNonRawRequest() {
        var gate = ScriptReviewGate()
        #expect(gate.canApprove(request(raw: false)))
        #expect(gate.canApprove(request(raw: false, mac: false)))
        gate = shownGate()
        gate.reportScroll("r1", contentHeight: 50, containerHeight: 120, offset: 0)
        #expect(!gate.canApprove(request(raw: true, canApprove: false), now: t0.addingTimeInterval(5)))
    }

    @Test func theCoreRefusesAMacActionNotApprovedFromItsCard() {
        #expect(!request(raw: true).permitsApproval(reviewedInCard: false))
        #expect(!request(raw: false).permitsApproval(reviewedInCard: false))
        #expect(request(raw: false).permitsApproval(reviewedInCard: true))
        #expect(!request(raw: false, canApprove: false).permitsApproval(reviewedInCard: true))
        // Not a Mac action: the flag does not matter.
        #expect(request(raw: false, mac: false).permitsApproval(reviewedInCard: false))
        #expect(!request(raw: false, mac: false, canApprove: false).permitsApproval(reviewedInCard: true))
    }

    @Test func macActionsAreNeverApprovableFromABannerOrTheKeyboard() {
        #expect(!request(raw: true).canApproveOutsideNotch)
        #expect(!request(raw: false).canApproveOutsideNotch)
        #expect(request(raw: false, mac: false).canApproveOutsideNotch)
    }

    @Test func theBannerNamesTheActionAndSendsYouToTheNotchWithoutThePayload() {
        let body = ThreadNotificationKind.approval.body(sessionTitle: "Docs", approval: request(raw: true))
        #expect(body.contains("Run AppleScript") && body.contains("Review it in the notch"))
        #expect(!body.contains("beep"))
    }

    // MARK: Children index and stale-running rule

    @Test func aRunningChildKeepsItsParentRunningUntilItGoesStale() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell("parent"), Self.shell("c1", parent: "parent", status: "running"),
        ]), enrichment: false))
        #expect(Self.parentSummary(events)?.status == .running)
        #expect(projection.hasRunningSubagent("parent"))
        let expiry = try #require(projection.nextStaleExpiry())
        #expect(!projection.hasRunningSubagent("parent", now: expiry.addingTimeInterval(1)))
        #expect(abs(expiry.timeIntervalSinceNow - T3Client.Projection.staleInterval) < 5)
    }

    @Test func aLongQuietChildIsNotRunning() throws {
        var projection = T3Client.Projection()
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell("parent"),
            Self.shell("c1", parent: "parent", status: "running", updated: .now.addingTimeInterval(-3600)),
        ]), enrichment: false))
        #expect(Self.parentSummary(events)?.status == .idle)
        #expect(projection.nextStaleExpiry() == nil)
    }

    @Test func childrenFromBeforeTheEngineStartedAreNotRunning() throws {
        var projection = T3Client.Projection(engineEpoch: .now.addingTimeInterval(-60))
        let events = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell("parent"),
            Self.shell("old", parent: "parent", status: "running", updated: .now.addingTimeInterval(-300)),
        ]), enrichment: false))
        #expect(Self.parentSummary(events)?.status == .idle)

        var fresh = T3Client.Projection(engineEpoch: .now.addingTimeInterval(-600))
        let again = fresh.apply(.shellSnapshot(try Self.snapshot([
            Self.shell("parent"),
            Self.shell("live", parent: "parent", status: "running", updated: .now.addingTimeInterval(-300)),
        ]), enrichment: false))
        #expect(Self.parentSummary(again)?.status == .running)
    }

    @Test func theIndexFindsGrandchildrenAndFollowsUpdatesAndRemovals() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([
            Self.shell("parent"), Self.shell("c1", parent: "parent"), Self.shell("g1", parent: "c1"), Self.shell("other"),
        ]), enrichment: false))
        #expect(Set(projection.subagentDescendants(of: "parent")) == ["c1", "g1"])
        #expect(projection.subagentDescendants(of: "other").isEmpty)

        // A child that moves to another parent leaves the old index entry.
        let moved = try JSONDecoder().decode(T3Client.ThreadShell.self, from: Data(Self.shell("g1", parent: "other").utf8))
        _ = projection.apply(.threadUpdated(moved, archived: false, sequence: 5))
        #expect(Set(projection.subagentDescendants(of: "parent")) == ["c1"])
        #expect(projection.subagentDescendants(of: "other") == ["g1"])

        // A fresh snapshot rebuilds the index from scratch.
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("parent")]), enrichment: false))
        #expect(projection.subagentDescendants(of: "parent").isEmpty)
        #expect(projection.subagentDescendants(of: "other").isEmpty)
    }

    @Test func resyncingManyThreadsStaysCheap() throws {
        let children = (0..<400).map { Self.shell("c\($0)", parent: "p\($0 % 40)") }
        let parents = (0..<40).map { Self.shell("p\($0)") }
        var projection = T3Client.Projection()
        let started = Date()
        let events = projection.apply(.shellSnapshot(try Self.snapshot(parents + children), enrichment: false))
        #expect(Self.parentSummary(events, id: "p3")?.subagents.count == 10)
        #expect(Date().timeIntervalSince(started) < 2)
    }

    @Test func theChildListIsPrunedWhenItsParentIsGone() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("parent")]), enrichment: false))
        let json = """
        {"thread":\(Self.thread("parent")),"runs":[],"runtimeRequests":[],"checkpoints":[],"messages":[],
         "turnItems":[{"type":"subagent","id":"i1","subagentId":"s1","origin":"app_owned","driver":"codex","providerInstanceId":"codex",
          "childThreadId":"idle-child","prompt":"p","title":"t","result":null,"runId":"r","status":"completed",
          "startedAt":"2026-11-19T17:14:00.000Z","updatedAt":"2026-11-19T17:14:30.000Z","completedAt":null}]}
        """
        _ = projection.apply(.detailSnapshot(try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.utf8))),
                             detailThreadID: "parent")
        #expect(projection.canSubscribe("idle-child"))
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("fresh")]), enrichment: false))
        _ = projection.dropDetail("parent")
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("fresh")]), enrichment: false))
        #expect(!projection.canSubscribe("idle-child"))
    }

    // MARK: Hidden context

    private func user(_ id: String, _ text: String, at second: Int) -> ConversationEntry {
        ConversationEntry(id: id, kind: .user, text: text,
                          timestamp: "2026-11-19T17:14:\(String(format: "%02d", second)).000Z")
    }

    private let block = "<subagent_context>\nHistory\n</subagent_context>\n\n"

    @Test func onlyTheFirstUserMessageOfAPromotedThreadLosesItsContext() {
        let entries = [user("m2", block + "second", at: 9), user("m1", block + "first", at: 1)]
        let shown = PromotedSubagent.strippingFirstContext(in: entries, threadID: "promoted:n1")
        #expect(shown.first { $0.id == "m1" }?.text == "first")
        #expect(shown.first { $0.id == "m2" }?.text == block + "second")
    }

    @Test func otherThreadsAreNeverStripped() {
        let entries = [user("m1", block + "mine", at: 1)]
        #expect(PromotedSubagent.strippingFirstContext(in: entries, threadID: "thread-1") == entries)
        let live = PromotedSubagent.displayEntry(entries[0], threadID: "thread-1", existing: [])
        #expect(live.text == block + "mine")
    }

    @Test func aLiveMessageIsStrippedOnlyWhenItIsTheFirst() {
        let first = user("m1", block + "first", at: 1)
        #expect(PromotedSubagent.displayEntry(first, threadID: "promoted:n1", existing: []).text == "first")
        // The same entry arriving again (an update) is still the first.
        #expect(PromotedSubagent.displayEntry(first, threadID: "promoted:n1", existing: [first]).text == "first")
        let later = user("m2", block + "later", at: 5)
        #expect(PromotedSubagent.displayEntry(later, threadID: "promoted:n1", existing: [first]).text == block + "later")
    }

    @Test func aPromotedThreadsSnapshotStripsThroughTheProjection() throws {
        var projection = T3Client.Projection()
        _ = projection.apply(.shellSnapshot(try Self.snapshot([Self.shell("parent"), Self.shell("promoted:n1", parent: "parent")]),
                                            enrichment: false))
        let json = """
        {"thread":\(Self.thread("promoted:n1", parent: "parent")),"runs":[],"runtimeRequests":[],"checkpoints":[],"turnItems":[],
         "messages":[{"id":"m1","role":"user","text":"<subagent_context>\\nH\\n</subagent_context>\\n\\nhi","streaming":false,"createdAt":"2026-11-19T17:14:01.000Z"},
                     {"id":"m2","role":"user","text":"<subagent_context>x</subagent_context> again","streaming":false,"createdAt":"2026-11-19T17:14:09.000Z"}]}
        """
        let events = projection.apply(.detailSnapshot(try JSONDecoder().decode(T3Client.ThreadProjection.self, from: Data(json.utf8))),
                                      detailThreadID: "promoted:n1")
        let entries = events.compactMap { event -> [ConversationEntry]? in
            if case .conversationSnapshot(_, let entries) = event { entries } else { nil }
        }.first ?? []
        #expect(entries.first { $0.id == "message:m1" || $0.id == "m1" }?.text == "hi")
        #expect(entries.first { $0.id.hasSuffix("m2") }?.text.hasPrefix("<subagent_context>") == true)
    }

    // MARK: Notices

    @Test func recognisesTheEnginesAutomationDeniedMessage() {
        let message = "macOS blocked this: Notchbee is not allowed to control that app. Ask the user to allow Notchbee in System Settings → Privacy & Security → Automation, then try again."
        #expect(UserNotice.isAutomationDenied(message))
        #expect(UserNotice.isAutomationDenied("Error: " + message))
        #expect(!UserNotice.isAutomationDenied("macOS blocked this: Notchbee needs Accessibility access."))
    }

    @Test func aToolResultWithTheDeniedMessageIsFlagged() throws {
        let message = "macOS blocked this: Notchbee is not allowed to control that app. Ask the user."
        let json = """
        {"type":"dynamic_tool","id":"t1","toolName":"mac_open_app","status":"completed","input":{},
         "startedAt":"2026-11-19T17:14:00.000Z","output":{"content":[{"type":"text","text":"\(message)"}]}}
        """
        let item = try JSONDecoder().decode(T3Client.TurnItem.self, from: Data(json.utf8))
        #expect(item.automationDenied)
        #expect(item.entry?.detail?.automationDenied == true)
    }
}
