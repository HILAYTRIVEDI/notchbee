import Foundation

public enum ThreadNotificationKind: String, CaseIterable, Sendable {
    case approval, input, completion, failure

    public var settingsKey: String { "systemNotification.\(rawValue)" }

    public func body(sessionTitle: String?, approval: ApprovalRequest? = nil) -> String {
        let title = Product.notificationText(sessionTitle ?? "")
            .split(whereSeparator: \.isWhitespace).joined(separator: " ")
        let clipped = Self.clip(title, to: 48)
        let subject = clipped.isEmpty ? "A session" : "“\(clipped)”"
        return switch self {
        case .approval: Self.approvalBody(subject: subject, request: approval)
        case .input: "\(subject) has a question"
        case .completion: "\(subject) finished"
        case .failure: "\(subject) failed"
        }
    }

    private static func approvalBody(subject: String, request: ApprovalRequest?) -> String {
        guard let request else { return "\(subject) needs approval" }
        // A Mac action's payload never goes in a banner: it is long, exact, and must be read in the notch.
        if let mac = request.macAction {
            return "\(subject) wants to run a Mac action (\(clip(mac.label.revealingHiddenCharacters.split(whereSeparator: \.isWhitespace).joined(separator: " "), to: 32))). Review it in the notch."
        }
        let tool = clip(request.toolName.split(whereSeparator: \.isWhitespace).joined(separator: " "), to: 32)
        let trimmed = request.command.trimmingCharacters(in: .whitespacesAndNewlines)
        let command = String(clip(trimmed, to: 120).map { $0.isNewline ? " " : $0 })
        let action = tool.isEmpty ? "a tool" : tool
        if command.isEmpty { return "\(subject) needs approval for \(action)" }
        return "\(subject) wants to run (\(action)): \(command)"
    }

    private static func clip(_ text: String, to limit: Int) -> String {
        text.count > limit ? String(text.prefix(limit - 1)) + "…" : text
    }
}

public struct ThreadNotification: Equatable, Sendable {
    public let kind: ThreadNotificationKind
    public let threadID: String
    public let requestID: String?
    public let id: String

    public init(kind: ThreadNotificationKind, threadID: String, requestID: String? = nil, endedAt: Date? = nil) {
        self.kind = kind
        self.threadID = threadID
        self.requestID = requestID
        if let requestID {
            id = Self.identifier(kind: kind, requestID: requestID)
        } else {
            let turn = endedAt.map { String($0.timeIntervalSince1970) } ?? UUID().uuidString
            id = "\(kind.rawValue):\(threadID):\(turn)"
        }
    }

    public static func identifier(kind: ThreadNotificationKind, requestID: String) -> String {
        "\(kind.rawValue):\(requestID)"
    }

    /// A snapshot by itself may contain historical terminal states. A notification needs a transition.
    public static func event(_ event: AppEvent, previous: StateSnapshot, current: StateSnapshot) -> Self? {
        switch event {
        case .approvalRequested(let request):
            return .init(kind: .approval, threadID: request.sessionThreadId, requestID: request.id)
        case .userInputRequested(let request):
            return .init(kind: .input, threadID: request.sessionThreadId, requestID: request.id)
        case .sessionUpdated(let session):
            guard !session.isArchived, let old = previous.sessions.first(where: { $0.id == session.id }),
                  old.status != session.status else { return nil }
            switch session.status {
            case .completed: return .init(kind: .completion, threadID: session.id, endedAt: session.latestTurnEndedAt)
            case .failed: return .init(kind: .failure, threadID: session.id, endedAt: session.latestTurnEndedAt)
            default: return nil
            }
        case .sessionCompleted(let id):
            guard previous.sessions.contains(where: { $0.id == id && $0.status == .running }),
                  current.sessions.contains(where: { $0.id == id && $0.status == .completed && !$0.isArchived })
            else { return nil }
            return .init(kind: .completion, threadID: id)
        default:
            return nil
        }
    }

    public func shouldDeliver(
        in state: StateSnapshot, enabled: Bool, visible: Bool, responding: Bool
    ) -> Bool {
        guard enabled, !visible, !responding, state.connection == .connected else { return false }
        switch kind {
        case .approval:
            return state.pendingApprovals.contains { $0.id == requestID && $0.concerns(threadID) }
        case .input:
            return state.pendingUserInputs.contains { $0.id == requestID && $0.concerns(threadID) }
        case .completion, .failure:
            let status: SessionSummary.Status = kind == .completion ? .completed : .failed
            return state.sessions.contains { $0.id == threadID && $0.status == status && !$0.isArchived }
        }
    }
}

/// Requests may be advertised again when details arrive or after reconnecting.
public struct ThreadNotificationHistory: Sendable {
    private var ids: Set<String> = []
    private var order: [String] = []

    public init() {}

    public mutating func insert(_ id: String) -> Bool {
        guard ids.insert(id).inserted else { return false }
        order.append(id)
        if order.count > 512 { ids.remove(order.removeFirst()) }
        return true
    }
}
