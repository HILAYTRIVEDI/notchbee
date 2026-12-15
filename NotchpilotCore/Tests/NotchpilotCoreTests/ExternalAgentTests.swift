import Foundation
import Testing
@testable import NotchbeeBridge
@testable import NotchpilotCore

private func hook(_ event: String, _ extra: [String: JSONValue] = [:], session: String = "s1") -> JSONValue {
    var fields: [String: JSONValue] = [
        "hook_event_name": .string(event), "session_id": .string(session), "cwd": .string("/tmp/example-app"),
    ]
    fields.merge(extra) { _, new in new }
    return .object(fields)
}

struct HookTranslatorTests {
    @Test func readsClaudeCodeEvents() throws {
        let prompt = try #require(HookTranslator.signal(source: "claude-code",
                                                        payload: hook("UserPromptSubmit", ["prompt": "Fix the build"])))
        #expect(prompt.event == .prompt("Fix the build"))
        #expect(prompt.sessionID == "ext:claude-code:s1")
        #expect(prompt.cwd == "/tmp/example-app")

        let permission = try #require(HookTranslator.signal(source: "claude-code", payload: hook("PermissionRequest", [
            "tool_name": "Bash",
            "tool_input": .object(["command": "npm test", "description": "Run the tests"]),
        ])))
        #expect(permission.event == .permission(.init(name: "Bash", subject: "npm test", fullInput: "npm test",
                                                      reason: "Run the tests")))

        let stop = try #require(HookTranslator.signal(source: "codex",
                                                      payload: hook("Stop", ["last_assistant_message": "Done."])))
        #expect(stop.event == .stopped(lastMessage: "Done."))
    }

    @Test func showsEveryInputFieldWhenACommandIsNotAlone() throws {
        let signal = try #require(HookTranslator.signal(source: "claude-code", payload: hook("PermissionRequest", [
            "tool_name": "Bash",
            "tool_input": .object(["command": "rm -rf build", "run_in_background": .bool(true), "timeout": .number(5)]),
        ])))
        guard case .permission(let call) = signal.event else { Issue.record("not a permission"); return }
        #expect(call.subject == "rm -rf build")
        #expect(call.fullInput.contains("run_in_background"))
    }

    @Test func ignoresWhatItCannotUse() {
        #expect(HookTranslator.signal(source: "cursor", payload: hook("Stop")) == nil)
        #expect(HookTranslator.signal(source: "claude-code", payload: .object(["hook_event_name": "Stop"])) == nil)
        #expect(HookTranslator.signal(source: "claude-code",
                                      payload: hook("Notification", ["notification_type": "permission_prompt",
                                                                     "message": "Needs permission"])) == nil)
        #expect(HookTranslator.signal(source: "claude-code", payload: hook("PreCompact")) == nil)
    }
}

struct ExternalAgentTrackerTests {
    private func signal(_ event: ExternalAgentEvent, helper: String? = nil) -> ExternalAgentSignal {
        ExternalAgentSignal(source: "claude-code", session: "s1", cwd: "/tmp/example-app", helper: helper, event: event)
    }

    @Test func followsATurnFromPromptToFinish() throws {
        var tracker = ExternalAgentTracker()
        let start = Date(timeIntervalSince1970: 1_000)
        let started = tracker.apply(signal(.sessionStarted), at: start)
        guard case .sessionUpdated(let row) = started.first else { Issue.record("no row"); return }
        #expect(row.title == "Claude Code in example-app")
        #expect(row.providerInstanceId == "claudeAgent-terminal")
        #expect(row.project == "example-app")
        #expect(row.status == .idle)

        _ = tracker.apply(signal(.prompt("Add a dark mode\nwith tokens")), at: start.addingTimeInterval(1))
        let call = ExternalToolCall(name: "Bash", subject: "npm test", fullInput: "npm test")
        _ = tracker.apply(signal(.toolStarted(call)), at: start.addingTimeInterval(2))
        _ = tracker.apply(signal(.toolFinished(call, failed: true)), at: start.addingTimeInterval(3))
        let finished = tracker.apply(signal(.stopped(lastMessage: "All set.")), at: start.addingTimeInterval(4))

        let session = try #require(tracker.sessions["ext:claude-code:s1"])
        #expect(session.summary.title == "Add a dark mode")
        #expect(session.summary.status == .completed)
        #expect(session.entries.map(\.kind) == [.user, .tool, .assistant])
        #expect(session.entries[1].detail?.failed == true)
        #expect(session.entries[1].detail?.endTimestamp != nil)
        guard case .sessionUpdated(let done) = finished.first else { Issue.record("no row"); return }
        #expect(done.status == .completed)
    }

