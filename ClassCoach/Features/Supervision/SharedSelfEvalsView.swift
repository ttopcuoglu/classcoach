import SwiftUI

// The supervisor's Self Evaluations (web pages/evaluations/Workspace.tsx
// SelfEvaluationsView, with WORKSPACE_VIEWS_ON off, and pages/Evaluations.tsx
// for one evaluation). Every teacher who has shared a Self Evaluation with me,
// and each one's shares from the start. A share is New until I open it, and I
// can tick one Reviewed for myself. Overview, My Teachers and Reports are
// switched off on the web and are not ported.

@MainActor
final class SharedSelfEvalsStore: ObservableObject {
    @Published var data: SupervisorWorkspace?
    @Published var error: String?
    /// The checkmarks, changed here at once and saved behind.
    @Published var reviewed: [String: Bool] = [:]
    /// A principal sees every teacher at the school, sharers first; a
    /// supervisor only those who have shared with them (web, 2026-12-03).
    /// The server sends a principal every teacher, but only what was shared
    /// with them directly.
    var allTeachers = false

    struct Sharer: Identifiable {
        var id: String { teacher.teacherId }
        let teacher: SupervisorWorkspaceTeacher
        let shares: [SharedSelfEvalSummary]
        let fresh: Int
    }

    func load() async {
        do {
            data = try await PlanReviewService.workspace()
            error = nil
        } catch {
            if data == nil { self.error = error.localizedDescription.isEmpty ? "Could not load your workspace." : error.localizedDescription }
        }
    }

    func isReviewed(_ s: SharedSelfEvalSummary) -> Bool { reviewed[s.sessionId] ?? (s.reviewed ?? false) }

    func setReviewed(_ s: SharedSelfEvalSummary, _ on: Bool) {
        reviewed[s.sessionId] = on
        Task {
            do {
                _ = try await PlanReviewService.setReviewed(s.sessionId, reviewed: on)
            } catch {
                reviewed[s.sessionId] = !on
            }
        }
    }

    /// Opening a share clears New locally until the next load.
    func markSeen(_ sessionId: String) {
        guard let d = data, let shares = d.shares else { return }
        data = SupervisorWorkspace(teachers: d.teachers, shares: shares.map { s in
            s.sessionId == sessionId
                ? SharedSelfEvalSummary(sessionId: s.sessionId, teacherId: s.teacherId, teacherName: s.teacherName, lessonTitle: s.lessonTitle, classSubject: s.classSubject, period: s.period, gradeLevel: s.gradeLevel, sessionDate: s.sessionDate, sharedAt: s.sharedAt, status: s.status, isNew: false, reviewed: s.reviewed, hasPlanning: s.hasPlanning)
                : s
        })
    }

    private static func sharedTime(_ s: SharedSelfEvalSummary) -> Double {
        SupervisionFormat.date(s.sharedAt)?.timeIntervalSince1970 ?? 0
    }

    var sharers: [Sharer] {
        guard let d = data else { return [] }
        let shares = d.shares ?? []
        return (d.teachers ?? [])
            .map { t in
                let mine = shares.filter { $0.teacherId == t.teacherId }.sorted { Self.sharedTime($0) > Self.sharedTime($1) }
                return Sharer(teacher: t, shares: mine, fresh: mine.filter { $0.isNew == true }.count)
            }
            .filter { allTeachers || !$0.shares.isEmpty }
            .sorted { a, b in
                if a.fresh != b.fresh { return a.fresh > b.fresh }
                if let x = a.shares.first, let y = b.shares.first { return Self.sharedTime(x) > Self.sharedTime(y) }
                if a.shares.isEmpty != b.shares.isEmpty { return !a.shares.isEmpty }
                return a.teacher.teacherName.localizedCaseInsensitiveCompare(b.teacher.teacherName) == .orderedAscending
            }
    }
}

private struct NewBadge: View {
    var text = "NEW"
    var body: some View {
        Text(text).font(.caption2.weight(.bold)).foregroundStyle(AppTheme.forest)
            .padding(.horizontal, 8).padding(.vertical, 3)
            .background(AppTheme.gold, in: Capsule())
    }
}

