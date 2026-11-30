import AppKit
import NotchpilotCore
import Testing
@testable import Notchpilot

@MainActor
struct ComposerAttachmentTests {
    @Test(arguments: [NSPasteboard.PasteboardType.string, .rtf, .html])
    func pasteWithTextLeavesTheImageToTheTextEditor(_ type: NSPasteboard.PasteboardType) {
        let clipboard = NSPasteboard.withUniqueName()
        defer { clipboard.releaseGlobally() }
        let imageData = Data([0, 1])
        let item = NSPasteboardItem()
        #expect(item.setData(imageData, forType: .png))
        #expect(item.setString("Copied text", forType: type))
        #expect(clipboard.writeObjects([item]))

        var received: ComposerAttachment?
        let pasted = ComposerAttachmentIntake.clipboardImage(clipboard, preserveText: true) { received = $0 }
        #expect(!pasted)
        #expect(received == nil)

        let dropped = ComposerAttachmentIntake.clipboardImage(clipboard, preserveText: false) { received = $0 }
        #expect(dropped)
        #expect(received?.contents == .data(imageData))
    }

    @Test func imageOnlyPasteIsAnAttachment() {
        let clipboard = NSPasteboard.withUniqueName()
        defer { clipboard.releaseGlobally() }
        let imageData = Data([0, 1])
        #expect(clipboard.setData(imageData, forType: .png))
        var received: ComposerAttachment?
        let pasted = ComposerAttachmentIntake.clipboardImage(clipboard, preserveText: true) { received = $0 }
        #expect(pasted)
        #expect(received?.contents == .data(imageData))
    }
}
