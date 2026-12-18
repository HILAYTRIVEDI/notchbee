import Foundation
import Observation

public enum NotchUIState: String, CaseIterable, Sendable {
    case idle = "Idle"
    case running = "Running"
    case needsApproval = "Needs Approval"
    case needsInput = "Needs Input"
    case done = "Done"
    case error = "Error"
    case disconnected = "Disconnected"
    case voice = "Voice"
    case dictating = "Dictating"
    case sessionsPanel = "Sessions Panel"
}

public enum NotchSizeState: Sendable {
    case compact
    case medium
    case large
}

public enum ApprovalDecision: Sendable, Equatable {
    case accepted
    case declined
}

public enum AgentConnection: Sendable, Equatable {
    case disconnected
    /// Built-in engine lifecycle, before the client connects.
    case engineStarting
    case engineRestarting
    case engineFailed(String)
    case failed(String)
    case connected
}

public extension String {
    /// The text with bidirectional and other format controls, and control characters other than newline and tab,
    /// written out as `\u{202E}` so a card can never show something other than what will run. The engine
    /// refuses such values; this is the second line of defence.
    var revealingHiddenCharacters: String {
        var result = ""
        result.reserveCapacity(utf8.count)
        for scalar in unicodeScalars {
            switch scalar.properties.generalCategory {
            case .format, .control where scalar != "\n" && scalar != "\t":
                result += "\\u{" + String(scalar.value, radix: 16, uppercase: true) + "}"
            default:
                result.unicodeScalars.append(scalar)
            }
        }
        return result
    }
}

/// One exact value a Mac action will run with. Shown verbatim: never abbreviated, never rebranded.
public struct MacActionField: Sendable, Equatable, Decodable {
    public let label: String
    public let value: String

    public init(label: String, value: String) {
        self.label = label
        self.value = value
    }

    /// What the card shows: `value`, with any hidden characters made visible.
    public var displayValue: String { value.revealingHiddenCharacters }
}

/// What the engine says an approved Mac action will do. Its presence on an approval marks it as a Mac action.
public struct MacActionApproval: Sendable, Equatable, Decodable {
    public let label: String
    public let payload: [MacActionField]
    /// The agent's own reason, kept apart from the payload.
    public let reason: String?
    /// Raw AppleScript: the one kind that must be read in full before it can be approved.
    public let isRawScript: Bool

    public init(label: String, payload: [MacActionField] = [], reason: String? = nil, isRawScript: Bool = false) {
        self.label = label
        self.payload = payload
        self.reason = reason
        self.isRawScript = isRawScript
    }

    private enum CodingKeys: String, CodingKey { case label, payload, reason, isRawScript }

    /// Fails closed: a missing or malformed `label` or `payload`, or a malformed `isRawScript`, throws, so the whole
    /// `macAction` is nil and the request cannot be approved. A missing `isRawScript` means a raw script.
    public init(from decoder: Decoder) throws {
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        label = try fields.decode(String.self, forKey: .label)
        payload = try fields.decode([MacActionField].self, forKey: .payload)
        reason = (try? fields.decodeIfPresent(String.self, forKey: .reason)).flatMap { $0 }
        isRawScript = try fields.decodeIfPresent(Bool.self, forKey: .isRawScript) ?? true
    }
}

/// Whether a raw script has been read, per request id. Approve stays off for a raw script until its block has been
/// scrolled to the end (or fits in its block) and it has been on screen for `minimumOnScreen`. Opening the full
/// script does not count as reading it.
public struct ScriptReviewGate: Sendable, Equatable {
    /// How long a raw script's card must have been on screen before Approve can turn on.
    public static let minimumOnScreen: TimeInterval = 1.0
    /// Slack, in points, for fractional scroll positions.
    private static let endTolerance = 2.0

    private var shownSince: [String: Date] = [:]
    private var atEnd: Set<String> = []

    public init() {}

    /// The card for `requestID` is on screen. Only the first call counts until `disappeared`.
    public mutating func appeared(_ requestID: String, at now: Date = .now) {
        if shownSince[requestID] == nil { shownSince[requestID] = now }
    }

    /// The card left the screen: its on-screen time starts over.
    public mutating func disappeared(_ requestID: String) { shownSince[requestID] = nil }

