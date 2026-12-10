import SwiftUI
import UniformTypeIdentifiers

// A supervisor's classroom observations: record (with notes), say who after
// Stop, answer five quick questions, and Wivoza writes a draft from the
// recording, the answers, the notes and the plan. The supervisor sets the
// levels and sends it to the teacher. Mirrors
// web/src/pages/observations/ObserverPages.tsx.

// MARK: - Confirmations

struct ObservationConfirm: Identifiable {
    let id = UUID()
    let message: String
    let button: String
    var destructive = false
    let action: () -> Void
}

extension View {
    func observationConfirm(_ item: Binding<ObservationConfirm?>) -> some View {
        alert(
            item.wrappedValue?.message ?? "",
            isPresented: Binding(get: { item.wrappedValue != nil }, set: { if !$0 { item.wrappedValue = nil } }),
            presenting: item.wrappedValue
        ) { c in
            Button(c.button, role: c.destructive ? .destructive : nil) { c.action() }
            Button("Cancel", role: .cancel) {}
        }
    }
}

private struct ObservationRoute: Hashable, Identifiable {
    let id: String
    var recordHere = false
}

// MARK: - The list

/// Supervisor: the list of observations (root of the Observe tab). Record
/// straight from here, like Lesson Debrief.
struct ObservationsListView: View {
    @ObservedObject private var recorder = ObservationRecorder.shared
    @State private var rows: [Observation]?
    @State private var error: String?
    @State private var route: ObservationRoute?
    @State private var confirm: ObservationConfirm?
    @State private var leftBehind: [ObservationRecorder.Pending] = []
    @State private var sendingLeftBehind: String?
    @State private var leftBehindError: String?