    @Test func anIdlePromptEndsATurnThatNeverStopped() throws {
        // Pressing Esc in Claude Code interrupts the turn without a Stop hook; the idle prompt comes later.
        let idle = try #require(HookTranslator.signal(source: "claude-code",
                                                      payload: hook("Notification", ["notification_type": "idle_prompt",
                                                                                     "message": "Claude is waiting for your input"])))
        #expect(idle.event == .waitingForUser)

        var tracker = ExternalAgentTracker()
        _ = tracker.apply(signal(.prompt("Refactor the parser")))
        let call = ExternalToolCall(name: "Bash", subject: "npm test", fullInput: "npm test")
        _ = tracker.apply(signal(.toolStarted(call)))
        _ = tracker.apply(signal(.waitingForUser))
        let session = try #require(tracker.sessions["ext:claude-code:s1"])
        #expect(session.summary.status == .completed)
        #expect(session.openTools.isEmpty)
        #expect(session.entries.map(\.kind) == [.user, .tool])
    }

    @Test func anIdlePromptLeavesAWaitingApprovalAlone() throws {
        var tracker = ExternalAgentTracker()
        _ = tracker.apply(signal(.prompt("Clear the build")))
        _ = tracker.setPendingRequest(.init(id: "r1", kind: "approval", isApproval: true), for: "ext:claude-code:s1")
        _ = tracker.apply(signal(.waitingForUser))
        #expect(tracker.sessions["ext:claude-code:s1"]?.summary.status == .running)
    }

    @Test func aStatusLineDoesNotRestartAFinishedTurn() throws {
        var tracker = ExternalAgentTracker()
        _ = tracker.apply(signal(.prompt("Ship it")))
        _ = tracker.apply(signal(.stopped(lastMessage: "Shipped.")))
        _ = tracker.apply(signal(.status("Deploy finished")))
        let session = try #require(tracker.sessions["ext:claude-code:s1"])
        #expect(session.summary.status == .completed)
        #expect(session.entries.last?.kind == .activity)
    }

    @Test func aHelperStoppingDoesNotFinishTheSession() throws {
        var tracker = ExternalAgentTracker()
        _ = tracker.apply(signal(.prompt("Review this")))
        _ = tracker.apply(signal(.stopped(lastMessage: "Helper report"), helper: "Explore"))
        #expect(tracker.sessions["ext:claude-code:s1"]?.summary.status == .running)
    }

    @Test func endsAndExpiresSessions() {
        var tracker = ExternalAgentTracker()
        let start = Date(timeIntervalSince1970: 1_000)
        _ = tracker.apply(signal(.prompt("Long task")), at: start)
        #expect(tracker.expire(now: start.addingTimeInterval(60)).isEmpty)
        let stalled = tracker.expire(now: start.addingTimeInterval(31 * 60))
        guard case .sessionUpdated(let row) = stalled.first else { Issue.record("not stalled"); return }
        #expect(row.status == .interrupted)
        #expect(tracker.apply(signal(.sessionEnded)) == [.sessionRemoved(sessionId: "ext:claude-code:s1")])
        #expect(tracker.sessions.isEmpty)
    }

    @Test func keepsABoundedTimeline() {
        var tracker = ExternalAgentTracker()
        for index in 0..<(ExternalAgentTracker.entryLimit + 20) {
            _ = tracker.apply(signal(.status("step \(index)")))
        }
        #expect(tracker.sessions["ext:claude-code:s1"]?.entries.count == ExternalAgentTracker.entryLimit)
    }
}

struct ExternalAgentReducerTests {
    private let outside = SessionSummary(id: "ext:claude-code:s1", title: "Terminal", providerInstanceId: "claudeAgent-terminal",
                                         status: .running)
    private let engine = SessionSummary(id: "thread-1", title: "Engine", providerInstanceId: "codex", status: .idle)
    private var outsideApproval: ApprovalRequest {
        ApprovalRequest(id: "ext:req-1", threadId: outside.id, sessionName: "Terminal", toolName: "Bash", command: "ls")
    }

