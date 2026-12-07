import SwiftUI
import AVFoundation
import UIKit

// MARK: - The recorder

/// Records an observation. Owned by the app, not a view (like
/// AudioRecorder.shared), so leaving the screen mid-lesson never ends the
/// recording. Deliberately separate from the teacher's AudioRecorder: that
/// one's files are reconciled against the teacher's own Lesson Debrief list,
/// where an observation's lesson never appears.
///
/// A lost recording is the worst failure, so the file stays on disk — in
/// Application Support, with a small manifest — until the server has accepted
/// it. A failed send offers a retry; a recording left behind (the app was
/// closed, or the supervisor continued without it) is offered back on the
/// Observations page.
@MainActor
final class ObservationRecorder: NSObject, ObservableObject {
    static let shared = ObservationRecorder()

    enum Phase { case idle, starting, recording, uploading, uploadFailed }

    @Published private(set) var phase: Phase = .idle
    @Published private(set) var elapsedSec: Double = 0
    @Published var error: String?
    /// The observation being recorded (or sent) from this phone.
    @Published private(set) var observation: Observation?

    /// A recording kept on this phone until the server accepts it.
    struct Pending: Codable, Identifiable {
        let observationId: String
        let sessionId: String?
        var durationSec: Double
        let startedAt: Date
        var id: String { observationId }
    }

    private var recorder: AVAudioRecorder?
    private var startedAt: Date?
    private var timer: Timer?
    private var pending: Pending?