    /// Being recorded on some other device: Record is locked here.
    private var live: Observation? {
        rows?.first { $0.recordingNow && $0.id != recorder.observation?.id }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("Observe a lesson with Wivoza. You watch the room; Wivoza listens. Together they make one report you review and send.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                ForEach(leftBehind) { p in leftBehindCard(p) }

                ObservationRecordCard(
                    observation: nil,
                    lockedBy: recorder.phase == .idle ? live : nil,
                    onTakeNotes: { route = ObservationRoute(id: $0) },
                    onRecordHere: { route = ObservationRoute(id: $0, recordHere: true) },
                    onDone: { o in
                        route = ObservationRoute(id: o.id)
                        refreshLeftBehind()
                    }
                )

                if let error {
                    Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
                }
                if rows == nil && error == nil {
                    ProgressView().frame(maxWidth: .infinity)
                }
                if let rows, !rows.isEmpty {
                    Text("Past observations").font(.heading(.title3)).foregroundStyle(AppTheme.forest)
                        .padding(.top, 4)
                    VStack(spacing: 0) {
                        ForEach(Array(rows.enumerated()), id: \.element.id) { i, o in
                            row(o)
                            if i < rows.count - 1 { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                }
            }
            .padding(16)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle("Observations")
        .navigationDestination(item: $route) { r in
            ObservationFlowView(id: r.id, recordHere: r.recordHere)
        }
        .observationConfirm($confirm)
        .onAppear { refreshLeftBehind() }
        // Checked every few seconds, so Record locks (and unlocks) as soon as
        // another device starts (or stops) recording.
        .task {
            while !Task.isCancelled {
                do {
                    rows = try await ObservationService.list()
                    error = nil
                } catch {
                    if rows == nil { self.error = error.localizedDescription }
                }
                try? await Task.sleep(for: .seconds(5))
            }
        }
    }

    private func refreshLeftBehind() {
        leftBehind = recorder.leftBehind()
    }

    private func row(_ o: Observation) -> some View {
        let pill = ObservationFormat.statusLabel(o)
        return HStack(spacing: 8) {
            Button {
                route = ObservationRoute(id: o.id)
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(o.teacherName.isEmpty ? "Untitled observation" : o.teacherName)
                            .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                        Text(ObservationFormat.heading(o, includeTeacher: false))
                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                            .multilineTextAlignment(.leading)
                    }
                    Spacer(minLength: 0)
                    Text(pill.label)
                        .font(.caption2.weight(.semibold)).foregroundStyle(pill.fg)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(pill.bg, in: Capsule())
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button("Delete") {
                let who = o.teacherName.isEmpty ? "this observation" : o.teacherName
                let ask = o.sentAt != nil
                    ? "Delete the observation sent to \(who)? It will also disappear from their Observations. This can’t be undone."
                    : "Delete the observation of \(who)? Its recording, answers and notes go with it. This can’t be undone."
                confirm = ObservationConfirm(message: ask, button: "Delete", destructive: true) {
                    Task {
                        do {
                            try await ObservationService.delete(o.id)
                            rows?.removeAll { $0.id == o.id }
                        } catch {
                            self.error = error.localizedDescription
                        }
                    }
                }
            }
            .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
            .accessibilityLabel("Delete the observation of \(o.teacherName.isEmpty ? "an untitled lesson" : o.teacherName)")
        }
        .padding(.leading, 16).padding(.trailing, 12).padding(.vertical, 14)
    }

    /// A recording that never reached the server: offered back, never thrown away silently.
    private func leftBehindCard(_ p: ObservationRecorder.Pending) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("A recording on this phone wasn’t sent")
                .font(.subheadline.weight(.bold)).foregroundStyle(AppTheme.forest)
            Text("Recorded \(ObservationFormat.shortDate(p.startedAt) ?? "") at \(ObservationFormat.time(p.startedAt) ?? ""), \(ObservationFormat.clock(p.durationSec)) long\(rows?.first { $0.id == p.observationId }.map { $0.teacherName.isEmpty ? "" : ", observing \($0.teacherName)" } ?? "").")
                .font(.caption).foregroundStyle(AppTheme.textSecondary)
            if let leftBehindError, sendingLeftBehind == nil {
                Text(leftBehindError).font(.caption).foregroundStyle(AppTheme.terracotta600)
            }
            HStack(spacing: 12) {
                ObservationPrimaryButton(title: sendingLeftBehind == p.id ? "Sending..." : "Send it now", disabled: sendingLeftBehind != nil) {
                    Task {
                        sendingLeftBehind = p.id
                        leftBehindError = nil
                        do {
                            try await recorder.send(p)
                        } catch {
                            leftBehindError = error.localizedDescription
                        }
                        sendingLeftBehind = nil
                        refreshLeftBehind()
                    }
                }
                Button("Discard") {
                    confirm = ObservationConfirm(message: "Delete this recording from the phone? This can’t be undone.", button: "Discard", destructive: true) {
                        recorder.discard(p)
                        refreshLeftBehind()
                    }
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.goldTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.gold.opacity(0.5)))
    }
}

// MARK: - One observation, whatever step it is at

struct ObservationFlowView: View {
    let id: String
    @State var recordHere: Bool

    @ObservedObject private var recorder = ObservationRecorder.shared
    @Environment(\.dismiss) private var dismiss
    @State private var o: Observation?
    @State private var error: String?
    @State private var stopped = false
    @State private var editing = false

    init(id: String, recordHere: Bool = false) {
        self.id = id
        _recordHere = State(initialValue: recordHere)
    }

    private var busyLesson: Bool { ["recording", "transcribing", "analyzing"].contains(o?.sessionStatus ?? "") }
    private var preparing: Bool {
        guard let o, o.answeredAt != nil else { return false }
        return ["recording", "transcribing", "transcribed", "no_recording", "pending", "generating"].contains(o.status)
    }
    private var recordingOnThisPhone: Bool { recorder.phase != .idle && recorder.observation?.id == id }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Color.clear.frame(height: 0).id("top")
                    content { proxy.scrollTo("top") }
                }
                .padding(16)
            }
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle(o?.teacherName.isEmpty == false ? o!.teacherName : "New Observation")
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
        // Watch while another device records, while the recording is
        // transcribed or analyzed, and while the draft is being written.
        .task(id: preparing || busyLesson) {
            guard preparing || busyLesson else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(4))
                if Task.isCancelled { break }
                await reload()
            }
        }
    }

    private func reload() async {
        do {
            o = try await ObservationService.get(id)
        } catch {
            if o == nil { self.error = error.localizedDescription }
        }
    }

    @ViewBuilder
    private func header(_ o: Observation) -> some View {
        Text(o.teacherName.isEmpty ? "Record first. You’ll add who you observed after Stop." : ObservationFormat.heading(o, includeTeacher: false))
            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
            .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private func content(scrollTop: @escaping () -> Void) -> some View {
        if let error {
            Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
        } else if let o {
            let notRecordedYet = o.status == "recording" && o.answeredAt == nil && !stopped
            let voiceStep: Bool = o.sessionId != nil && o.sessionStatus == "tagging"
            let startEditing = {
                editing = true
                scrollTop()
            }
            header(o)

            if recordingOnThisPhone || (notRecordedYet && (o.sessionStatus == nil || o.sessionStatus == "setup" || (o.sessionStatus == "recording" && recordHere))) {
                ObservationRecordCard(observation: o, takeOver: recordHere) { _ in
                    stopped = true
                    Task { await reload() }
                }
            } else if notRecordedYet && o.sessionStatus == "recording" {
                // Recording on another device (the phone in the room, say): this one takes notes.
                ObservationRemoteRecording(observation: o) { recordHere = true }
            } else if o.answeredAt == nil || (editing && o.sentAt == nil) {
                // Back from a draft (or a failed one) to change notes and
                // answers, then write the report again. Not once sent.
                if voiceStep, let sid = o.sessionId { ObservationVoicePicker(sessionId: sid) { Task { await reload() } } }
                ObservationQuestionsView(
                    observation: o,
                    rerun: editing,
                    onCancel: editing ? { editing = false } : nil,
                    onChanged: { next in
                        editing = false
                        self.o = next
                    }
                )
            } else if preparing {
                if voiceStep, let sid = o.sessionId { ObservationVoicePicker(sessionId: sid) { Task { await reload() } } }
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 10) {
                        ProgressView()
                        Text("Preparing the report...").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    }
                    Text(preparingLine(o)).font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .observationCard()
            } else if o.status == "failed" {
                VStack(alignment: .leading, spacing: 10) {
                    Text("The report couldn’t be written").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text("\(o.failureReason ?? "Something went wrong.") Your answers and notes are saved.")
                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 10) {
                        ObservationPrimaryButton(title: "Try again") {
                            Task {
                                do { self.o = try await ObservationService.regenerate(o.id) } catch { self.error = error.localizedDescription }
                            }
                        }
                        ObservationSecondaryButton(title: "Edit notes and answers", action: startEditing)
                    }
                }
                .padding(18)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 20))
                .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(AppTheme.terracotta.opacity(0.3)))
            } else if o.status == "draft", o.report != nil {
                ObservationWithLessonTabs(lessonKey: analyzedLesson(o), walkthrough: walkthroughTab(o)) {
                    ObservationDraftEditor(
                        observation: o,
                        onChanged: { self.o = $0 },
                        onEdit: startEditing,
                        onDeleted: { dismiss() }
                    )
                } load: { try await AudioCoachingService.getSession(id: $0) }
            } else {
                ObservationWithLessonTabs(lessonKey: analyzedLesson(o), walkthrough: walkthroughTab(o)) {
                    if let sentAt = o.sentAt {
                        Text("Sent to \(o.teacherName) on \(ObservationFormat.longDate(ObservationFormat.date(sentAt)) ?? "").")
                            .font(.subheadline).foregroundStyle(AppTheme.forest)
                            .padding(12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(AppTheme.mintTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 12))
                    }
                    if let report = o.report {
                        ObservationReportContent(observation: o, report: report)
                    }
                } load: { try await AudioCoachingService.getSession(id: $0) }
            }
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
    }

    /// The recording's lesson, once Wivoza has read it (web: sessionId when
    /// analyzed): what the Summary, Insights and Content Specialist tabs draw.
    private func analyzedLesson(_ o: Observation) -> String? {
        o.sessionStatus == "analyzed" ? o.sessionId : nil
    }

    /// The observation written up as a Walkthrough Note (web ObservationWalkthrough).
    private func walkthroughTab(_ o: Observation) -> AnyView {
        AnyView(ObservationWalkthroughTab(observationId: o.id, canWrite: o.report != nil && ["draft", "sent"].contains(o.status)))
    }

    private func preparingLine(_ o: Observation) -> String {
        switch o.sessionStatus {
        case "transcribing": return "Wivoza is still transcribing the recording. The report starts as soon as it is done."
        case "tagging": return "Pick the teacher’s voice above, and Wivoza will analyze the lesson and write the report."
        case "analyzing": return "Wivoza is analyzing the lesson, the same way it reads a teacher’s own recording."
        default: return "Wivoza is combining the recording, your answers, your notes and the plan. This usually takes under a minute. You can leave this page; the draft will be waiting under Observations."
        }
    }
}

