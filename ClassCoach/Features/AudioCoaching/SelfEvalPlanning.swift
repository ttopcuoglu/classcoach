import SwiftUI
import UniformTypeIdentifiers

// The teacher's half of the supervisor report: Domain 1 from an attached
// lesson plan, and the one Preview → Share path. The preview is built by the
// server with the same function and choices the share uses
// (server lib/selfEvalReport.ts), so what the teacher sees is what is sent.
// Mirrors web/src/components/SelfEvalSharing.tsx.

private func shortDate(_ iso: String?) -> String? {
    guard let iso else { return nil }
    let parser = ISO8601DateFormatter()
    parser.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    guard let date = parser.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return nil }
    return date.formatted(date: .abbreviated, time: .omitted)
}

// MARK: - Domain 1 · Planning and Preparation

struct SelfEvalPlanningSection<Note: View>: View {
    let session: AudioSessionWithSegments
    let lens: AudioRubricLens
    let locked: Bool
    let onUpdate: (AudioSessionWithSegments) -> Void
    /// The teacher's note under each component, the same control Domains 2
    /// and 3 use.
    let note: (_ code: String, _ name: String, _ note: String?) -> Note

    private enum Mode { case closed, paste, plans }

    @State private var mode: Mode = .closed
    @State private var text = ""
    @State private var plans: [LessonPlan]?
    @State private var busy = false
    @State private var error: String?
    @State private var importing = false
    @State private var choosingPhoto = false
    @State private var takingPhoto = false
    @State private var confirmRemove = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Domain 1: Planning and Preparation").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("Optional. A recording can\u{2019}t show planning, so this comes from your lesson plan.")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
            }

            if let planning = lens.planning, let plan = lens.plan {
                HStack(alignment: .firstTextBaseline) {
                    (Text("Plan: ").fontWeight(.semibold).foregroundColor(AppTheme.forest)
                        + Text(plan.label)
                        + Text(shortDate(plan.attachedAt).map { " · attached \($0)" } ?? "").foregroundColor(AppTheme.textSecondary))
                        .font(.footnote).foregroundStyle(AppTheme.textPrimary)
                    Spacer(minLength: 8)
                    if !locked {
                        Button("Remove plan") { confirmRemove = true }
                            .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                            .disabled(busy)
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))

                ForEach(planning.components) { c in
                    VStack(alignment: .leading, spacing: 8) {
                        RubricComponentHeader(code: c.code, name: c.name)
                        RubricLevelBadge(level: c.level, source: .plan, code: c.code)
                        PlanExcerptList(excerpts: c.excerpts ?? [])
                        if let explanation = c.explanation, !explanation.isEmpty {
                            Text(explanation).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        note(c.code, c.name, c.teacherNote)
                    }
                    .rubricCard()
                }
                picker
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Attach the plan for this lesson to get a suggested level for each Domain 1 component (1a\u{2013}1f), with the words from your plan behind each one. Where the plan says too little, it says so instead of guessing.")
                        .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    Text("Only you see it unless you share this Self Evaluation with your supervisor; the plan then goes with it.")
                        .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    if locked {
                        Text("This report is locked, so a plan can\u{2019}t be attached.")
                            .font(.footnote).foregroundStyle(AppTheme.textSecondary).padding(.top, 4)
                    } else {
                        picker
                    }
                }
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
            }

            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
        }
        .fileImporter(
            isPresented: $importing,
            allowedContentTypes: PlanPicture.importTypes([.pdf, .plainText] + ["docx", "pptx"].compactMap { UTType(filenameExtension: $0) })
        ) { result in
            if case .success(let url) = result {
                Task { await attach { try await AudioCoachingService.attachSelfEvalPlanFile(sessionId: session.id, fileURL: url) } }
            }
        }
        .planPictureSources(showPhotos: $choosingPhoto, showCamera: $takingPhoto) { result in
            switch result {
            case .success(let url):
                Task { await attach { try await AudioCoachingService.attachSelfEvalPlanFile(sessionId: session.id, fileURL: url) } }
            case .failure(let failure):
                error = failure.localizedDescription
            }
        }
        .confirmationDialog("Remove the lesson plan and its Domain 1 levels?", isPresented: $confirmRemove, titleVisibility: .visible) {
            Button("Remove plan", role: .destructive) { Task { await remove() } }
        }
    }

    @ViewBuilder
    private var picker: some View {
        if !locked {
            VStack(alignment: .leading, spacing: 10) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        Menu {
                            PlanSourceMenuItems(onFiles: { importing = true }, onPhotos: { choosingPhoto = true }, onCamera: { takingPhoto = true })
                        } label: {
                            Text(lens.plan != nil ? "Upload a different plan" : "Attach Lesson Plan")
                                .font(.caption.weight(.semibold)).foregroundStyle(.white)
                                .padding(.horizontal, 14).padding(.vertical, 8)
                                .background(busy ? AppTheme.textSecondary : AppTheme.forest, in: Capsule())
                        }
                        pill("Paste it") { mode = mode == .paste ? .closed : .paste }
                        pill("Choose from Planning Coach") { mode = mode == .plans ? .closed : .plans }
                    }
                }
                .disabled(busy)
                Text("A file, or a photo or screenshot of your plan.")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)

                if mode == .paste {
                    TextEditor(text: $text)
                        .frame(minHeight: 130)
                        .padding(6)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(alignment: .topLeading) {
                            if text.isEmpty {
                                Text("Paste your lesson plan: objective, materials, sequence, checks for understanding...")
                                    .font(.footnote).foregroundStyle(AppTheme.textSecondary)
                                    .padding(12).allowsHitTesting(false)
                            }
                        }
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    Button("Read this plan") {
                        let pasted = text
                        Task { await attach { try await AudioCoachingService.attachSelfEvalPlan(sessionId: session.id, text: pasted) } }
                    }
                    .font(.caption.weight(.semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(busy || text.trimmingCharacters(in: .whitespacesAndNewlines).count < 80 ? AppTheme.textSecondary : AppTheme.forest, in: Capsule())
                    .disabled(busy || text.trimmingCharacters(in: .whitespacesAndNewlines).count < 80)
                }

                if mode == .plans {
                    plansList
                }

                ProgressRing(active: busy, estimatedSeconds: 25, label: "Reading your plan for Domain 1")
            }
            .padding(.top, 4)
        }
    }

    @ViewBuilder
    private var plansList: some View {
        if let plans {
            if plans.isEmpty {
                Text("No Planning Coach plans yet.").font(.footnote).foregroundStyle(AppTheme.textSecondary)
            } else {
                VStack(spacing: 0) {
                    ForEach(plans) { p in
                        Button {
                            Task { await attach { try await AudioCoachingService.attachSelfEvalPlan(sessionId: session.id, lessonPlanId: p.id) } }
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.objective ?? p.unitName ?? p.fileName ?? "Untitled plan")
                                    .font(.footnote.weight(.semibold)).foregroundStyle(AppTheme.forest)
                                    .lineLimit(2).multilineTextAlignment(.leading)
                                Text([p.subject, p.gradeLevel.map { "Grade \($0)" }, shortDate(p.createdAt)].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption2).foregroundStyle(AppTheme.textSecondary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 12).padding(.vertical, 9)
                        }
                        .disabled(busy)
                        Divider()
                    }
                }
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
            }
        } else {
            Text("Loading your plans...").font(.footnote).foregroundStyle(AppTheme.textSecondary)
                .task {
                    let list = (try? await AudioCoachingService.allLessonPlans()) ?? []
                    plans = Array(list.prefix(30))
                }
        }
    }

    private func pill(_ title: String, action: @escaping () -> Void) -> some View {
        Button(title, action: action)
            .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
            .padding(.horizontal, 14).padding(.vertical, 8)
            .background(Color.white, in: Capsule())
            .overlay(Capsule().strokeBorder(AppTheme.hairline))
    }

    private func attach(_ call: () async throws -> AudioSessionWithSegments) async {
        busy = true
        error = nil
        do {
            onUpdate(try await call())
            mode = .closed
            text = ""
        } catch {
            self.error = error.localizedDescription.isEmpty ? "Could not read that plan. Please try again." : error.localizedDescription
        }
        busy = false
    }

    private func remove() async {
        busy = true
        error = nil
        do {
            onUpdate(try await AudioCoachingService.removeSelfEvalPlan(sessionId: session.id))
        } catch {
            self.error = error.localizedDescription
        }
        busy = false
    }
}