    private static let settings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: 16000,
        AVNumberOfChannelsKey: 1,
        AVLinearPCMBitDepthKey: 16,
        AVLinearPCMIsFloatKey: false,
        AVLinearPCMIsBigEndianKey: false,
    ]

    override init() {
        super.init()
        NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] note in
            let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
            Task { @MainActor in self?.handleInterruption(raw) }
        }
    }

    // MARK: Files

    private static var root: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("ObservationRecordings", isDirectory: true)
    }

    static func audioURL(_ observationId: String) -> URL { root.appendingPathComponent("\(observationId).wav") }
    private static func manifestURL(_ observationId: String) -> URL { root.appendingPathComponent("\(observationId).json") }

    private static func save(_ p: Pending) {
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(p) { try? data.write(to: manifestURL(p.observationId), options: .atomic) }
    }

    private static func remove(_ observationId: String) {
        try? FileManager.default.removeItem(at: audioURL(observationId))
        try? FileManager.default.removeItem(at: manifestURL(observationId))
    }

    /// Recordings on this phone the server has not accepted, other than the
    /// one being made or sent right now.
    func leftBehind() -> [Pending] {
        let files = (try? FileManager.default.contentsOfDirectory(at: Self.root, includingPropertiesForKeys: nil)) ?? []
        return files.filter { $0.pathExtension == "json" }.compactMap { url -> Pending? in
            guard let data = try? Data(contentsOf: url), let p = try? JSONDecoder().decode(Pending.self, from: data) else { return nil }
            guard FileManager.default.fileExists(atPath: Self.audioURL(p.observationId).path) else { return nil }
            if p.observationId == pending?.observationId, phase != .idle { return nil }
            return p
        }
        .sorted { $0.startedAt > $1.startedAt }
    }

    // MARK: Recording

    /// Asks for the microphone first, makes the observation if there isn't
    /// one yet, marks it recording (refused if another device is), then
    /// records.
    func start(existing: Observation?, takeOver: Bool) async -> Observation? {
        guard phase == .idle else { return nil }
        error = nil
        if AudioRecorder.shared.phase != .idle {
            error = "A lesson is already recording on this phone. Stop it first."
            return nil
        }
        phase = .starting
        let granted = await withCheckedContinuation { (cont: CheckedContinuation<Bool, Never>) in
            AVAudioApplication.requestRecordPermission { cont.resume(returning: $0) }
        }
        guard granted else {
            error = "Wivoza couldn’t use the microphone. Allow microphone access in Settings and try again."
            phase = .idle
            return nil
        }

        var obs: Observation
        do {
            if let existing { obs = existing } else { obs = try await ObservationService.create() }
            // Dated now, and marked recording, so the same observation opened
            // on another device shows notes only, and Record is locked there.
            obs = try await ObservationService.update(obs.id, ["recording": .bool(true), "takeOver": .bool(takeOver)])
        } catch {
            self.error = error.localizedDescription.isEmpty ? "Could not start the observation." : error.localizedDescription
            phase = .idle
            return nil
        }

        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .default)
            try session.setActive(true)
            try FileManager.default.createDirectory(at: Self.root, withIntermediateDirectories: true)
            let url = Self.audioURL(obs.id)
            try? FileManager.default.removeItem(at: url)
            let next = try AVAudioRecorder(url: url, settings: Self.settings)
            guard next.record() else { throw NSError(domain: "ObservationRecorder", code: 1) }
            recorder = next
        } catch {
            self.error = "Wivoza couldn’t start recording on this phone."
            // Free the lock this phone just took.
            _ = try? await ObservationService.update(obs.id, ["recording": .bool(false)])
            phase = .idle
            return nil
        }

        let p = Pending(observationId: obs.id, sessionId: obs.sessionId, durationSec: 0, startedAt: Date())
        pending = p
        Self.save(p)
        observation = obs
        startedAt = Date()
        elapsedSec = 0
        phase = .recording
        UIApplication.shared.isIdleTimerDisabled = true
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
        return obs
    }

    private func tick() {
        guard phase == .recording, let startedAt else { return }
        elapsedSec = Date().timeIntervalSince(startedAt)
        // Kept roughly current, so a recording found after a crash has a length.
        if Int(elapsedSec) % 10 == 0, var p = pending {
            p.durationSec = elapsedSec
            pending = p
            Self.save(p)
        }
        // A forgotten recorder stops itself, as the teacher's does.
        if elapsedSec >= RecordingStore.maxRecordingSeconds {
            Task { _ = await stop() }
        }
    }

    private func handleInterruption(_ raw: UInt?) {
        guard phase == .recording, let raw, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        if type == .ended {
            try? AVAudioSession.sharedInstance().setActive(true)
            recorder?.record()
        }
    }

    /// Stop, then send. Returns the observation once the server has the
    /// recording; nil (with `phase == .uploadFailed`) if it couldn't be sent.
    func stop() async -> Observation? {
        guard phase == .recording else { return nil }
        timer?.invalidate()
        timer = nil
        recorder?.stop()
        recorder = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        UIApplication.shared.isIdleTimerDisabled = false
        if let startedAt { elapsedSec = Date().timeIntervalSince(startedAt) }
        if var p = pending {
            p.durationSec = elapsedSec
            pending = p
            Self.save(p)
        }
        return await upload()
    }

    /// "Try sending again".
    func upload() async -> Observation? {
        guard let p = pending, let obs = observation else { return nil }
        phase = .uploading
        error = nil
        do {
            try await ObservationService.uploadRecording(
                observationId: p.observationId, sessionId: p.sessionId,
                fileURL: Self.audioURL(p.observationId), durationSec: p.durationSec
            )
            Self.remove(p.observationId)
            reset()
            return obs
        } catch {
            self.error = error.localizedDescription.isEmpty ? "The recording couldn’t be sent." : error.localizedDescription
            phase = .uploadFailed
            return nil
        }
    }

    /// "Continue without the recording": the file stays on this phone and is
    /// offered back on the Observations page.
    func continueWithout() -> Observation? {
        let obs = observation
        reset()
        return obs
    }

    private func reset() {
        pending = nil
        observation = nil
        startedAt = nil
        elapsedSec = 0
        error = nil
        phase = .idle
    }

    // MARK: Left-behind recordings

    func send(_ p: Pending) async throws {
        try await ObservationService.uploadRecording(
            observationId: p.observationId, sessionId: p.sessionId,
            fileURL: Self.audioURL(p.observationId), durationSec: p.durationSec
        )
        Self.remove(p.observationId)
    }

    func discard(_ p: Pending) {
        Self.remove(p.observationId)
    }

    /// Takes over a recording made on the Apple Watch: the file moves into
    /// this phone's observation recordings with its manifest, so if the send
    /// that follows fails it is offered back on the Observations page like
    /// any recording left on the phone.
    static func adopt(fileURL: URL, observationId: String, sessionId: String?, durationSec: Double, startedAt: Date) throws -> Pending {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let dest = audioURL(observationId)
        try? FileManager.default.removeItem(at: dest)
        try FileManager.default.moveItem(at: fileURL, to: dest)
        let p = Pending(observationId: observationId, sessionId: sessionId, durationSec: durationSec, startedAt: startedAt)
        save(p)
        return p
    }
}

// MARK: - Shared bits

extension View {
    /// The white card every observation section sits on.
    func observationCard(padding: CGFloat = 18) -> some View {
        self.padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 20))
            .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(AppTheme.hairline))
    }

    /// The dark record card.
    func obsForestCard() -> some View {
        self.padding(22)
            .frame(maxWidth: .infinity)
            .background(AppTheme.forest, in: RoundedRectangle(cornerRadius: 24))
    }
}

