import AppKit
import NotchpilotCore
import SwiftUI
import UniformTypeIdentifiers

enum ComposerAttachmentIntake {
    private static let imageTypes = ComposerAttachment.imageMIMETypes.sorted().compactMap { UTType(mimeType: $0) }
    static let imagePasteboardTypes = imageTypes.map { NSPasteboard.PasteboardType($0.identifier) } + [.tiff]

    static func file(_ url: URL) throws -> ComposerAttachment {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey, .contentTypeKey])
        guard values.isRegularFile == true, let bytes = values.fileSize else {
            throw FileError.unreadable
        }
        let type = values.contentType
        let mime = type?.preferredMIMEType ?? (type?.conforms(to: .image) == true ? "image/unsupported" : "application/octet-stream")
        return .init(name: url.lastPathComponent, mimeType: mime, sizeBytes: bytes, contents: .file(url))
    }

    static func fileURLs(_ pasteboard: NSPasteboard) -> [URL] {
        pasteboard.readObjects(forClasses: [NSURL.self], options: [.urlReadingFileURLsOnly: true]) as? [URL] ?? []
    }

    @MainActor
    static func clipboardImage(
        _ pasteboard: NSPasteboard, preserveText: Bool, receive: @escaping (ComposerAttachment) -> Void
    ) -> Bool {
        if preserveText, pasteboard.availableType(from: [.string, .rtf, .html]) != nil { return false }
        for type in imageTypes {
            guard let mime = type.preferredMIMEType,
                  let data = pasteboard.data(forType: .init(type.identifier)) else { continue }
            receive(.init(name: "Pasted image.\(type.preferredFilenameExtension ?? "img")",
                          mimeType: mime, sizeBytes: data.count, contents: .data(data)))
            return true
        }
        guard let tiff = pasteboard.data(forType: .tiff) else { return false }
        Task {
            let png = await Task.detached(priority: .userInitiated) {
                NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
            }.value
            guard let png else {
                NSSound.beep()
                return
            }
            receive(.init(name: "Pasted image.png", mimeType: "image/png", sizeBytes: png.count, contents: .data(png)))
        }
        return true
    }

    private enum FileError: Error { case unreadable }
}

struct AttachmentChip: View {
    let attachment: ChatAttachment
    var thumbnail: NSImage?
    var remove: (() -> Void)?

    var body: some View {
        HStack(spacing: 5) {
            Group {
                if let thumbnail {
                    Label {
                        Text(verbatim: attachment.name)
                    } icon: {
                        Image(nsImage: thumbnail).resizable().scaledToFill()
                            .frame(width: 24, height: 16)
                            .clipShape(RoundedRectangle(cornerRadius: 3))
                    }
                } else {
                    Label(attachment.name, systemImage: attachment.type == "image" ? "photo" : "doc")
                }
            }
            .lineLimit(1)
            .truncationMode(.middle)
            if let remove {
                Button(action: remove) {
                    Image(systemName: "xmark").font(.system(size: 9, weight: .semibold))
                        .frame(width: 16, height: 18)
                }
                .buttonStyle(.plain)
                .clickableCursor()
                .accessibilityLabel("Remove \(attachment.name)")
            }
        }
        .font(.system(size: T3.caption))
        .foregroundStyle(T3.foreground)
        .padding(.horizontal, 7)
        .padding(.vertical, 4)
        .background(T3.fill, in: RoundedRectangle(cornerRadius: 6))
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(T3.border))
        .help(attachment.name)
    }
}
