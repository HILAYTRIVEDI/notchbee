import Darwin
import Foundation
import NotchbeeBridge

/// `notchbee`: lets agents that run outside the app report to the notch.
///
///     notchbee hook <claude-code|codex>        Run from an agent's hooks: reads the hook JSON on stdin.
///     notchbee setup <claude-code|codex>       Adds the hooks to the agent's config.
///     notchbee setup <agent> --remove          Takes them out again.
///     notchbee status "<text>" [--session ID]  Shows a status line in the notch.
///     notchbee notify "<title>" ["<body>"]     Shows a banner.
///     notchbee ask "<question>" [--option X]…  Asks in the notch and prints the answer.
///     notchbee mcp                             Runs an MCP server with notch_status, notch_notify and notch_ask.
///
/// Hook calls never fail the agent: if the app is not running, or anything goes wrong, the tool prints nothing
/// and exits 0, so the agent carries on with its own prompts.

let usage = """
usage: notchbee hook <claude-code|codex>
       notchbee setup <claude-code|codex> [--remove]
       notchbee status <text> [--session <id>]
       notchbee notify <title> [<body>]
       notchbee ask <question> [--option <choice>]... [--multi] [--header <label>]
       notchbee mcp
"""

func fail(_ message: String, code: Int32 = 2) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(code)
}

func readStandardInput(limit: Int) -> Data? {
    var data = Data()
    while true {
        let chunk = FileHandle.standardInput.availableData
        if chunk.isEmpty { return data }
        data.append(chunk)
        if data.count > limit { return nil }
    }
}

/// The absolute path of this executable, for the hook commands `setup` writes.
func ownPath() -> String {
    var size: UInt32 = 0
    _NSGetExecutablePath(nil, &size)
    var buffer = [CChar](repeating: 0, count: Int(size))
    guard _NSGetExecutablePath(&buffer, &size) == 0 else { return CommandLine.arguments[0] }
    let path = String(cString: buffer)
    return (path as NSString).resolvingSymlinksInPath
}

func runHook(source: String) -> Never {
    guard let input = readStandardInput(limit: Bridge.maxMessageBytes - 4_096),
          let payload = try? JSONDecoder().decode(JSONValue.self, from: input) else { exit(0) }
    let event = payload["hook_event_name"]?.string
    let request = BridgeRequest(source: source, kind: .hook, session: payload["session_id"]?.string,
                                cwd: payload["cwd"]?.string, payload: payload)
    let client = BridgeClient()
    guard event == HookInstaller.approvalEvent else {
        _ = try? client.send(request, waitFor: nil)
        exit(0)
    }
    // Leave the agent time to fall back to its own prompt before its hook timeout ends.
    let wait = TimeInterval(HookInstaller.approvalTimeout - 15)
    guard let reply = try? client.send(request, waitFor: wait), let decision = reply.decision else { exit(0) }
    var body: [String: JSONValue] = ["behavior": .string(decision.rawValue)]
    if decision == .deny {
        body["message"] = .string(reply.message ?? "The user declined this in the notch.")
    }
    let output: JSONValue = .object([
        "hookSpecificOutput": .object([
            "hookEventName": .string(HookInstaller.approvalEvent),
            "decision": .object(body),
        ]),
    ])
    if let data = try? JSONEncoder.bridge.encode(output) {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data("\n".utf8))
    }
    exit(0)
}

func agent(_ name: String?) -> HookInstaller.Agent {
    guard let name, let agent = HookInstaller.Agent(rawValue: name == "claude" ? "claude-code" : name) else {
        fail(usage)
    }
    return agent
}

/// The app's version, from the bundle this tool ships in (`Contents/Helpers/notchbee`).
func appVersion() -> String {
    let contents = ((ownPath() as NSString).deletingLastPathComponent as NSString).deletingLastPathComponent
    let info = NSDictionary(contentsOfFile: contents + "/Info.plist")
    return info?["CFBundleShortVersionString"] as? String ?? "dev"
}

func send(_ request: BridgeRequest) -> Never {
    do {
        _ = try BridgeClient().send(request, waitFor: 5)
        exit(0)
    } catch {
        fail("Notchbee is not running, or it is not listening for agents (\(error)).", code: 1)
    }
}

var arguments = Array(CommandLine.arguments.dropFirst())

@MainActor func option(_ name: String) -> String? {
    guard let index = arguments.firstIndex(of: name), index + 1 < arguments.count else { return nil }
    let value = arguments[index + 1]
    arguments.removeSubrange(index...(index + 1))
    return value
}

switch arguments.first {
case "hook":
    runHook(source: agent(arguments.dropFirst().first).rawValue)
case "setup":
    let target = agent(arguments.dropFirst().first)
    let installer = HookInstaller(agent: target, executable: ownPath())
    do {
        if arguments.contains("--remove") {
            try installer.uninstall()
            print("Removed the Notchbee hooks from \(installer.path).")
        } else {
            try installer.install()
            print("Added the Notchbee hooks to \(installer.path).")
            if target == .codex { print("Codex asks you to review and trust new hooks the next time it starts.") }
        }
    } catch {
        fail(String(describing: error), code: 1)
    }
case "status":
    let session = option("--session") ?? ProcessInfo.processInfo.environment["NOTCHBEE_SESSION"]
    let text = arguments.dropFirst().joined(separator: " ")
    guard !text.isEmpty else { fail(usage) }
    // Without a session the app shows it on the agent session working in this folder.
    send(BridgeRequest(source: "cli", kind: .status, session: session,
                       cwd: FileManager.default.currentDirectoryPath, payload: .object(["text": .string(text)])))
case "notify":
    guard arguments.count >= 2 else { fail(usage) }
    var payload: [String: JSONValue] = ["title": .string(arguments[1])]
    if arguments.count >= 3 { payload["body"] = .string(arguments[2...].joined(separator: " ")) }
    send(BridgeRequest(source: "cli", kind: .notify, session: ProcessInfo.processInfo.environment["NOTCHBEE_SESSION"],
                       cwd: FileManager.default.currentDirectoryPath, payload: .object(payload)))
case "ask":
    var options: [JSONValue] = []
    while let choice = option("--option") { options.append(.string(choice)) }
    let header = option("--header")
    let multi = arguments.contains("--multi")
    let question = arguments.dropFirst().filter { $0 != "--multi" }.joined(separator: " ")
    guard !question.isEmpty else { fail(usage) }
    var payload: [String: JSONValue] = ["question": .string(question), "multiSelect": .bool(multi)]
    if !options.isEmpty { payload["options"] = .array(options) }
    if let header { payload["header"] = .string(header) }
    let request = BridgeRequest(source: "cli", kind: .ask, session: ProcessInfo.processInfo.environment["NOTCHBEE_SESSION"],
                                cwd: FileManager.default.currentDirectoryPath, payload: .object(payload))
    do {
        let reply = try BridgeClient().send(request, waitFor: MCPServer.askTimeout)
        guard let answer = reply?.answer else { fail(reply?.error ?? "No answer.", code: 1) }
        print(answer)
        exit(0)
    } catch BridgeSocketError.timedOut {
        fail("No answer in time.", code: 1)
    } catch {
        fail("Notchbee is not running, or it is not listening for agents (\(error)).", code: 1)
    }
case "mcp":
    MCPServer.run(version: appVersion())
case "-h", "--help", "help":
    print(usage)
default:
    fail(usage)
}
