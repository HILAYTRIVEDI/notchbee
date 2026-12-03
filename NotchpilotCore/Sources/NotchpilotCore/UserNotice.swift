import Foundation

/// Fixed engine messages the app recognises and answers with a clear notice instead of a generic failure.
public enum UserNotice {
    /// The engine's refusal to promote a provider-native subagent that is still running.
    public static let agentStillWorking = "This agent is still working. Message it after it finishes."

    /// The engine's Mac action result when macOS blocks Notchbee from controlling an app.
    public static let automationDeniedMarker = "Privacy & Security → Automation"

    public static func isAutomationDenied(_ text: String) -> Bool {
        text.contains("macOS blocked this: Notchbee is not allowed to control that app")
    }

    public static let automationSettingsURL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"
}
