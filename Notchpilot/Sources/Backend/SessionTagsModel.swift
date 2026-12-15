import Foundation
import NotchpilotCore
import Observation
import OSLog

/// The user's session tags, saved on this Mac in `~/Library/Application Support/Notchbee/session-tags.json`.
/// The notch and Settings share one instance; every change is written straight away.
@MainActor
@Observable
final class SessionTagsModel {
    private(set) var store: SessionTagStore
    @ObservationIgnored private let url: URL?
    private static let logger = Logger(subsystem: "com.hilaytrivedi.Notchbee", category: "session-tags")

    /// `NOTCHBEE_TAGS_FILE` points elsewhere, for tests and demos.
    static var defaultURL: URL? {
        if let override = ProcessInfo.processInfo.environment["NOTCHBEE_TAGS_FILE"], !override.isEmpty {
            return URL(filePath: override)
        }
        return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appending(path: "Notchbee/session-tags.json")
    }

    /// `url: nil` keeps tags in memory only, for previews and demos.
    init(url: URL? = SessionTagsModel.defaultURL) {
        self.url = url
        if let url, let data = try? Data(contentsOf: url) {
            do {
                store = try JSONDecoder().decode(SessionTagStore.self, from: data)
            } catch {
                store = SessionTagStore()
                Self.logger.error("Couldn't read session tags: \(String(describing: error), privacy: .public)")
                // Keep the unreadable file aside rather than overwrite it on the next change.
                try? FileManager.default.moveItem(at: url, to: url.appendingPathExtension("unreadable"))
            }
        } else {
            store = SessionTagStore()
        }
    }

    var tags: [SessionTag] { store.tags }
    func tag(for sessionID: String) -> SessionTag? { store.tag(for: sessionID) }

    @discardableResult
    func create(name: String, color: SessionTag.Color? = nil) -> SessionTag? {
        change { $0.create(name: name, color: color) }
    }

    @discardableResult
    func rename(_ id: String, to name: String) -> Bool { change { $0.rename(id, to: name) } }
    func setColor(_ color: SessionTag.Color, for id: String) { change { $0.setColor(color, for: id) } }
    func move(fromOffsets source: IndexSet, toOffset destination: Int) {
        change { $0.move(fromOffsets: source, toOffset: destination) }
    }
    func move(_ id: String, by offset: Int) { change { $0.move(id, by: offset) } }
    func delete(_ id: String) { change { $0.delete(id) } }
    func assign(_ tagID: String?, to sessionID: String) { change { $0.assign(tagID, to: sessionID) } }
    func forget(_ sessionID: String) { change { $0.forget(sessionID) } }
    func setCollapsed(_ collapsed: Bool, for sectionID: String) { change { $0.setCollapsed(collapsed, for: sectionID) } }

    private func change<T>(_ body: (inout SessionTagStore) -> T) -> T {
        var next = store
        let result = body(&next)
        if next != store {
            store = next
            save()
        }
        return result
    }

    private func save() {
        guard let url else { return }
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
            try encoder.encode(store).write(to: url, options: .atomic)
        } catch {
            Self.logger.error("Couldn't save session tags: \(String(describing: error), privacy: .public)")
        }
    }
}
