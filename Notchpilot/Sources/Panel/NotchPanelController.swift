import NotchpilotCore
import AppKit
import CoreGraphics
import SwiftUI
import UniformTypeIdentifiers

final class NotchPanel: NSPanel {
    private weak var editor: PanelTextView?
    var didBeginEditing: () -> Void = {}
    var didEndEditing: () -> Void = {}
    weak var secureEditor: NSSecureTextField?
    /// Set once the pointer selects text in a reply, so the selection draws active and ⌘C reaches it.
    private var selectingText = false
    override var canBecomeKey: Bool { editor != nil || secureEditor != nil || selectingText }
    override var canBecomeMain: Bool { false }

    /// Once the panel stops taking the mouse, nothing under it is hovered any more, so no clickable can keep
    /// the pointing hand.
    override var ignoresMouseEvents: Bool {
        didSet {
            guard ignoresMouseEvents, !oldValue else { return }
            MainActor.assumeIsolated { ClickableRegistry.shared.reset() }
        }
    }

    /// The panel never activates the app, so the main menu's Edit items do not receive key equivalents.
    /// Route the standard editing shortcuts straight to the focused field.
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        let flags = event.modifierFlags.intersection(.deviceIndependentFlagsMask)
        if flags.contains(.command), !flags.contains(.control), !flags.contains(.option),
           let key = event.charactersIgnoringModifiers?.lowercased() {
            let shift = flags.contains(.shift)
            let action: Selector? = switch (key, shift) {
            case ("x", false): #selector(NSText.cut(_:))
            case ("c", false): #selector(NSText.copy(_:))
            case ("v", false): #selector(NSText.paste(_:))
            case ("v", true): #selector(NSTextView.pasteAsPlainText(_:))
            case ("a", false): #selector(NSText.selectAll(_:))
            case ("z", false): Selector(("undo:"))
            case ("z", true): Selector(("redo:"))
            default: nil
            }
            if let action, NSApp.sendAction(action, to: nil, from: self) { return true }
        }
        return super.performKeyEquivalent(with: event)
    }

    func beginEditing(_ editor: PanelTextView) {
        self.editor = editor
        // AppKit is still installing the first responder during becomeFirstResponder.
        DispatchQueue.main.async { [weak self, weak editor] in
            guard let self, let editor, self.editor === editor, firstResponder === editor else { return }
            makeKey()
            if isKeyWindow { didBeginEditing() }
        }
    }

    func editorResigned(_ editor: PanelTextView) {
        guard self.editor === editor else { return }
        self.editor = nil
        DispatchQueue.main.async { [weak self] in
            if let self, self.editor == nil, !selectingText, isKeyWindow { resignKey() }
        }
    }

    func endEditing() {
        if editor != nil || secureEditor != nil { makeFirstResponder(nil) }
        if isKeyWindow { resignKey() }
    }

    override func resignKey() {
        selectingText = false
        super.resignKey()
        if editor != nil || secureEditor != nil { makeFirstResponder(nil) }
        didEndEditing()
    }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown || event.type == .rightMouseDown,
           let contentView, let editor {
            if contentView.hitTest(event.locationInWindow) !== editor { endEditing() }
        }
        // Selectable reply text is an NSTextField under SwiftUI. Take key status before it sees the click so the
        // click focuses it: the selection then draws active and ⌘C copies it. Clicks on buttons never take focus.
        if event.type == .leftMouseDown, secureEditor == nil,
           let field = contentView?.hitTest(event.locationInWindow) as? NSTextField,
           field.isSelectable, !field.isEditable {
            selectingText = true
            makeKey()
        }
        super.sendEvent(event)
        switch event.type {
        case .mouseMoved, .cursorUpdate, .mouseEntered, .mouseExited, .leftMouseDown, .leftMouseUp: refreshCursor()
        default: break
        }
    }

    /// Sets the cursor for the view under the pointer. AppKit applies a text view's I-beam after the
    /// event, so the answer is applied again on the next run-loop turn.
    func refreshCursor() {
        applyCursor()
        DispatchQueue.main.async { [weak self] in self?.applyCursor() }
    }

    private func applyCursor() {
        // Over the transparent part of the panel the pointer belongs to whatever is underneath.
        guard isVisible, !ignoresMouseEvents, NSEvent.pressedMouseButtons == 0,
              frame.contains(NSEvent.mouseLocation), let contentView else { return }
        let point = mouseLocationOutsideOfEventStream
        MainActor.assumeIsolated {
            ClickableRegistry.shared.cursor(over: contentView.hitTest(point))?.set()
        }
    }

    // The menu bar and camera housing are outside the ordinary visible frame.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

