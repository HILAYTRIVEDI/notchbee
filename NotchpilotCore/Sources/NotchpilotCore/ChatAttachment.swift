import Foundation

/// Metadata shared by message commands and the engine's timeline projection.
public struct ChatAttachment: Codable, Identifiable, Equatable, Sendable {
    public let type: String
    public let id: String
    public let name: String
    public let mimeType: String
    public let sizeBytes: Int
}

public struct ComposerAttachment: Identifiable, Equatable, Sendable {
    public enum Contents: Equatable, Sendable {
        case file(URL)
        case data(Data)
    }

    public static let imageMIMETypes: Set<String> = ["image/gif", "image/jpeg", "image/png", "image/webp"]
    public static let imageLimit = 10 * 1024 * 1024
    public static let fileLimit = 50 * 1024 * 1024
    private static let imageTotalLimit = 80 * 1024 * 1024
    private static let countLimit = 100

    public let id = UUID().uuidString
    public let name: String
    public let mimeType: String
    public let sizeBytes: Int
    public let contents: Contents
    public var isImage: Bool { Self.imageMIMETypes.contains(mimeType) }

    public init(name: String, mimeType: String, sizeBytes: Int, contents: Contents) {
        self.name = String(decoding: name.trimmingCharacters(in: .whitespacesAndNewlines).utf16.prefix(255), as: UTF16.self)
        self.mimeType = mimeType.lowercased()
        self.sizeBytes = sizeBytes
        self.contents = contents
    }

    public func metadata(id: String) -> ChatAttachment {
        .init(type: isImage ? "image" : "file", id: id, name: name, mimeType: mimeType, sizeBytes: sizeBytes)
    }

    public static func validationError(
        for attachments: [Self], supportsUploads: Bool, fileLimit: Int?
    ) -> String? {
        guard !attachments.isEmpty else { return nil }
        guard supportsUploads else { return "Attachments are unavailable on this connection." }
        guard attachments.count <= countLimit else { return "Attach up to 100 items per message." }
        for item in attachments {
            guard !item.name.isEmpty, (1...100).contains(item.mimeType.utf16.count) else {
                return "This attachment has an unsupported name or file type."
            }
            if item.mimeType.hasPrefix("image/"), item.mimeType != "image/svg+xml", !item.isImage {
                return "“\(item.name)” is unsupported. Use GIF, JPEG, PNG, or WebP images."
            }
            guard let limit = item.isImage ? imageLimit : fileLimit.map({ min($0, Self.fileLimit) }) else {
                return "This connection only supports image attachments."
            }
            guard item.sizeBytes > 0 else { return "“\(item.name)” is empty." }
            guard item.sizeBytes <= limit else {
                let size = ByteCountFormatter.string(fromByteCount: Int64(limit), countStyle: .binary)
                return "“\(item.name)” exceeds the \(size) limit."
            }
        }
        guard attachments.filter(\.isImage).reduce(0, { $0 + $1.sizeBytes }) <= imageTotalLimit else {
            return "Images can total up to 80 MiB per message."
        }
        return nil
    }

    public static func prompt(_ text: String, hasAttachments: Bool) -> String {
        if hasAttachments, text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return "[User attached one or more files without additional text. Respond using the conversation context and the attached files.]"
        }
        return text
    }
}
