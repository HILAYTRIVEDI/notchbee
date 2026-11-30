import Foundation
import Testing
@testable import NotchpilotCore

struct ThreadNotificationTests {
    @Test func bodyNamesTheSessionAndClipsLongTitles() {
        let title = "Frontend build"
        #expect(ThreadNotificationKind.approval.body(sessionTitle: title) == "“Frontend build” needs approval")
        #expect(ThreadNotificationKind.input.body(sessionTitle: title) == "“Frontend build” has a question")
        #expect(ThreadNotificationKind.completion.body(sessionTitle: title) == "“Frontend build” finished")
        #expect(ThreadNotificationKind.failure.body(sessionTitle: title) == "“Frontend build” failed")
        #expect(ThreadNotificationKind.failure.body(sessionTitle: String(repeating: "a", count: 80)) ==
                "“" + String(repeating: "a", count: 47) + "…” failed")
        #expect(ThreadNotificationKind.input.body(sessionTitle: "  \n") == "A session has a question")
        #expect(ThreadNotificationKind.approval.body(sessionTitle: "T3 Code `T3`") == "“Notchbee `Notchbee`” needs approval")
    }

    @Test func approvalBodyShowsTheToolAndClipsTheCommandOnOneLine() {
        let command = "printf 'T3  Code'\n" + String(repeating: "a", count: 150)
        let request = ApprovalRequest(id: "approval", threadId: "thread", sessionName: "Frontend build",
                                      toolName: "Shell", command: command)
        #expect(ThreadNotificationKind.approval.body(sessionTitle: request.sessionName, approval: request) ==
                "“Frontend build” wants to run (Shell): printf 'T3  Code' " + String(repeating: "a", count: 101) + "…")
        let toolOnly = ApprovalRequest(id: "approval", threadId: "thread", sessionName: "Frontend build",
                                       toolName: "Browser", command: "")
        #expect(ThreadNotificationKind.approval.body(sessionTitle: toolOnly.sessionName, approval: toolOnly) ==
                "“Frontend build” needs approval for Browser")
    }

    @Test func onlyNotifiesForEnabledUnseenPendingRequests() throws {
        let request = ApprovalRequest(id: "approval", threadId: "thread", sessionName: "Session", toolName: "Shell", command: "pwd")
        let start = StateSnapshot()
        let event = AppEvent.approvalRequested(request)
        let pending = reduce(state: start, event: event)
        let alert = try #require(ThreadNotification.event(event, previous: start, current: pending))
        #expect(alert.shouldDeliver(in: pending, enabled: true, visible: false, responding: false))
        #expect(!alert.shouldDeliver(in: pending, enabled: false, visible: false, responding: false))
        #expect(!alert.shouldDeliver(in: pending, enabled: true, visible: true, responding: false))
        #expect(!alert.shouldDeliver(in: pending, enabled: true, visible: false, responding: true))
        let answered = reduce(state: pending, event: .approvalResolved(requestId: request.id, decision: .accepted))
        #expect(!alert.shouldDeliver(in: answered, enabled: true, visible: false, responding: false))
        let disconnected = reduce(state: pending, event: .connectionChanged(.disconnected))
        #expect(!alert.shouldDeliver(in: disconnected, enabled: true, visible: false, responding: false))

        var history = ThreadNotificationHistory()
        let inserted = history.insert(alert.id)
        #expect(inserted)
        let repeated = try #require(ThreadNotification.event(event, previous: pending, current: pending))
        let duplicate = history.insert(repeated.id)
        #expect(!duplicate)
    }

    @Test func withdrawnQuestionsCannotNotify() {
        let request = UserInputRequest(id: "question", threadId: "thread", sessionName: "Session", questions: [])
        let pending = reduce(state: .init(), event: .userInputRequested(request))
        let alert = ThreadNotification(kind: .input, threadID: "thread", requestID: request.id)
        #expect(alert.shouldDeliver(in: pending, enabled: true, visible: false, responding: false))
        let withdrawn = reduce(state: pending, event: .userInputWithdrawn(requestId: request.id))
        #expect(!alert.shouldDeliver(in: withdrawn, enabled: true, visible: false, responding: false))
    }

    @Test func terminalTransitionsDoNotNotifyOnHistoricalOrRepeatedSnapshots() throws {
        var session = SessionSummary(id: "thread", title: "Session", providerInstanceId: "demo", status: .running)
        let running = reduce(state: .init(), event: .sessionUpdated(session))
        for (status, kind) in [(SessionSummary.Status.completed, ThreadNotificationKind.completion), (.failed, .failure)] {
            session.status = status
            let event = AppEvent.sessionUpdated(session)
            let terminal = reduce(state: running, event: event)
            let alert = try #require(ThreadNotification.event(event, previous: running, current: terminal))
            #expect(alert.kind == kind)
            #expect(alert.shouldDeliver(in: terminal, enabled: true, visible: false, responding: false))
            #expect(ThreadNotification.event(event, previous: terminal, current: terminal) == nil)
            #expect(ThreadNotification.event(event, previous: .init(), current: terminal) == nil)
        }
    }
}
