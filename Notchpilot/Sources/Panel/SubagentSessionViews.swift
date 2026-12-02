import NotchpilotCore
import SwiftUI

extension SessionSummary.Status {
    var subagentStatus: SubagentStatus {
        switch self {
        case .running: .running
        case .failed: .failed
        case .interrupted: .stopped
        case .idle, .completed: .done
        }
    }
}

/// How long ago a subagent last did anything: "now", "5m", "2h".
private func shortAgo(_ date: Date?) -> String {
    guard let date else { return "" }
    let seconds = Int(Date.now.timeIntervalSince(date))
    if seconds < 60 { return "now" }
    if seconds < 3600 { return "\(seconds / 60)m" }
    if seconds < 86_400 { return "\(seconds / 3600)h" }
    return "\(seconds / 86_400)d"
}

// MARK: - Session list

/// The "N agents" control under a session row, and the indented rows it expands to. Collapsed by default;
/// each parent remembers its own state while the app runs.
struct SessionAgentsGroup: View {
    let parent: SessionSummary
    let open: (SessionSummary) -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private let ui = SubagentUIState.shared

    private var expanded: Bool { ui.lists.contains(parent.id) }
    private var running: Int { parent.runningSubagents }

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Button {
                withAnimation(reduceMotion ? nil : .snappy(duration: 0.2)) { ui.toggleList(parent.id) }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9, weight: .semibold))
                        .rotationEffect(.degrees(expanded ? 90 : 0))
                        .frame(width: 10)
                    Text(parent.agentsLabel).font(.system(size: T3.caption + 0.5, weight: .medium)).monospacedDigit()
                    if running > 0 {
                        SubagentStatusDot(status: .running)
                        Text("\(running) running").font(.system(size: T3.caption)).foregroundStyle(.cyan)
                    }
                    Spacer(minLength: 0)
                }
                .foregroundStyle(T3.muted)
                .padding(.horizontal, 8)
                .frame(height: 24)
                .contentShape(Rectangle())
                .hoverPlate(radius: 6)
            }
            .buttonStyle(.plain).clickableCursor()
            .padding(.leading, 14)
            .accessibilityLabel("\(parent.agentsLabel)\(running > 0 ? ", \(running) running" : "")")
            .accessibilityValue(expanded ? "Expanded" : "Collapsed")
            .accessibilityHint(expanded ? "Hides the agents" : "Shows the agents")

            if expanded {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(parent.subagents) { child in
                        SessionAgentRow(child: child) { open(child) }
                    }
                }
                .padding(.leading, 30)
                .transition(.opacity)
            }
        }
    }
}

/// One subagent under its parent's row: task title, status dot, time. The whole row opens its session.
private struct SessionAgentRow: View {
    let child: SessionSummary
    let open: () -> Void

    private var waiting: Bool { child.pendingRuntimeRequest != nil }

    var body: some View {
        Button(action: open) {
            HStack(spacing: 8) {
                SubagentStatusDot(status: child.status.subagentStatus)
                Text(verbatim: child.title)
                    .font(.system(size: T3.small))
                    .foregroundStyle(T3.foreground.opacity(0.92))
                    .lineLimit(1).truncationMode(.tail)
                Spacer(minLength: 6)
                if waiting {
                    Text("Needs you").font(.system(size: T3.caption, weight: .medium)).foregroundStyle(T3.warning)
                }
                Text(shortAgo(child.updatedAt ?? child.lastActivity))
                    .font(.system(size: T3.caption).monospacedDigit()).foregroundStyle(T3.faint)
            }
            .padding(.horizontal, 8)
            .frame(minHeight: 28)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
            .hoverPlate(radius: 6)
        }
        .buttonStyle(.plain).clickableCursor()
        .accessibilityLabel("\(child.title), \(child.status.subagentStatus.label)\(waiting ? ", needs you" : "")")
        .accessibilityHint("Opens this agent's session")
    }
}

// MARK: - Agents strip

