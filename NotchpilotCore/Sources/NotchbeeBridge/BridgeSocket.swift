import Darwin
import Foundation

public enum BridgeSocketError: Error, Equatable, CustomStringConvertible {
    case pathTooLong
    case system(String, Int32)
    case closed
    case tooLarge
    case timedOut

    public var description: String {
        switch self {
        case .pathTooLong: "The socket path is too long."
        case .system(let call, let code): "\(call) failed: \(String(cString: strerror(code)))"
        case .closed: "The connection closed before a reply."
        case .tooLarge: "The message is larger than the bridge allows."
        case .timedOut: "No reply arrived in time."
        }
    }
}

/// Low-level helpers shared by the app's listener and the command-line client.
public enum BridgeSocket {
    /// Fills a `sockaddr_un` for `path`, or throws when it does not fit.
    public static func address(_ path: String) throws -> sockaddr_un {
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        let bytes = Array(path.utf8)
        let capacity = MemoryLayout.size(ofValue: address.sun_path)
        guard bytes.count < capacity else { throw BridgeSocketError.pathTooLong }
        withUnsafeMutableBytes(of: &address.sun_path) { buffer in
            buffer.copyBytes(from: bytes)
            buffer[bytes.count] = 0
        }
        address.sun_len = UInt8(MemoryLayout<sockaddr_un>.size)
        return address
    }

    /// Writes all of `data`, retrying on short writes and EINTR.
    public static func writeAll(_ fd: Int32, _ data: Data) throws {
        try data.withUnsafeBytes { raw in
            guard var pointer = raw.baseAddress else { return }
            var remaining = raw.count
            while remaining > 0 {
                let written = Darwin.write(fd, pointer, remaining)
                if written < 0 {
                    if errno == EINTR { continue }
                    throw BridgeSocketError.system("write", errno)
                }
                remaining -= written
                pointer = pointer.advanced(by: written)
            }
        }
    }

    /// Reads up to the first newline. Returns the line without it, or what arrived before EOF.
    /// `deadline` bounds the whole read; nil waits indefinitely.
    public static func readLine(_ fd: Int32, deadline: Date? = nil, limit: Int = Bridge.maxMessageBytes) throws -> Data {
        var line = Data()
        var buffer = [UInt8](repeating: 0, count: 16 * 1024)
        while true {
            if let deadline {
                let remaining = deadline.timeIntervalSinceNow
                guard remaining > 0 else { throw BridgeSocketError.timedOut }
                var poller = pollfd(fd: fd, events: Int16(POLLIN), revents: 0)
                let ready = poll(&poller, 1, Int32(min(remaining * 1000, Double(Int32.max))))
                if ready < 0 {
                    if errno == EINTR { continue }
                    throw BridgeSocketError.system("poll", errno)
                }
                if ready == 0 { throw BridgeSocketError.timedOut }
            }
            let count = Darwin.read(fd, &buffer, buffer.count)
            if count < 0 {
                if errno == EINTR { continue }
                throw BridgeSocketError.system("read", errno)
            }
            if count == 0 { return line }
            if let newline = buffer[0..<count].firstIndex(of: UInt8(ascii: "\n")) {
                line.append(contentsOf: buffer[0..<newline])
                guard line.count <= limit else { throw BridgeSocketError.tooLarge }
                return line
            }
            line.append(contentsOf: buffer[0..<count])
            guard line.count <= limit else { throw BridgeSocketError.tooLarge }
        }
    }
}

/// A blocking client for one request. Used by the `notchbee` tool, which runs once per hook call.
public struct BridgeClient: Sendable {
    public let path: String

    public init(path: String = Bridge.defaultSocketPath) {
        self.path = path
    }

    /// Whether something accepts connections at `path` right now.
    public func isListening() -> Bool {
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0, var address = try? BridgeSocket.address(path) else { return false }
        defer { close(fd) }
        return withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size)) == 0
            }
        }
    }

    /// Sends `request`. With `waitFor` set, waits up to that long for the reply; otherwise returns `nil` as soon as
    /// the request is written. Throws when the app is not listening, so callers can fall back quietly.
    public func send(_ request: BridgeRequest, waitFor timeout: TimeInterval?) throws -> BridgeReply? {
        let fd = socket(AF_UNIX, SOCK_STREAM, 0)
        guard fd >= 0 else { throw BridgeSocketError.system("socket", errno) }
        defer { close(fd) }
        var noSigPipe: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &noSigPipe, socklen_t(MemoryLayout<Int32>.size))
        var address = try BridgeSocket.address(path)
        let connected = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                connect(fd, $0, socklen_t(MemoryLayout<sockaddr_un>.size))
            }
        }
        guard connected == 0 else { throw BridgeSocketError.system("connect", errno) }
        var data = try JSONEncoder.bridge.encode(request)
        guard data.count <= Bridge.maxMessageBytes else { throw BridgeSocketError.tooLarge }
        data.append(UInt8(ascii: "\n"))
        try BridgeSocket.writeAll(fd, data)
        guard let timeout else { return nil }
        let line = try BridgeSocket.readLine(fd, deadline: Date().addingTimeInterval(timeout))
        guard !line.isEmpty else { throw BridgeSocketError.closed }
        return try JSONDecoder().decode(BridgeReply.self, from: line)
    }
}
