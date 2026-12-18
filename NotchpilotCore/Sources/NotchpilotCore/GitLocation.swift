import Foundation

/// Where a folder sits in git: the checkout it belongs to, its branch, and the linked worktree's name when it is one.
/// Read straight from `.git` on disk, without running git, so it is cheap enough to refresh on every agent event.
public struct GitLocation: Sendable, Equatable {
    /// The top of the checkout: the main repository's folder, or the linked worktree's own folder.
    public let root: String
    /// The checked-out branch, or nil on a detached HEAD.
    public let branch: String?
    /// The linked worktree's folder name. Nil in the main checkout.
    public let worktree: String?

    public init(root: String, branch: String?, worktree: String?) {
        self.root = root
        self.branch = branch
        self.worktree = worktree
    }

    /// The folder name of the checkout, as a short repository label.
    public var name: String { URL(filePath: root).lastPathComponent }

    /// Walks up from `path` to the nearest `.git`. Returns nil outside a repository or when `.git` can't be read.
    public static func resolve(_ path: String, fileManager: FileManager = .default) -> GitLocation? {
        var folder = URL(filePath: (path as NSString).standardizingPath, directoryHint: .isDirectory)
        while true {
            let dotGit = folder.appending(path: ".git")
            var isDirectory: ObjCBool = false
            if fileManager.fileExists(atPath: dotGit.path, isDirectory: &isDirectory) {
                if isDirectory.boolValue {
                    return GitLocation(root: folder.path, branch: branch(head: dotGit.appending(path: "HEAD")), worktree: nil)
                }
                // A linked worktree: `.git` is a file that reads "gitdir: <repo>/.git/worktrees/<name>".
                guard let text = try? String(contentsOf: dotGit, encoding: .utf8),
                      let line = text.split(whereSeparator: \.isNewline).first(where: { $0.hasPrefix("gitdir:") }) else { return nil }
                let raw = line.dropFirst("gitdir:".count).trimmingCharacters(in: .whitespaces)
                let gitDir = raw.hasPrefix("/") ? URL(filePath: raw) : folder.appending(path: raw)
                let linked = gitDir.deletingLastPathComponent().lastPathComponent == "worktrees"
                return GitLocation(root: folder.path, branch: branch(head: gitDir.appending(path: "HEAD")),
                                   worktree: linked ? folder.lastPathComponent : nil)
            }
            let parent = folder.deletingLastPathComponent()
            if parent.path == folder.path || folder.path == "/" { return nil }
            folder = parent
        }
    }

    /// "ref: refs/heads/main" gives "main"; a detached HEAD (a bare hash) gives nil.
    static func branch(head: URL) -> String? {
        guard let text = try? String(contentsOf: head, encoding: .utf8) else { return nil }
        let line = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let prefix = "ref: refs/heads/"
        guard line.hasPrefix(prefix) else { return nil }
        let name = String(line.dropFirst(prefix.count))
        return name.isEmpty ? nil : name
    }
}
