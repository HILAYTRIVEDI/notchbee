import Foundation
import Testing
@testable import NotchpilotCore

struct UsageRingTests {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)

    @Test func usesExactThresholdsForPillColors() throws {
        for (usage, level) in [(75.0, UsageHint.Level.normal), (75.1, .low), (90.0, .low), (90.1, .critical), (120.0, .critical)] {
            let provider = provider("active", windows: [window("session", used: usage)])
            let headline = try #require(ProviderUsageHeadline.make(from: [provider], loadedAt: now).first)
            #expect(headline.window.limitLevel == level)
        }
    }

    @Test func claudeSpendBudgetDoesNotOverrideSubscriptionLimits() throws {
        let payload = """
        {"checkedAt":"2026-11-30T12:00:00Z","windows":[
            {"id":"five_hour","kind":"session","label":"Session","usedPercent":15,"resetsAt":"2026-11-30T12:32:00Z","windowDurationMins":300},
            {"id":"seven_day","kind":"weekly","label":"Weekly","usedPercent":27,"resetsAt":"2026-12-03T12:00:00Z","windowDurationMins":10080},
            {"id":"monthly_spend","kind":"monthly","label":"Monthly spend","usedPercent":100}
        ]}
        """
        var claude = provider("claudeAgent", windows: [])
        claude.usage = try JSONDecoder().decode(ProviderUsageLimits.self, from: Data(payload.utf8))
        let codex = provider("codex", windows: [window("session", used: 52), window("weekly", used: 41)])
        let headlines = ProviderUsageHeadline.make(from: [claude, codex], loadedAt: now)
        let headline = try #require(headlines.first)
        #expect(headlines.map { $0.window.remainingPercent } == [73, 48])
        #expect(headline.window.id == "seven_day")
        #expect(headline.windows.map(\.id) == ["five_hour", "seven_day"])
        #expect(headline.budgets.map(\.id) == ["monthly_spend"])
        #expect(headline.checkedAt == claude.usage?.checkedAt)
    }

    @Test func filtersDisabledProvidersAndRequiresAResetForTheHeadline() {
        let active = provider("active", windows: [
            window("weekly", used: 70), window("session", used: 20),
            .init(id: "monthly", kind: .monthly, label: "Monthly", usedPercent: 100),
        ])
        let constrained = provider("constrained", windows: [window("session", used: 95)])
        let disabled = provider("disabled", windows: [window("session", used: 100)], enabled: false)
        let budget = UsageWindow(id: "overage", kind: .other, label: "Extra SPEND", usedPercent: 100)
        #expect(budget.isSpendBudget)
        let noHeadline = provider("budget-only", windows: [budget, window("other", used: 100)])
        let headlines = ProviderUsageHeadline.make(from: [disabled, constrained, active, noHeadline], loadedAt: now)
        let ordered = ProviderUsageHeadline.ordered(headlines, activeID: active.id)
        #expect(ordered.map(\.id) == ["active", "constrained"])
        #expect(ordered.first?.window.remainingPercent == 30)
        #expect(ordered.first?.checkedAt == now)
        #expect(ProviderUsageHeadline.ordered(headlines, activeID: "missing") == headlines)
    }

    private func provider(_ id: String, windows: [UsageWindow], enabled: Bool = true) -> ProviderSettings {
        var provider = ProviderSettings(id: id, name: id, driver: id, enabled: enabled, installed: true,
                                        auth: "authenticated", models: [], defaultModel: nil, canInstall: false,
                                        documentationURL: nil)
        provider.usage = .init(windows: windows)
        return provider
    }

    private func window(_ id: String, used: Double) -> UsageWindow {
        .init(id: id, kind: UsageWindow.Kind(rawValue: id) ?? .other, label: id, usedPercent: used,
              resetsAt: now.addingTimeInterval(1_800))
    }
}