    /// The script block's measurements. A block that fits (content no taller than the container) counts as read.
    /// A zero-sized layout never does: both heights must be positive.
    public mutating func reportScroll(_ requestID: String, contentHeight: Double, containerHeight: Double, offset: Double) {
        let reachedEnd = containerHeight > 0 && contentHeight > 0
            && (contentHeight <= containerHeight + Self.endTolerance
                || offset + containerHeight >= contentHeight - Self.endTolerance)
        if reachedEnd { atEnd.insert(requestID) } else { atEnd.remove(requestID) }
    }

    public mutating func forget(_ requestID: String) {
        shownSince[requestID] = nil
        atEnd.remove(requestID)
    }

    /// Drops everything for requests that are no longer pending.
    public mutating func prune(keeping requestIDs: some Sequence<String>) {
        let keep = Set(requestIDs)
        shownSince = shownSince.filter { keep.contains($0.key) }
        atEnd = atEnd.filter { keep.contains($0) }
    }

    public func hasReachedEnd(_ requestID: String) -> Bool { atEnd.contains(requestID) }

    public func canApprove(_ request: ApprovalRequest, now: Date = .now) -> Bool {
        guard request.canApprove else { return false }
        guard request.macAction?.isRawScript == true else { return true }
        guard atEnd.contains(request.id), let since = shownSince[request.id] else { return false }
        return now.timeIntervalSince(since) >= Self.minimumOnScreen
    }
}

public struct ApprovalRequest: Identifiable, Sendable, Equatable {
    public let id: String
    public let threadId: String
    public let sessionName: String
    public let toolName: String
    public let command: String
    public let context: String?
    public let canApprove: Bool
    /// For a request raised inside a subagent: the listed thread that started it. `threadId` stays the
    /// subagent's own, because that is where the response goes.
    public let parentThreadId: String?
    /// The subagent's own title, when the request came from one.
    public let subagentName: String?
    /// Set when this is a Mac action: the card shows these fields instead of `command` and `context`.
    public let macAction: MacActionApproval?

    public init(
        id: String, threadId: String, sessionName: String, toolName: String, command: String,
        context: String? = nil, canApprove: Bool = true, parentThreadId: String? = nil, subagentName: String? = nil,
        macAction: MacActionApproval? = nil
    ) {
        self.macAction = macAction
        self.parentThreadId = parentThreadId
        self.subagentName = subagentName
        self.id = id
        self.threadId = threadId
        self.sessionName = sessionName
        self.toolName = toolName
        self.command = command
        self.context = context
        self.canApprove = canApprove
    }
}

public extension ApprovalRequest {
    /// The session whose row and card this request belongs on: the parent for a subagent's request.
    var sessionThreadId: String { parentThreadId ?? threadId }
    /// Whether the macOS banner or ⌘↵ may approve this request. Mac actions are approved only from the notch,
    /// where the full payload is on screen.
    var canApproveOutsideNotch: Bool { canApprove && macAction == nil }
    /// The last check before an approval is sent. A Mac action goes only when it comes from its card, which sets
    /// `reviewedInCard` after the card's own gate (the raw-script read) has passed.
    func permitsApproval(reviewedInCard: Bool) -> Bool { canApprove && (macAction == nil || reviewedInCard) }
    func concerns(_ threadID: String?) -> Bool { threadID != nil && (threadId == threadID || sessionThreadId == threadID) }
}

public struct SessionDiff: Sendable, Equatable {
    public let files: Int
    public let additions: Int
    public let deletions: Int
}