// MARK: - The lesson tabs beside the observation

/// The observation with the recording's lesson beside it: Observation,
/// Summary, Insights, Content Specialist, drawn by the same report a teacher
/// reads for their own lesson (web ObservationLessonReport). Until the lesson
/// loads, or with no lesson (no recording, or not yet analyzed), the
/// observation shows on its own.
struct ObservationWithLessonTabs<Content: View>: View {
    /// What to load: a session id (supervisor) or the observation id
    /// (teacher); nil when there is no lesson to show.
    let lessonKey: String?
    /// The supervisor's Walkthrough Note tab; nil on the teacher's side.
    var walkthrough: AnyView? = nil
    @ViewBuilder let content: () -> Content
    let load: (String) async throws -> AudioSessionWithSegments

    @State private var lesson: AudioSessionWithSegments?
    @State private var showWalkthrough = false

    var body: some View {
        Group {
            if let lesson, lessonKey != nil {
                ReportView(
                    session: lesson,
                    onUpdate: { self.lesson = $0 },
                    onExit: {},
                    observation: AnyView(VStack(alignment: .leading, spacing: 18) { content() }),
                    walkthrough: walkthrough
                )
            } else if let walkthrough {
                // No analyzed recording: the observation and its Walkthrough
                // Note tab only, as on the web.
                VStack(alignment: .leading, spacing: 18) {
                    HStack(spacing: 6) {
                        ForEach([false, true], id: \.self) { w in
                            Button { showWalkthrough = w } label: {
                                Text(w ? "Walkthrough Note" : "Observation")
                                    .font(.subheadline.weight(showWalkthrough == w ? .semibold : .medium))
                                    .foregroundStyle(showWalkthrough == w ? AppTheme.cream : AppTheme.textSecondary)
                                    .padding(.horizontal, 14).padding(.vertical, 8)
                                    .background(showWalkthrough == w ? AppTheme.forest : Color.clear, in: Capsule())
                            }
                        }
                    }
                    if showWalkthrough { walkthrough } else { content() }
                }
            } else {
                VStack(alignment: .leading, spacing: 18) { content() }
            }
        }
        .task(id: lessonKey) {
            guard let lessonKey else {
                lesson = nil
                return
            }
            // No lesson is fine: the observation still shows on its own.
            lesson = try? await load(lessonKey)
        }
    }
}

