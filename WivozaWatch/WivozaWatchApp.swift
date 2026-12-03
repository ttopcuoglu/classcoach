import SwiftUI

@main
struct WivozaWatchApp: App {
    init() {
        // Activating at launch is what re-offers any lesson a previous run
        // never heard reach the phone.
        WatchSender.shared.activate()
    }

    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            WatchRecordingView()
        }
        // Raising the wrist to look is a chance to send anything still waiting.
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { WatchSender.shared.resendPending() }
        }
    }
}