// MARK: - Share bar and preview

/// The supervisor's feedback, then Share / Preview and share again / Stop
/// sharing. Mirrors the web's SelfEvalShareBar.
struct SelfEvalShareBar: View {
    let sessionId: String

    @State private var state: SelfEvalShareState?
    @State private var busy = false
    @State private var error: String?
    @State private var previewing = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let state {
                if let feedback = state.feedback {
                    // Stays the teacher's to read even after sharing stops.
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Feedback from \(feedback.fromName ?? "your supervisor")\(shortDate(feedback.at).map { " · \($0)" } ?? "")".uppercased())
                            .font(.caption2.weight(.semibold)).foregroundStyle(AppTheme.forest)
                        Text(feedback.text).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(AppTheme.mintTint.opacity(0.5), in: RoundedRectangle(cornerRadius: 18))
                }
                if let name = state.supervisorName {
                    shareCard(name: name, state: state)
                } else {
                    Text("No supervisor is assigned to you yet, so this Self Evaluation can\u{2019}t be shared. Your school sets this up.")
                        .font(.caption).foregroundStyle(AppTheme.textSecondary)
                }
            }
        }
        .task(id: sessionId) {
            state = try? await AudioCoachingService.fetchSelfEvalShare(sessionId: sessionId)
        }
        .sheet(isPresented: $previewing) {
            SupervisorReportPreview(sessionId: sessionId) { shared in
                state = shared
                previewing = false
            }
        }
    }

    private func shareCard(name: String, state: SelfEvalShareState) -> some View {
        let shared = state.sharedAt != nil
        return VStack(alignment: .leading, spacing: 8) {
            Text(shared ? "Shared with \(name)\(shortDate(state.sharedAt).map { " on \($0)" } ?? "")" : "Share with my supervisor")
                .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
            Text(shared
                 ? "\(name) has the report as you sent it. Changes you make now reach them only if you share again."
                 : "Preview the exact report \(name) will receive, then share. It includes your lesson plan and the Content Specialist\u{2019}s notes, never the recording or the transcript.")
                .font(.caption).foregroundStyle(AppTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                Button(shared ? "Preview and share again" : "Preview Supervisor Report") { previewing = true }
                    .font(.footnote.weight(.semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 14).padding(.vertical, 7)
                    .background(AppTheme.forest, in: Capsule())
                if shared {
                    Button(busy ? "Stopping..." : "Stop sharing") { Task { await stop() } }
                        .font(.footnote.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                        .padding(.horizontal, 14).padding(.vertical, 7)
                        .overlay(Capsule().strokeBorder(AppTheme.hairline))
                        .disabled(busy)
                }
            }
            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
    }

    private func stop() async {
        busy = true
        error = nil
        do {
            state = try await AudioCoachingService.setSelfEvalShare(sessionId: sessionId, share: false)
        } catch {
            self.error = error.localizedDescription.isEmpty ? "Could not stop sharing. Please try again." : error.localizedDescription
        }
        busy = false
    }
}

/// The exact report the supervisor will receive, with About This Lesson to
/// edit and the teacher's one optional question, then Share.
private struct SupervisorReportPreview: View {
    let sessionId: String
    let onShared: (SelfEvalShareState) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var data: SelfEvalPreview?
    @State private var loadError: String?
    @State private var reload = 0
    @State private var editingAbout = false
    @State private var aboutDraft = ""
    // Not sent with the preview request: it changes nothing in the report
    // body, so typing it shouldn't rebuild the preview.
    @State private var question = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    (Text("To: ") + Text(data?.supervisorName ?? "...").fontWeight(.semibold).foregroundColor(AppTheme.textPrimary)
                        + Text(" · the report they\u{2019}ll receive. Their copy also lists the Content Specialist\u{2019}s notes."))
                        .font(.footnote).foregroundStyle(AppTheme.textSecondary)

                    VStack(alignment: .leading, spacing: 6) {
                        Text("What would you like feedback on? (optional)")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                        TextField("e.g. I tried more \u{201C}why\u{201D} questions this time. Did the discussion part work?", text: $question, axis: .vertical)
                            .lineLimit(2...5)
                            .font(.subheadline)
                            .padding(10)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                            .onChange(of: question) { _, v in if v.count > 500 { question = String(v.prefix(500)) } }
                        Text("\(data?.supervisorName ?? "Your supervisor") sees this first, above the report.")
                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    .padding(14)
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))

                    if let loadError {
                        Text(loadError).font(.footnote).foregroundStyle(AppTheme.terracotta600)
                    }
                    if let report = data?.report {
                        SelfEvalReportView(
                            report: report,
                            teacherPreview: true,
                            aboutActions: aboutActions(report),
                            aboutBody: editingAbout ? aboutEditor : nil,
                            aboutMissing: aboutMissing
                        )
                    } else if loadError == nil {
                        ProgressRing(active: true, estimatedSeconds: 15, label: "Writing About This Lesson and building your report")
                    }
                }
                .padding()
            }
            .background(AppTheme.background)
            .navigationTitle("Preview Supervisor Report")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                }
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 6) {
                    if let error {
                        Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
                    }
                    Button {
                        Task { await share() }
                    } label: {
                        Text(busy ? "Sharing..." : "Share with My Supervisor")
                            .font(.subheadline.weight(.semibold)).foregroundStyle(.white)
                            .frame(maxWidth: .infinity).padding(.vertical, 12)
                            .background(busy || data == nil || editingAbout ? AppTheme.textSecondary : AppTheme.forest, in: Capsule())
                    }
                    .disabled(busy || data == nil || editingAbout)
                    Text("You can stop sharing at any time.").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                }
                .padding(.horizontal).padding(.vertical, 10)
                .background(AppTheme.card)
            }
            .task(id: reload) { await load() }
        }
    }

    @ViewBuilder
    private func aboutActions(_ report: SharedSelfEvalReport) -> some View {
        if let about = report.about, !editingAbout {
            HStack(spacing: 12) {
                Button("Edit") {
                    aboutDraft = about.text
                    editingAbout = true
                }
                .foregroundStyle(AppTheme.forest)
                Button("Write it again") { Task { await saveAbout("") } }
                    .foregroundStyle(AppTheme.textSecondary)
                    .disabled(busy)
            }
            .font(.caption.weight(.semibold))
        }
    }

    private var aboutEditor: some View {
        VStack(alignment: .leading, spacing: 8) {
            TextEditor(text: $aboutDraft)
                .frame(minHeight: 140)
                .padding(6)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                .onChange(of: aboutDraft) { _, v in if v.count > 1500 { aboutDraft = String(v.prefix(1500)) } }
            HStack(spacing: 8) {
                Button("Save") { Task { await saveAbout(aboutDraft) } }
                    .font(.caption.weight(.semibold)).foregroundStyle(.white)
                    .padding(.horizontal, 14).padding(.vertical, 7)
                    .background(busy || aboutDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? AppTheme.textSecondary : AppTheme.forest, in: Capsule())
                    .disabled(busy || aboutDraft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                Button("Cancel") { editingAbout = false }
                    .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
            }
        }
    }

    private var aboutMissing: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("\(data?.aboutError ?? "About This Lesson could not be written.") The report can be shared without it.")
                .font(.footnote).foregroundStyle(AppTheme.textSecondary)
            Button("Try again") { reload += 1 }
                .font(.footnote.weight(.semibold)).foregroundStyle(AppTheme.forest)
        }
    }

    private func load() async {
        loadError = nil
        do {
            data = try await AudioCoachingService.previewSelfEvalReport(sessionId: sessionId)
        } catch {
            loadError = error.localizedDescription.isEmpty ? "Could not build the preview." : error.localizedDescription
        }
    }

    private func saveAbout(_ text: String) async {
        busy = true
        error = nil
        do {
            try await AudioCoachingService.saveSelfEvalAbout(sessionId: sessionId, text: text)
            editingAbout = false
            if text.isEmpty { data = nil }
            reload += 1
        } catch {
            self.error = error.localizedDescription.isEmpty ? "Could not save About This Lesson." : error.localizedDescription
        }
        busy = false
    }

    private func share() async {
        busy = true
        error = nil
        do {
            let q = question.trimmingCharacters(in: .whitespacesAndNewlines)
            onShared(try await AudioCoachingService.setSelfEvalShare(sessionId: sessionId, share: true, feedbackRequest: q.isEmpty ? nil : q))
        } catch {
            self.error = error.localizedDescription.isEmpty ? "Could not share. Please try again." : error.localizedDescription
            busy = false
        }
    }
}