private final class NotchHostingView: NSHostingView<NotchView> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

@MainActor
final class NotchPanelController {
    private let panel: NotchPanel
    private let appState: AppState
    private let voice: VoiceController
    private let usage: UsageModel
    var backend: (any AgentBackend)? {
        didSet { submitting.removeAll() }
    }
    /// Agents running outside the app. Their approvals and sessions are answered here, not by `backend`.
    var externalAgents: ExternalAgentHub?
    private(set) lazy var resolver: ResolveCoordinator = {
        let coordinator = ResolveCoordinator(state: appState)
        coordinator.backend = { [weak self] in self?.backend }
        coordinator.externalAgents = { [weak self] in self?.externalAgents }
        return coordinator
    }()
    private var choosingFolder = false
    /// A pop-up or pull-down menu from the notch is open. Its items can sit outside the notch silhouette.
    private var menuTracking = false
    /// After a menu closes the pointer is often below the notch; give it time to come back before collapsing.
    private var menuGraceUntil = Date.distantPast
    private var menuObservers: [NSObjectProtocol] = []
    private var layout: NotchLayout?
    private var displayUpdateQueued = false
    let presentation = NotchPresentation()
    /// The user's session tags, shared with Settings.
    let tags = SessionTagsModel()
    /// The user's "Always allow" rules, shared with Settings.
    let approvalRules = ApprovalRulesModel()
    private var visiblePath: CGPath?
    private var effect: NSVisualEffectView?
    private let effectMask = CAShapeLayer()
    private var pointerWasInside = false
    private let usagePopover = UsagePopover()
    #if DEBUG
    private var pointerPoll: Timer?
    #endif
    private var hoverSyncQueued = false
    private var exitTask: Task<Void, Never>?
    private var localMouseMonitor: Any?
    private var localKeyMonitor: Any?
    private var globalMouseMonitor: Any?
    private var outsidePress: OutsidePress?
    private var hostGeneration = 0
    private var visibilityRequested = false
    private var submitting: Set<String> = []
    var showHotkeyRecorder: () -> Void = {}
    var openUsageSettings: () -> Void = {} { didSet { usagePopover.open = openUsageSettings } }
    var chooseBackend: (String) -> Void = { _ in }
    var retryConnection: () -> Void = {}
    var showEngineLogs: () -> Void = {}
    private lazy var shortcuts = NotchShortcuts(
        currentScope: { [weak self] in self?.shortcutScope ?? .none },
        escape: { [weak self] in self?.escape() },
        approve: { [weak self] in
            // Approve only the request that has been on screen long enough to read. If a different request
            // moved to the front just before the keypress, ignore the key rather than approve it unseen.
            guard let self, let request = shortcutApproval, request.canApproveOutsideNotch, request.id == armedApproval?.id,
                  let since = armedApproval?.since, Date.now.timeIntervalSince(since) >= 0.6 else { return }
            respond(to: request, decision: .accepted)
        },
        sendVoice: { [weak self] in self?.voice.submit() },
        settings: { [weak self] in self?.showHotkeyRecorder() },
        resolve: { [weak self] in self?.resolver.resolveCurrentThread() }
    )