// MARK: - Which voice is the teacher

/// After Stop, once transcribed: which voice is the teacher's, so the
/// lesson's numbers (talk, questions, wait time) count the right person.
struct ObservationVoicePicker: View {
    let sessionId: String
    let onDone: () -> Void

    @State private var voices: [SpeakerSample]?
    @State private var picked: [String] = []
    @State private var busy = false
    @State private var error: String?

    private func voiceLine(_ v: SpeakerSample, on: Bool) -> String {
        var line = on ? "Teacher · " : ""
        if let total = v.totalSec { line += "speaks about \(max(1, Int((total / 60).rounded()))) min" }
        if let turns = v.utteranceCount { line += " in \(turns) turns" }
        return line
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Which voice is the teacher?").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("So the lesson’s numbers count the teacher, not a student. If the teacher was split into two voices (moving around the room), pick both.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if voices == nil && error == nil {
                Text("Loading the voices...").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
            }
            ForEach(voices ?? [], id: \.rawSpeakerTag) { v in
                let on = picked.contains(v.rawSpeakerTag)
                Button {
                    if on { picked.removeAll { $0 == v.rawSpeakerTag } } else { picked.append(v.rawSpeakerTag) }
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("“\(v.sample)”").font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                            .multilineTextAlignment(.leading)
                        Text(voiceLine(v, on: on))
                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? AppTheme.forest : AppTheme.hairline, lineWidth: on ? 2 : 1))
                }
                .buttonStyle(.plain)
            }
            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
            ObservationPrimaryButton(title: busy ? "Saving..." : "This is the teacher", disabled: busy || picked.isEmpty) {
                Task {
                    busy = true
                    error = nil
                    do {
                        try await AudioCoachingService.tagSpeakers(sessionId: sessionId, rawSpeakerTags: picked)
                        onDone()
                    } catch {
                        self.error = error.localizedDescription
                        busy = false
                    }
                }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.goldTint.opacity(0.3), in: RoundedRectangle(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(AppTheme.gold.opacity(0.5)))
        .task(id: sessionId) {
            do {
                let speakers = try await AudioCoachingService.speakers(sessionId: sessionId)
                let sorted = speakers.sorted { ($0.totalSec ?? 0) > ($1.totalSec ?? 0) }
                voices = sorted
                // The voice that speaks longest is usually the teacher: chosen to start.
                if let first = sorted.first { picked = [first.rawSpeakerTag] }
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - Who was observed

struct ObservationTeacherPick: Equatable {
    var id: String?
    var name: String
    var subject: String?
    var gradeLevel: String?
}

/// Type a name or email, and teachers at the school appear (their own
/// teachers first); a name not in Wivoza can be typed too. Mirrors TeacherBox.
struct ObservationTeacherBox: View {
    @Binding var value: ObservationTeacherPick
    @State private var options: [ObservableTeacher] = []
    @State private var query: String?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            TextField("Type a name or email", text: Binding(
                get: { value.name },
                set: { new in
                    guard new != value.name else { return }
                    value = ObservationTeacherPick(id: nil, name: new)
                    query = new.trimmingCharacters(in: .whitespaces)
                }
            ))
            .focused($focused)
            .textInputAutocapitalization(.words)
            .autocorrectionDisabled()
            .font(.subheadline)
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
            .onChange(of: focused) { _, isOn in
                if isOn { query = value.id != nil ? "" : value.name.trimmingCharacters(in: .whitespaces) }
            }

            if focused && !options.isEmpty {
                VStack(spacing: 0) {
                    ForEach(options) { t in
                        Button {
                            value = ObservationTeacherPick(id: t.id, name: t.name, subject: t.subject, gradeLevel: t.gradeLevel)
                            focused = false
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(t.name).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                                    if t.mine { Text("Your teacher").font(.caption).foregroundStyle(AppTheme.forest) }
                                }
                                Text([t.email, t.subject, t.gradeLevel.map { "Grade \(ObservationFormat.plainGrade($0))" }].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
                            }
                            .padding(.horizontal, 14).padding(.vertical, 8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.vertical, 4)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
            }

            Text(value.id != nil
                 ? "From your school. They can receive the report in Wivoza."
                 : value.name.trimmingCharacters(in: .whitespaces).isEmpty
                    ? "Teachers at your school appear as you type."
                    : "Not linked to a Wivoza account. You can still observe; choose them from the list before sending.")
                .font(.caption).foregroundStyle(AppTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .task(id: query) {
            guard let q = query else { return }
            try? await Task.sleep(for: .milliseconds(180))
            if Task.isCancelled { return }
            options = (try? await ObservationService.findTeachers(q)) ?? []
        }
    }
}

private struct ObservationDetails {
    var teacher: ObservationTeacherPick
    var lesson: String
    var grade: String

    init(_ o: Observation) {
        let g = ObservationFormat.plainGrade(o.gradeLevel)
        teacher = ObservationTeacherPick(id: o.teacherId, name: o.teacherName)
        lesson = o.lessonTitle ?? ""
        grade = ObservationQuestions.grades.contains(g) ? g : ""
    }
}

/// Who and what was observed. Only the teacher is required; subject and
/// lesson are one free-text field, grade a 6–12 picker, and the date is when
/// recording began.
private struct ObservationDetailsForm: View {
    @Binding var value: ObservationDetails
    let observedAt: Date?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Who you observed").font(.heading(.title3)).foregroundStyle(AppTheme.forest)
            VStack(alignment: .leading, spacing: 6) {
                label("Teacher")
                ObservationTeacherBox(value: Binding(
                    get: { value.teacher },
                    set: { t in
                        var next = value
                        next.teacher = t
                        if t.id != nil {
                            // Filled from the teacher's profile only where still empty.
                            if value.lesson.trimmingCharacters(in: .whitespaces).isEmpty, let s = t.subject { next.lesson = s }
                            let g = ObservationFormat.plainGrade(t.gradeLevel)
                            if value.grade.isEmpty, ObservationQuestions.grades.contains(g) { next.grade = g }
                        }
                        value = next
                    }
                ))
            }
            VStack(alignment: .leading, spacing: 6) {
                label("Subject/Lesson", optional: true)
                TextField("For example: Science, chemical reactions", text: $value.lesson)
                    .font(.subheadline)
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
            }
            VStack(alignment: .leading, spacing: 6) {
                label("Grade", optional: true)
                Menu {
                    Button("Choose a grade") { value.grade = "" }
                    ForEach(ObservationQuestions.grades, id: \.self) { g in
                        Button("Grade \(g)") { value.grade = g }
                    }
                } label: {
                    HStack {
                        Text(value.grade.isEmpty ? "Choose a grade" : "Grade \(value.grade)")
                            .foregroundStyle(value.grade.isEmpty ? AppTheme.textSecondary : AppTheme.textPrimary)
                        Spacer()
                        Image(systemName: "chevron.up.chevron.down").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                    }
                    .font(.subheadline)
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                label("Date")
                (Text(observedAt.map { $0.formatted(.dateTime.weekday(.wide).month(.wide).day().year()) } ?? "")
                    .foregroundColor(AppTheme.textPrimary)
                 + Text(" · set automatically").foregroundColor(AppTheme.textSecondary))
                    .font(.subheadline)
            }
        }
        .observationCard()
    }

    private func label(_ s: String, optional: Bool = false) -> some View {
        (Text(s).fontWeight(.semibold).foregroundColor(AppTheme.forest)
         + Text(optional ? " (optional)" : "").foregroundColor(AppTheme.textSecondary))
            .font(.subheadline)
    }
}

// MARK: - The questions, after Stop

struct ObservationQuestionsView: View {
    let observation: Observation
    /// Back from a draft: the button rewrites the report from what changed.
    var rerun = false
    var onCancel: (() -> Void)? = nil
    let onChanged: (Observation) -> Void

    @State private var details: ObservationDetails
    @State private var answers: [String: String]
    @State private var busy = false
    @State private var error: String?
    @State private var confirm: ObservationConfirm?

    init(observation: Observation, rerun: Bool = false, onCancel: (() -> Void)? = nil, onChanged: @escaping (Observation) -> Void) {
        self.observation = observation
        self.rerun = rerun
        self.onCancel = onCancel
        self.onChanged = onChanged
        _details = State(initialValue: ObservationDetails(observation))
        _answers = State(initialValue: observation.answers)
    }

    private var named: Bool { !details.teacher.name.trimmingCharacters(in: .whitespaces).isEmpty }

    /// Danielson's five, or the school's own rubric's questions.
    private var questions: [ObservationQuestion] { ObservationQuestions.questions(for: observation.rubric) }

    /// The audio reached the server: into the lesson (sessionStatus) or, for
    /// an observation from before lessons existed, the old way.
    private var recorded: Bool {
        if let ls = observation.sessionStatus, !["setup", "recording"].contains(ls) { return true }
        return observation.status != "recording"
    }

    private var recordingLine: String {
        let ls = observation.sessionStatus
        let st = observation.status
        if ls == "transcribing" || st == "transcribing" { return "Wivoza is transcribing the recording while you answer." }
        if ls == "tagging" { return "The recording is transcribed. Pick the teacher’s voice above." }
        if ls == "analyzing" { return "Wivoza is analyzing the lesson while you answer." }
        if ls == "analyzed" || st == "transcribed" { return "The recording is ready." }
        if ls == "failed" || st == "no_recording" {
            return "\(observation.failureReason ?? "The recording could not be transcribed.") The report will rest on your answers, notes and the plan."
        }
        // The recording may still be on this phone, waiting to be sent.
        return "No recording. The report will rest on your answers, notes and the plan."
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(recordingLine)
                .font(.subheadline).foregroundStyle(AppTheme.forest)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.mintTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 12))

            ObservationDetailsForm(value: $details, observedAt: observation.observedDate)

            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Quick questions").font(.heading(.title3)).foregroundStyle(AppTheme.forest)
                    Text("What a recording can’t capture. \(answers.count) of \(questions.count) answered.\(observation.rubric.map { " From your school’s rubric, \($0.name)." } ?? "")")
                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                }
                ForEach(Array(questions.enumerated()), id: \.element.id) { i, q in
                    if i > 0 { Divider().overlay(AppTheme.hairline) }
                    VStack(alignment: .leading, spacing: 8) {
                        (Text("\(i + 1). ").fontWeight(.semibold).foregroundColor(AppTheme.textSecondary)
                         + Text("\(q.title): ").fontWeight(.semibold).foregroundColor(AppTheme.textPrimary)
                         + Text(q.text).foregroundColor(AppTheme.textPrimary))
                            .font(.subheadline)
                            .fixedSize(horizontal: false, vertical: true)
                        FlowLayout(spacing: 8) {
                            ForEach(q.options, id: \.key) { opt in
                                let on = answers[q.id] == opt.key
                                Button {
                                    answers[q.id] = opt.key
                                } label: {
                                    Text(opt.label)
                                        .font(.subheadline.weight(.medium))
                                        .foregroundStyle(on ? AppTheme.cream : AppTheme.textPrimary)
                                        .padding(.horizontal, 12).padding(.vertical, 8)
                                        .background(on ? AppTheme.forest : Color.white, in: RoundedRectangle(cornerRadius: 12))
                                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? .clear : AppTheme.hairline))
                                }
                                .buttonStyle(.plain)
                                .accessibilityAddTraits(on ? .isSelected : [])
                            }
                        }
                    }
                }
            }
            .observationCard()

            VStack(alignment: .leading, spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Observer notes").font(.heading(.title3)).foregroundStyle(AppTheme.forest)
                    Text("Notes you took while recording, and anything else you saw. Tap a topic the questions don’t ask about to start a note on it.")
                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ObservationLiveNotes(observationId: observation.id, initial: observation.notes, rubric: observation.rubric, live: true, prompts: true)
            }
            .observationCard()

            VStack(alignment: .leading, spacing: 10) {
                Text("Lesson plan").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                ObservationPlanBox(observation: observation, onChanged: onChanged)
            }
            .observationCard()

            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
            FlowLayout(spacing: 10) {
                ObservationPrimaryButton(title: busy ? "Sending..." : rerun ? "Rerun the report" : "Prepare the report", disabled: busy || !named) {
                    if rerun {
                        confirm = ObservationConfirm(
                            message: "Write the report again from these notes and answers? The levels and comments you set on the draft will be replaced.",
                            button: "Rerun the report"
                        ) { Task { await submit() } }
                    } else {
                        Task { await submit() }
                    }
                }
                if let onCancel {
                    ObservationSecondaryButton(title: "Back to the draft", disabled: busy, action: onCancel)
                }
            }
            if !named {
                Text("Add the teacher’s name above first.").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
            }
        }
        .observationConfirm($confirm)
    }

    private func submit() async {
        busy = true
        error = nil
        do {
            var fields: [String: ObservationJSON] = [
                "lessonTitle": .optional(details.lesson.trimmingCharacters(in: .whitespaces).isEmpty ? nil : details.lesson.trimmingCharacters(in: .whitespaces)),
                "gradeLevel": .optional(details.grade.isEmpty ? nil : details.grade),
            ]
            if let tid = details.teacher.id {
                fields["teacherId"] = .string(tid)
            } else {
                fields["teacherId"] = .null
                fields["teacherName"] = .string(details.teacher.name.trimmingCharacters(in: .whitespaces))
            }
            _ = try await ObservationService.update(observation.id, fields)
            let next = try await ObservationService.submitAnswers(
                observation.id, answers: answers, closingNote: observation.closingNote ?? "", recording: recorded
            )
            onChanged(next)
        } catch {
            self.error = error.localizedDescription
            busy = false
        }
    }
}

