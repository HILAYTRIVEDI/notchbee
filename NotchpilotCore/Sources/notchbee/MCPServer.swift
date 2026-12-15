import Foundation
import NotchbeeBridge

/// `notchbee mcp`: a Model Context Protocol server on stdin and stdout (one JSON-RPC message per line). Any agent
/// that can add an MCP server gets three small tools that reach the notch through the agent bridge.
///
/// The server knows its folder, not the agent's session id, so the app shows its updates on the agent session
/// working in that folder when there is one.
enum MCPServer {
    static let protocolVersions = ["2025-06-18", "2025-03-26", "2024-11-05"]
    /// How long `notch_ask` waits for the user. Agents usually give a tool call longer than this.
    static let askTimeout: TimeInterval = 600

    private static let output = NSLock()
    private static let inFlight = DispatchGroup()

    static func run(version: String) -> Never {
        while let line = readLine(strippingNewline: true) {
            guard !line.trimmingCharacters(in: .whitespaces).isEmpty else { continue }
            guard let message = try? JSONDecoder().decode(JSONValue.self, from: Data(line.utf8)) else {
                write(error: -32700, "Parse error", id: .null)
                continue
            }
            // Questions block until the user answers, so each call runs on its own and replies when done.
            DispatchQueue.global().async(group: inFlight) { handle(message, version: version) }
        }
        // The client closed its end: finish what was asked, then leave.
        inFlight.wait()
        exit(0)
    }

    private static func handle(_ message: JSONValue, version: String) {
        guard let method = message["method"]?.string else { return }
        // A notification has no id and gets no reply.
        guard let id = message["id"] else { return }
        let params = message["params"] ?? .object([:])
        switch method {
        case "initialize":
            let asked = params["protocolVersion"]?.string
            let chosen = asked.flatMap { protocolVersions.contains($0) ? $0 : nil } ?? protocolVersions[0]
            write(result: .object([
                "protocolVersion": .string(chosen),
                "capabilities": .object(["tools": .object([:])]),
                "serverInfo": .object(["name": "notchbee", "version": .string(version)]),
                "instructions": .string(instructions),
            ]), id: id)
        case "ping":
            write(result: .object([:]), id: id)
        case "tools/list":
            write(result: .object(["tools": .array(tools)]), id: id)
        case "tools/call":
            let name = params["name"]?.string ?? ""
            let arguments = params["arguments"] ?? .object([:])
            let (text, failed) = call(name, arguments)
            write(result: .object([
                "content": .array([.object(["type": "text", "text": .string(text)])]),
                "isError": .bool(failed),
            ]), id: id)
        default:
            write(error: -32601, "Method not found: \(method)", id: id)
        }
    }

    static let instructions = """
    Notchbee shows this session in the Mac's notch. Use notch_status for a short progress line at milestones, \
    notch_notify when a long task finishes or needs the user, and notch_ask only when you are blocked on a \
    decision only the user can make. The user may be away: questions wait up to 10 minutes.
    """

    // MARK: tools

    private static let tools: [JSONValue] = [
        tool("notch_status",
             "Show a short progress line on this session in the Mac's notch. Cheap; use at milestones, not every step.",
             properties: ["text": prop("string", "Under 80 characters, such as \"Running the test suite\".")],
             required: ["text"]),
        tool("notch_notify",
             "Post a Mac notification from Notchbee. Use when a long task finishes or when you need the user back.",
             properties: [
                 "title": prop("string", "A few words."),
                 "body": prop("string", "One or two sentences. Optional."),
             ],
             required: ["title"]),
        tool("notch_ask",
             "Ask the user a question in the notch and wait for the answer (up to 10 minutes). Returns the answer "
                 + "as text, one line per choice for multi-select. Fails if the user dismisses it or does not answer.",
             properties: [
                 "question": prop("string", "One clear question."),
                 "options": .object([
                     "type": "array", "items": .object(["type": "string"]),
                     "description": "Up to 12 short choices. Leave out for a free-text answer.",
                 ]),
                 "header": prop("string", "A label of a word or two above the question. Optional."),
                 "multiSelect": prop("boolean", "Let the user pick more than one option."),
                 "allowCustom": prop("boolean", "Let the user type an answer besides the options. Default true."),
             ],
             required: ["question"]),
    ]

    private static func tool(_ name: String, _ description: String, properties: [String: JSONValue],
                             required: [String]) -> JSONValue {
        .object([
            "name": .string(name),
            "description": .string(description),
            "inputSchema": .object([
                "type": "object",
                "properties": .object(properties),
                "required": .array(required.map { .string($0) }),
                "additionalProperties": false,
            ]),
        ])
    }

    private static func prop(_ type: String, _ description: String) -> JSONValue {
        .object(["type": .string(type), "description": .string(description)])
    }

    private static func call(_ name: String, _ arguments: JSONValue) -> (String, Bool) {
        let cwd = FileManager.default.currentDirectoryPath
        let session = ProcessInfo.processInfo.environment["NOTCHBEE_SESSION"].flatMap { $0.isEmpty ? nil : $0 }
        let client = BridgeClient()
        do {
            switch name {
            case "notch_status":
                guard arguments.text("text") != nil else { return ("text is required.", true) }
                let reply = try client.send(BridgeRequest(source: "mcp", kind: .status, session: session, cwd: cwd,
                                                          payload: arguments), waitFor: 5)
                return reply?.error.map { ($0, true) } ?? ("Shown in the notch.", false)
            case "notch_notify":
                guard arguments.text("title") != nil else { return ("title is required.", true) }
                let reply = try client.send(BridgeRequest(source: "mcp", kind: .notify, session: session, cwd: cwd,
                                                          payload: arguments), waitFor: 5)
                return reply?.error.map { ($0, true) } ?? ("Notification posted.", false)
            case "notch_ask":
                guard arguments.text("question") != nil else { return ("question is required.", true) }
                let reply = try client.send(BridgeRequest(source: "mcp", kind: .ask, session: session, cwd: cwd,
                                                          payload: arguments), waitFor: askTimeout)
                if let answer = reply?.answer { return (answer, false) }
                return (reply?.error ?? "No answer.", true)
            default:
                return ("Unknown tool: \(name)", true)
            }
        } catch BridgeSocketError.timedOut {
            return ("The user did not answer in time. Carry on with your best judgment, or ask again later.", true)
        } catch {
            return ("Notchbee is not running, or it is not listening for agents.", true)
        }
    }

    // MARK: output

    private static func write(result: JSONValue, id: JSONValue) {
        write(.object(["jsonrpc": "2.0", "id": id, "result": result]))
    }

    private static func write(error code: Int, _ message: String, id: JSONValue) {
        write(.object(["jsonrpc": "2.0", "id": id,
                       "error": .object(["code": .number(Double(code)), "message": .string(message)])]))
    }

    private static func write(_ message: JSONValue) {
        guard var data = try? JSONEncoder.bridge.encode(message) else { return }
        data.append(UInt8(ascii: "\n"))
        output.lock()
        FileHandle.standardOutput.write(data)
        output.unlock()
    }
}