/// A row that is New gets a gold edge and tint, like the web's border-l-gold.
private extension View {
    func freshRow(_ fresh: Bool) -> some View {
        background(fresh ? AppTheme.goldTint.opacity(0.3) : Color.clear)
            .overlay(alignment: .leading) {
                if fresh { Rectangle().fill(AppTheme.gold).frame(width: 4) }
            }
    }
}

private struct PrivacyFooterLine: View {
    var body: some View {
        Label("Based on teacher-selected, shared evaluations.", systemImage: "lock")
            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
    }
}

// MARK: - Every teacher who has shared

/// Supervisor: Self Evaluations teachers shared, by teacher (root of its tab).
/// No NavigationStack of its own.
struct SharedSelfEvalsView: View {
    @StateObject private var store = SharedSelfEvalsStore()
    @EnvironmentObject private var authManager: AuthManager

    private var allTeachers: Bool { authManager.currentUser?.role == "org_admin" }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(allTeachers
                     ? "Every teacher at your school. Open one to see the Self Evaluations they have shared with you."
                     : "Teachers who have shared a Self Evaluation with you. Open one to see everything they have shared.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                if let error = store.error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                }
                if store.data == nil && store.error == nil {
                    ProgressView("Loading...").frame(maxWidth: .infinity).padding(.top, 20)
                }
                if store.data != nil {
                    let sharers = store.sharers
                    if sharers.isEmpty {
                        Text("No teacher has shared a Self Evaluation with you yet. When one does, they appear here.")
                            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                            .padding(18)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
                    } else {
                        VStack(spacing: 0) {
                            ForEach(sharers) { s in
                                NavigationLink {
                                    TeacherSharesView(store: store, teacherId: s.teacher.teacherId)
                                } label: {
                                    sharerRow(s)
                                }
                                .buttonStyle(.plain)
                                if s.id != sharers.last?.id { Divider().overlay(AppTheme.hairline) }
                            }
                        }
                        .background(AppTheme.card)
                        .clipShape(RoundedRectangle(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                    }
                    PrivacyFooterLine()
                }
            }
            .padding(16)
        }
        .clearsFloatingTabBar()
        .background(AppTheme.background)
        .navigationTitle("Self Evaluations")
        .task {
            store.allTeachers = allTeachers
            await store.load()
        }
        .refreshable { await store.load() }
        .onAppear { if store.data != nil { Task { await store.load() } } }
    }

    private func sharerRow(_ s: SharedSelfEvalsStore.Sharer) -> some View {
        let doneCount = s.shares.filter { store.isReviewed($0) }.count
        let meta = [
            SupervisionFormat.teacherMeta(subjects: s.teacher.subjects, gradeLevels: s.teacher.gradeLevels),
            s.shares.isEmpty ? "Nothing shared with you yet" : "\(s.shares.count) shared",
            s.shares.isEmpty ? nil : SupervisionFormat.short(s.shares.first?.sharedAt).map { "latest \($0)" },
            doneCount > 0 ? "\(doneCount) reviewed" : nil,
        ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return HStack(spacing: 12) {
            Text(SupervisionFormat.initials(s.teacher.teacherName))
                .font(.subheadline.weight(.bold)).foregroundStyle(AppTheme.forest)
                .frame(width: 44, height: 44)
                .background(AppTheme.mintTint.opacity(0.5), in: RoundedRectangle(cornerRadius: 12))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(s.teacher.teacherName)
                    .font(.subheadline.weight(s.fresh > 0 ? .bold : .semibold)).foregroundStyle(AppTheme.textPrimary)
                Text(meta).font(.caption).foregroundStyle(AppTheme.textSecondary).multilineTextAlignment(.leading)
            }
            Spacer(minLength: 6)
            if s.fresh > 0 { NewBadge(text: "\(s.fresh) new") }
            Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .contentShape(Rectangle())
        .freshRow(s.fresh > 0)
    }
}

// MARK: - One teacher's shares

private struct TeacherSharesView: View {
    @ObservedObject var store: SharedSelfEvalsStore
    let teacherId: String