public struct SessionSummary: Identifiable, Sendable, Equatable {
    public let id: String
    public var title: String
    public let providerInstanceId: String
    /// The model the thread's next turn uses.
    public var modelSelection: ThreadModelSelection?
    public var status: Status
    public var projectID: String?
    public var project: String?
    public var repository: String?
    public var branch: String?
    /// The folder the thread works in: its worktree when it has one, otherwise the project root.
    public var workspacePath: String?
    /// The linked git worktree's folder name, when the session works in one. Tells two checkouts of a repo apart.
    public var worktree: String?
    public var diff: SessionDiff?
    public var error: String?
    public var latestTurnEndedAt: Date?
    public func hasRecentFailure(at now: Date = .now) -> Bool {
        guard status == .failed, let ended = latestTurnEndedAt else { return false }
        return now.timeIntervalSince(ended) < 86_400
    }
    public var lastActivity: Date?
    public var updatedAt: Date?
    public var isArchived = false
    public var pendingRuntimeRequest: PendingRuntimeRequest?
    /// The listed session this subagent runs under. Set only on entries of `subagents`.
    public var parentSessionID: String?
    /// A subagent a provider started on its own: it cannot receive messages.
    public var isProviderNative = false
    /// The subagents below this session. They are tracked here and never listed as sessions of their own.
    public var subagents: [SessionSummary] = []
    public var runningSubagents: Int { subagents.filter { $0.status == .running }.count }
    /// "3 agents", or "1 agent".
    public var agentsLabel: String { "\(subagents.count) agent\(subagents.count == 1 ? "" : "s")" }
    /// Server-side settle state. Settled threads are "Done" in the UI.
    public var isSettled = false
    public var displayStatus: String {
        if isSettled { return "Done" }
        switch status {
        case .running: return "Running"
        case .idle, .completed: return "Idle"
        case .interrupted, .failed: return "Stopped"
        }
    }

    public struct PendingRuntimeRequest: Sendable, Equatable {
        public let id: String
        public let kind: String?
        public let isApproval: Bool
        public let isUserInput: Bool

        public init(id: String, kind: String?, isApproval: Bool, isUserInput: Bool = false) {
            self.id = id
            self.kind = kind
            self.isApproval = isApproval
            self.isUserInput = isUserInput
        }
    }

    public enum Status: String, Sendable {
        case idle = "Idle"
        case running = "Running"
        case completed = "Done"
        case interrupted = "Stopped"
        case failed = "Error"
    }

    public init(id: String, title: String, providerInstanceId: String, status: Status) {
        self.id = id
        self.title = title
        self.providerInstanceId = providerInstanceId
        self.status = status
    }
}

/// A subagent's thread opened from its parent's timeline.
public struct OpenSubagent: Sendable, Equatable {
    public let info: SubagentInfo
    public let parentThreadID: String
    public let parentTitle: String

    public init(info: SubagentInfo, parentThreadID: String, parentTitle: String) {
        self.info = info
        self.parentThreadID = parentThreadID
        self.parentTitle = parentTitle
    }

    /// Opens a subagent from a session list's expanded children, which know it as a thread and not a turn item.
    public init(child: SessionSummary, parent: SessionSummary) {
        let status: String = switch child.status {
        case .running: "running"
        case .failed: "failed"
        case .interrupted: "cancelled"
        case .idle, .completed: "completed"
        }
        self.init(
            info: SubagentInfo(
                id: child.id, subagentId: child.id, origin: child.isProviderNative ? "provider_native" : "app_owned",
                providerInstanceId: child.providerInstanceId, childThreadId: child.id, title: child.title,
                wireStatus: status),
            parentThreadID: parent.id, parentTitle: parent.title)
    }

    /// The same agent once it was promoted: its app-owned twin replaces the native thread.
    public var promoted: OpenSubagent {
        OpenSubagent(info: info.promoted, parentThreadID: parentThreadID, parentTitle: parentTitle)
    }

    /// The name to show for the open subagent: its thread's title when the parent knows it.
    public func name(in sessions: [SessionSummary]) -> String {
        let thread = sessions.first { $0.id == parentThreadID }?.subagents.first { $0.id == info.childThreadId }
        return info.displayName(threadTitle: thread?.title)
    }
}

public struct StateSnapshot: Sendable, Equatable {
    public enum VoiceMode: Sendable {
        case listening
        case dictating
    }