    @Test func outsideSessionsSurviveAnEngineResync() {
        var state = reduce(state: StateSnapshot(), event: .sessionUpdated(outside))
        state = reduce(state: state, event: .approvalRequested(outsideApproval))
        state = reduce(state: state, event: .sessionsResynced([engine]))
        #expect(state.sessions.map(\.id) == ["thread-1", outside.id])
        #expect(state.pendingApprovals == [outsideApproval])
    }

    @Test func outsideApprovalsShowWhileTheEngineIsDown() {
        var state = reduce(state: StateSnapshot(), event: .sessionUpdated(outside))
        state = reduce(state: state, event: .approvalRequested(outsideApproval))
        state = reduce(state: state, event: .connectionChanged(.engineRestarting))
        #expect(state.pendingApprovals == [outsideApproval])
        #expect(state.uiState == .needsApproval)
        state = reduce(state: state, event: .demoReset)
        #expect(state.sessions == [outside])
        #expect(state.pendingApprovals == [outsideApproval])
    }

    @Test func outsideQuestionsShowWhileTheEngineIsDown() throws {
        let question = try #require(ExternalQuestion.parse(.object(["question": "Ship it?"])))
        let request = UserInputRequest(id: "ext:ask-1", threadId: outside.id, sessionName: "Terminal", questions: [question])
        var state = reduce(state: StateSnapshot(), event: .sessionUpdated(outside))
        state = reduce(state: state, event: .userInputRequested(request))
        state = reduce(state: state, event: .connectionChanged(.disconnected))
        #expect(state.pendingUserInputs == [request])
        #expect(state.uiState == .needsInput)
        state = reduce(state: state, event: .sessionsResynced([engine]))
        #expect(state.pendingUserInputs == [request])
        state = reduce(state: state, event: .demoReset)
        #expect(state.pendingUserInputs == [request])
    }
}

struct ExternalQuestionTests {
    @Test func readsChoicesInBothShapes() throws {
        let payload: JSONValue = .object([
            "question": "  Which database?  ", "header": "Storage", "multiSelect": true,
            "options": .array(["Postgres", .object(["label": "SQLite", "description": "One file"]), "  ", .number(3)]),
        ])
        let question = try #require(ExternalQuestion.parse(payload))
        #expect(question.question == "Which database?")
        #expect(question.header == "Storage")
        #expect(question.multiSelect)
        #expect(question.allowCustomAnswer)
        #expect(question.options == [UserInputOption(label: "Postgres"), UserInputOption(label: "SQLite", description: "One file")])
        #expect(ExternalQuestion.parse(.object(["options": .array(["A"])])) == nil)
    }

    @Test func turnsAnswersIntoText() {
        #expect(ExternalQuestion.text(of: ["answer": .single("Yes")]) == "Yes")
        #expect(ExternalQuestion.text(of: ["answer": .multiple(["A", "B"])]) == "A\nB")
        #expect(ExternalQuestion.text(of: [:]) == nil)
    }

    @Test func findsTheSessionWorkingInAFolder() {
        var tracker = ExternalAgentTracker()
        let start = Date(timeIntervalSince1970: 1_000)
        _ = tracker.apply(ExternalAgentSignal(source: "claude-code", session: "old", cwd: "/tmp/example-app",
                                              event: .sessionStarted), at: start)
        _ = tracker.apply(ExternalAgentSignal(source: "codex", session: "new", cwd: "/tmp/example-app/",
                                              event: .sessionStarted), at: start.addingTimeInterval(5))
        _ = tracker.apply(ExternalAgentSignal(source: "claude-code", session: "other", cwd: "/tmp/example-app-2",
                                              event: .sessionStarted), at: start.addingTimeInterval(9))
        #expect(tracker.session(near: "/tmp/example-app/src")?.key == "new")
        #expect(tracker.session(near: "/tmp/example-app")?.source == "codex")
        #expect(tracker.session(near: "/tmp/elsewhere") == nil)
        #expect(tracker.session(near: nil) == nil)
    }
}