struct ObservationPrimaryButton: View {
    let title: String
    var disabled = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(disabled ? AppTheme.textSecondary : AppTheme.cream)
                .padding(.horizontal, 18).padding(.vertical, 11)
                .background(disabled ? AppTheme.hairline : AppTheme.forest, in: RoundedRectangle(cornerRadius: 12))
        }
        .disabled(disabled)
    }
}

struct ObservationSecondaryButton: View {
    let title: String
    var disabled = false
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(AppTheme.forest)
                .padding(.horizontal, 16).padding(.vertical, 10)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
        }
        .disabled(disabled)
        .opacity(disabled ? 0.5 : 1)
    }
}

private struct RecordingDot: View {
    @State private var pulse = false
    var body: some View {
        ZStack {
            Circle().fill(AppTheme.terracotta.opacity(0.6)).frame(width: 10, height: 10)
                .scaleEffect(pulse ? 2.2 : 1).opacity(pulse ? 0 : 0.8)
            Circle().fill(AppTheme.terracotta).frame(width: 10, height: 10)
        }
        .onAppear { withAnimation(.easeOut(duration: 1.2).repeatForever(autoreverses: false)) { pulse = true } }
    }
}

// MARK: - The record card

/// The record card, like Lesson Debrief's: a Record button that starts at
/// once. On the Observations page there is no observation yet; it is made the
/// moment recording starts. Stop sends the audio and hands over to the
/// after-Stop page. Mirrors `Recorder` in ObserverPages.tsx.
struct ObservationRecordCard: View {
    let observation: Observation?
    /// Another device is recording: Record is locked here.
    var lockedBy: Observation? = nil
    var takeOver = false
    var onTakeNotes: (String) -> Void = { _ in }
    var onRecordHere: (String) -> Void = { _ in }
    let onDone: (Observation) -> Void

    @ObservedObject private var recorder = ObservationRecorder.shared

    /// This card shows the shared recorder only when it is recording this
    /// observation (or, on the list, whatever it is recording).
    private var mine: Bool {
        guard recorder.phase != .idle else { return false }
        guard let observation else { return true }
        return recorder.observation?.id == observation.id || recorder.observation == nil
    }

    private var phase: ObservationRecorder.Phase { mine ? recorder.phase : .idle }

