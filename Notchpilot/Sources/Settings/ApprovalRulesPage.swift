import NotchpilotCore
import SwiftUI

/// Settings → Approval rules: the "Always allow" rules made from approval cards, and a way to remove them.
struct ApprovalRulesPage: View {
    let rules: ApprovalRulesModel

    var body: some View {
        SettingsPage(title: "Approval rules",
                     subtitle: "Commands Notchbee approves for you, each in one folder only.") {
            SettingsSection(title: "Always allowed",
                            footer: "After you approve the same command in the same folder \(ApprovalRuleBook.suggestAfter) times, its card offers \"Always allow\". A rule matches that exact command and tool, and nothing else. Risky commands, such as deletes, force-pushes and database changes, and Mac actions are always asked about.") {
                if rules.rules.isEmpty {
                    Text("No rules yet.").font(.system(size: 12.5)).foregroundStyle(T3.muted).padding(14)
                }
                ForEach(Array(rules.rules.enumerated()), id: \.element.id) { index, rule in
                    SettingsRow(title: rule.command, help: "\(rule.tool) in \(rule.folder)",
                                showsDivider: index < rules.rules.count - 1) {
                        Button("Remove") { rules.remove(rule.id) }.clickableCursor()
                    }
                }
            }
        }
    }
}
