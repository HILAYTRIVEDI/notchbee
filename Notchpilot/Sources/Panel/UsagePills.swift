import AppKit
import NotchpilotCore
import SwiftUI

struct UsagePills: View, Equatable {
    let usage: UsageModel
    let popover: UsagePopover
    let activeID: String?
    let dimInactive: Bool

    @State private var expiredAt: Date?

    nonisolated static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.usage === rhs.usage && lhs.popover === rhs.popover &&
            lhs.activeID == rhs.activeID && lhs.dimInactive == rhs.dimInactive
    }

    var body: some View {
        let providers = Array(ProviderUsageHeadline.ordered(usage.headlines, activeID: activeID).prefix(3))
        if let oldest = providers.map(\.checkedAt).min() {
            let staleAt = oldest.addingTimeInterval(ProviderUsageHeadline.staleInterval)
            let stale = expiredAt == staleAt || staleAt <= .now
            HStack(spacing: 4) {
                ForEach(providers) { provider in
                    pill(provider)
                        .opacity(stale || (dimInactive && activeID != provider.id) ? 0.52 : 1)
                }
            }
            .fixedSize()
            .background(UsagePopoverAnchorView(popover: popover, providers: providers))
            .task(id: staleAt) {
                let delay = staleAt.timeIntervalSinceNow
                guard delay > 0 else { return }
                try? await Task.sleep(for: .seconds(delay))
                if !Task.isCancelled { expiredAt = staleAt }
            }
        }
    }

    private func pill(_ provider: ProviderUsageHeadline) -> some View {
        let tint = provider.window.limitLevel.limitTint(normal: T3.muted)
        return Button(action: popover.openSettings) {
            HStack(spacing: 3) {
                ProviderBadge(driver: provider.driver, accent: provider.accentColor, size: 14)
                ZStack {
                    Circle().strokeBorder(tint.opacity(0.32), lineWidth: 1.5)
                    Circle()
                        .trim(from: 0, to: provider.remainingShare)
                        .stroke(tint, style: StrokeStyle(lineWidth: 1.5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .padding(0.75)
                }
                .frame(width: 10, height: 10)
                Text("\(provider.window.remainingPercent)%")
                    .font(.system(size: T3.micro, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(tint)
            }
            .padding(.horizontal, 4)
            .frame(height: 23)
            .background(T3.fill, in: Capsule())
            .overlay(Capsule().strokeBorder(T3.border))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .clickableCursor()
        .accessibilityLabel("\(provider.name) usage limits")
        .accessibilityValue("\(provider.window.remainingPercent)% left")
        .accessibilityHint("Opens Usage settings")
    }
}

private struct UsagePopoverAnchorView: NSViewRepresentable {
    let popover: UsagePopover
    let providers: [ProviderUsageHeadline]

    func makeCoordinator() -> UsagePopover { popover }
    func makeNSView(context: Context) -> NSView { NSView() }

    func updateNSView(_ view: NSView, context: Context) {
        popover.register(view, providers: providers)
    }

    static func dismantleNSView(_ view: NSView, coordinator: UsagePopover) {
        coordinator.unregister(view)
    }
}

private final class UsageDetailsHost: NSHostingView<UsageDetailsCard> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

/// Keeps the card above the notch's clip shape without activating the app or stealing editor focus.
@MainActor
final class UsagePopover {
    var open: () -> Void = {}
    private var window: NSPanel?
    private weak var anchor: NSView?
    private var providers: [ProviderUsageHeadline] = []
    private var pointerOnGroup = false
    private var dismissal: Task<Void, Never>?

    func owns(_ other: NSWindow) -> Bool { window === other }

    var containsPointer: Bool {
        window?.isVisible == true && window?.frame.contains(NSEvent.mouseLocation) == true
    }

    func register(_ view: NSView, providers: [ProviderUsageHeadline]) {
        if anchor !== view {
            close()
            anchor = view
            pointerOnGroup = false
        } else if self.providers != providers, window?.isVisible == true {
            show(from: view, providers: providers)
        }
        self.providers = providers
    }

    func unregister(_ view: NSView) {
        guard anchor === view else { return }
        close()
        anchor = nil
        pointerOnGroup = false
    }

    private func show(from view: NSView, providers: [ProviderUsageHeadline]) {
        guard let parent = view.window, let screen = parent.screen, !providers.isEmpty else { return }
        dismissal?.cancel()
        dismissal = nil
        let panel = window ?? NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                                     backing: .buffered, defer: false)
        if window == nil {
            panel.isOpaque = false
            panel.backgroundColor = .clear
            panel.hasShadow = true
            panel.isFloatingPanel = true
            panel.hidesOnDeactivate = false
            panel.isReleasedWhenClosed = false
            panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
            panel.level = NSWindow.Level(rawValue: NSWindow.Level.statusBar.rawValue + 1)
            window = panel
        }
        let anchorFrame = parent.convertToScreen(view.convert(view.bounds, to: nil))
        let host = UsageDetailsHost(rootView: UsageDetailsCard(
            providers: providers, open: { [weak self] in self?.openSettings() }
        ))
        host.appearance = NSAppearance(named: .darkAqua)
        host.safeAreaRegions = []
        let size = host.fittingSize
        let bounds = screen.visibleFrame.insetBy(dx: 6, dy: 6)
        let x = min(max(anchorFrame.midX - size.width / 2, bounds.minX), bounds.maxX - size.width)
        let y = max(bounds.minY, anchorFrame.minY - size.height - 5)
        panel.contentView = host
        panel.setFrame(CGRect(origin: CGPoint(x: x, y: y), size: size), display: true)
        panel.orderFrontRegardless()
    }

    func updatePointer(allowOpening: Bool) {
        guard let anchor, let parent = anchor.window else {
            if window?.isVisible == true { close() }
            return
        }
        let group = parent.convertToScreen(anchor.convert(anchor.bounds, to: nil))
        let wasOnGroup = pointerOnGroup
        pointerOnGroup = allowOpening && group.contains(NSEvent.mouseLocation)
        if pointerOnGroup, !wasOnGroup, window?.isVisible != true {
            show(from: anchor, providers: providers)
        }
        guard window?.isVisible == true else { return }
        if pointerOnGroup || containsPointer {
            dismissal?.cancel()
            dismissal = nil
        } else if dismissal == nil {
            dismissal = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(240))
                if !Task.isCancelled { self?.close() }
            }
        }
    }

    func openSettings() {
        close()
        open()
    }

    func close() {
        dismissal?.cancel()
        dismissal = nil
        window?.orderOut(nil)
        window?.contentView = nil
    }
}

private struct UsageDetailsCard: View {
    let providers: [ProviderUsageHeadline]
    let open: () -> Void

    var body: some View {
        let now = Date.now
        VStack(alignment: .leading, spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(providers) { provider in
                        if provider.id != providers.first?.id { Divider() }
                        section(provider, now: now)
                    }
                }
                .padding(12)
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(height: min(400, contentHeight))
            Divider()
            HStack {
                if let age = relativeAge(providers.map(\.checkedAt).min(), now: now) {
                    Text("Updated \(age)").foregroundStyle(T3.muted)
                }
                Spacer(minLength: 12)
                Image(systemName: "arrow.up.right").foregroundStyle(T3.faint)
            }
            .font(.system(size: T3.micro))
            .padding(.horizontal, 12)
            .frame(height: 28)
        }
        .frame(width: 276)
        .background(T3.card, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(T3.borderStrong))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .contentShape(RoundedRectangle(cornerRadius: 12))
        .onTapGesture(perform: open)
        .accessibilityAction(named: Text("Open Usage settings"), open)
        .clickableCursor()
    }

    private var contentHeight: CGFloat {
        // The rows have fixed line heights so the non-key panel needs only one size pass.
        let height = providers.reduce(24.0) { total, provider in
            total + 19 + Double(provider.windows.count) * 24 + (provider.budgets.isEmpty ? 0 : 17)
        }
        return CGFloat(height + Double(max(0, providers.count - 1)) * 21)
    }

    private func section(_ provider: ProviderUsageHeadline, now: Date) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                ProviderBadge(driver: provider.driver, accent: provider.accentColor, size: 15)
                Text(verbatim: provider.name)
                    .font(.system(size: T3.small, weight: .semibold))
                    .foregroundStyle(T3.foreground)
                    .lineLimit(1)
            }
            ForEach(provider.windows) { window in
                VStack(spacing: 3) {
                    HStack(spacing: 5) {
                        Text(verbatim: window.label).lineLimit(1)
                        Spacer(minLength: 4)
                        Text(windowText(window, now: now)).monospacedDigit().fixedSize()
                    }
                    .font(.system(size: T3.micro))
                    .foregroundStyle(T3.muted)
                    GeometryReader { geometry in
                        Capsule().fill(T3.borderStrong)
                            .overlay(alignment: .leading) {
                                Capsule().fill(window.limitLevel.limitTint(normal: T3.muted))
                                    .frame(width: geometry.size.width * CGFloat(window.remainingPercent) / 100)
                            }
                    }
                    .frame(height: 3)
                    .accessibilityHidden(true)
                }
                .frame(height: 20)
            }
            if !provider.budgets.isEmpty {
                Text("Extra usage: \(provider.budgets.map(budgetText).joined(separator: " · "))")
                    .font(.system(size: T3.micro)).foregroundStyle(T3.muted)
                    .lineLimit(1).frame(height: 13)
            }
        }
    }

    private func windowText(_ window: UsageWindow, now: Date) -> String {
        let left = "\(window.remainingPercent)% left"
        guard let reset = window.resetsAt else { return left }
        if reset.timeIntervalSince(now) >= 86_400 {
            return "\(left) · resets \(reset.formatted(.dateTime.weekday(.abbreviated)))"
        }
        guard let relative = window.resetsIn(now: now) else { return left }
        return relative == "now" ? "\(left) · resets now" : "\(left) · resets in \(relative)"
    }

    private func budgetText(_ window: UsageWindow) -> String {
        let label = window.kind == .monthly ? "monthly budget" : "budget"
        return window.remainingPercent == 0 ? "\(label) used up" : "\(label) \(100 - window.remainingPercent)% used"
    }
}