    private var status: String {
        switch phase {
        case .recording: return "Recording"
        case .uploading: return "Sending the recording…"
        case .starting: return "Starting…"
        case .uploadFailed: return "Not sent"
        case .idle: return lockedBy != nil ? "Locked" : "Ready to record"
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(spacing: 14) {
                Text("RECORD AN OBSERVATION")
                    .font(.caption2.weight(.bold)).tracking(2)
                    .foregroundStyle(AppTheme.gold)
                    .frame(maxWidth: .infinity, alignment: .leading)

                HStack(spacing: 10) {
                    if phase == .recording { RecordingDot() }
                    Text(ObservationFormat.clock(phase == .idle ? 0 : recorder.elapsedSec))
                        .font(.system(size: 46, weight: .semibold, design: .monospaced))
                        .foregroundStyle(AppTheme.cream)
                }
                Text(status.uppercased())
                    .font(.caption2.weight(.semibold)).tracking(1.4)
                    .foregroundStyle(AppTheme.cream.opacity(0.7))

                controls

                if mine, let error = recorder.error {
                    Text(error).font(.footnote).foregroundStyle(AppTheme.gold).multilineTextAlignment(.center)
                } else if !mine, phase == .idle, let error = recorder.error, recorder.observation == nil {
                    Text(error).font(.footnote).foregroundStyle(AppTheme.gold).multilineTextAlignment(.center)
                }

                if phase == .idle && lockedBy == nil {
                    Text("Let the teacher know the lesson is being recorded. After Stop you’ll add who you observed and answer five quick questions. Audio is deleted once it’s transcribed, and student names are masked.")
                        .font(.caption).foregroundStyle(AppTheme.cream.opacity(0.7))
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .obsForestCard()

            if phase == .recording, let current = recorder.observation {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Your notes").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text("You can also open this observation on another device (a laptop, say) and take notes there while this one records.")
                        .font(.caption).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    ObservationLiveNotes(observationId: current.id, initial: current.notes, rubric: current.rubric, live: true)
                }
                .observationCard()
            }
        }
    }

    @ViewBuilder
    private var controls: some View {
        switch phase {
        case .idle, .starting:
            if phase == .idle, let lockedBy {
                VStack(spacing: 12) {
                    Label("Record", systemImage: "lock.fill")
                        .font(.headline).foregroundStyle(AppTheme.cream.opacity(0.6))
                        .padding(.horizontal, 30).padding(.vertical, 14)
                        .background(AppTheme.cream.opacity(0.15), in: Capsule())
                    Text("Recording on your other device since \(ObservationFormat.time(lockedBy.observedDate) ?? "earlier"). Record is locked here so the lesson isn’t recorded twice.")
                        .font(.subheadline).foregroundStyle(AppTheme.cream.opacity(0.85))
                        .multilineTextAlignment(.center)
                        .fixedSize(horizontal: false, vertical: true)
                    Button { onTakeNotes(lockedBy.id) } label: {
                        Text("Take notes on it")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                            .padding(.horizontal, 22).padding(.vertical, 11)
                            .background(AppTheme.cream, in: Capsule())
                    }
                    Button("That recording stopped? Record here instead") { onRecordHere(lockedBy.id) }
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.cream.opacity(0.7))
                        .underline()
                }
            } else {
                Button {
                    Task {
                        _ = await recorder.start(existing: observation, takeOver: takeOver)
                    }
                } label: {
                    Label("Record", systemImage: "mic.fill")
                        .font(.headline).foregroundStyle(AppTheme.cream)
                        .padding(.horizontal, 30).padding(.vertical, 14)
                        .background(AppTheme.terracotta, in: Capsule())
                        .shadow(radius: 6, y: 3)
                }
                .disabled(phase == .starting || recorder.phase != .idle)
                .opacity(phase == .starting ? 0.7 : 1)
            }
        case .recording:
            Button {
                Task { if let o = await recorder.stop() { onDone(o) } }
            } label: {
                HStack(spacing: 10) {
                    RoundedRectangle(cornerRadius: 3).fill(AppTheme.terracotta).frame(width: 14, height: 14)
                    Text("Stop")
                }
                .font(.headline).foregroundStyle(AppTheme.forest)
                .padding(.horizontal, 30).padding(.vertical, 14)
                .background(AppTheme.cream, in: Capsule())
            }
        case .uploading:
            ProgressView().tint(AppTheme.cream)
        case .uploadFailed:
            VStack(spacing: 8) {
                Button {
                    Task { if let o = await recorder.upload() { onDone(o) } }
                } label: {
                    Text("Try sending again")
                        .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                        .padding(.horizontal, 22).padding(.vertical, 11)
                        .background(AppTheme.cream, in: Capsule())
                }
                Button("Continue without the recording") {
                    if let o = recorder.continueWithout() { onDone(o) }
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.cream.opacity(0.8))
                Text("The recording stays on this phone. You can send it later from Observations.")
                    .font(.caption2).foregroundStyle(AppTheme.cream.opacity(0.6))
                    .multilineTextAlignment(.center)
            }
        }
    }
}

// MARK: - Recording on another device

/// Another device is recording this observation (the phone in the room): this
/// one takes notes, with the recording's clock, and no second Record button.
struct ObservationRemoteRecording: View {
    let observation: Observation
    let onRecordHere: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(spacing: 12) {
                Text("RECORDING ON YOUR OTHER DEVICE")
                    .font(.caption2.weight(.bold)).tracking(2)
                    .foregroundStyle(AppTheme.gold)
                    .frame(maxWidth: .infinity, alignment: .leading)
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    HStack(spacing: 10) {
                        RecordingDot()
                        Text(ObservationFormat.clock(context.date.timeIntervalSince(observation.observedDate ?? context.date)))
                            .font(.system(size: 46, weight: .semibold, design: .monospaced))
                            .foregroundStyle(AppTheme.cream)
                    }
                }
                Text("STARTED \(ObservationFormat.time(observation.observedDate)?.uppercased() ?? "")")
                    .font(.caption2.weight(.semibold)).tracking(1.4)
                    .foregroundStyle(AppTheme.cream.opacity(0.7))
                Text("Take your notes here. Press Stop on the device that is recording; this page moves on to the questions by itself.")
                    .font(.subheadline).foregroundStyle(AppTheme.cream.opacity(0.8))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                Button("That recording stopped? Record here instead", action: onRecordHere)
                    .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.cream.opacity(0.7))
                    .underline()
            }
            .obsForestCard()

            VStack(alignment: .leading, spacing: 8) {
                Text("Your notes").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                ObservationLiveNotes(observationId: observation.id, initial: observation.notes, rubric: observation.rubric, live: true)
            }
            .observationCard()
        }
    }
}

