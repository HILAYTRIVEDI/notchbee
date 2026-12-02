import AppKit
import NotchpilotCore
import SwiftUI

/// The approval card for a Mac action. It shows exactly what will run: every payload field in full, verbatim,
/// in a scrollable monospaced block. Nothing here goes through `Product.displayText`.
struct MacActionApprovalView: View {
    let request: ApprovalRequest
    let action: MacActionApproval
    let sessionLine: String?
    let canApprove: Bool
    let markReviewed: () -> Void
    let respond: (ApprovalDecision) -> Void

    /// Fields scrolled to their end, by index.
    @State private var scrolledToEnd: Set<Int> = []
    @State private var showingFull = false

    private static let maxFieldHeight: CGFloat = 160

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: action.isRawScript ? "exclamationmark.shield.fill" : "macwindow.badge.plus")
                    .foregroundStyle(T3.warning)
                Text(verbatim: "Mac action · \(action.label)").font(.system(size: T3.small + 0.5, weight: .semibold))
                Spacer(minLength: 4)
                if let sessionLine {
                    Text(verbatim: sessionLine).font(.system(size: T3.caption)).foregroundStyle(T3.muted).lineLimit(1)
                }
            }
            ForEach(Array(action.payload.enumerated()), id: \.offset) { index, field in
                fieldBlock(index: index, field: field)
            }
            if let reason = action.reason, !reason.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text("Agent's reason").font(.system(size: T3.caption, weight: .medium)).foregroundStyle(T3.faint)
                    Text(verbatim: reason).font(.system(size: T3.caption)).foregroundStyle(T3.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if action.isRawScript, !canApprove {
                HStack(spacing: 6) {
                    Image(systemName: "text.alignleft").font(.system(size: 10)).foregroundStyle(T3.warning)
                    Text("Read the whole script to approve it.").font(.system(size: T3.caption)).foregroundStyle(T3.warning)
                    Spacer(minLength: 0)
                    if !showingFull {
                        Button("Show full script") {
                            showingFull = true
                            markReviewed()
                        }
                        .buttonStyle(.link).font(.system(size: T3.caption)).clickableCursor()
                    }
                }
            }
            HStack(spacing: 8) {
                Spacer(minLength: 0)
                Button("Deny") { respond(.declined) }.buttonStyle(.bordered).clickableCursor()
                Button { respond(.accepted) } label: { Text("Approve") }
                    .buttonStyle(.borderedProminent).clickableCursor()
                    .tint(T3.primary)
                    .disabled(!canApprove)
                    .help(canApprove ? "Approve this action" : "Read the whole script first")
            }
        }
        .padding(10)
        .background(T3.warning.opacity(0.09), in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(T3.warning.opacity(0.30), lineWidth: 1))
        .onChange(of: scrolledToEnd) { checkReviewed() }
        .onAppear { if !action.isRawScript { markReviewed() } }
    }

    private func checkReviewed() {
        guard action.isRawScript, scrolledToEnd.count >= action.payload.count else { return }
        markReviewed()
    }

    @ViewBuilder private func fieldBlock(index: Int, field: MacActionField) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(verbatim: field.label).font(.system(size: T3.caption, weight: .medium)).foregroundStyle(T3.faint)
            ScrollView(.vertical) {
                Text(verbatim: field.value)
                    .font(.system(size: 11.5, design: .monospaced))
                    .foregroundStyle(T3.foreground)
                    .textSelection(.enabled)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(8)
            }
            .frame(maxHeight: showingFull ? nil : Self.maxFieldHeight)
            .fixedSize(horizontal: false, vertical: showingFull)
            .scrollBounceBehavior(.basedOnSize)
            .background(Color.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 7))
            .onScrollGeometryChange(for: Bool.self, of: { geometry in
                geometry.contentOffset.y + geometry.containerSize.height >= geometry.contentSize.height - 2
            }) { _, atEnd in
                if atEnd { scrolledToEnd.insert(index) } else { scrolledToEnd.remove(index) }
            }
        }
    }
}
