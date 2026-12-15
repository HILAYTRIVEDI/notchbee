import AppKit
import NotchpilotCore
import SwiftUI

extension SessionTag.Color {
    var swatch: Color {
        switch self {
        case .red: Color(red: 0.94, green: 0.36, blue: 0.36)
        case .orange: Color(red: 0.96, green: 0.58, blue: 0.26)
        case .yellow: Color(red: 0.93, green: 0.78, blue: 0.27)
        case .green: Color(red: 0.36, green: 0.78, blue: 0.45)
        case .teal: Color(red: 0.25, green: 0.76, blue: 0.78)
        case .blue: Color(red: 0.36, green: 0.56, blue: 0.97)
        case .purple: Color(red: 0.65, green: 0.47, blue: 0.95)
        case .pink: Color(red: 0.93, green: 0.42, blue: 0.70)
        }
    }

    var label: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }

    /// Menus draw their own images and ignore SwiftUI tints, so menu items get a drawn dot.
    var menuImage: NSImage {
        let size = NSSize(width: 10, height: 10)
        let image = NSImage(size: size, flipped: false) { rect in
            NSColor(swatch).setFill()
            NSBezierPath(ovalIn: rect.insetBy(dx: 0.5, dy: 0.5)).fill()
            return true
        }
        image.isTemplate = false
        return image
    }
}

extension SessionGroup.Attention {
    var tint: Color? {
        switch self {
        case .waiting: T3.warning
        case .failed: T3.error
        case .running: .cyan
        case .none: nil
        }
    }

    var label: String? {
        switch self {
        case .waiting: "needs you"
        case .failed: "failed"
        case .running: "running"
        case .none: nil
        }
    }
}

/// The items of a "Tag" menu: every tag with a check on the current one, then "No tag" and "New tag…".
struct TagMenuItems: View {
    let tags: [SessionTag]
    let current: String?
    let choose: (String?) -> Void
    let newTag: () -> Void

    var body: some View {
        ForEach(tags) { tag in
            Button {
                choose(tag.id == current ? nil : tag.id)
            } label: {
                if tag.id == current {
                    Label(tag.name, systemImage: "checkmark")
                } else {
                    Label { Text(tag.name) } icon: { Image(nsImage: tag.color.menuImage) }
                }
            }
        }
        if !tags.isEmpty { Divider() }
        if current != nil { Button("No tag") { choose(nil) } }
        Button("New tag…", action: newTag)
    }
}

/// A color choice for a tag, as a menu of swatches.
struct TagColorMenuItems: View {
    let current: SessionTag.Color
    let choose: (SessionTag.Color) -> Void

    var body: some View {
        ForEach(SessionTag.Color.allCases, id: \.self) { color in
            Button {
                choose(color)
            } label: {
                if color == current {
                    Label(color.label, systemImage: "checkmark")
                } else {
                    Label { Text(color.label) } icon: { Image(nsImage: color.menuImage) }
                }
            }
        }
    }
}

/// A section header in the sessions list: collapse, the tag, a count, and the most urgent state inside.
struct SessionGroupHeader<Actions: View>: View {
    let group: SessionGroup
    let toggle: () -> Void
    @ViewBuilder let actions: () -> Actions

    private var title: String { group.tag?.name ?? "Untagged" }

    var body: some View {
        HStack(spacing: 7) {
            Button(action: toggle) {
                HStack(spacing: 7) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(T3.faint)
                        .rotationEffect(.degrees(group.isCollapsed ? 0 : 90))
                        .frame(width: 10)
                    if let tag = group.tag {
                        Circle().fill(tag.color.swatch).frame(width: 8, height: 8)
                    } else {
                        Circle().strokeBorder(T3.faint, lineWidth: 1.2).frame(width: 8, height: 8)
                    }
                    Text(title).font(.system(size: T3.caption + 0.5, weight: .semibold))
                        .foregroundStyle(group.tag == nil ? T3.muted : T3.foreground)
                        .lineLimit(1)
                    Text("\(group.sessions.count)").font(.system(size: T3.caption, weight: .medium))
                        .monospacedDigit().foregroundStyle(T3.faint)
                    if let tint = group.attention.tint, let label = group.attention.label {
                        HStack(spacing: 4) {
                            Circle().fill(tint).frame(width: 5, height: 5)
                            Text(label).font(.system(size: T3.caption)).foregroundStyle(tint)
                        }
                        .padding(.leading, 2)
                    }
                    Spacer(minLength: 6)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain).clickableCursor()
            .accessibilityLabel("\(title), \(group.sessions.count) sessions\(group.attention.label.map { ", \($0)" } ?? "")")
            .accessibilityHint(group.isCollapsed ? "Expand" : "Collapse")

            Menu { actions() } label: {
                Image(systemName: "ellipsis")
                    .font(.system(size: 10.5, weight: .semibold))
                    .foregroundStyle(T3.faint)
                    .frame(width: 22, height: 18)
                    .contentShape(Rectangle())
            }
            .menuStyle(.button).buttonStyle(.plain).menuIndicator(.hidden).fixedSize().clickableCursor()
            .accessibilityLabel("\(title) options")
            .help("\(title) options")
        }
        .padding(.horizontal, 4)
        .padding(.top, 6)
        .padding(.bottom, 1)
    }
}

/// Chips under the search field: everything, or one tag.
struct TagFilterChips: View {
    let tags: [SessionTag]
    let counts: [String: Int]
    @Binding var selection: String?

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 5) {
                chip("All", color: nil, selected: selection == nil) { selection = nil }
                ForEach(tags) { tag in
                    chip(tag.name, color: tag.color.swatch, count: counts[tag.id], selected: selection == tag.id) {
                        selection = selection == tag.id ? nil : tag.id
                    }
                }
            }
        }
    }

    private func chip(_ title: String, color: Color?, count: Int? = nil, selected: Bool,
                      action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 5) {
                if let color { Circle().fill(color).frame(width: 7, height: 7) }
                Text(title).lineLimit(1)
                if let count, count > 0 { Text("\(count)").monospacedDigit().foregroundStyle(T3.faint) }
            }
            .font(.system(size: T3.caption, weight: .medium))
            .foregroundStyle(selected ? T3.foreground : T3.muted)
            .padding(.horizontal, 9)
            .frame(height: 22)
            .background(selected ? T3.fillHover : T3.fill, in: Capsule())
            .overlay(Capsule().strokeBorder(selected ? T3.borderStrong : T3.border, lineWidth: 1))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain).clickableCursor()
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