// MARK: - Lesson plan

struct ObservationPlanBox: View {
    let observation: Observation
    let onChanged: (Observation) -> Void

    @State private var pasting = false
    @State private var text = ""
    @State private var busy = false
    @State private var error: String?
    @State private var picking = false
    @State private var choosingPhoto = false
    @State private var takingPhoto = false

    private static let types: [UTType] = {
        var t: [UTType] = [.pdf, .plainText, .rtf]
        for ext in ["doc", "docx", "odt", "pptx"] {
            if let u = UTType(filenameExtension: ext) { t.append(u) }
        }
        return PlanPicture.importTypes(t)
    }()

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let plan = observation.plan {
                HStack(spacing: 10) {
                    (Text("Plan: ").fontWeight(.semibold).foregroundColor(AppTheme.forest)
                     + Text(plan.label ?? "Lesson plan").foregroundColor(AppTheme.textPrimary))
                        .font(.subheadline)
                    Button("Remove plan") { run { try await ObservationService.removePlan(observation.id) } }
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                        .disabled(busy)
                }
            } else {
                HStack(spacing: 12) {
                    Menu {
                        PlanSourceMenuItems(onFiles: { picking = true }, onPhotos: { choosingPhoto = true }, onCamera: { takingPhoto = true })
                    } label: {
                        Text("Attach Lesson Plan")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.forest)
                            .padding(.horizontal, 16).padding(.vertical, 10)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    }
                    .disabled(busy)
                    .opacity(busy ? 0.5 : 1)
                    Button("Paste it") { pasting.toggle() }
                        .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                    if busy {
                        Text("Reading the plan...").font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                }
                if pasting {
                    TextEditor(text: $text)
                        .font(.subheadline)
                        .frame(minHeight: 130)
                        .scrollContentBackground(.hidden)
                        .padding(8)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                        .overlay(alignment: .topLeading) {
                            if text.isEmpty {
                                Text("Paste the lesson plan").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                                    .padding(.horizontal, 13).padding(.vertical, 16).allowsHitTesting(false)
                            }
                        }
                    ObservationSecondaryButton(title: "Attach", disabled: busy || text.trimmingCharacters(in: .whitespacesAndNewlines).count < 80) {
                        let t = text
                        run { try await ObservationService.attachPlan(observation.id, text: t) }
                    }
                }
            }
            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
            Text((observation.rubric == nil ? "Optional. With a plan, the report adds Domain 1 and compares what was planned with what happened." : "Optional. With a plan, the report compares what was planned with what happened.") + " A file or a photo of the plan works.")
                .font(.caption).foregroundStyle(AppTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .fileImporter(isPresented: $picking, allowedContentTypes: Self.types) { result in
            if case .success(let url) = result {
                run { try await ObservationService.attachPlan(observation.id, fileURL: url) }
            }
        }
        .planPictureSources(showPhotos: $choosingPhoto, showCamera: $takingPhoto) { result in
            switch result {
            case .success(let url): run { try await ObservationService.attachPlan(observation.id, fileURL: url) }
            case .failure(let failure): error = failure.localizedDescription
            }
        }
    }

