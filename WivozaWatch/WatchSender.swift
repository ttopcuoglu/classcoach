import Foundation
import WatchConnectivity

/// Hands finished lessons to the phone and deletes them only once the phone
/// has them.
///
/// `transferFile` is the right tool because the system owns the transfer: it
/// queues the file, survives this app being suspended or killed, waits out a
/// phone that is out of range, and finishes in the background. Nothing here
/// has to stay awake for a lesson to arrive.
///
/// Queued is not delivered. The file stays on the watch until
/// `didFinish fileTransfer` reports success. Anything still on disk that the
/// system is not already sending is offered again: at launch, whenever the
/// app comes back to the screen, when the phone comes back in reach, and on a
/// timer after a failed send.
///
/// It used to be offered again only at launch, so one failed send (phone out
/// of range, Bluetooth asleep) left "Sending to your iPhone…" on screen for
/// as long as the app stayed open, with nothing to do about it. Now a send
/// that fails, or makes no progress for a while, also shows a Retry button.
@MainActor
final class WatchSender: NSObject, ObservableObject {
    static let shared = WatchSender()

    /// Lessons on the watch the phone has not confirmed yet.
    @Published private(set) var pendingCount = 0
    /// False when the Wivoza iPhone app is not on the paired phone, which is
    /// the one case where waiting will never deliver anything.
    @Published private(set) var companionInstalled = true
    /// Lessons, observations, or both — from the phone's signed-in account.
    /// Kept on the watch so it holds when the phone is out of reach.
    @Published private(set) var role: WatchRole = WatchRole(rawValue: UserDefaults.standard.string(forKey: "watchRole") ?? "") ?? .teacher

    /// A send failed, or nothing has arrived for a while: the screen says so
    /// and offers Retry instead of "Sending…" forever.
    @Published private(set) var sendTrouble = false

    /// The recording in progress is on disk too, and must not be sent while
    /// it is still being written.
    var activeRecordingId: String?

    private var failures = 0
    /// Transfers Retry cancelled and re-sent: their failure report is
    /// expected, not a new problem.
    private var cancelledByRetry = Set<String>()
    private var retryTask: Task<Void, Never>?
    private var stallTask: Task<Void, Never>?
    /// How long a recording may sit unconfirmed before Retry is offered. A
    /// 45-minute lesson over Bluetooth takes a few minutes, so not sooner.
    private static let stallSeconds: UInt64 = 4 * 60

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
        refreshPending()
    }

    /// Called at Stop, once the finished recording is no longer active.
    func sendFinished() {
        refreshPending()
        resendPending()
    }

    /// The Retry button. Cancels whatever the system is still holding for
    /// these recordings — a queued transfer can sit stalled — and offers them
    /// all again. A copy the phone already has is ignored there by recording
    /// id, so retrying never makes a second lesson.
    func retryNow() {
        let session = WCSession.default
        guard session.activationState == .activated else {
            session.activate()
            return
        }
        let ours = Set(WatchRecordingStore.stored().map(\.recordingId))
        for transfer in session.outstandingFileTransfers
        where WatchRecordingTransfer(metadata: transfer.file.metadata).map({ ours.contains($0.recordingId) }) ?? false {
            if let id = WatchRecordingTransfer(metadata: transfer.file.metadata)?.recordingId {
                cancelledByRetry.insert(id)
            }
            transfer.cancel()
        }
        failures = 0
        sendTrouble = false
        resendPending(force: true)
    }

    /// Offers every stored lesson the system is not already carrying. Safe to
    /// call repeatedly: the phone ignores a recording id it has already
    /// turned into a session.
    func resendPending(force: Bool = false) {
        let session = WCSession.default
        guard session.activationState == .activated else { return }
        companionInstalled = session.isCompanionAppInstalled

        // Just cancelled by retryNow, they can still be listed for a moment.
        let inFlight = force ? [] : Set(session.outstandingFileTransfers.compactMap {
            WatchRecordingTransfer(metadata: $0.file.metadata)?.recordingId
        })
        for transfer in WatchRecordingStore.stored()
        where transfer.recordingId != activeRecordingId && !inFlight.contains(transfer.recordingId) {
            session.transferFile(WatchRecordingStore.audioURL(for: transfer.recordingId), metadata: transfer.metadata)
        }
        watchForStall()
    }

    /// After a failure, try again on its own: 30 s, then 1, 2 and 4 minutes,
    /// then every 5 while the app is open.
    private func scheduleRetry() {
        retryTask?.cancel()
        let seconds = UInt64(min(30 * (1 << min(failures - 1, 4)), 300))
        retryTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: seconds * 1_000_000_000)
            guard !Task.isCancelled else { return }
            self?.resendPending()
        }
    }

    /// Offers Retry when recordings are waiting and nothing has arrived for
    /// `stallSeconds`. Restarted by every send and every completion.
    private func watchForStall() {
        stallTask?.cancel()
        guard pendingCount > 0 else { return }
        stallTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: Self.stallSeconds * 1_000_000_000)
            guard !Task.isCancelled, let self, self.pendingCount > 0 else { return }
            self.sendTrouble = true
        }
    }

    fileprivate func apply(_ context: [String: Any]) {
        guard let raw = context[WatchRole.contextKey] as? String, let next = WatchRole(rawValue: raw) else { return }
        role = next
        UserDefaults.standard.set(raw, forKey: "watchRole")
    }

    private func refreshPending() {
        pendingCount = WatchRecordingStore.stored().filter { $0.recordingId != activeRecordingId }.count
        if pendingCount == 0 {
            sendTrouble = false
            failures = 0
            retryTask?.cancel()
            stallTask?.cancel()
        }
    }
}

extension WatchSender: WCSessionDelegate {
    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        let context = session.receivedApplicationContext
        Task { @MainActor in
            self.apply(context)
            self.resendPending()
        }
    }

    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        Task { @MainActor in self.apply(applicationContext) }
    }

    nonisolated func session(_ session: WCSession, didFinish fileTransfer: WCSessionFileTransfer, error: Error?) {
        let recordingId = WatchRecordingTransfer(metadata: fileTransfer.file.metadata)?.recordingId
        Task { @MainActor in
            // Cancelled by Retry, which has already sent it again.
            let cancelled = recordingId.map { self.cancelledByRetry.remove($0) != nil } ?? false
            if error == nil, let recordingId {
                WatchRecordingStore.discard(recordingId: recordingId)
                self.failures = 0
            } else if !cancelled {
                // A failed transfer keeps its file, says so, and tries again.
                self.failures += 1
                self.sendTrouble = true
                self.scheduleRetry()
            }
            self.refreshPending()
            self.watchForStall()
        }
    }

    /// The phone back in Bluetooth or Wi-Fi reach is the likeliest moment for
    /// a stuck send to go through.
    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        guard session.isReachable else { return }
        Task { @MainActor in self.resendPending() }
    }
}
