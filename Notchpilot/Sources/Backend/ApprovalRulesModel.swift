import Foundation
import NotchpilotCore
import Observation
import OSLog

/// The user's "Always allow" rules, saved on this Mac in `~/Library/Application Support/Notchbee/approval-rules.json`.
/// The notch and Settings share one instance; every change is written straight away.
@MainActor
@Observable
final class ApprovalRulesModel {
    private(set) var book: ApprovalRuleBook
    @ObservationIgnored private let url: URL?
    private static let logger = Logger(subsystem: "com.hilaytrivedi.Notchbee", category: "approval-rules")

    /// `NOTCHBEE_RULES_FILE` points elsewhere, for tests and demos.
    static var defaultURL: URL? {
        if let override = ProcessInfo.processInfo.environment["NOTCHBEE_RULES_FILE"], !override.isEmpty {
            return URL(filePath: override)
        }
        return FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appending(path: "Notchbee/approval-rules.json")
    }

    /// `url: nil` keeps rules in memory only, for previews and demos.
    init(url: URL? = ApprovalRulesModel.defaultURL) {
        self.url = url
        if let url, let data = try? Data(contentsOf: url) {
            do {
                book = try JSONDecoder().decode(ApprovalRuleBook.self, from: data)
            } catch {
                book = ApprovalRuleBook()
                Self.logger.error("Couldn't read approval rules: \(String(describing: error), privacy: .public)")
                try? FileManager.default.moveItem(at: url, to: url.appendingPathExtension("unreadable"))
            }
        } else {
            book = ApprovalRuleBook()
        }
    }

    var rules: [ApprovalRuleBook.Rule] { book.rules }

    /// The folder a request's rule is scoped to: the session's working folder (its worktree, when it has one).
    static func folder(for request: ApprovalRequest, in sessions: [SessionSummary]) -> String? {
        request.session(in: sessions)?.workspacePath
    }

    func rule(for request: ApprovalRequest, in sessions: [SessionSummary]) -> ApprovalRuleBook.Rule? {
        book.rule(for: request, folder: Self.folder(for: request, in: sessions))
    }

    func suggestsRule(for request: ApprovalRequest, in sessions: [SessionSummary]) -> Bool {
        book.suggestsRule(for: request, folder: Self.folder(for: request, in: sessions))
    }

    func recordApproval(of request: ApprovalRequest, in sessions: [SessionSummary]) {
        change { $0.recordApproval(of: request, folder: Self.folder(for: request, in: sessions)) }
    }

    @discardableResult
    func allow(_ request: ApprovalRequest, in sessions: [SessionSummary]) -> ApprovalRuleBook.Rule? {
        change { $0.allow(request, folder: Self.folder(for: request, in: sessions)) }
    }

    func remove(_ id: ApprovalRuleBook.Rule.ID) { change { $0.remove(id) } }

    private func change<T>(_ body: (inout ApprovalRuleBook) -> T) -> T {
        var next = book
        let result = body(&next)
        if next != book {
            book = next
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
            try encoder.encode(book).write(to: url, options: .atomic)
        } catch {
            Self.logger.error("Couldn't save approval rules: \(String(describing: error), privacy: .public)")
        }
    }
}
