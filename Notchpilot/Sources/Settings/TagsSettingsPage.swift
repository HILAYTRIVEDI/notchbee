import NotchpilotCore
import SwiftUI

/// Settings → Tags: make, rename, recolor, reorder and delete the tags that group sessions in the notch.
struct TagsSettingsPage: View {
    let tags: SessionTagsModel
    let sessions: [SessionSummary]
    @State private var newName = ""
    @State private var message: String?
    @State private var deleting: SessionTag?

    var body: some View {
        SettingsPage(title: "Tags", subtitle: "Group sessions in the notch. A session has one tag at most.") {
            SettingsSection(title: "New tag") {
                SettingsRow(title: "Name", showsDivider: false) {
                    HStack(spacing: 8) {
                        TextField("Client A", text: $newName)
                            .textFieldStyle(.roundedBorder).frame(width: 200)
                            .onSubmit(add)
                        Button("Add", action: add)
                            .disabled(newName.trimmingCharacters(in: .whitespaces).isEmpty)
                            .clickableCursor()
                    }
                }
            }
            SettingsSection(title: "Your tags",
                            footer: "Sections in the notch follow this order, with untagged sessions last. Tag a session from its right-click menu, its thread menu, or when you start it.") {
                if tags.tags.isEmpty {
                    Text("No tags yet.").font(.system(size: 12.5)).foregroundStyle(T3.muted).padding(14)
                }
                ForEach(Array(tags.tags.enumerated()), id: \.element.id) { index, tag in
                    TagRow(tag: tag, count: count(tag), index: index, total: tags.tags.count, tags: tags,
                           delete: { deleting = tag }, fail: { message = $0.isEmpty ? nil : $0 })
                }
            }
            if let message {
                Label(message, systemImage: "exclamationmark.triangle.fill")
                    .font(.system(size: 11.5)).foregroundStyle(T3.warning)
            }
        }
        .alert("Delete \"\(deleting?.name ?? "")\"?", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } })) {
            Button("Delete", role: .destructive) {
                if let deleting { tags.delete(deleting.id) }
                deleting = nil
            }
            Button("Cancel", role: .cancel) { deleting = nil }
        } message: {
            Text("Its sessions become untagged. The sessions themselves are not changed.")
        }
    }

    private func count(_ tag: SessionTag) -> Int {
        sessions.filter { tags.tag(for: $0.id)?.id == tag.id }.count
    }

    private func add() {
        let name = newName.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return }
        if tags.store.tag(named: name) != nil {
            message = "A tag named \"\(name)\" already exists."
            return
        }
        tags.create(name: name)
        newName = ""
        message = nil
    }
}

private struct TagRow: View {
    let tag: SessionTag
    let count: Int
    let index: Int
    let total: Int
    let tags: SessionTagsModel
    let delete: () -> Void
    let fail: (String) -> Void
    @State private var draft = ""
    @FocusState private var focused: Bool

    var body: some View {
        HStack(spacing: 10) {
            Menu {
                TagColorMenuItems(current: tag.color) { tags.setColor($0, for: tag.id) }
            } label: {
                Circle().fill(tag.color.swatch).frame(width: 14, height: 14)
                    .overlay(Circle().strokeBorder(.white.opacity(0.25), lineWidth: 1))
            }
            .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize().clickableCursor()
            .help("Color")
            .accessibilityLabel("Color of \(tag.name): \(tag.color.label)")

            TextField("Name", text: $draft)
                .textFieldStyle(.plain).font(.system(size: 13))
                .focused($focused)
                .onSubmit(commit)
                .onChange(of: focused) { if !focused { commit() } }
            Text(count == 1 ? "1 session" : "\(count) sessions")
                .font(.system(size: 11.5)).foregroundStyle(T3.faint).monospacedDigit()
            HStack(spacing: 2) {
                Button { tags.move(tag.id, by: -1) } label: { Image(systemName: "chevron.up") }
                    .disabled(index == 0).help("Move up").accessibilityLabel("Move \(tag.name) up")
                Button { tags.move(tag.id, by: 1) } label: { Image(systemName: "chevron.down") }
                    .disabled(index == total - 1).help("Move down").accessibilityLabel("Move \(tag.name) down")
                Button(role: .destructive, action: delete) { Image(systemName: "trash") }
                    .help("Delete").accessibilityLabel("Delete \(tag.name)")
            }
            .buttonStyle(.borderless).clickableCursor()
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 9)
        .overlay(alignment: .bottom) {
            if index < total - 1 { Rectangle().fill(T3.border).frame(height: 1).padding(.leading, 14) }
        }
        .onAppear { draft = tag.name }
        .onChange(of: tag.name) { if !focused { draft = tag.name } }
    }

    private func commit() {
        guard draft != tag.name else { return }
        if !tags.rename(tag.id, to: draft) {
            fail(draft.trimmingCharacters(in: .whitespaces).isEmpty ? "A tag needs a name." : "Another tag already has that name.")
            draft = tag.name
        } else {
            fail("")
        }
    }
}