struct HookInstallerTests {
    private func temporaryFile(_ contents: String?) throws -> String {
        let folder = FileManager.default.temporaryDirectory.appending(path: "hooks-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let path = folder.appending(path: "settings.json").path
        if let contents { try Data(contents.utf8).write(to: URL(filePath: path)) }
        return path
    }

    @Test func installsBesideExistingHooksAndRemovesCleanly() throws {
        let path = try temporaryFile("""
        {"model":"opus","hooks":{"Stop":[{"hooks":[{"type":"command","command":"say done"}]}]}}
        """)
        let installer = HookInstaller(agent: .claudeCode, executable: "/Applications/Notchbee.app/Contents/Helpers/notchbee",
                                      path: path)
        #expect(!installer.isInstalled())
        try installer.install()
        try installer.install()
        #expect(installer.isInstalled())

        let root = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: URL(filePath: path))) as? [String: Any])
        #expect(root["model"] as? String == "opus")
        let hooks = try #require(root["hooks"] as? [String: Any])
        #expect((hooks["Stop"] as? [Any])?.count == 2)
        #expect((hooks["PermissionRequest"] as? [Any])?.count == 1)
        let approval = try #require(((hooks["PermissionRequest"] as? [[String: Any]])?.first?["hooks"] as? [[String: Any]])?.first)
        #expect(approval["command"] as? String == "/Applications/Notchbee.app/Contents/Helpers/notchbee hook claude-code")
        #expect(approval["async"] == nil)
        #expect(FileManager.default.fileExists(atPath: path + ".notchbee-backup"))

        try installer.uninstall()
        let after = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: URL(filePath: path))) as? [String: Any])
        let left = try #require(after["hooks"] as? [String: Any])
        #expect(Array(left.keys) == ["Stop"])
        #expect(!installer.isInstalled())
    }

    @Test func refusesAFileItCannotRead() throws {
        let path = try temporaryFile("{ not json")
        #expect(throws: HookInstaller.InstallError.self) {
            try HookInstaller(agent: .codex, executable: "/usr/local/bin/notchbee", path: path).install()
        }
    }

    @Test func quotesPathsWithSpaces() {
        #expect(HookInstaller.shellQuote("/Applications/Notchbee.app/x") == "/Applications/Notchbee.app/x")
        #expect(HookInstaller.shellQuote("/Users/a b/it's") == "'/Users/a b/it'\\''s'")
    }
}

@MainActor
struct AgentBridgeServerTests {
    @Test func answersAWaitingClientAndNoticesOneThatLeaves() async throws {
        let path = "/tmp/nb-test-\(UUID().uuidString.prefix(8))/agent.sock"
        let received = AsyncStream<(BridgeRequest, AgentBridgeConnection)>.makeStream()
        let server = AgentBridgeServer(path: path) { request, connection in
            received.continuation.yield((request, connection))
        }
        try server.start()
        defer { server.stop() }

        var info = stat()
        #expect(stat(path, &info) == 0)
        #expect(info.st_mode & 0o777 == 0o600)

        let request = BridgeRequest(source: "claude-code", kind: .hook, payload: hook("PermissionRequest"))
        let reply = Task.detached { try BridgeClient(path: path).send(request, waitFor: 5) }
        var iterator = received.stream.makeAsyncIterator()
        let (got, connection) = try #require(await iterator.next())
        #expect(got == request)
        connection.reply(BridgeReply(decision: .allow))
        #expect(try await reply.value?.decision == .allow)

        // A client that leaves before the answer is noticed, so its card can be withdrawn.
        let leaving = Task.detached { try? BridgeClient(path: path).send(request, waitFor: 0.2) }
        let (_, second) = try #require(await iterator.next())
        let gone = AsyncStream<Void>.makeStream()
        second.whenClientGone { gone.continuation.yield() }
        _ = await leaving.value
        var goneIterator = gone.stream.makeAsyncIterator()
        #expect(await goneIterator.next() != nil)
    }

    @Test func aSecondServerDoesNotStealTheSocket() throws {
        let path = "/tmp/nb-test-\(UUID().uuidString.prefix(8))/agent.sock"
        let first = AgentBridgeServer(path: path) { _, connection in connection.reply(.ok) }
        try first.start()
        defer { first.stop() }
        let second = AgentBridgeServer(path: path) { _, _ in }
        #expect(throws: AgentBridgeServer.StartError.inUse) { try second.start() }
    }
}