    init(appState: AppState, voice: VoiceController, usage: UsageModel) {
        self.appState = appState
        self.voice = voice
        self.usage = usage
        presentation.tagName = { [tags] id in tags.tag(for: id)?.name }
        panel = NotchPanel(
            contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered, defer: false
        )
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.hasShadow = false
        panel.isFloatingPanel = true
        panel.becomesKeyOnlyIfNeeded = true
        panel.level = .statusBar
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
        panel.hidesOnDeactivate = false
        panel.isMovable = false
        panel.ignoresMouseEvents = true
        panel.animationBehavior = .none
        panel.isReleasedWhenClosed = false
        ClickableRegistry.shared.changed = { [weak panel] in panel?.refreshCursor() }
        panel.didBeginEditing = { [weak self] in
            guard let self else { return }
            if !appState.panelSnapshot.workspaceOpen {
                appState.apply(.selectPanelTab(appState.panelSnapshot.panelTab))
            }
            updateShortcuts()
        }
        panel.didEndEditing = { [weak self] in
            self?.updateShortcuts()
            self?.queueDisplayUpdate()
        }
        voice.dictationActivityChanged = { [weak self] in self?.updateShortcuts() }
    }

    var isShown: Bool { visibilityRequested }

    func show() {
        guard !visibilityRequested else { return }
        visibilityRequested = true
        #if DEBUG
        // Recording aid: scripted (synthetic) pointer movement does not reach the event monitors below,
        // so `--poll-pointer` samples the pointer on a timer instead.
        if ProcessInfo.processInfo.arguments.contains("--poll-pointer") {
            pointerPoll = Timer.scheduledTimer(withTimeInterval: 1.0 / 30, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.updatePointer() }
            }
        }
        #endif
        // A non-key or click-through window cannot reliably receive its own mouse-moved events.
        // The monitors track the pointer even while it crosses the transparent portion of the panel.
        let motion: NSEvent.EventTypeMask = [.mouseMoved, .leftMouseDragged, .leftMouseUp, .rightMouseUp, .otherMouseUp]
        let outsidePress: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
        globalMouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: motion.union(outsidePress)) { [weak self] event in
            MainActor.assumeIsolated {
                guard let self else { return }
                switch event.type {
                case .leftMouseDown, .rightMouseDown, .otherMouseDown:
                    self.panel.endEditing()
                    self.outsidePress = self.canCollapseOnOutsidePress
                        ? OutsidePress(dragChangeCount: NSPasteboard(name: .drag).changeCount) : nil
                case .leftMouseDragged:
                    self.outsidePress?.dragged = true
                case .leftMouseUp, .rightMouseUp, .otherMouseUp:
                    // Collapse on release, and only for a plain click: a press that turns into a drag (a file
                    // from Finder headed for the composer) must leave the notch open.
                    if let press = self.outsidePress {
                        self.outsidePress = nil
                        if !press.dragged, NSPasteboard(name: .drag).changeCount == press.dragChangeCount {
                            self.collapseOnOutsidePress()
                        }
                    }
                default:
                    break
                }
                self.updatePointer()
            }
        }
        localMouseMonitor = NSEvent.addLocalMonitorForEvents(matching: motion) { [weak self] event in
            self?.updatePointer()
            return event
        }
        localKeyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            let handled = MainActor.assumeIsolated {
                guard let self, self.panel.isKeyWindow else { return false }
                if event.keyCode == 53 {
                    self.escape()
                    return true
                }
                let modifiers = event.modifierFlags.intersection([.command, .control, .option, .shift])
                if event.keyCode == 2, modifiers == [.command, .shift], !event.isARepeat {
                    return self.resolver.resolveCurrentThread()
                }
                if (event.keyCode == 36 || event.keyCode == 76), !event.isARepeat, modifiers.isEmpty,
                   self.isReviewingVoice {
                    self.voice.submit()
                    return true
                }
                return false
            }
            return handled ? nil : event
        }
        let center = NotificationCenter.default
        menuObservers = [
            // Notchbee's own other windows (Settings, the updater) taking focus count as clicking outside.
            center.addObserver(forName: NSWindow.didBecomeKeyNotification, object: nil, queue: .main) { [weak self] note in
                nonisolated(unsafe) let object = note.object
                MainActor.assumeIsolated {
                    guard let self, let window = object as? NSWindow, window !== self.panel,
                          !self.usagePopover.owns(window), !(window is NSPanel && window.level.rawValue >= NSWindow.Level.popUpMenu.rawValue)
                    else { return }
                    self.collapseForOwnWindow()
                }
            },
            center.addObserver(forName: NSMenu.didBeginTrackingNotification, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.menuDidBeginTracking() }
            },
            center.addObserver(forName: NSMenu.didEndTrackingNotification, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated { self?.menuDidEndTracking() }
            },
        ]
        updateDisplay()
    }

    private func menuDidBeginTracking() {
        guard visibilityRequested, appState.panelSnapshot.isHovering else { return }
        menuTracking = true
        exitTask?.cancel()
        exitTask = nil
    }

    private func menuDidEndTracking() {
        guard menuTracking else { return }
        // The chosen item's action runs after tracking ends; let it update state before re-checking hover.
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            menuTracking = false
            menuGraceUntil = Date.now.addingTimeInterval(1.2)
            pointerWasInside = pointerIsInside || usagePopover.containsPointer
            syncHover()
        }
    }

    func hide() {
        visibilityRequested = false
        ClickableRegistry.shared.reset()
        if let globalMouseMonitor { NSEvent.removeMonitor(globalMouseMonitor) }
        if let localKeyMonitor { NSEvent.removeMonitor(localKeyMonitor) }
        if let localMouseMonitor { NSEvent.removeMonitor(localMouseMonitor) }
        localKeyMonitor = nil
        globalMouseMonitor = nil
        localMouseMonitor = nil
        menuObservers.forEach(NotificationCenter.default.removeObserver)
        menuObservers = []
        menuTracking = false
        exitTask?.cancel()
        exitTask = nil
        pointerWasInside = false
        presentation.clearNotices()
        hostGeneration += 1
        collapse()
        shortcuts.setScope(.none)
        appState.apply(.hoverChanged(false))
        panel.orderOut(nil)
        panel.contentView = nil
        layout = nil
        effect = nil
        visiblePath = nil
    }

    func queueDisplayUpdate() {
        guard visibilityRequested, !displayUpdateQueued else { return }
        displayUpdateQueued = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            displayUpdateQueued = false
            updateDisplay()
        }
    }

    private func updateDisplay() {
        guard visibilityRequested else { return }
        if panel.isKeyWindow { updatePointer(); return }
        let screens = NSScreen.screens
        guard let screen = frontmostWindowScreen(in: screens)
            ?? screens.first(where: { $0.frame.contains(NSEvent.mouseLocation) }) ?? NSScreen.main else {
            return
        }
        let newLayout = NotchLayout(screen: screen)
        if newLayout != layout {
            hostGeneration += 1
            let generation = hostGeneration
            layout = newLayout
            appState.apply(.hoverChanged(false))
            exitTask?.cancel()
            exitTask = nil
            pointerWasInside = false
            usagePopover.close()
            visiblePath = nil
            panel.ignoresMouseEvents = true
            panel.setFrame(newLayout.panelFrame, display: false)

            let view = NotchView(
                state: appState, layout: newLayout, voice: voice, presentation: presentation,
                usage: usage, usagePopover: usagePopover,
                present: { [weak self] path, glass in
                    guard let self, hostGeneration == generation else { return }
                    present(path, glass: glass)
                },
                updateShortcuts: { [weak self] in
                    guard let self, hostGeneration == generation else { return }
                    updateShortcuts()
                },
                respond: { [weak self] request, decision in _ = self?.respond(to: request, decision: decision) },
                approveReviewed: { [weak self] request in
                    _ = self?.respond(to: request, decision: .accepted, reviewedInCard: true)
                },
                answerInput: { [weak self] request, answers in self?.answer(request, answers: answers) },
                dismissInput: { [weak self] request in self?.answer(request, answers: nil) },
                backend: { [weak self] in self?.backend },
                externalAgents: { [weak self] in self?.externalAgents },
                collapse: { [weak self] in self?.collapse() },
                endEditing: { [weak self] in self?.panel.endEditing() },
                chooseFolder: { [weak self] in await self?.chooseFolder() },
                chooseFiles: { [weak self] imagesOnly in await self?.chooseFiles(imagesOnly: imagesOnly) ?? [] },
                chooseBackend: { [weak self] in self?.chooseBackend($0) },
                showHotkeyRecorder: { [weak self] in self?.showHotkeyRecorder() },
                retryConnection: { [weak self] in self?.retryConnection() },
                showEngineLogs: { [weak self] in self?.showEngineLogs() },
                resolver: resolver,
                tags: tags,
                rules: approvalRules
            )
            let hostingView = NotchHostingView(rootView: view)
            hostingView.sizingOptions = []
            hostingView.safeAreaRegions = []
            hostingView.appearance = NSAppearance(named: .darkAqua)
            let container = NSView(frame: CGRect(origin: .zero, size: newLayout.panelFrame.size))
            let backdrop = NSVisualEffectView(frame: container.bounds)
            backdrop.blendingMode = .behindWindow
            backdrop.material = .hudWindow
            backdrop.state = .active
            backdrop.appearance = NSAppearance(named: .darkAqua)
            backdrop.wantsLayer = true
            backdrop.layer?.mask = effectMask
            backdrop.isHidden = true
            effect = backdrop
            container.addSubview(backdrop)
            hostingView.frame = container.bounds
            container.addSubview(hostingView)
            panel.contentView = container
        }

        if !panel.isVisible { panel.orderFrontRegardless() }
        updatePointer()
    }

    private func present(_ path: CGPath, glass: Bool) {
        visiblePath = path
        if let effect {
            if effect.isHidden != !glass { effect.isHidden = !glass }
            if glass {
                CATransaction.begin()
                CATransaction.setDisableActions(true)
                effectMask.frame = effect.bounds
                var transform = CGAffineTransform(translationX: 0, y: effect.bounds.height).scaledBy(x: 1, y: -1)
                effectMask.path = path.copy(using: &transform)
                CATransaction.commit()
            }
        }
        updatePointer()
    }

    private func frontmostWindowScreen(in screens: [NSScreen]) -> NSScreen? {
        if screens.count == 1 { return screens.first }
        guard let frame = frontmostWindowFrame(primary: screens.first) else { return nil }
        func overlap(_ screen: NSScreen) -> CGFloat {
            let rect = screen.frame.intersection(frame)
            return rect.width * rect.height
        }
        guard let screen = screens.max(by: { overlap($0) < overlap($1) }), overlap(screen) > 0 else { return nil }
        return screen
    }

    private func frontmostWindowFrame(primary: NSScreen?) -> CGRect? {
        guard let pid = NSWorkspace.shared.frontmostApplication?.processIdentifier, let primary,
              let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
                as? [[String: Any]] else { return nil }
        // Front to back. Use the foreground application's first normal on-screen window.
        for window in windows where window[kCGWindowOwnerPID as String] as? pid_t == pid {
            guard window[kCGWindowLayer as String] as? Int == 0,
                  let bounds = window[kCGWindowBounds as String] as? [String: Any],
                  let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary), !rect.isEmpty else { continue }
            return CGRect(x: rect.minX, y: primary.frame.maxY - rect.maxY, width: rect.width, height: rect.height)
        }
        return nil
    }

    func showsNotificationTarget(_ alert: ThreadNotification) -> Bool {
        let snapshot = appState.panelSnapshot
        guard snapshot.voiceMode == nil, snapshot.voiceCommand == nil, !voice.anywhere.isShowing else { return false }
        let showsTarget: Bool
        if snapshot.workspaceOpen || (snapshot.showsSessions && snapshot.isHovering) {
            showsTarget = snapshot.panelTab == .sessions ||
                (snapshot.panelTab == .thread && snapshot.openThreadID == alert.threadID)
        } else if let notice = presentation.notice {
            showsTarget = snapshot.isHovering && notice.sessionID == alert.threadID
        } else {
            showsTarget = snapshot.isHovering && !snapshot.hoverSuppressed &&
                NotchPresentation.relevantSessions(in: snapshot).contains { $0.id == alert.threadID }
        }
        guard showsTarget, visibilityRequested, panel.isVisible, panel.isOnActiveSpace, let screen = panel.screen else {
            return false
        }
        let screens = NSScreen.screens
        if panel.isKeyWindow { return true }
        guard let foreground = frontmostWindowFrame(primary: screens.first) else {
            return screen.frame.contains(NSEvent.mouseLocation)
        }
        let overlap = foreground.intersection(screen.frame)
        guard overlap.width * overlap.height >= foreground.width * foreground.height / 2 else { return false }
        // A frontmost window covering the whole display is the public-API proxy for a full-screen Space.
        return !foreground.insetBy(dx: -2, dy: -2).contains(screen.frame)
    }

    func isResponding(to id: String?) -> Bool { id.map(submitting.contains) ?? false }

    /// Approves a new request that one of the user's "Always allow" rules covers. Returns false, and leaves the
    /// request to be asked as usual, when no rule matches or it can't be sent. Mac actions and risky requests
    /// never match a rule.
    func approveByRule(_ request: ApprovalRequest) -> Bool {
        let sessions = appState.panelSnapshot.sessions
        guard request.canApproveOutsideNotch, ApprovalRisk.classify(request).map({ $0 != .risky }) == true,
              approvalRules.rule(for: request, in: sessions) != nil else { return false }
        return respond(to: request, decision: .accepted, byRule: true)
    }

    func respondToNotification(requestID: String, threadID: String, decision: ApprovalDecision) -> Bool {
        guard let request = appState.panelSnapshot.pendingApprovals.first(where: {
            $0.id == requestID && $0.concerns(threadID)
        }) else { return false }
        // A banner never approves a Mac action; the payload is only reviewable in the notch.
        if decision == .accepted, !request.canApproveOutsideNotch { return false }
        return respond(to: request, decision: decision)
    }

    private var pointerIsInside: Bool {
        guard panel.isVisible, let layout, let visiblePath else { return false }
        return layout.containsPointer(NSEvent.mouseLocation, in: panel.frame, path: visiblePath)
    }

    private var isReviewingVoice: Bool {
        if case .reviewing = appState.panelSnapshot.voiceCommand?.phase { return true }
        return false
    }

    private var shortcutScope: NotchShortcuts.Scope {
        guard visibilityRequested else { return .none }
        if voice.dictation.isActive || voice.anywhere.isShowing { return panel.isKeyWindow ? .none : .voice }
        if isReviewingVoice && pointerIsInside && !panel.isKeyWindow { return .voiceReview }
        if appState.panelSnapshot.voiceCommand?.phase.canCancelWithGlobalEscape == true { return .voice }
        guard pointerWasInside, !panel.isKeyWindow,
              !appState.panelSnapshot.hoverSuppressed || appState.panelSnapshot.workspaceOpen ||
                  presentation.notice != nil else { return .none }
        return shortcutApproval?.canApproveOutsideNotch == true ? .approval : .panel
    }

    private func updatePointer() {
        guard visibilityRequested else { return }
        let inside = pointerIsInside
        usagePopover.updatePointer(allowOpening: inside)
        // Keep a mouse-down sequence intact, including pull-downs that leave the original silhouette.
        let dragging = NSEvent.pressedMouseButtons != 0
        let ignoresMouse = !inside && (!dragging || panel.ignoresMouseEvents)
        if panel.ignoresMouseEvents != ignoresMouse { panel.ignoresMouseEvents = ignoresMouse }
        let shouldExpand = inside || usagePopover.containsPointer
        guard shouldExpand != pointerWasInside else { return }
        pointerWasInside = shouldExpand
        // Presentation samples can arrive during a SwiftUI render. Defer observable state changes.
        guard !hoverSyncQueued else { return }
        hoverSyncQueued = true
        DispatchQueue.main.async { [weak self] in self?.syncHover() }
    }

    private func syncHover() {
        hoverSyncQueued = false
        guard visibilityRequested, !menuTracking else { return }
        exitTask?.cancel()
        exitTask = nil
        if pointerWasInside {
            if !appState.panelSnapshot.isHovering { appState.apply(.hoverChanged(true)) }
        } else if appState.panelSnapshot.isHovering {
            let delay = max(0.28, menuGraceUntil.timeIntervalSinceNow)
            exitTask = Task { [weak self] in
                try? await Task.sleep(for: .seconds(delay))
                guard let self, !Task.isCancelled, !pointerWasInside, !choosingFolder, !menuTracking else { return }
                // An open workspace stays open when the pointer leaves. Only a click outside it,
                // the collapse chevron or Esc closes it. A hover-opened sessions panel is pinned
                // the same way; the small hover card still closes on hover-out.
                if appState.panelSnapshot.showsSessions, !appState.panelSnapshot.workspaceOpen {
                    appState.apply(.selectPanelTab(.sessions))
                }
                appState.apply(.hoverChanged(false))
                exitTask = nil
            }
        }
        updateShortcuts()
    }

    /// The approval the ⌘↵ shortcut targets, and when it became the target.
    private var armedApproval: (id: String, since: Date)?

    private func updateShortcuts() {
        let target = shortcutApproval?.id
        if target != armedApproval?.id { armedApproval = target.map { ($0, Date.now) } }
        shortcuts.setScope(shortcutScope)
    }

    private var shortcutApproval: ApprovalRequest? {
        let state = appState.panelSnapshot
        switch state.panelTab {
        case .sessions:
            if state.workspaceOpen { return state.pendingApprovals.first }
            if let notice = presentation.notice {
                guard notice.kind == .approval else { return nil }
                return state.pendingApprovals.first { $0.concerns(notice.sessionID) }
            }
            let id = NotchPresentation.relevantSession(in: state)?.id
            return state.pendingApprovals.first { $0.concerns(id) }
        case .thread: return state.pendingApprovals.first { $0.concerns(state.openThreadID) }
        case .new, .settings: return nil
        }
    }

    private func escape() {
        if voice.anywhere.isShowing {
            voice.anywhere.cancel()
        } else if voice.dictation.isActive {
            voice.stopDictation()
        } else if panel.isKeyWindow || pointerIsInside {
            collapse()
        } else if appState.panelSnapshot.voiceCommand?.phase.canCancelWithGlobalEscape == true {
            voice.cancel()
        }
    }

    private func chooseFolder() async -> URL? {
        let picker = NSOpenPanel()
        picker.title = "Open folder"
        picker.message = "Choose a folder to start a session in."
        picker.prompt = "Open"
        picker.canChooseFiles = false
        picker.canChooseDirectories = true
        picker.canCreateDirectories = true
        return await runPicker(picker).first
    }

    private func chooseFiles(imagesOnly: Bool) async -> [URL] {
        let picker = NSOpenPanel()
        picker.title = "Attach files"
        picker.prompt = "Attach"
        picker.allowsMultipleSelection = true
        if imagesOnly {
            picker.allowedContentTypes = ComposerAttachment.imageMIMETypes.compactMap { UTType(mimeType: $0) }
        }
        return await runPicker(picker)
    }

    /// An accessory app's non-activating panel must yield window level and focus while the picker is open.
    private func runPicker(_ picker: NSOpenPanel) async -> [URL] {
        guard !choosingFolder else { return [] }
        choosingFolder = true
        exitTask?.cancel()
        exitTask = nil
        panel.endEditing()
        let previousApp = NSWorkspace.shared.frontmostApplication
        let notchLevel = panel.level
        panel.level = .normal
        picker.level = .modalPanel
        NSApp.activate(ignoringOtherApps: true)
        let response = await withCheckedContinuation { (done: CheckedContinuation<NSApplication.ModalResponse, Never>) in
            picker.begin { done.resume(returning: $0) }
            picker.orderFrontRegardless()
            picker.makeKey()
        }
        panel.level = notchLevel
        if NSApp.isActive, let previousApp, previousApp.processIdentifier != ProcessInfo.processInfo.processIdentifier {
            previousApp.activate()
        }
        choosingFolder = false
        if !pointerIsInside, appState.panelSnapshot.isHovering {
            appState.apply(.hoverChanged(false))
        }
        return response == .OK ? picker.urls : []
    }

    private struct OutsidePress {
        let dragChangeCount: Int
        var dragged = false
    }

    /// The guards every collapse by outside focus shares: a workspace is open and nothing modal (a picker, a menu,
    /// voice) or the usage popover is in use.
    private var canCollapseOnFocusLoss: Bool {
        let state = appState.panelSnapshot
        return state.workspaceOpen && !usagePopover.containsPointer
            && !choosingFolder && !menuTracking
            && state.voiceCommand == nil && state.voiceMode == nil
            && !voice.dictation.isActive && !voice.anywhere.isShowing
    }

    private var canCollapseOnOutsidePress: Bool { canCollapseOnFocusLoss && !pointerIsInside }

    /// Another Notchbee window (Settings, the updater) became key. Opening one from the gear happens with the
    /// pointer still on the notch, so unlike a press elsewhere this collapses with the pointer inside.
    private func collapseForOwnWindow() {
        guard canCollapseOnFocusLoss else { return }
        exitTask?.cancel()
        exitTask = nil
        collapse()
    }

    /// A press in another app or on the desktop closes the open workspace. Presses inside the notch
    /// never reach the global monitor, and the usage popover is our own window.
    private func collapseOnOutsidePress() {
        guard canCollapseOnOutsidePress else { return }
        exitTask?.cancel()
        exitTask = nil
        collapse()
    }

    private func collapse() {
        ClickableRegistry.shared.reset()
        usagePopover.close()
        panel.endEditing()
        voice.cancel()
        presentation.clearNotices()
        appState.apply(.collapsePanel)
        updateShortcuts()
    }

    private func answer(_ request: UserInputRequest, answers: [String: UserInputAnswer]?) {
        if ExternalAgent.isExternal(request.id) {
            // An outside agent is waiting on the bridge, not on the engine.
            guard let externalAgents, appState.panelSnapshot.pendingUserInputs.contains(request) else { return }
            externalAgents.answer(request, answers: answers)
            if answers != nil { NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now) }
            return
        }
        guard let backend, appState.panelSnapshot.connection == .connected,
              appState.panelSnapshot.pendingUserInputs.contains(request),
              submitting.insert(request.id).inserted else { return }
        Task {
            defer {
                if self.backend === backend { submitting.remove(request.id) }
            }
            do {
                if let answers {
                    try await backend.answerUserInput(requestId: request.id, threadId: request.threadId, answers: answers)
                    NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
                } else {
                    try await backend.dismissUserInput(requestId: request.id, threadId: request.threadId)
                }
            } catch {
                if self.backend === backend, appState.panelSnapshot.pendingUserInputs.contains(where: { $0.id == request.id }) {
                    appState.apply(.userInputResponseFailed(error.localizedDescription))
                    NSSound.beep()
                }
            }
        }
    }

    @discardableResult
    private func respond(to request: ApprovalRequest, decision: ApprovalDecision, reviewedInCard: Bool = false,
                         byRule: Bool = false) -> Bool {
        // Count approvals made by hand: the same one again and again is what earns an "Always allow" offer.
        let sessions = appState.panelSnapshot.sessions
        let record = { [approvalRules] in
            if decision == .accepted, !byRule { approvalRules.recordApproval(of: request, in: sessions) }
        }
        if ExternalAgent.isExternal(request.id) {
            // An outside agent's hook is waiting on the bridge: it does not need the engine.
            guard let externalAgents, appState.panelSnapshot.pendingApprovals.contains(where: {
                $0 == request && (decision != .accepted || $0.permitsApproval(reviewedInCard: reviewedInCard))
            }) else { return false }
            externalAgents.respond(to: request, decision: decision)
            record()
            if decision == .accepted, !byRule { NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now) }
            return true
        }
        guard let backend, appState.panelSnapshot.connection == .connected,
              appState.panelSnapshot.pendingApprovals.contains(where: {
                  $0 == request && (decision != .accepted || $0.permitsApproval(reviewedInCard: reviewedInCard))
              }),
              submitting.insert(request.id).inserted else { return false }
        Task {
            defer {
                if self.backend === backend { submitting.remove(request.id) }
            }
            do {
                switch decision {
                case .accepted:
                    try await backend.approve(requestId: request.id, threadId: request.threadId, reviewedInCard: reviewedInCard)
                    record()
                    if !byRule { NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now) }
                case .declined: try await backend.deny(requestId: request.id, threadId: request.threadId)
                }
            } catch {
                if self.backend === backend,
                   appState.panelSnapshot.pendingApprovals.contains(where: { $0.id == request.id }) {
                    appState.apply(.approvalResponseFailed(error.localizedDescription))
                    NSSound.beep()
                }
            }
        }
        return true
    }
}
