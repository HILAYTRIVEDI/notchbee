import Foundation
import Testing
@testable import NotchpilotCore

private func made(_ store: inout SessionTagStore, _ name: String, color: SessionTag.Color? = nil) throws -> SessionTag {
    let tag = store.create(name: name, color: color)
    return try #require(tag)
}

struct SessionTagStoreTests {
    @Test func createsRenamesAndRefusesDuplicates() throws {
        var store = SessionTagStore()
        let client = try made(&store, "  Client   A ")
        #expect(client.name == "Client A")
        let again = store.create(name: "client a")
        #expect(again?.id == client.id)
        let blank = store.create(name: "   ")
        #expect(blank == nil)
        let side = try made(&store, "Side project")
        #expect(side.color != client.color)
        let clash = store.rename(side.id, to: "CLIENT A")
        #expect(!clash)
        let renamed = store.rename(side.id, to: "Hobby")
        #expect(renamed)
        #expect(store.tags.map(\.name) == ["Client A", "Hobby"])
        let long = store.create(name: String(repeating: "x", count: 80))
        #expect(long?.name.count == SessionTagStore.maxNameLength)
    }

    @Test func deletingATagUntagsItsSessions() throws {
        var store = SessionTagStore()
        let client = try made(&store, "Client A")
        let side = try made(&store, "Side")
        store.assign(client.id, to: "thread-1")
        store.assign(side.id, to: "thread-2")
        store.setCollapsed(true, for: client.id)
        store.delete(client.id)
        #expect(store.tag(for: "thread-1") == nil)
        #expect(store.tag(for: "thread-2") == side)
        #expect(store.collapsed.isEmpty)
        store.assign("missing", to: "thread-2")
        #expect(store.tag(for: "thread-2") == nil)
    }

    @Test func reorders() throws {
        var store = SessionTagStore()
        let a = try made(&store, "A")
        let b = try made(&store, "B")
        let c = try made(&store, "C")
        store.move(fromOffsets: [2], toOffset: 0)
        #expect(store.tags.map(\.id) == [c.id, a.id, b.id])
        store.move(c.id, by: 1)
        #expect(store.tags.map(\.id) == [a.id, c.id, b.id])
        store.move(a.id, by: -1)
        #expect(store.tags.map(\.id) == [a.id, c.id, b.id])
    }

    @Test func roundTripsAndDropsDanglingEntries() throws {
        var store = SessionTagStore()
        let tag = try made(&store, "Client A", color: .teal)
        store.assign(tag.id, to: "thread-1")
        store.setCollapsed(true, for: SessionTagStore.untaggedID)
        let data = try JSONEncoder().encode(store)
        #expect(try JSONDecoder().decode(SessionTagStore.self, from: data) == store)

        let messy = """
        {"tags":[{"id":"t1","name":"One","color":"red"},{"id":"t1","name":"Dup","color":"blue"}],
         "assignments":{"thread-1":"t1","thread-2":"gone"},"collapsed":["t1","gone","untagged"]}
        """
        let loaded = try JSONDecoder().decode(SessionTagStore.self, from: Data(messy.utf8))
        #expect(loaded.tags.map(\.name) == ["One"])
        #expect(loaded.assignments == ["thread-1": "t1"])
        #expect(loaded.collapsed == ["t1", "untagged"])
    }
}

struct SessionGroupingTests {
    private func session(_ id: String, minutesAgo: Double, status: SessionSummary.Status = .idle) -> SessionSummary {
        var summary = SessionSummary(id: id, title: id, providerInstanceId: "codex", status: status)
        summary.lastActivity = Date(timeIntervalSince1970: 10_000 - minutesAgo * 60)
        return summary
    }

    @Test func groupsInTagOrderWithUntaggedLast() throws {
        var store = SessionTagStore()
        let client = try made(&store, "Client A")
        let side = try made(&store, "Side")
        let empty = try made(&store, "Empty")
        _ = empty
        store.assign(side.id, to: "s1")
        store.assign(client.id, to: "c1")
        store.assign(client.id, to: "c2")
        store.setCollapsed(true, for: side.id)
        let sessions = [session("s1", minutesAgo: 1), session("u1", minutesAgo: 2),
                        session("c1", minutesAgo: 5, status: .running), session("c2", minutesAgo: 9)]

        let groups = SessionGrouping.groups(sessions, store: store, waiting: ["c2"])
        #expect(groups.map(\.id) == [client.id, side.id, SessionTagStore.untaggedID])
        // Waiting first, then the most recent.
        #expect(groups[0].sessions.map(\.id) == ["c2", "c1"])
        #expect(groups[0].attention == .waiting)
        #expect(groups[1].isCollapsed)
        #expect(groups[1].attention == .none)
        #expect(groups[2].tag == nil)
    }

    @Test func noTagsMeansOneSection() {
        let groups = SessionGrouping.groups([session("a", minutesAgo: 1)], store: SessionTagStore(), waiting: [])
        #expect(groups.count == 1)
        #expect(groups[0].id == SessionTagStore.untaggedID)
        #expect(groups[0].attention == .none)
    }

    @Test func readsAHashTagFromTheSearch() throws {
        var store = SessionTagStore()
        let client = try made(&store, "Client A")
        let found = SessionGrouping.tagFilter(in: "#client login bug", store: store)
        #expect(found.tag == client)
        #expect(found.rest == "login bug")
        #expect(SessionGrouping.tagFilter(in: "#clienta", store: store).tag == client)
        let missing = SessionGrouping.tagFilter(in: "#nope fix", store: store)
        #expect(missing.tag == nil)
        #expect(missing.rest == "#nope fix")
    }
}
