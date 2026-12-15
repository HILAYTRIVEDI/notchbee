import Foundation

/// The agent bridge's wire format: one JSON object per line on a Unix socket that only the signed-in user can
/// open. A client sends one request, may read one reply, and closes. Version 1.
public enum Bridge {
    public static let version = 1
    /// Requests and replies are capped so a stray writer cannot make the app buffer without limit.
    public static let maxMessageBytes = 1 << 20

    /// `~/Library/Application Support/Notchbee/agent.sock`. The folder is created `0700` by the app.
    public static var defaultSocketPath: String {
        if let override = ProcessInfo.processInfo.environment["NOTCHBEE_SOCKET"], !override.isEmpty { return override }
        return NSHomeDirectory() + "/Library/Application Support/Notchbee/agent.sock"
    }
}

/// What an outside agent, or the `notchbee` tool on its behalf, asks of the notch.
public struct BridgeRequest: Sendable, Equatable, Codable {
    public enum Kind: String, Sendable, Codable {
        /// A raw hook payload from `source`, translated by the app.
        case hook
        /// A short status line for the session: `payload.text`, optional `payload.progress` 0…1.
        case status
        /// A banner: `payload.title`, `payload.body`.
        case notify
        /// A question with optional choices: `payload.question`, `payload.options`. Blocks for the answer.
        case ask
    }

    public var v: Int
    /// The agent family, such as `claude-code` or `codex`.
    public var source: String
    public var kind: Kind
    /// Identifies the agent's session when the payload does not: lets `status` and `ask` land on the right row.
    public var session: String?
    /// The folder the agent works in, for the row's project name.
    public var cwd: String?
    public var payload: JSONValue

    public init(source: String, kind: Kind, session: String? = nil, cwd: String? = nil, payload: JSONValue) {
        self.v = Bridge.version
        self.source = source
        self.kind = kind
        self.session = session
        self.cwd = cwd
        self.payload = payload
    }
}

/// The app's answer. Fields not set are left out.
public struct BridgeReply: Sendable, Equatable, Codable {
    public enum Decision: String, Sendable, Codable {
        case allow
        case deny
    }

    public var v: Int
    public var decision: Decision?
    /// A reason for a denial, or a note for the agent.
    public var message: String?
    /// The user's answer to an `ask`.
    public var answer: String?
    /// Why the request could not be handled. The client then falls back to the agent's own flow.
    public var error: String?

    public init(decision: Decision? = nil, message: String? = nil, answer: String? = nil, error: String? = nil) {
        self.v = Bridge.version
        self.decision = decision
        self.message = message
        self.answer = answer
        self.error = error
    }

    public static let ok = BridgeReply()
}

public extension JSONEncoder {
    /// One line of JSON: never pretty-printed, so a newline always ends a message.
    static var bridge: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return encoder
    }
}
