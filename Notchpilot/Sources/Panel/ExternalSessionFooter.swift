import AppKit
import NotchpilotCore
import SwiftUI

/// Stands in for the composer on an outside agent's thread: the agent takes its prompts in its own terminal.
struct ExternalSessionFooter: View {
    let session: SessionSummary

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "terminal")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(T3.muted)
            VStack(alignment: .leading, spacing: 2) {
                Text("Running outside \(Product.name)")
                    .font(.system(size: T3.small, weight: .semibold))
                Text(detail)
                    .font(.system(size: T3.caption))
                    .foregroundStyle(T3.muted)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .help(session.workspacePath ?? "")
            }
            Spacer(minLength: 0)
        }
        .padding(10)
        .background(T3.fill, in: RoundedRectangle(cornerRadius: 10))
        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(T3.border, lineWidth: 1))
        .padding(.top, 4)
        .accessibilityElement(children: .combine)
    }

    private var detail: String {
        let reply = "Reply where you started it. Approvals still come here."
        guard let path = session.workspacePath else { return reply }
        return "\((path as NSString).abbreviatingWithTildeInPath) · \(reply)"
    }
}
