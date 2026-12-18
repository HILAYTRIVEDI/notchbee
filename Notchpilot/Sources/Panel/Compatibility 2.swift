import SwiftUI

/// Effects that need a newer macOS than Notchbee's minimum. On older systems each one is left out; nothing else
/// changes.
extension View {
    /// The checkmark draws itself in on macOS 26 and later.
    @ViewBuilder
    func drawOnEffect(isActive: Bool) -> some View {
        if #available(macOS 26, *) {
            symbolEffect(.drawOn, options: .nonRepeating, isActive: isActive)
        } else {
            self
        }
    }
}