// MARK: - Notes

/// The observation's notes, kept on the server: each is saved the moment it
/// is added, so another device on the same observation shows it too; with
/// `live`, refreshed every few seconds. With `prompts`, starters for what the
/// five questions don't ask, each beginning a note already tagged.
struct ObservationLiveNotes: View {
    let observationId: String
    let initial: [ObservationNote]
    /// The school's own rubric, when the observation uses one: its items are the tags.
    var rubric: ObservationRubric? = nil
    var live = false
    var prompts = false

    @State private var notes: [ObservationNote] = []
    @State private var loaded = false
    @State private var text = ""
    @State private var code = ""
    @State private var saving = false
    @State private var error: String?
    @FocusState private var focused: Bool

    private var placeholder: String {
        ObservationQuestions.prompts(for: rubric).first { $0.code == code }?.placeholder ?? "What you see: the room, the walls, groups, student work"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if prompts {
                FlowLayout(spacing: 8) {
                    ForEach(ObservationQuestions.prompts(for: rubric), id: \.code) { p in
                        Button {
                            code = p.code
                            focused = true
                        } label: {
                            Text("+ \(p.label)")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(code == p.code ? AppTheme.cream : AppTheme.forest)
                                .padding(.horizontal, 10).padding(.vertical, 6)
                                .background(code == p.code ? AppTheme.forest : Color.white, in: Capsule())
                                .overlay(Capsule().strokeBorder(code == p.code ? .clear : AppTheme.hairline))
                        }
                    }
                }
            }

            TextField(placeholder, text: $text, axis: .vertical)
                .lineLimit(1...4)
                .focused($focused)
                .submitLabel(.done)
                .onSubmit { Task { await add() } }
                .font(.subheadline)
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                .onChange(of: text) { _, new in if new.count > 600 { text = String(new.prefix(600)) } }

            HStack(spacing: 10) {
                Menu {
                    Button("About anything") { code = "" }
                    ForEach(ObservationQuestions.tags(for: rubric), id: \.code) { t in
                        Button(t.label) { code = t.code }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(code.isEmpty ? "About anything" : (ObservationQuestions.tagLabel(code, rubric: rubric) ?? code))
                        Image(systemName: "chevron.up.chevron.down").font(.caption2)
                    }
                    .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .padding(.horizontal, 12).padding(.vertical, 9)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                }
                .accessibilityLabel("About (optional)")
                Spacer(minLength: 0)
                ObservationSecondaryButton(title: saving ? "Saving..." : "Add note",
                                           disabled: text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || saving) {
                    Task { await add() }
                }
            }

            Text("Use numbers, not student names (“3 of 5 groups”). Your notes appear in the report the teacher receives.")
                .font(.caption).foregroundStyle(AppTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)

            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }

            ForEach(notes) { n in
                HStack(alignment: .top, spacing: 10) {
                    (Text("\(ObservationFormat.clock(n.atSec))\(ObservationQuestions.tagLabel(n.code, rubric: rubric).map { " · \($0)" } ?? "") · ")
                        .font(.caption).foregroundColor(AppTheme.textSecondary)
                     + Text(n.text).font(.subheadline).foregroundColor(AppTheme.textPrimary))
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Button("Remove") { Task { await remove(n) } }
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.cream.opacity(0.6), in: RoundedRectangle(cornerRadius: 10))
            }
        }
        .onAppear {
            if !loaded {
                notes = initial
                loaded = true
            }
        }
        .task(id: live) {
            guard live else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                if Task.isCancelled { break }
                if let o = try? await ObservationService.get(observationId) { notes = o.notes }
            }
        }
    }

    private func add() async {
        let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty, !saving else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            notes = try await ObservationService.addNote(observationId, text: t, code: code.isEmpty ? nil : code)
            text = ""
            code = ""
        } catch {
            // The note stays in the box.
            self.error = error.localizedDescription.isEmpty ? "The note couldn’t be saved." : error.localizedDescription
        }
    }

    private func remove(_ n: ObservationNote) async {
        guard let noteId = n.noteId else { return }
        error = nil
        do {
            notes = try await ObservationService.removeNote(observationId, noteId: noteId)
        } catch {
            self.error = error.localizedDescription.isEmpty ? "The note couldn’t be removed." : error.localizedDescription
        }
    }
}