    public internal(set) var sessions: [SessionSummary] = []
    public internal(set) var projects: [ThreadProject] = []
    public internal(set) var openThreadID: String?
    /// Set while `openThreadID` is a subagent's thread reached from its parent.
    public internal(set) var openSubagent: OpenSubagent?
    public internal(set) var conversation: ThreadConversation?
    public internal(set) var conversationUnavailable = false
    public internal(set) var panelTab: PanelTab = .sessions
    public internal(set) var workspaceOpen = false
    public internal(set) var hoverSuppressed = false
    public internal(set) var pendingApprovals: [ApprovalRequest] = []
    public internal(set) var lastDecision: ApprovalDecision?
    public internal(set) var approvalError: String?
    public internal(set) var pendingUserInputs: [UserInputRequest] = []
    public internal(set) var userInputError: String?
    public internal(set) var voiceCommand: VoiceCommandState?
    public internal(set) var voiceMode: VoiceMode?
    public internal(set) var showsSessions = false
    public internal(set) var isHovering = false
    public internal(set) var completedSessionID: String?
    public internal(set) var failedSessionID: String?
    public internal(set) var connection: AgentConnection = .connected
    fileprivate var previousResolution: [String: Bool] = [:]
    public internal(set) var settingsRevision = 0
    /// Whether the sessions panel shows settled (resolved) sessions.
    public internal(set) var showResolved: Bool = false

    public init() {}

    public var uiState: NotchUIState {
        if voiceCommand != nil { return .voice }
        if workspaceOpen || (showsSessions && isHovering) { return .sessionsPanel }
        // An outside agent's hook is waiting whether or not the engine is up.
        if pendingApprovals.contains(where: { ExternalAgent.isExternal($0.id) }) { return .needsApproval }
        if pendingUserInputs.contains(where: { ExternalAgent.isExternal($0.id) }) { return .needsInput }
        switch connection {
        case .failed, .engineFailed: return .error
        case .disconnected, .engineStarting, .engineRestarting: return .disconnected
        case .connected: break
        }
        if !pendingApprovals.isEmpty { return .needsApproval }
        if !pendingUserInputs.isEmpty { return .needsInput }
        switch voiceMode {
        case .listening: return .voice
        case .dictating: return .dictating
        case nil: break
        }
        if failedSessionID != nil { return .error }
        if sessions.contains(where: { $0.status == .running }) { return .running }
        return completedSessionID == nil ? .idle : .done
    }

    public var sizeState: NotchSizeState {
        if hoverSuppressed && !workspaceOpen && voiceCommand == nil { return .compact }
        switch uiState {
        case .sessionsPanel: return .large
        case .needsApproval: return pendingApprovals.count > 1 || approvalError != nil ? .large : .medium
        case .needsInput: return .large
        case .voice, .dictating: return .medium
        case .idle, .running, .done, .error, .disconnected: return isHovering ? .medium : .compact
        }
    }
}

@MainActor
@Observable
public final class AppState {
    /// Panel state is observed independently from the streaming conversation.
    public private(set) var panelSnapshot = StateSnapshot()
    public private(set) var conversation: ThreadConversation?

    public var snapshot: StateSnapshot {
        var state = panelSnapshot
        state.conversation = conversation
        return state
    }

    public init() {}

    public func apply(_ event: AppEvent) {
        if case .conversationEntry(let id, let entry) = event {
            guard id == panelSnapshot.openThreadID, conversation != nil,
                  conversation?.entry(withID: entry.id) != entry else { return }
            conversation?.upsert(entry)
            return
        }
        var next = reduce(state: snapshot, event: event)
        if conversation != next.conversation { conversation = next.conversation }
        next.conversation = nil
        if panelSnapshot != next { panelSnapshot = next }
    }
}

/// Once the engine has promoted the open provider-native subagent, its twin is what the user talks to:
/// the open view moves over to it.
private func followPromotion(_ state: inout StateSnapshot) {
    guard let open = state.openSubagent, open.info.isProviderNative, let native = open.info.childThreadId,
          let parent = state.sessions.first(where: { $0.id == open.parentThreadID }),
          parent.subagents.contains(where: { $0.id == PromotedSubagent.threadID(for: native) }) else { return }
    let twin = open.promoted
    state.openThreadID = twin.info.childThreadId
    state.openSubagent = twin
    state.conversation = nil
    state.conversationUnavailable = false
}