    var body: some View {
        let picked = store.sharers.first { $0.teacher.teacherId == teacherId }
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let picked {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(picked.teacher.teacherName).font(.heading(.title2)).foregroundStyle(AppTheme.forest)
                        let tm = SupervisionFormat.teacherMeta(subjects: picked.teacher.subjects, gradeLevels: picked.teacher.gradeLevels)
                        let n = picked.shares.count
                        Text("\(tm.isEmpty ? "" : "\(tm). ")\(n) Self \(n == 1 ? "Evaluation" : "Evaluations") shared with you, newest first.")
                            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    }
                    if picked.shares.isEmpty {
                        Text("\(picked.teacher.teacherName) hasn\u{2019}t shared a Self Evaluation with you. You can still observe their lessons or review a lesson plan.")
                            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                            .padding(18)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
                    } else {
                    VStack(spacing: 0) {
                        ForEach(picked.shares) { s in
                            shareRow(s)
                            if s.id != picked.shares.last?.id { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                    .background(AppTheme.card)
                    .clipShape(RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                    }
                    PrivacyFooterLine()
                } else {
                    Text("Nothing shared by this teacher right now.")
                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                }
            }
            .padding(16)
        }
        .clearsFloatingTabBar()
        .background(AppTheme.background)
        .navigationTitle("Self Evaluations")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func shareRow(_ s: SharedSelfEvalSummary) -> some View {
        let fresh = s.isNew == true
        let meta = [
            SupervisionFormat.short(s.sessionDate).map { "Taught \($0)" },
            SupervisionFormat.short(s.sharedAt).map { "shared \($0)" },
            s.hasPlanning == true ? "Domains I\u{2013}III" : "Domains II\u{2013}III",
        ].compactMap { $0 }.joined(separator: " · ")
        return VStack(alignment: .leading, spacing: 10) {
            NavigationLink {
                SharedSelfEvalDetailView(sessionId: s.sessionId) { store.markSeen(s.sessionId) }
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(s.lessonTitle ?? "Lesson")
                                .font(.subheadline.weight(fresh ? .semibold : .regular)).foregroundStyle(AppTheme.textPrimary)
                                .multilineTextAlignment(.leading)
                            if fresh { NewBadge() }
                        }
                        Text(meta).font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    Spacer(minLength: 6)
                    Text("Open").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(AppTheme.hairline))
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Toggle(isOn: Binding(get: { store.isReviewed(s) }, set: { store.setReviewed(s, $0) })) {
                Text("Reviewed").font(.subheadline).foregroundStyle(AppTheme.textPrimary)
            }
            .toggleStyle(ReviewedCheckboxStyle())
        }
        .padding(.horizontal, 16).padding(.vertical, 14)
        .freshRow(fresh)
    }
}

private struct ReviewedCheckboxStyle: ToggleStyle {
    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            HStack(spacing: 8) {
                Image(systemName: configuration.isOn ? "checkmark.square.fill" : "square")
                    .foregroundStyle(configuration.isOn ? AppTheme.forest : AppTheme.textSecondary)
                configuration.label
            }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(configuration.isOn ? .isSelected : [])
    }
}

// MARK: - One shared evaluation

struct SharedSelfEvalDetailView: View {
    let sessionId: String
    var onOpened: () -> Void = {}
    @State private var data: SharedSelfEvalDetail?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                } else if let data {
                    header(data)
                    caveat(data)
                    if let ask = data.report.feedbackRequest, !ask.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("\(data.teacherName) would like feedback on".uppercased())
                                .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                            Text(ask).font(.body).foregroundStyle(AppTheme.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(AppTheme.goldTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.gold.opacity(0.5)))
                    }
                    SelfEvalFeedbackCard(data: data) { feedback, at in
                        self.data?.feedback = feedback
                        self.data?.feedbackAt = at
                    }
                    SelfEvalReportView(report: data.report)
                } else {
                    ProgressView("Loading...").frame(maxWidth: .infinity).padding(.top, 20)
                }
            }
            .padding(16)
        }
        .clearsFloatingTabBar()
        .background(AppTheme.background)
        .navigationTitle(data?.lessonTitle ?? "Self Evaluation")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            guard data == nil else { return }
            do {
                data = try await PlanReviewService.sharedSelfEval(sessionId)
                onOpened()
            } catch {
                let msg = error.localizedDescription
                self.error = msg.isEmpty ? "This Self Evaluation is not shared with you." : msg
            }
        }
    }

    private func header(_ d: SharedSelfEvalDetail) -> some View {
        let meta = [d.teacherName, d.classSubject, SupervisionFormat.gradeLabel(d.gradeLevel)]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        var blurb = meta
        if let taught = SupervisionFormat.short(d.sessionDate, withYear: true) { blurb += " · \(taught)." }
        if let shared = SupervisionFormat.short(d.sharedAt, withYear: true) { blurb += " Shared \(shared)." }
        return VStack(alignment: .leading, spacing: 4) {
            Text(d.lessonTitle ?? "Self Evaluation").font(.heading(.title2)).foregroundStyle(AppTheme.forest)
            Text(blurb).font(.subheadline).foregroundStyle(AppTheme.textSecondary)
        }
    }

    private func caveat(_ d: SharedSelfEvalDetail) -> some View {
        let framework = d.report.frameworkName.map { "\($0). " } ?? ""
        let plan = d.report.planning != nil ? " Domain 1 levels are suggested from the lesson plan as written." : ""
        return Text("\(framework)The report as the teacher previewed and sent it. Levels for Domains 2 and 3 are estimates from one lesson\u{2019}s audio, which can\u{2019}t see the room or student work; \u{201C}not enough evidence\u{201D} only means audio couldn\u{2019}t show it, not that it didn\u{2019}t happen.\(plan) The teacher\u{2019}s notes are shown with the levels.")
            .font(.caption).foregroundStyle(AppTheme.textSecondary)
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
    }
}

