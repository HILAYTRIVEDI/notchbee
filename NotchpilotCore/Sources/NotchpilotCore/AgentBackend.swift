import Foundation

@MainActor
public protocol AgentBackend: AnyObject {
    func startSession(title: String, providerInstanceId: String, model: String) async throws -> String
    func startSession(title: String, inProjectOf sessionId: String?, prompt: String) async throws
    func sendPrompt(sessionId: String, text: String, attachments: [ComposerAttachment]) async throws
    var supportsAttachmentUploads: Bool { get }
    var fileAttachmentLimit: Int? { get }
    func cleanTranscript(_ transcript: String, options: SpeechCleanupOptions) async throws -> String
    func runDictationPrompt(_ prompt: String, target: DictationAgentTarget) async throws -> String
    /// `reviewedInCard` is true only when the approval comes from a Mac action's own card, after its read gate.
    func approve(requestId: String, threadId: String, reviewedInCard: Bool) async throws
    func deny(requestId: String, threadId: String) async throws
    func answerUserInput(requestId: String, threadId: String, answers: [String: UserInputAnswer]) async throws
    func dismissUserInput(requestId: String, threadId: String) async throws
    func launchThread(_ request: ThreadLaunch) async throws -> String
    func providerCatalog(projectID: String?) async throws -> ThreadProviderCatalog
    func mutateThread(sessionID: String, mutation: ThreadMutation) async throws
    func eventStream() -> AsyncStream<AppEvent>
    func setSessionDetailsVisible(_ visible: Bool, sessionId: String)
}

public extension AgentBackend {
    /// An approval that did not come from a Mac action's card: it never approves a Mac action.
    func approve(requestId: String, threadId: String) async throws {
        try await approve(requestId: requestId, threadId: threadId, reviewedInCard: false)
    }

    func sendPrompt(sessionId: String, text: String) async throws {
        try await sendPrompt(sessionId: sessionId, text: text, attachments: [])
    }


    func setSessionDetailsVisible(_ visible: Bool, sessionId: String) {}
}

public enum DictationAgentTarget: Sendable {
    case existing(threadID: String)
    case new(inProjectOf: String)
    case newInProject(String)
}

enum DictationBackendError: LocalizedError {
    case unavailable, noReply, runFailed

    var errorDescription: String? {
        switch self {
        case .unavailable: "Dictation is unavailable on this connection."
        case .noReply: "The run finished without a text reply."
        case .runFailed: "The run ended before producing a reply."
        }
    }
}

public extension AgentBackend {
    func answerUserInput(requestId: String, threadId: String, answers: [String: UserInputAnswer]) async throws {
        throw DictationBackendError.unavailable
    }
    func dismissUserInput(requestId: String, threadId: String) async throws {
        throw DictationBackendError.unavailable
    }
    func cleanTranscript(_ transcript: String, options: SpeechCleanupOptions) async throws -> String {
        throw DictationBackendError.unavailable
    }
    func runDictationPrompt(_ prompt: String, target: DictationAgentTarget) async throws -> String {
        throw DictationBackendError.unavailable
    }
}