/// One chip of the strip: a subagent as the open thread's timeline or the shell knows it.
struct AgentChip: Identifiable, Equatable {
    let id: String
    let name: String
    let status: SubagentStatus
    let target: OpenSubagent
}

enum AgentStrip {
    /// The thread's subagents, from its timeline first and then any the shell knows that the timeline has not
    /// shown yet. Only ones with a thread to open.
    static func chips(for session: SessionSummary, conversation: ThreadConversation?) -> [AgentChip] {
        var chips: [AgentChip] = []
        var seen: Set<String> = []
        let titles = Dictionary(session.subagents.map { ($0.id, $0.title) }, uniquingKeysWith: { first, _ in first })
        for info in conversation?.subagents ?? [] {
            guard let child = info.childThreadId, seen.insert(child).inserted else { continue }
            chips.append(AgentChip(
                id: child, name: info.displayName(threadTitle: titles[child]), status: info.status,
                target: OpenSubagent(info: info, parentThreadID: session.id, parentTitle: session.title)))
        }
        for child in session.subagents where seen.insert(child.id).inserted {
            chips.append(AgentChip(id: child.id, name: child.title, status: child.status.subagentStatus,
                                   target: OpenSubagent(child: child, parent: session)))
        }
        return chips
    }
}

/// A compact row pinned under the project bar: one chip per subagent, scrolling sideways when there are many.
/// The leading toggle folds it to a one-line count; the choice is remembered across threads and launches.
struct AgentsStrip: View {
    let chips: [AgentChip]
    let open: (OpenSubagent) -> Void
    @AppStorage("agentsStripCollapsed") private var collapsed = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var summary: String {
        let running = chips.filter { $0.status == .running }.count
        let failed = chips.filter { $0.status == .failed }.count
        let count = chips.count == 1 ? "1 agent" : "\(chips.count) agents"
        if running > 0 { return "\(count) · \(running) running" }
        if failed > 0 { return "\(count) · \(failed) failed" }
        return "\(count) · all done"
    }

    var body: some View {
        HStack(spacing: 6) {
            Button {
                withAnimation(reduceMotion ? nil : .easeOut(duration: 0.15)) { collapsed.toggle() }
            } label: {
                HStack(spacing: 5) {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 9, weight: .semibold))
                        .rotationEffect(.degrees(collapsed ? 0 : 90))
                    Image(systemName: "person.2").font(.system(size: 10.5, weight: .medium))
                    if collapsed {
                        if chips.contains(where: { $0.status == .running }) {
                            SubagentStatusDot(status: .running)
                        }
                        Text(verbatim: summary)
                            .font(.system(size: T3.caption + 0.5, weight: .medium))
                            .lineLimit(1)
                    }
                }
                .foregroundStyle(T3.faint)
                .frame(height: 24)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain).clickableCursor()
            .help(collapsed ? "Show agents" : "Hide agents")
            .accessibilityLabel(collapsed ? "Show agents, \(summary)" : "Hide agents")

            if !collapsed {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 6) {
                        ForEach(chips) { chip in
                            Button { open(chip.target) } label: {
                                HStack(spacing: 5) {
                                    SubagentStatusDot(status: chip.status)
                                    Text(verbatim: chip.name)
                                        .font(.system(size: T3.caption + 0.5, weight: .medium))
                                        .foregroundStyle(T3.foreground.opacity(0.92))
                                        .lineLimit(1).truncationMode(.tail)
                                        .frame(maxWidth: 120, alignment: .leading)
                                }
                                .padding(.horizontal, 8)
                                .frame(height: 24)
                                .background(T3.fill, in: Capsule())
                                .overlay(Capsule().strokeBorder(T3.border, lineWidth: 1))
                                .contentShape(Capsule())
                            }
                            .buttonStyle(.plain).clickableCursor()
                            .help(chip.name)
                            .accessibilityLabel("\(chip.name), \(chip.status.label)")
                            .accessibilityHint("Opens this agent")
                        }
                    }
                    .padding(.horizontal, 2)
                }
                .transition(.opacity)
            }
            Spacer(minLength: 0)
        }
        .frame(height: 26)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Agents")
    }
}