/// The supervisor's written feedback, which the teacher sees on their own
/// Self Evaluation tab. One per lesson; editing replaces it, clearing removes it.
private struct SelfEvalFeedbackCard: View {
    let data: SharedSelfEvalDetail
    let onSaved: (String?, String?) -> Void
    @State private var editing = false
    @State private var draft = ""
    @State private var saving = false
    @State private var error: String?
    @State private var confirmRemove = false
    @State private var started = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Your feedback to \(data.teacherName)").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
            if editing {
                TextEditor(text: $draft)
                    .frame(minHeight: 110)
                    .scrollContentBackground(.hidden)
                    .padding(8)
                    .background(AppTheme.cream.opacity(0.4), in: RoundedRectangle(cornerRadius: 12))
                    .overlay(alignment: .topLeading) {
                        if draft.isEmpty {
                            Text("What stood out, a question for your next conversation, or one thing to try. The teacher sees this on their Self Evaluation.")
                                .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                                .padding(.horizontal, 13).padding(.vertical, 16).allowsHitTesting(false)
                        }
                    }
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    .onChange(of: draft) { _, v in if v.count > 2000 { draft = String(v.prefix(2000)) } }
                HStack(spacing: 10) {
                    Button {
                        Task { await save(draft) }
                    } label: {
                        Text(saving ? "Sending..." : (data.feedback != nil ? "Update feedback" : "Send feedback"))
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(saving || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? AppTheme.textSecondary : AppTheme.cream)
                            .padding(.horizontal, 16).padding(.vertical, 9)
                            .background(saving || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? AppTheme.hairline : AppTheme.forest, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(saving || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    if data.feedback != nil {
                        Button("Cancel") {
                            draft = data.feedback ?? ""
                            editing = false
                        }
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                        .disabled(saving)
                    }
                }
            } else {
                Text(data.feedback ?? "").font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 14) {
                    if let at = SupervisionFormat.short(data.feedbackAt, withYear: true) {
                        Text("Sent \(at)").font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    Button("Edit") { editing = true }
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
                    Button("Remove") { confirmRemove = true }
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                        .disabled(saving)
                }
            }
            if let error {
                Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
        .onAppear {
            guard !started else { return }
            started = true
            editing = data.feedback == nil
            draft = data.feedback ?? ""
        }
        .alert("Remove your feedback?", isPresented: $confirmRemove) {
            Button("Remove", role: .destructive) { Task { await save("") } }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Remove your feedback? The teacher will no longer see it.")
        }
    }

    private func save(_ text: String) async {
        saving = true
        error = nil
        do {
            let saved = try await PlanReviewService.saveFeedback(data.sessionId, feedback: text)
            onSaved(saved.feedback, saved.feedbackAt)
            draft = saved.feedback ?? ""
            editing = saved.feedback == nil
        } catch {
            let msg = error.localizedDescription
            self.error = msg.isEmpty ? "Could not save your feedback." : msg
        }
        saving = false
    }
}