    private func run(_ fn: @escaping () async throws -> Observation) {
        Task {
            busy = true
            error = nil
            do {
                onChanged(try await fn())
                pasting = false
                text = ""
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}

// MARK: - The draft: levels, comments, send

struct ObservationDraftEditor: View {
    let observation: Observation
    let onChanged: (Observation) -> Void
    let onEdit: () -> Void
    let onDeleted: () -> Void

    @State private var comments: String
    @State private var teacher: ObservationTeacherPick
    @State private var levels: [String: Int?] = [:]
    /// Confirmed on this screen: Agree, or a level picked (2026-12-08).
    @State private var confirmedHere: Set<String> = []
    @State private var busy = false
    @State private var error: String?
    @State private var confirm: ObservationConfirm?
    @FocusState private var commentsFocused: Bool

    init(observation: Observation, onChanged: @escaping (Observation) -> Void, onEdit: @escaping () -> Void, onDeleted: @escaping () -> Void) {
        self.observation = observation
        self.onChanged = onChanged
        self.onEdit = onEdit
        self.onDeleted = onDeleted
        _comments = State(initialValue: observation.report?.comments ?? "")
        _teacher = State(initialValue: ObservationTeacherPick(id: observation.teacherId, name: observation.teacherName))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Draft. Only you can see it until you send it. Wivoza suggested each level: agree with it or set your own, so every level the teacher gets is yours.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                ObservationSecondaryButton(title: "Edit notes and answers", action: onEdit)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))

            if observation.teacherId == nil {
                VStack(alignment: .leading, spacing: 10) {
                    (Text(observation.teacherName).bold() + Text(" isn’t linked to a Wivoza account. Choose them from your school to send the report."))
                        .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    ObservationTeacherBox(value: $teacher)
                    ObservationSecondaryButton(title: "Link teacher", disabled: busy || teacher.id == nil) {
                        guard let tid = teacher.id else { return }
                        run { try await ObservationService.update(observation.id, ["teacherId": .string(tid)]) }
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.goldTint.opacity(0.3), in: RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.gold.opacity(0.5)))
            }

            if let report = observation.report {
                ObservationReportContent(
                    observation: observation, report: report,
                    onLevel: { code, level in setLevel(code, level) },
                    levelOverrides: levels,
                    onConfirm: { code in confirmLevel(code) },
                    confirmedHere: confirmedHere,
                    showComments: false
                )
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Your comments to \(observation.teacherName)").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                TextEditor(text: $comments)
                    .focused($commentsFocused)
                    .font(.subheadline)
                    .frame(minHeight: 120)
                    .scrollContentBackground(.hidden)
                    .padding(8)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    .overlay(alignment: .topLeading) {
                        if comments.isEmpty {
                            Text("What went well, what to work on next, and a question for your follow-up conversation.")
                                .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                                .padding(.horizontal, 13).padding(.vertical, 16).allowsHitTesting(false)
                        }
                    }
                    .onChange(of: comments) { _, new in if new.count > 3000 { comments = String(new.prefix(3000)) } }
                    .onChange(of: commentsFocused) { _, focused in
                        if !focused { Task { await saveComments() } }
                    }
            }
            .observationCard()

            VStack(alignment: .leading, spacing: 10) {
                Text("Lesson plan").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                ObservationPlanBox(observation: observation, onChanged: onChanged)
                ObservationSecondaryButton(title: "Write the draft again", disabled: busy) {
                    confirm = ObservationConfirm(
                        message: "Write the draft again from the recording, your answers, notes and plan? Your levels and comments will be replaced.",
                        button: "Write it again"
                    ) {
                        run { try await ObservationService.regenerate(observation.id) }
                    }
                }
            }
            .observationCard()

            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
            if !unconfirmed.isEmpty {
                Text("Confirm \(unconfirmed.count == 1 ? "1 more level" : "\(unconfirmed.count) more levels") before sending: \(unconfirmed.joined(separator: ", "))")
                    .font(.footnote).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            FlowLayout(spacing: 10) {
                ObservationPrimaryButton(title: "Send to \(observation.teacherName)", disabled: busy || observation.teacherId == nil || !unconfirmed.isEmpty) {
                    confirm = ObservationConfirm(
                        message: "Send this observation to \(observation.teacherName)? They will see the whole report, including your notes and comments. It can't be changed after sending.",
                        button: "Send"
                    ) {
                        Task {
                            await saveComments()
                            run { try await ObservationService.send(observation.id) }
                        }
                    }
                }
                Button("Delete draft") {
                    confirm = ObservationConfirm(message: "Delete this draft? This can’t be undone.", button: "Delete", destructive: true) {
                        Task {
                            try? await ObservationService.delete(observation.id)
                            onDeleted()
                        }
                    }
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                .padding(.vertical, 10)
                .disabled(busy)
            }
        }
        .observationConfirm($confirm)
    }

    /// Shown at once; saved behind it.
    private var unconfirmed: [String] {
        guard let report = observation.report else { return [] }
        return report.unconfirmed(level: { code, base in
            if let o = levels[code] { return o }
            return base
        }, confirmedHere: confirmedHere)
    }

    private func confirmLevel(_ code: String) {
        confirmedHere.insert(code)
        Task {
            do {
                _ = try await ObservationService.confirmLevel(observation.id, code: code)
            } catch {
                confirmedHere.remove(code)
                self.error = error.localizedDescription
            }
        }
    }

    private func setLevel(_ code: String, _ level: Int?) {
        levels[code] = .some(level)
        confirmedHere.insert(code)
        Task {
            do {
                _ = try await ObservationService.saveLevel(observation.id, code: code, level: level)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func saveComments() async {
        guard comments != (observation.report?.comments ?? "") else { return }
        do {
            onChanged(try await ObservationService.saveComments(observation.id, comments: comments))
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func run(_ fn: @escaping () async throws -> Observation) {
        Task {
            busy = true
            error = nil
            do {
                let next = try await fn()
                levels = [:]
                onChanged(next)
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }
}
