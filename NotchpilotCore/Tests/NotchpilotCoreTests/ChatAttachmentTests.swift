import Foundation
import Testing
@testable import NotchpilotCore

struct ChatAttachmentTests {
    @Test func messageCommandsCarryUploadedMetadata() throws {
        let image = ComposerAttachment(name: "print.png", mimeType: "image/png", sizeBytes: 1, contents: .data(Data([0])))
        let file = ComposerAttachment(name: "notes.txt", mimeType: "text/plain", sizeBytes: 3, contents: .data(Data("abc".utf8)))
        let uploaded = [image.metadata(id: "pending_image"), file.metadata(id: "pending_file")]
        let launch = ThreadLaunch(projectID: "p", modelSelection: .init(instanceId: "codex", model: "model"),
                                  runtimeMode: .approvalRequired, prompt: "", attachments: [image, file])
        let launchJSON = try JSONEncoder().encode(T3Client.LaunchThread(launch, projectID: "p", attachments: uploaded))
        let dispatchJSON = try JSONEncoder().encode(T3Client.DispatchMessage(threadId: "thread", text: "See these", attachments: uploaded))
        let initial = try #require((JSONSerialization.jsonObject(with: launchJSON) as? [String: Any])?["initialMessage"] as? [String: Any])
        let dispatch = try #require(JSONSerialization.jsonObject(with: dispatchJSON) as? [String: Any])
        for message in [initial, dispatch] {
            let records = try #require(message["attachments"] as? [[String: Any]])
            #expect(records.count == 2)
            #expect(records.first?["id"] as? String == "pending_image")
            #expect(records.first?["type"] as? String == "image")
            #expect(records.first?["mimeType"] as? String == "image/png")
            #expect(records.first?["sizeBytes"] as? Int == 1)
            #expect(records.first?["dataUrl"] == nil)
            #expect(records.last?["name"] as? String == "notes.txt")
            #expect(records.last?["type"] as? String == "file")
        }
        #expect(initial["text"] as? String == ComposerAttachment.prompt("", hasAttachments: true))
    }

    @Test func timelineDecodesAttachmentsAndOlderMessages() throws {
        let older = #"{"id":"m","role":"user","text":"hello","streaming":false,"createdAt":"now"}"#
        let current = #"{"id":"m","role":"user","text":"","streaming":false,"createdAt":"now","attachments":[{"id":"a","type":"file","name":"notes.txt","mimeType":"text/plain","sizeBytes":3}]}"#
        #expect(try JSONDecoder().decode(T3Client.Message.self, from: Data(older.utf8)).entry.attachments.isEmpty)
        #expect(try JSONDecoder().decode(T3Client.Message.self, from: Data(current.utf8)).entry.attachments.first?.id == "a")
    }

    @Test func enforcesAdvertisedAndAggregateLimits() {
        let image = ComposerAttachment(name: "big.jpg", mimeType: "image/jpeg",
                                       sizeBytes: ComposerAttachment.imageLimit, contents: .data(Data()))
        let text = ComposerAttachment(name: "x.txt", mimeType: "text/plain", sizeBytes: 11, contents: .data(Data()))
        #expect(ComposerAttachment.validationError(for: Array(repeating: image, count: 8), supportsUploads: true, fileLimit: nil) == nil)
        #expect(ComposerAttachment.validationError(for: Array(repeating: image, count: 9), supportsUploads: true, fileLimit: nil) != nil)
        #expect(ComposerAttachment.validationError(for: [text], supportsUploads: true, fileLimit: 10) != nil)
        #expect(ComposerAttachment.validationError(for: [text], supportsUploads: true, fileLimit: nil) != nil)
    }
}
