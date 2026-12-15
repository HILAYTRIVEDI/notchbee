import AppKit
import NotchpilotCore
import OSLog
import UserNotifications

@MainActor
final class SystemNotifications: NSObject, UNUserNotificationCenterDelegate {
    enum TestResult: Equatable {
        case sent, blocked, failed

        var message: String {
            switch self {
            case .sent: "Test notification sent."
            case .blocked: "Allow notifications for \(Product.name) in macOS System Settings."
            case .failed: "The test notification could not be sent. See the notifications log for details."
            }
        }
    }

    private enum Authorization { case allowed, blocked, failed }

    private enum Action {
        static let approve = "approve"
        static let deny = "deny"
        static let view = "view"
    }

    private enum Category {
        static let approval = "thread-approval"
        static let review = "thread-approval-review"
        static let view = "thread-view"
    }

    private nonisolated static let logger = Logger(subsystem: "com.hilaytrivedi.Notchbee", category: "notifications")
    private let center = UNUserNotificationCenter.current()
    private let state: AppState
    private let panel: NotchPanelController
    private let open: (String) -> Void
    private var history = ThreadNotificationHistory()
    private var scheduled: [String: Task<Void, Never>] = [:]
    private var authorization: Task<Authorization, Never>?

    init(state: AppState, panel: NotchPanelController, open: @escaping (String) -> Void) {
        self.state = state
        self.panel = panel
        self.open = open
        super.init()

        let approve = UNNotificationAction(identifier: Action.approve, title: "Approve", options: .authenticationRequired)
        let deny = UNNotificationAction(identifier: Action.deny, title: "Deny")
        let view = UNNotificationAction(identifier: Action.view, title: "View", options: .foreground)
        center.setNotificationCategories([
            .init(identifier: Category.approval, actions: [approve, deny], intentIdentifiers: []),
            .init(identifier: Category.review, actions: [view, deny], intentIdentifiers: []),
            .init(identifier: Category.view, actions: [view], intentIdentifiers: []),
        ])
        center.delegate = self
    }

    func receive(_ event: AppEvent, previous: StateSnapshot, current: StateSnapshot) {
        switch event {
        case .approvalResolved(let id, _), .approvalWithdrawn(let id):
            removeRequest(kind: .approval, requestID: id)
        case .userInputResolved(let id), .userInputWithdrawn(let id):
            removeRequest(kind: .input, requestID: id)
        case .sessionRemoved, .sessionCompleted, .sessionsResynced, .connectionChanged:
            let removedApprovals = Set(previous.pendingApprovals.map(\.id)).subtracting(current.pendingApprovals.map(\.id))
            let removedInputs = Set(previous.pendingUserInputs.map(\.id)).subtracting(current.pendingUserInputs.map(\.id))
            for id in removedApprovals { removeRequest(kind: .approval, requestID: id) }
            for id in removedInputs { removeRequest(kind: .input, requestID: id) }
        case .demoReset:
            reset(previous)
        default:
            break
        }
        guard let alert = ThreadNotification.event(event, previous: previous, current: current),
              enabled(alert.kind), history.insert(alert.id),
              !panel.showsNotificationTarget(alert) else { return }
        scheduled[alert.id] = Task { [weak self] in
            // Give a transient notch alert and an opening panel time to get the user's attention.
            try? await Task.sleep(for: .seconds(3))
            guard let self, !Task.isCancelled else { return }
            await deliver(alert)
            if !Task.isCancelled { scheduled[alert.id] = nil }
        }
    }

    func reset(_ snapshot: StateSnapshot) {
        for id in Array(scheduled.keys) { remove(id) }
        for request in snapshot.pendingApprovals { removeRequest(kind: .approval, requestID: request.id) }
        for request in snapshot.pendingUserInputs { removeRequest(kind: .input, requestID: request.id) }
        history = ThreadNotificationHistory()
    }

    private func enabled(_ kind: ThreadNotificationKind) -> Bool {
        UserDefaults.standard.object(forKey: kind.settingsKey) as? Bool ?? true
    }

    #if DEBUG
    func deliverDemo(_ alert: ThreadNotification) {
        Self.logger.notice("Received notification demo for \(alert.kind.rawValue, privacy: .public)")
        Task { await deliver(alert, checkVisibility: false) }
    }
    #endif

    private func eligible(_ alert: ThreadNotification, checkVisibility: Bool) -> Bool {
        !Task.isCancelled && alert.shouldDeliver(
            in: state.panelSnapshot,
            enabled: enabled(alert.kind),
            visible: checkVisibility && panel.showsNotificationTarget(alert),
            responding: panel.isResponding(to: alert.requestID)
        )
    }

