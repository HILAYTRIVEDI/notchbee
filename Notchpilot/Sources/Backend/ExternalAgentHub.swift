import Foundation
import NotchpilotCore
import Observation
import OSLog

/// Receives outside agents through the agent bridge and shows them in the notch: their sessions, their timelines
/// and their approvals. It only observes those agents. The one thing it sends back is the user's answer to a
/// permission request, through the hook that is waiting for it.
@MainActor
@Observable
final class ExternalAgentHub {
    enum Status: Equatable {
        case off
        case listening
        case failed(String)
    }

    static let enabledKey = "externalAgentsEnabled"
    private static let logger = Logger(subsystem: "com.hilaytrivedi.Notchbee", category: "external-agents")

    private(set) var status: Status = .off
    @ObservationIgnored private var server: AgentBridgeServer?
    @ObservationIgnored private var tracker = ExternalAgentTracker()
    /// Waiting clients, by approval or question id.
    @ObservationIgnored private var waiting: [String: AgentBridgeConnection] = [:]
    @ObservationIgnored private var requests: [String: ApprovalRequest] = [:]
    @ObservationIgnored private var questions: [String: UserInputRequest] = [:]
    @ObservationIgnored private var expiry: Task<Void, Never>?
    @ObservationIgnored private let emit: (AppEvent) -> Void
    @ObservationIgnored private let notify: (String, String?, String?) -> Void

    /// `emit` feeds the same path as the engine's events, so notices, banners and sounds work alike.
    init(emit: @escaping (AppEvent) -> Void, notify: @escaping (_ title: String, _ body: String?, _ session: String?) -> Void) {
        self.emit = emit
        self.notify = notify
    }

    static var isEnabled: Bool { UserDefaults.standard.object(forKey: enabledKey) as? Bool ?? true }

    func startIfEnabled() {
        Self.isEnabled ? start() : stop()
    }

