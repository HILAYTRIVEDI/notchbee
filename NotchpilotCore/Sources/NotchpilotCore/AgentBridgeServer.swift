import Darwin
import Foundation
@_exported import NotchbeeBridge

/// One client of the agent bridge: a single request, at most one reply.
public final class AgentBridgeConnection: @unchecked Sendable {
    public let id = UUID()
    private let fd: Int32
    private let queue: DispatchQueue
    private var closeSource: DispatchSourceRead?
    private var finished = false
    private var hungUp = false
    private var onClientGone: (@MainActor () -> Void)?

    fileprivate init(fd: Int32, queue: DispatchQueue) {
        self.fd = fd
        self.queue = queue
    }

    fileprivate func watchForHangUp() {
        let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: queue)
        source.setEventHandler { [weak self] in
            guard let self else { return }
            var byte: UInt8 = 0
            let count = Darwin.read(self.fd, &byte, 1)
            // A client sends one line and waits: anything more, or EOF, ends the conversation.
            if count <= 0 || count == 1 { self.hangUp() }
        }
        closeSource = source
        source.resume()
    }

    /// Runs `action` once, on the main actor, if the client goes away before it gets a reply, including when it
    /// already has.
    public func whenClientGone(_ action: @escaping @MainActor () -> Void) {
        queue.async { [self] in
            if hungUp {
                Task { @MainActor in action() }
            } else if !finished {
                onClientGone = action
            }
        }
    }

    private func hangUp() {
        guard !finished else { return }
        finished = true
        hungUp = true
        closeSource?.cancel()
        closeSource = nil
        Darwin.close(fd)
        if let gone = onClientGone {
            onClientGone = nil
            Task { @MainActor in gone() }
        }
    }

    /// Sends `reply` and closes. Later calls do nothing.
    public func reply(_ reply: BridgeReply) {
        queue.async { [self] in
            guard !finished else { return }
            finished = true
            onClientGone = nil
            closeSource?.cancel()
            closeSource = nil
            if var data = try? JSONEncoder.bridge.encode(reply) {
                data.append(UInt8(ascii: "\n"))
                try? BridgeSocket.writeAll(fd, data)
            }
            Darwin.close(fd)
        }
    }
}

/// Listens on the bridge's Unix socket. Only processes owned by the same user can connect: the folder is `0700`,
/// the socket `0600`, and each peer's uid is checked again on accept.
public final class AgentBridgeServer: @unchecked Sendable {
    public enum StartError: Error, Equatable, CustomStringConvertible {
        case inUse
        case failed(String)

        public var description: String {
            switch self {
            case .inUse: "Another copy of the app is already listening for agents."
            case .failed(let message): message
            }
        }
    }

    public let path: String
    private let queue = DispatchQueue(label: "notchbee.agent-bridge")
    private var listenFD: Int32 = -1
    private var acceptSource: DispatchSourceRead?
    private let handler: @MainActor (BridgeRequest, AgentBridgeConnection) -> Void

    public init(path: String = Bridge.defaultSocketPath,
                handler: @escaping @MainActor (BridgeRequest, AgentBridgeConnection) -> Void) {
        self.path = path
        self.handler = handler
    }

    deinit { stop() }

    public func start() throws {
        guard listenFD < 0 else { return }
        let folder = (path as NSString).deletingLastPathComponent
        do {
            try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true,
                                                    attributes: [.posixPermissions: 0o700])
        } catch {
            throw StartError.failed("Could not create \(folder): \(error.localizedDescription)")
        }
        // Refuse a folder another user owns or others can write: someone could swap the socket under us.
        var info = stat()
        guard lstat(folder, &info) == 0, info.st_uid == getuid(), info.st_mode & S_IFMT == S_IFDIR,
              info.st_mode & 0o022 == 0 else {
            throw StartError.failed("The folder for the agent socket is not private to you: \(folder)")
        }
        if FileManager.default.fileExists(atPath: path) {
            if BridgeClient(path: path).isListening() { throw StartError.inUse }
            unlink(path)
        }
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { throw StartError.failed(BridgeSocketError.system("socket", errno).description) }
        do {
            var address = try BridgeSocket.address(path)
            let previous = umask(0o177)
            let bound = withUnsafePointer(to: &address) {
                $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) }
            }
            umask(previous)
            guard bound == 0 else { throw BridgeSocketError.system("bind", errno) }
            chmod(path, 0o600)
            guard listen(fd, 16) == 0 else { throw BridgeSocketError.system("listen", errno) }
        } catch {
            close(fd)
            throw StartError.failed(String(describing: error))
        }
        _ = fcntl(fd, F_SETFL, fcntl(fd, F_GETFL) | O_NONBLOCK)
        listenFD = fd
        let source = DispatchSource.makeReadSource(fileDescriptor: fd, queue: queue)
        source.setEventHandler { [weak self] in self?.acceptPending() }
        acceptSource = source
        source.resume()
    }

    public func stop() {
        acceptSource?.cancel()
        acceptSource = nil
        if listenFD >= 0 {
            close(listenFD)
            listenFD = -1
            unlink(path)
        }
    }

    private func acceptPending() {
        while true {
            let client = accept(listenFD, nil, nil)
            if client < 0 { return }
            var uid: uid_t = 0
            var gid: gid_t = 0
            guard getpeereid(client, &uid, &gid) == 0, uid == getuid() else {
                close(client)
                continue
            }
            var noSigPipe: Int32 = 1
            setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &noSigPipe, socklen_t(MemoryLayout<Int32>.size))
            let queue = self.queue
            let handler = self.handler
            // Each client is read off the accept queue: a slow writer must not hold up the others.
            DispatchQueue.global(qos: .userInitiated).async {
                guard let line = try? BridgeSocket.readLine(client, deadline: Date().addingTimeInterval(5)),
                      let request = try? JSONDecoder().decode(BridgeRequest.self, from: line),
                      request.v == Bridge.version else {
                    close(client)
                    return
                }
                let connection = AgentBridgeConnection(fd: client, queue: queue)
                queue.async { connection.watchForHangUp() }
                Task { @MainActor in handler(request, connection) }
            }
        }
    }
}