    private func deliver(_ alert: ThreadNotification, checkVisibility: Bool = true) async {
        guard eligible(alert, checkVisibility: checkVisibility) else {
            Self.logger.info("Skipped ineligible \(alert.kind.rawValue, privacy: .public) notification")
            return
        }
        guard await notificationAuthorization() == .allowed else { return }
        guard eligible(alert, checkVisibility: checkVisibility) else {
            Self.logger.info("Skipped \(alert.kind.rawValue, privacy: .public) notification after authorization")
            return
        }
        let snapshot = state.panelSnapshot
        let approval = snapshot.pendingApprovals.first { $0.id == alert.requestID }
        let question = snapshot.pendingUserInputs.first { $0.id == alert.requestID }
        let title = snapshot.sessions.first { $0.id == alert.threadID }?.title ?? approval?.sessionName ?? question?.sessionName
        let content = UNMutableNotificationContent()
        content.title = Product.name
        content.body = alert.kind.body(sessionTitle: title, approval: approval)
        content.userInfo = ["threadID": alert.threadID]
        content.categoryIdentifier = Category.view
        if alert.kind == .approval, let id = alert.requestID {
            content.userInfo["requestID"] = id
            content.categoryIdentifier = approval?.canApproveOutsideNotch == true ? Category.approval : Category.review
        }
        _ = await post(content, identifier: alert.id)
    }

    /// Tests the approval category without giving the sample actions an approval request to resolve.
    func sendTestApproval() async -> TestResult {
        Self.logger.notice("Starting approval notification test")
        switch await notificationAuthorization() {
        case .blocked: return .blocked
        case .failed: return .failed
        case .allowed: break
        }
        let content = UNMutableNotificationContent()
        content.title = Product.name
        content.body = "Test approval notification"
        content.categoryIdentifier = Category.approval
        return await post(content, identifier: "test-approval") ? .sent : .failed
    }

    /// A banner an outside agent asked for (`notchbee notify`). It opens the agent's session when it has one.
    func deliverAgentNotice(title: String, body: String?, sessionID: String?) {
        Task {
            guard await notificationAuthorization() == .allowed else { return }
            let content = UNMutableNotificationContent()
            content.title = title.revealingHiddenCharacters
            if let body { content.body = body.revealingHiddenCharacters }
            content.categoryIdentifier = Category.view
            if let sessionID { content.userInfo = ["threadID": sessionID] }
            _ = await post(content, identifier: "agent-notice-\(UUID().uuidString)")
        }
    }

    static func openSystemSettings() {
        guard let url = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension") else { return }
        NSWorkspace.shared.open(url)
    }

    private func post(_ content: UNNotificationContent, identifier: String) async -> Bool {
        do {
            try await center.add(.init(identifier: identifier, content: content, trigger: nil))
            Self.logger.notice("Notification Center accepted category \(content.categoryIdentifier, privacy: .public)")
            if Task.isCancelled { removeFromCenter(identifier) }
            return !Task.isCancelled
        } catch {
            let failure = error as NSError
            Self.logger.error("Notification Center add failed (\(failure.domain, privacy: .public) \(failure.code)): \(failure.localizedDescription, privacy: .public)")
            return false
        }
    }

    private func notificationAuthorization() async -> Authorization {
        if let authorization { return await authorization.value }
        let task = Task<Authorization, Never> { [center] in
            let settings = await center.notificationSettings()
            let status = settings.authorizationStatus
            Self.logger.notice("Authorization status \(status.rawValue), alert setting \(settings.alertSetting.rawValue), alert style \(settings.alertStyle.rawValue)")
            switch status {
            case .authorized, .provisional, .ephemeral: return .allowed
            case .notDetermined:
                Self.logger.notice("Requesting notification permission (activation policy \(NSApp.activationPolicy().rawValue))")
                do {
                    let granted = try await center.requestAuthorization(options: [.alert])
                    Self.logger.notice("Notification permission request returned granted=\(granted)")
                    return granted ? .allowed : .blocked
                } catch {
                    let failure = error as NSError
                    Self.logger.error("Notification permission request failed (\(failure.domain, privacy: .public) \(failure.code)): \(failure.localizedDescription, privacy: .public)")
                    return .failed
                }
            case .denied:
                Self.logger.notice("macOS has denied notification permission")
                return .blocked
            @unknown default: return .failed
            }
        }
        authorization = task
        defer { authorization = nil }
        return await task.value
    }

    private func removeRequest(kind: ThreadNotificationKind, requestID: String) {
        remove(ThreadNotification.identifier(kind: kind, requestID: requestID))
    }

    private func remove(_ id: String) {
        scheduled.removeValue(forKey: id)?.cancel()
        removeFromCenter(id)
    }

    private func removeFromCenter(_ id: String) {
        center.removePendingNotificationRequests(withIdentifiers: [id])
        center.removeDeliveredNotifications(withIdentifiers: [id])
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        Self.logger.notice("Presenting foreground notification category \(notification.request.content.categoryIdentifier, privacy: .public)")
        return [.banner, .list]
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
    ) async {
        Self.logger.notice("Received notification action \(response.actionIdentifier, privacy: .public)")
        let info = response.notification.request.content.userInfo
        guard let threadID = info["threadID"] as? String else { return }
        let id = info["requestID"] as? String
        let action = response.actionIdentifier
        await handle(action: action, threadID: threadID, requestID: id)
    }

    private func handle(action: String, threadID: String, requestID: String?) {
        switch action {
        case Action.approve, Action.deny:
            guard let requestID else { return }
            let submitted = panel.respondToNotification(requestID: requestID, threadID: threadID,
                                                        decision: action == Action.approve ? .accepted : .declined)
            if !submitted, state.panelSnapshot.sessions.contains(where: { $0.id == threadID }) {
                open(threadID)
            }
        case Action.view, UNNotificationDefaultActionIdentifier:
            open(threadID)
        default:
            break
        }
    }
}