    func start() {
        guard server == nil else { return }
        let server = AgentBridgeServer { [weak self] request, connection in self?.handle(request, connection) }
        do {
            try server.start()
            self.server = server
            status = .listening
            expiry = Task { [weak self] in
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(60))
                    self?.expire()
                }
            }
        } catch {
            status = .failed(String(describing: error))
            Self.logger.error("Agent bridge did not start: \(String(describing: error), privacy: .public)")
        }
    }

    /// Stops listening. Waiting hooks get no decision, so each agent falls back to its own prompt.
    func stop() {
        expiry?.cancel()
        expiry = nil
        server?.stop()
        server = nil
        for id in Array(waiting.keys) { finish(id, reply: BridgeReply(error: "Notchbee stopped listening.")) }
        for summary in tracker.summaries { if let event = tracker.remove(summary.id) { emit(event) } }
        status = .off
    }

    // MARK: requests

    private func handle(_ request: BridgeRequest, _ connection: AgentBridgeConnection) {
        switch request.kind {
        case .hook:
            guard let signal = HookTranslator.signal(source: request.source, payload: request.payload) else {
                connection.reply(.ok)
                return
            }
            if case .permission(let call) = signal.event {
                raiseApproval(signal, call: call, connection: connection)
            } else {
                connection.reply(.ok)
                apply(signal)
            }
        case .status:
            guard let text = request.payload.text("text") else { return connection.reply(BridgeReply(error: "No text.")) }
            connection.reply(.ok)
            apply(signal(for: request, event: .status(text)))
        case .notify:
            guard let title = request.payload.text("title") else { return connection.reply(BridgeReply(error: "No title.")) }
            connection.reply(.ok)
            let target = target(of: request)
            let session = ExternalAgent.sessionID(source: target.source, session: target.key)
            notify(title, request.payload.text("body"), tracker.sessions[session] == nil ? nil : session)
        case .ask:
            guard let question = ExternalQuestion.parse(request.payload) else {
                return connection.reply(BridgeReply(error: "No question."))
            }
            raiseQuestion(signal(for: request, event: .status("Asked: " + question.question)), question: question,
                          connection: connection)
        }
    }

    /// Where a status, notice or question belongs. Hooks name their session; the CLI and the MCP server usually
    /// only know their folder, so they join the agent session working there, or get a row of their own.
    private func target(of request: BridgeRequest) -> (source: String, key: String) {
        if let session = request.session { return (request.source, session) }
        if let near = tracker.session(near: request.cwd) { return (near.source, near.key) }
        return (request.source, request.cwd ?? "default")
    }

    private func signal(for request: BridgeRequest, event: ExternalAgentEvent) -> ExternalAgentSignal {
        let target = target(of: request)
        return ExternalAgentSignal(source: target.source, session: target.key, cwd: request.cwd, event: event)
    }

    private func apply(_ signal: ExternalAgentSignal) {
        for event in tracker.apply(signal) { emit(event) }
    }

    private func raiseApproval(_ signal: ExternalAgentSignal, call: ExternalToolCall, connection: AgentBridgeConnection) {
        apply(signal)
        let id = ExternalAgent.idPrefix + UUID().uuidString
        let session = tracker.sessions[signal.sessionID]?.summary
        let request = ApprovalRequest(
            id: id, threadId: signal.sessionID, sessionName: session?.title ?? ExternalAgent.displayName(source: signal.source),
            toolName: call.name, command: call.fullInput,
            context: call.reason ?? signal.cwd.map { "In \($0)" },
            subagentName: signal.helper
        )
        waiting[id] = connection
        requests[id] = request
        connection.whenClientGone { [weak self] in self?.withdraw(id) }
        refreshPending(for: signal.sessionID)
        emit(.approvalRequested(request))
    }

    private func raiseQuestion(_ signal: ExternalAgentSignal, question: UserInputQuestion, connection: AgentBridgeConnection) {
        apply(signal)
        let id = ExternalAgent.idPrefix + UUID().uuidString
        let session = tracker.sessions[signal.sessionID]?.summary
        let request = UserInputRequest(
            id: id, threadId: signal.sessionID,
            sessionName: session?.title ?? ExternalAgent.displayName(source: signal.source), questions: [question]
        )
        waiting[id] = connection
        questions[id] = request
        connection.whenClientGone { [weak self] in self?.withdraw(id) }
        refreshPending(for: signal.sessionID)
        emit(.userInputRequested(request))
    }

    // MARK: from the notch

    func respond(to request: ApprovalRequest, decision: ApprovalDecision) {
        guard waiting[request.id] != nil else {
            emit(.approvalWithdrawn(requestId: request.id))
            return
        }
        let reply = decision == .accepted
            ? BridgeReply(decision: .allow)
            : BridgeReply(decision: .deny, message: "The user declined this in the notch.")
        finish(request.id, reply: reply)
        emit(.approvalResolved(requestId: request.id, decision: decision))
    }

    /// Sends the user's answer, or with `nil` tells the agent the question was dismissed.
    func answer(_ request: UserInputRequest, answers: [String: UserInputAnswer]?) {
        guard waiting[request.id] != nil else {
            emit(.userInputWithdrawn(requestId: request.id))
            return
        }
        let reply = answers.flatMap(ExternalQuestion.text(of:)).map { BridgeReply(answer: $0) }
            ?? BridgeReply(error: "The user dismissed the question.")
        finish(request.id, reply: reply)
        emit(.userInputResolved(requestId: request.id))
    }

    /// Sends the session's timeline to the open thread view.
    func showDetails(for id: String) {
        guard let entries = tracker.entries(for: id) else { return emit(.conversationUnavailable(sessionID: id)) }
        emit(.conversationSnapshot(sessionID: id, entries: entries))
    }

    func setSettled(_ settled: Bool, for id: String) {
        if let event = tracker.setSettled(settled, for: id) { emit(event) }
    }

    /// Takes the session off the notch. A waiting approval goes back undecided, so the agent asks in its own UI.
    func remove(_ id: String) {
        for (requestID, request) in requests where request.threadId == id {
            finish(requestID, reply: BridgeReply(error: "The session was removed from the notch."))
            emit(.approvalWithdrawn(requestId: requestID))
        }
        for (requestID, request) in questions where request.threadId == id {
            finish(requestID, reply: BridgeReply(error: "The session was removed from the notch."))
            emit(.userInputWithdrawn(requestId: requestID))
        }
        if let event = tracker.remove(id) { emit(event) }
    }

    // MARK: helpers

    private func withdraw(_ id: String) {
        let isQuestion = questions[id] != nil
        guard isQuestion || requests[id] != nil else { return }
        finish(id, reply: nil)
        emit(isQuestion ? .userInputWithdrawn(requestId: id) : .approvalWithdrawn(requestId: id))
        Self.logger.info("An outside agent stopped waiting for \(id, privacy: .public)")
    }

    private func finish(_ id: String, reply: BridgeReply?) {
        let connection = waiting.removeValue(forKey: id)
        if let reply { connection?.reply(reply) }
        if let request = requests.removeValue(forKey: id) { refreshPending(for: request.threadId) }
        if let question = questions.removeValue(forKey: id) { refreshPending(for: question.threadId) }
    }

    /// Badges the row with what it still waits on: an approval first, then a question.
    private func refreshPending(for session: String) {
        let pending: SessionSummary.PendingRuntimeRequest? =
            if let approval = requests.values.first(where: { $0.threadId == session }) {
                .init(id: approval.id, kind: "command", isApproval: true)
            } else if let question = questions.values.first(where: { $0.threadId == session }) {
                .init(id: question.id, kind: "user_input", isApproval: false, isUserInput: true)
            } else {
                nil
            }
        if let event = tracker.setPendingRequest(pending, for: session) { emit(event) }
    }

    private func expire() {
        for event in tracker.expire() { emit(event) }
    }
}
