import AppKit
import NotchpilotCore
import SwiftUI

/// The approval card for a Mac action. It shows exactly what will run: every payload field in full, verbatim,
/// in a scrollable monospaced block. Nothing here goes through `Product.displayText`. Hidden characters in a value
/// are shown escaped, never raw.
///
/// The Approve and Deny row sits below the scrolling block, so it is always on screen. For a raw script, Approve
/// turns on only once the block has been scrolled to its end (or fits in it) and has been on screen for a second.
struct MacActionApprovalView: View {
    let request: ApprovalRequest
    let action: MacActionApproval
    let sessionLine: String?
    let connected: Bool
    /// How tall the scrolling block may grow before it scrolls, so the whole card fits the footer.
    let maxBlockHeight: CGFloat
    @Binding var gate: ScriptReviewGate
    let deny: () -> Void
    /// Sent only after the gate allowed it: the one path that may approve a Mac action.
    let approve: () -> Void

    @State private var showingFull = false
    @State private var now = Date()
    @State private var contentHeight: CGFloat = 0
    @State private var containerHeight: CGFloat = 0
    @State private var offset: CGFloat = 0

    private static let collapsedBlockHeight: CGFloat = 120
    private static let fullBlockHeight: CGFloat = 260

    private var canApprove: Bool { connected && gate.canApprove(request, now: now) }
    private var blockHeight: CGFloat {
        let wanted = showingFull ? Self.fullBlockHeight : Self.collapsedBlockHeight
        return max(60, min(wanted, maxBlockHeight))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: action.isRawScript ? "exclamationmark.shield.fill" : "macwindow.badge.plus")
                    .foregroundStyle(T3.warning)
                Text(verbatim: "Mac action · \(action.label.revealingHiddenCharacters)")
                    .font(.system(size: T3.small + 0.5, weight: .semibold))
                Spacer(minLength: 4)
                if let sessionLine {
                    Text(verbatim: sessionLine).font(.system(size: T3.caption)).foregroundStyle(T3.muted).lineLimit(1)
                }
            }
            if !action.payload.isEmpty { payloadBlock }
            if let reason = action.reason, !reason.isEmpty {
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Text("Agent's reason").font(.system(size: T3.caption, weight: .medium)).foregroundStyle(T3.faint)
                    Text(verbatim: reason.revealingHiddenCharacters).font(.system(size: T3.caption)).foregroundStyle(T3.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if action.isRawScript, !canApprove {
                HStack(spacing: 6) {
                    Image(systemName: "text.alignleft").font(.system(size: 10)).foregroundStyle(T3.warning)
                    Text(gate.hasReachedEnd(request.id) ? "One moment, then you can approve."
                         : "Scroll to the end of the script to approve it.")
                        .font(.system(size: T3.caption)).foregroundStyle(T3.warning)
                    Spacer(minLength: 0)
                    if !showingFull, contentHeight > blockHeight {
                        // Only makes the block taller. It does not count as reading the script.
                        Button("Show full script") { showingFull = true }
                            .buttonStyle(.link).font(.system(size: T3.caption)).clickableCursor()
                    }
                }
            }
            HStack(spacing: 8) {
                Spacer(minLength: 0)
                Button("Deny", action: deny).buttonStyle(.bordered).clickableCursor()
                Button { if canApprove { approve() } } label: { Text("Approve") }
                    .buttonStyle(.borderedProminent).clickableCursor()
                    .tint(T3.primary)
                    .disabled(!canApprove)
                    .help(canApprove ? "Approve this action" : "Read the whole script first")
            }
        }
        .padding(10)
        .background(T3.warning.opacity(0.09), in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(T3.warning.opacity(0.30), lineWidth: 1))
        .onAppear { gate.appeared(request.id) }
        .onDisappear { gate.disappeared(request.id) }
        // Wake up once the minimum time is over, so Approve turns on without another event.
        .task(id: request.id) {
            try? await Task.sleep(for: .seconds(ScriptReviewGate.minimumOnScreen + 0.05))
            now = Date()
        }
    }

    /// Every field, in one scroll area of its own with a bounded height.
    private var payloadBlock: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Array(action.payload.enumerated()), id: \.offset) { _, field in
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: field.label.revealingHiddenCharacters)
                            .font(.system(size: T3.caption, weight: .medium)).foregroundStyle(T3.faint)
                        Text(verbatim: field.displayValue)
                            .font(.system(size: 11.5, design: .monospaced))
                            .foregroundStyle(T3.foreground)
                            .textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .padding(8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { height in
                contentHeight = height
                reportScroll()
            }
        }
        .frame(height: contentHeight > 0 ? min(contentHeight, blockHeight) : blockHeight)
        .scrollBounceBehavior(.basedOnSize)
        .background(Color.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 7))
        .onGeometryChange(for: CGFloat.self, of: { $0.size.height }) { height in
            containerHeight = height
            reportScroll()
        }
        .onScrollGeometryChange(for: CGFloat.self, of: { $0.contentOffset.y }) { _, newOffset in
            offset = newOffset
            reportScroll()
        }
    }

    /// Reads the measurements on first layout as well as on every scroll, so a script that fits counts as read
    /// without waiting for a scroll event. The gate ignores a zero-sized layout.
    private func reportScroll() {
        guard action.isRawScript else { return }
        gate.reportScroll(request.id, contentHeight: Double(contentHeight),
                          containerHeight: Double(containerHeight), offset: Double(offset))
    }
}