public func reduce(state: StateSnapshot, event: AppEvent) -> StateSnapshot {
    var next = state
    switch event {
    case .connectionChanged(let connection):
        next.connection = connection
        if connection != .connected {
            next.pendingApprovals.removeAll { !ExternalAgent.isExternal($0.id) }
            next.pendingUserInputs.removeAll { !ExternalAgent.isExternal($0.id) }
            next.userInputError = nil
            next.completedSessionID = nil
            next.failedSessionID = nil
            next.lastDecision = nil
            next.approvalError = nil
        }
    case .sessionsResynced(let sessions):
        next.previousResolution.removeAll()
        // The engine knows only its own sessions: outside agents stay as they are.
        next.sessions = sessions + state.sessions.filter { ExternalAgent.isExternal($0.id) }
        followPromotion(&next)
        next.pendingApprovals.removeAll { !ExternalAgent.isExternal($0.id) }
        next.pendingUserInputs.removeAll { !ExternalAgent.isExternal($0.id) }
        next.userInputError = nil
        next.completedSessionID = nil
        next.failedSessionID = nil
        next.lastDecision = nil
        next.approvalError = nil
    case .projectsUpdated(let projects):
        next.projects = projects
    case .conversationSnapshot(let id, let entries):
        guard id == next.openThreadID else { return state }
        next.conversationUnavailable = false
        next.conversation = ThreadConversation(entries)
    case .conversationEntry(let id, let entry):
        guard id == next.openThreadID, next.conversation != nil else { return state }
        next.conversation?.upsert(entry)
    case .conversationUnavailable(let id):
        guard id == next.openThreadID else { return state }
        next.conversationUnavailable = true
    case .selectPanelTab(let tab):
        guard tab != .thread || next.openThreadID != nil else { return state }
        next.panelTab = tab
        next.workspaceOpen = true
        next.hoverSuppressed = false
    case .openSubagent(let subagent):
        guard let child = subagent.info.childThreadId else { return state }
        if next.openThreadID != child {
            next.conversation = nil
            next.conversationUnavailable = false
        }
        next.openThreadID = child
        next.openSubagent = subagent
        next.panelTab = .thread
        next.workspaceOpen = true
        next.hoverSuppressed = false
        followPromotion(&next)
    case .openThread(let id):
        next.openSubagent = nil
        if next.openThreadID != id {
            next.conversation = nil
            next.conversationUnavailable = false
        }
        next.openThreadID = id
        next.panelTab = .thread
        next.workspaceOpen = true
        next.hoverSuppressed = false
    case .collapsePanel:
        next.openSubagent = nil
        next.workspaceOpen = false
        next.showsSessions = false
        next.panelTab = .sessions
        next.openThreadID = nil
        next.conversation = nil
        next.conversationUnavailable = false
        next.hoverSuppressed = true
    case .sessionUpdated(let session):
        next.previousResolution[session.id] = nil
        let previousStatus = next.sessions.first(where: { $0.id == session.id })?.status
        if let index = next.sessions.firstIndex(where: { $0.id == session.id }) {
            next.sessions[index] = session
        } else {
            next.sessions.append(session)
        }
        followPromotion(&next)
        guard session.status != previousStatus else { return next }
        switch session.status {
        case .running:
            next.completedSessionID = nil
            next.lastDecision = nil
            if next.failedSessionID == session.id { next.failedSessionID = nil }
        case .completed where previousStatus != nil:
            if !next.sessions.contains(where: { $0.status == .running }) {
                next.completedSessionID = session.id
            }
        case .failed where previousStatus != nil:
            next.failedSessionID = session.id
        default:
            break
        }
    case .sessionRemoved(let sessionId):
        next.previousResolution[sessionId] = nil
        next.sessions.removeAll { $0.id == sessionId }
        if next.openSubagent?.parentThreadID == sessionId { next.openSubagent = nil }
        if next.openThreadID == sessionId {
            next.openThreadID = nil
            next.conversation = nil
            next.conversationUnavailable = false
            if next.panelTab == .thread { next.panelTab = .sessions }
        }
        next.pendingApprovals.removeAll { $0.concerns(sessionId) }
        next.pendingUserInputs.removeAll { $0.concerns(sessionId) }
        if next.pendingUserInputs.isEmpty { next.userInputError = nil }
        if next.completedSessionID == sessionId { next.completedSessionID = nil }
        if next.failedSessionID == sessionId { next.failedSessionID = nil }
        if next.pendingApprovals.isEmpty { next.approvalError = nil }
    case .sessionCompleted(let sessionId):
        guard let index = next.sessions.firstIndex(where: { $0.id == sessionId && $0.status == .running })
        else { return state }
        next.sessions[index].status = .completed
        next.pendingApprovals.removeAll { $0.threadId == sessionId }
        if next.pendingApprovals.isEmpty { next.approvalError = nil }
        next.completedSessionID = sessionId
    case .approvalRequested(let request):
        if let index = next.pendingApprovals.firstIndex(where: { $0.id == request.id }) {
            next.pendingApprovals[index] = request
        } else {
            next.pendingApprovals.append(request)
            next.showsSessions = false
            next.lastDecision = nil
            next.approvalError = nil
        }
    case .approvalResolved(let requestId, let decision):
        guard next.pendingApprovals.contains(where: { $0.id == requestId }) else { return state }
        next.pendingApprovals.removeAll { $0.id == requestId }
        next.lastDecision = decision
        next.approvalError = nil
    case .approvalWithdrawn(let requestId):
        next.pendingApprovals.removeAll { $0.id == requestId }
        if next.pendingApprovals.isEmpty { next.approvalError = nil }
    case .approvalResponseFailed(let message):
        if !next.pendingApprovals.isEmpty { next.approvalError = message }
    case .userInputRequested(let request):
        if let index = next.pendingUserInputs.firstIndex(where: { $0.id == request.id }) {
            next.pendingUserInputs[index] = request
        } else {
            next.pendingUserInputs.append(request)
            next.showsSessions = false
            next.userInputError = nil
        }
    case .userInputResolved(let requestId), .userInputWithdrawn(let requestId):
        next.pendingUserInputs.removeAll { $0.id == requestId }
        if next.pendingUserInputs.isEmpty { next.userInputError = nil }
    case .userInputResponseFailed(let message):
        if !next.pendingUserInputs.isEmpty { next.userInputError = message }
    case .voiceCommand(let id, let event):
        next.voiceCommand = reduceVoice(next.voiceCommand, id: id, event: event)
    case .voiceActivated:
        next.voiceMode = .listening
    case .dictationStarted:
        next.voiceMode = .dictating
    case .voiceDeactivated:
        next.voiceMode = nil
    case .setSessionsPanel(let isShowing):
        next.showsSessions = isShowing
    case .hoverChanged(let isHovering):
        next.isHovering = isHovering
        if isHovering && !state.isHovering { next.hoverSuppressed = false }
        if !isHovering { next.showsSessions = false }
    case .idleTimeout:
        next.completedSessionID = nil
        next.failedSessionID = nil
    case .sessionSettleChanged(let sessionId, let state):
        if let idx = next.sessions.firstIndex(where: { $0.id == sessionId }) {
            next.previousResolution[sessionId] = next.sessions[idx].isSettled
            next.sessions[idx].isSettled = state
        }
    case .sessionSettleFinished(let id, let succeeded):
        if let previous = next.previousResolution.removeValue(forKey: id), !succeeded,
           let index = next.sessions.firstIndex(where: { $0.id == id }) {
            next.sessions[index].isSettled = previous
        }
    case .settingsChanged:
        next.settingsRevision += 1
    case .toggleShowResolved:
        next.showResolved.toggle()
    case .demoReset:
        next = StateSnapshot(isHovering: state.isHovering)
        next.voiceCommand = state.voiceCommand
        next.sessions = state.sessions.filter { ExternalAgent.isExternal($0.id) }
        next.pendingApprovals = state.pendingApprovals.filter { ExternalAgent.isExternal($0.id) }
        next.pendingUserInputs = state.pendingUserInputs.filter { ExternalAgent.isExternal($0.id) }
    }
    return next
}

// A package-internal initializer keeps reducer fixtures concise.
extension StateSnapshot {
    init(
        sessions: [SessionSummary] = [], pendingApprovals: [ApprovalRequest] = [],
        lastDecision: ApprovalDecision? = nil, isHovering: Bool = false, completedSessionID: String? = nil
    ) {
        self.sessions = sessions
        self.pendingApprovals = pendingApprovals
        self.lastDecision = lastDecision
        self.isHovering = isHovering
        self.completedSessionID = completedSessionID
    }
}
