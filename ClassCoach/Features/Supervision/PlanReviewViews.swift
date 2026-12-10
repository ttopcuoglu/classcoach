import SwiftUI
import UniformTypeIdentifiers

// Lesson Plan Eval, the supervisor's side (web pages/planReviews/
// PlanReviewPages.tsx): a supervisor picks a teacher, uploads or pastes the
// plan, and Wivoza writes a draft (Domain 1 with quotes, the school's lesson
// plan format, strengths, next steps). The supervisor sets the levels, adds
// comments and sends it.

private enum PlanReviewStatusChip {
    static func label(_ status: String?) -> String {
        switch status {
        case "pending", "generating": return "Preparing"
        case "draft": return "Draft"
        case "failed": return "Needs a retry"
        case "sent": return "Sent"
        default: return (status ?? "").capitalized
        }
    }

    static func colors(_ status: String?) -> (fg: Color, bg: Color) {
        switch status {
        case "pending", "generating": return (AppTheme.terracotta600, AppTheme.goldTint)
        case "draft": return (AppTheme.forest, AppTheme.mintTint.opacity(0.7))
        case "failed": return (AppTheme.terracotta600, AppTheme.terracotta.opacity(0.15))
        case "sent": return (AppTheme.cream, AppTheme.forest)
        default: return (AppTheme.textSecondary, AppTheme.surface)
        }
    }

    @ViewBuilder
    static func view(_ status: String?) -> some View {
        let c = colors(status)
        Text(label(status))
            .font(.caption.weight(.semibold)).foregroundStyle(c.fg)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(c.bg, in: Capsule())
    }
}

/// Shared look for the cards on these screens.
private extension View {
    func planCard(_ background: Color = AppTheme.card, border: Color = AppTheme.hairline) -> some View {
        padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(background, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(border))
    }
}

private struct PrimaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(enabled ? AppTheme.cream : AppTheme.textSecondary)
            .padding(.horizontal, 18).padding(.vertical, 11)
            .background(enabled ? AppTheme.forest.opacity(configuration.isPressed ? 0.85 : 1) : AppTheme.hairline, in: RoundedRectangle(cornerRadius: 12))
    }
}

private struct SecondaryButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(AppTheme.forest)
            .padding(.horizontal, 16).padding(.vertical, 11)
            .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(configuration.isPressed ? AppTheme.forest : AppTheme.hairline))
            .opacity(enabled ? 1 : 0.5)
    }
}

// MARK: - The list

/// Supervisor: Lesson Plan Eval list (root of its tab). No NavigationStack of
/// its own; the caller provides one.
struct PlanReviewsListView: View {
    @State private var rows: [PlanReviewSummary]?
    @State private var error: String?
    @State private var newOpen = false
    @State private var opened: String?
    @State private var toDelete: PlanReviewSummary?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Review a teacher's lesson plan. Wivoza reads it through Danielson Domain 1 and your school's lesson plan format; you set the levels and send it.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)

                Button("Review a Lesson Plan") { newOpen = true }
                    .buttonStyle(PrimaryButtonStyle())

                if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                }
                if rows == nil && error == nil {
                    ProgressView("Loading...").frame(maxWidth: .infinity).padding(.top, 20)
                }
                if let rows, rows.isEmpty {
                    Text("No lesson plan reviews yet.")
                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                        .padding(18)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
                }
                if let rows, !rows.isEmpty {
                    VStack(spacing: 0) {
                        ForEach(rows) { r in
                            row(r)
                            if r.id != rows.last?.id { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                }
            }
            .padding(16)
        }
        .clearsFloatingTabBar()
        .background(AppTheme.background)
        .navigationTitle("Lesson Plan Eval")
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $newOpen) {
            NavigationStack {
                NewPlanReviewView { created in
                    newOpen = false
                    Task {
                        await load()
                        opened = created.id
                    }
                }
            }
        }
        .navigationDestination(isPresented: Binding(get: { opened != nil }, set: { if !$0 { opened = nil } })) {
            if let opened {
                PlanReviewFlowView(id: opened, onDeleted: { Task { await load() } })
            }
        }
        .alert(
            "Delete this review?",
            isPresented: Binding(get: { toDelete != nil }, set: { if !$0 { toDelete = nil } }),
            presenting: toDelete
        ) { r in
            Button("Delete", role: .destructive) { Task { await delete(r) } }
            Button("Cancel", role: .cancel) {}
        } message: { r in
            Text(r.sentAt != nil
                 ? "Delete the review sent to \(r.teacherName)? It will also disappear from their page. This can\u{2019}t be undone."
                 : "Delete the review for \(r.teacherName)? This can\u{2019}t be undone.")
        }
    }

    private func row(_ r: PlanReviewSummary) -> some View {
        HStack(spacing: 8) {
            Button {
                opened = r.id
            } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(r.teacherName).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                        let meta = [r.lessonTitle, r.planLabel, SupervisionFormat.short(r.createdAt, withYear: true)]
                            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                        if !meta.isEmpty {
                            Text(meta).font(.caption).foregroundStyle(AppTheme.textSecondary).multilineTextAlignment(.leading)
                        }
                    }
                    Spacer(minLength: 6)
                    PlanReviewStatusChip.view(r.status)
                }
                .padding(.leading, 16).padding(.vertical, 14)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Button("Delete") { toDelete = r }
                .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                .padding(.horizontal, 10).padding(.vertical, 8)
                .accessibilityLabel("Delete the review for \(r.teacherName)")
        }
        .padding(.trailing, 8)
    }

    private func load() async {
        do {
            rows = try await PlanReviewService.list()
            error = nil
        } catch {
            if rows == nil { self.error = error.localizedDescription }
        }
    }

    private func delete(_ r: PlanReviewSummary) async {
        do {
            try await PlanReviewService.delete(r.id)
            rows?.removeAll { $0.id == r.id }
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - The Teacher box

/// A teacher picked from the school, or a typed name (`id` nil).
struct PlanReviewTeacherPick: Equatable {
    var id: String?
    var name: String
    var subject: String?
    var gradeLevel: String?
}

/// Type a name or email and teachers at the supervisor's school appear (their
/// own teachers first); a name not in Wivoza can be typed too. Mirrors
/// web/src/components/SchoolTeacherBox.tsx.
struct PlanReviewTeacherBox: View {
    @Binding var value: PlanReviewTeacherPick
    /// Hides the "not linked" help, for the Link teacher card.
    var linkOnly = false
    @State private var query = ""
    @State private var options: [PlanReviewTeacherOption] = []
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            TextField("Type a name or email", text: Binding(
                get: { value.name },
                set: { new in
                    if new != value.name {
                        value = PlanReviewTeacherPick(id: nil, name: new)
                        query = new.trimmingCharacters(in: .whitespacesAndNewlines)
                    }
                }
            ))
            .textInputAutocapitalization(.words)
            .autocorrectionDisabled()
            .focused($focused)
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(focused ? AppTheme.forest : AppTheme.hairline))

            if focused && !options.isEmpty {
                VStack(spacing: 0) {
                    ForEach(options) { t in
                        Button {
                            value = PlanReviewTeacherPick(id: t.id, name: t.name, subject: t.subject, gradeLevel: t.gradeLevel)
                            focused = false
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(t.name).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                                    if t.mine == true {
                                        Text("Your teacher").font(.caption).foregroundStyle(AppTheme.forest)
                                    }
                                }
                                let meta = [t.email, t.subject, SupervisionFormat.gradeLabel(t.gradeLevel)]
                                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                                if !meta.isEmpty {
                                    Text(meta).font(.caption).foregroundStyle(AppTheme.textSecondary)
                                }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.horizontal, 14).padding(.vertical, 9)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        if t.id != options.last?.id { Divider().overlay(AppTheme.hairline) }
                    }
                }
                .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
            }

            Text(helpText).font(.caption).foregroundStyle(AppTheme.textSecondary)
        }
        .onChange(of: focused) { _, now in
            if now { query = value.id != nil ? "" : value.name.trimmingCharacters(in: .whitespacesAndNewlines) }
        }
        .task(id: "\(focused)|\(query)") {
            guard focused else { return }
            try? await Task.sleep(nanoseconds: 180_000_000)
            if Task.isCancelled { return }
            let found = (try? await PlanReviewService.findTeachers(query)) ?? []
            if !Task.isCancelled { options = found }
        }
    }

    private var helpText: String {
        if value.id != nil { return "From your school. They can receive the report in Wivoza." }
        if !value.name.trimmingCharacters(in: .whitespaces).isEmpty && !linkOnly {
            return "Not linked to a Wivoza account. You can still observe; choose them from the list before sending."
        }
        return "Teachers at your school appear as you type."
    }
}

// MARK: - A new review

private let planReviewGrades = ["6", "7", "8", "9", "10", "11", "12"]

struct NewPlanReviewView: View {
    let onCreated: (PlanReview) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var teacher = PlanReviewTeacherPick(id: nil, name: "")
    @State private var lesson = ""
    @State private var grade = ""
    @State private var file: PlanReviewService.PlanFile?
    @State private var pasted = ""
    @State private var upload = true
    @State private var importerOpen = false
    @State private var choosingPhoto = false
    @State private var takingPhoto = false
    @State private var busy = false
    @State private var error: String?

    private var hasPlan: Bool {
        upload ? file != nil : pasted.trimmingCharacters(in: .whitespacesAndNewlines).count >= 80
    }

    private var importTypes: [UTType] {
        var types: [UTType] = [.pdf, .plainText, .rtf]
        for ext in ["doc", "docx", "pptx", "odt"] {
            if let t = UTType(filenameExtension: ext) { types.append(t) }
        }
        return PlanPicture.importTypes(types)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("Who wrote it, and the plan itself. Only the plan's text is kept, never the file.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)

                VStack(alignment: .leading, spacing: 18) {
                    field("Teacher") {
                        PlanReviewTeacherBox(value: $teacher)
                    }
                    field("Subject/Lesson", optional: true) {
                        TextField("For example: Science, chemical reactions", text: $lesson)
                            .padding(.horizontal, 14).padding(.vertical, 11)
                            .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    }
                    field("Grade", optional: true) {
                        Menu {
                            Button("Choose a grade") { grade = "" }
                            ForEach(planReviewGrades, id: \.self) { g in
                                Button("Grade \(g)") { grade = g }
                            }
                        } label: {
                            HStack {
                                Text(grade.isEmpty ? "Choose a grade" : "Grade \(grade)")
                                    .foregroundStyle(grade.isEmpty ? AppTheme.textSecondary : AppTheme.textPrimary)
                                Spacer()
                                Image(systemName: "chevron.up.chevron.down").font(.caption).foregroundStyle(AppTheme.textSecondary)
                            }
                            .padding(.horizontal, 14).padding(.vertical, 11)
                            .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                        }
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Lesson plan").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                        HStack(spacing: 8) {
                            modeButton("Upload a file or photo", on: upload) { upload = true }
                            modeButton("Paste it", on: !upload) { upload = false }
                        }
                        if upload {
                            Menu {
                                PlanSourceMenuItems(onFiles: { importerOpen = true }, onPhotos: { choosingPhoto = true }, onCamera: { takingPhoto = true })
                            } label: {
                                Text(file?.filename ?? "Choose a file or photo (PDF, Word, PowerPoint, picture)")
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(AppTheme.forest)
                                    .multilineTextAlignment(.leading)
                                    .padding(.horizontal, 16).padding(.vertical, 11)
                                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                            }
                        } else {
                            TextEditor(text: $pasted)
                                .frame(minHeight: 180)
                                .scrollContentBackground(.hidden)
                                .padding(8)
                                .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                                .overlay(alignment: .topLeading) {
                                    if pasted.isEmpty {
                                        Text("Paste the lesson plan").foregroundStyle(AppTheme.textSecondary)
                                            .padding(.horizontal, 13).padding(.vertical, 16).allowsHitTesting(false)
                                    }
                                }
                                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                        }
                    }
                    if let error {
                        Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                    }
                    VStack(alignment: .leading, spacing: 8) {
                        Button(busy ? "Reading the plan..." : "Review the plan") { Task { await submit() } }
                            .buttonStyle(PrimaryButtonStyle())
                            .disabled(busy || teacher.name.trimmingCharacters(in: .whitespaces).isEmpty || !hasPlan)
                        if teacher.name.trimmingCharacters(in: .whitespaces).isEmpty {
                            Text("Add the teacher first.").font(.caption).foregroundStyle(AppTheme.textSecondary)
                        }
                    }
                }
                .planCard()
            }
            .padding(16)
        }
        .background(AppTheme.background)
        .navigationTitle("Review a Lesson Plan")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
        }
        .onChange(of: teacher) { _, t in
            guard t.id != nil else { return }
            if lesson.trimmingCharacters(in: .whitespaces).isEmpty, let s = t.subject, !s.isEmpty { lesson = s }
            if grade.isEmpty, let g = SupervisionFormat.gradeNumber(t.gradeLevel), planReviewGrades.contains(g) { grade = g }
        }
        .fileImporter(isPresented: $importerOpen, allowedContentTypes: importTypes) { result in
            guard case .success(let url) = result else { return }
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            useFile(url)
        }
        .planPictureSources(showPhotos: $choosingPhoto, showCamera: $takingPhoto) { result in
            switch result {
            case .success(let url): useFile(url)
            case .failure(let failure): error = failure.localizedDescription
            }
        }
    }

    /// A picked file, or a picture of the plan (sent as a JPEG).
    private func useFile(_ url: URL) {
        if let picked = try? PlanPicture.uploadable(url) {
            file = PlanReviewService.PlanFile(data: picked.data, filename: picked.filename)
            error = nil
        } else {
            error = PlanPicture.isPicture(url) ? PlanPicture.unreadable : "Could not read that file. Please try pasting the plan instead."
        }
    }

    private func field<Content: View>(_ title: String, optional: Bool = false, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            (Text(title).font(.subheadline.weight(.semibold)).foregroundColor(AppTheme.forest)
             + Text(optional ? " (optional)" : "").font(.subheadline).foregroundColor(AppTheme.textSecondary))
            content()
        }
    }

    private func modeButton(_ title: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(on ? AppTheme.cream : AppTheme.forest)
                .padding(.horizontal, 14).padding(.vertical, 8)
                .background(on ? AppTheme.forest : AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? .clear : AppTheme.hairline))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func submit() async {
        busy = true
        error = nil
        do {
            let r = try await PlanReviewService.create(
                teacherId: teacher.id,
                teacherName: teacher.name.trimmingCharacters(in: .whitespacesAndNewlines),
                lessonTitle: lesson.trimmingCharacters(in: .whitespacesAndNewlines),
                gradeLevel: grade,
                file: upload ? file : nil,
                text: upload ? nil : pasted
            )
            onCreated(r)
        } catch {
            self.error = error.localizedDescription
            busy = false
        }
    }
}

// MARK: - One review, whatever step it is at

struct PlanReviewFlowView: View {
    let id: String
    var onDeleted: () -> Void = {}
    @Environment(\.dismiss) private var dismiss
    @State private var review: PlanReview?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let review {
                    header(review)
                    content(review)
                } else if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                } else {
                    ProgressView("Loading...").frame(maxWidth: .infinity).padding(.top, 20)
                }
            }
            .padding(16)
        }
        .clearsFloatingTabBar()
        .background(AppTheme.background)
        .navigationTitle(review?.teacherName ?? "Lesson Plan")
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
        // While the draft is being written, look again every 3 seconds.
        .task(id: review?.isPreparing ?? false) {
            guard review?.isPreparing == true else { return }
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_000_000_000)
                if Task.isCancelled { return }
                await reload()
            }
        }
    }

    private func header(_ r: PlanReview) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(r.teacherName).font(.heading(.title2)).foregroundStyle(AppTheme.forest)
            let blurb = [
                SupervisionFormat.planReviewHeading(teacherName: nil, lessonTitle: r.lessonTitle, gradeLevel: r.gradeLevel, createdAt: r.createdAt),
                r.planLabel,
            ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
            Text(blurb).font(.subheadline).foregroundStyle(AppTheme.textSecondary)
        }
    }

    @ViewBuilder
    private func content(_ r: PlanReview) -> some View {
        if r.isPreparing {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 8) {
                    ProgressView()
                    Text("Reviewing the plan...").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                }
                Text("Wivoza is reading the plan through Domain 1 and your school\u{2019}s lesson plan format. This usually takes under a minute; you can leave this page.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
            }
            .planCard()
        } else if r.status == "failed" {
            VStack(alignment: .leading, spacing: 8) {
                Text("The review couldn\u{2019}t be written").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("\(r.failureReason ?? "Something went wrong.") The plan is saved.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                }
                Button("Try again") {
                    Task {
                        do { review = try await PlanReviewService.regenerate(r.id) } catch { self.error = error.localizedDescription }
                    }
                }
                .buttonStyle(PrimaryButtonStyle())
                .padding(.top, 4)
            }
            .planCard(border: AppTheme.terracotta.opacity(0.3))
        } else if r.status == "sent" || r.report == nil {
            if let sent = SupervisionFormat.long(r.sentAt) {
                Text("Sent to \(r.teacherName) on \(sent).")
                    .font(.subheadline).foregroundStyle(AppTheme.forest)
                    .padding(.horizontal, 14).padding(.vertical, 11)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(AppTheme.mintTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 12))
            }
            if let report = r.report {
                PlanReviewReportView(review: r, report: report)
            }
        } else {
            PlanReviewDraftEditor(review: Binding(get: { r }, set: { review = $0 })) {
                onDeleted()
                dismiss()
            }
        }
    }

    private func reload() async {
        do {
            review = try await PlanReviewService.get(id)
            error = nil
        } catch {
            if review == nil { self.error = error.localizedDescription }
        }
    }
}

// MARK: - The draft editor

private struct PlanReviewDraftEditor: View {
    @Binding var review: PlanReview
    let onDeleted: () -> Void
    @State private var comments = ""
    @State private var loadedComments = false
    @State private var teacher = PlanReviewTeacherPick(id: nil, name: "")
    @State private var busy = false
    @State private var error: String?
    @State private var levelOverrides: [String: Int?] = [:]
    @State private var confirmSend = false
    @State private var confirmRegenerate = false
    @State private var confirmDelete = false
    @FocusState private var commentsFocused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Draft. Only you can see it until you send it. Wivoza suggested each level from the plan; set your own where you disagree.")
                .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                .padding(.horizontal, 14).padding(.vertical, 11)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))

            if review.teacherId == nil {
                VStack(alignment: .leading, spacing: 10) {
                    (Text(review.teacherName).bold() + Text(" isn\u{2019}t linked to a Wivoza account. Choose them from your school to send the review."))
                        .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    PlanReviewTeacherBox(value: $teacher, linkOnly: true)
                    Button("Link teacher") {
                        guard let tid = teacher.id else { return }
                        run { try await PlanReviewService.linkTeacher(review.id, teacherId: tid) }
                    }
                    .buttonStyle(SecondaryButtonStyle())
                    .disabled(busy || teacher.id == nil)
                }
                .planCard(AppTheme.goldTint.opacity(0.3), border: AppTheme.gold.opacity(0.5))
            }

            if let report = review.report {
                PlanReviewReportView(
                    review: review,
                    report: report,
                    showComments: false,
                    levelFor: { c in levelOverrides[c.code] ?? c.level },
                    onLevel: { code, level in setLevel(code, level) }
                )
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Your comments to \(review.teacherName)").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                TextEditor(text: $comments)
                    .focused($commentsFocused)
                    .frame(minHeight: 120)
                    .scrollContentBackground(.hidden)
                    .padding(8)
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 12))
                    .overlay(alignment: .topLeading) {
                        if comments.isEmpty {
                            Text("What is working in this plan, the one change that would matter most, and a question for your conversation.")
                                .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                                .padding(.horizontal, 13).padding(.vertical, 16).allowsHitTesting(false)
                        }
                    }
                    .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    .onChange(of: comments) { _, v in if v.count > 3000 { comments = String(v.prefix(3000)) } }
            }
            .planCard()

            if let error {
                Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
            }

            VStack(alignment: .leading, spacing: 10) {
                Button("Send to \(review.teacherName)") { confirmSend = true }
                    .buttonStyle(PrimaryButtonStyle())
                    .disabled(busy || review.teacherId == nil)
                HStack(spacing: 10) {
                    Button("Write it again") { confirmRegenerate = true }
                        .buttonStyle(SecondaryButtonStyle())
                        .disabled(busy)
                    Button("Delete draft") { confirmDelete = true }
                        .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                        .padding(.horizontal, 12)
                        .disabled(busy)
                }
            }
        }
        .onAppear {
            if !loadedComments {
                comments = review.report?.comments ?? ""
                teacher = PlanReviewTeacherPick(id: review.teacherId, name: review.teacherName)
                loadedComments = true
            }
        }
        // Saved when the box loses focus, like the web's onBlur.
        .onChange(of: commentsFocused) { _, now in
            if !now { saveComments() }
        }
        .alert("Send this review?", isPresented: $confirmSend) {
            Button("Send") {
                run {
                    _ = try? await PlanReviewService.saveComments(review.id, comments: comments)
                    return try await PlanReviewService.send(review.id)
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Send this review to \(review.teacherName)? It can't be changed after sending.")
        }
        .alert("Write it again?", isPresented: $confirmRegenerate) {
            Button("Write it again", role: .destructive) {
                run { try await PlanReviewService.regenerate(review.id) }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Write the review again from the plan? Your levels and comments will be replaced.")
        }
        .alert("Delete this draft?", isPresented: $confirmDelete) {
            Button("Delete", role: .destructive) {
                Task {
                    try? await PlanReviewService.delete(review.id)
                    onDeleted()
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Delete this draft? This can\u{2019}t be undone.")
        }
    }

    private func run(_ fn: @escaping () async throws -> PlanReview) {
        busy = true
        error = nil
        Task {
            do {
                let updated = try await fn()
                review = updated
                levelOverrides = [:]
                if updated.status == "generating" || updated.status == "pending" {
                    loadedComments = false
                }
            } catch {
                self.error = error.localizedDescription
            }
            busy = false
        }
    }

    private func setLevel(_ code: String, _ level: Int?) {
        levelOverrides[code] = .some(level)
        Task {
            do {
                _ = try await PlanReviewService.saveLevel(review.id, code: code, level: level)
            } catch {
                self.error = error.localizedDescription
            }
        }
    }

    private func saveComments() {
        let text = comments
        guard text != (review.report?.comments ?? "") else { return }
        Task {
            do {
                let updated = try await PlanReviewService.saveComments(review.id, comments: text)
                review.report = updated.report
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}

// MARK: - The report

/// A lesson plan review as the teacher receives it, and as the supervisor
/// edits it before sending (the same view, with a level picker on each
/// Domain 1 component). Mirrors web/src/components/PlanReviewView.tsx.
struct PlanReviewReportView: View {
    let review: PlanReview
    let report: PlanReviewReport
    var showComments = true
    var levelFor: ((PlanningComponent) -> Int?)?
    var onLevel: ((String, Int?) -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 6) {
                Text("About This Plan").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                let meta = [
                    SupervisionFormat.planReviewHeading(teacherName: review.teacherName, lessonTitle: review.lessonTitle, gradeLevel: review.gradeLevel, createdAt: review.createdAt),
                    review.planLabel,
                ].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
                Text(meta).font(.caption).foregroundStyle(AppTheme.textSecondary)
                if let about = report.about, !about.isEmpty {
                    Text(about).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                }
            }
            .planCard(AppTheme.mintTint.opacity(0.3), border: AppTheme.forest.opacity(0.2))

            if showComments, let comments = report.comments, !comments.isEmpty {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Reviewer\u{2019}s comments").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text(comments).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                }
                .planCard()
            }

            if let strengths = report.strengths, !strengths.isEmpty {
                bulletCard("Strengths", strengths, background: AppTheme.card)
            }
            if let next = report.nextSteps, !next.isEmpty {
                bulletCard("Next steps", next, background: AppTheme.goldTint.opacity(0.3))
            }

            if let format = report.format, let sections = format.sections, !sections.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("School lesson plan format").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text("How the plan covers each section of \(format.name ?? "your school\u{2019}s format").")
                        .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    VStack(spacing: 0) {
                        ForEach(Array(sections.enumerated()), id: \.offset) { i, s in
                            HStack(alignment: .top, spacing: 10) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(s.title).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                                    if let note = s.note, !note.isEmpty {
                                        Text(note).font(.caption).foregroundStyle(AppTheme.textSecondary)
                                    }
                                }
                                Spacer(minLength: 6)
                                formatChip(s.status)
                            }
                            .padding(.vertical, 9)
                            if i < sections.count - 1 { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                }
                .planCard()
            }

            if let planning = report.planning, !planning.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Domain 1: Planning and Preparation").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text("From the plan as written. Each level cites the plan\u{2019}s own words.")
                        .font(.caption).foregroundStyle(AppTheme.textSecondary)
                }
                ForEach(planning) { c in
                    component(c)
                }
            }
        }
    }

    private func bulletCard(_ title: String, _ items: [String], background: Color) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.heading(.headline)).foregroundStyle(AppTheme.forest)
            ForEach(Array(items.enumerated()), id: \.offset) { _, s in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("\u{2022}").foregroundStyle(AppTheme.textSecondary)
                    Text(s).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .planCard(background)
    }

    @ViewBuilder
    private func formatChip(_ status: String?) -> some View {
        let (label, fg, bg): (String, Color, Color) = {
            switch status {
            case "present": return ("Present", AppTheme.forest, AppTheme.mintTint.opacity(0.7))
            case "thin": return ("Thin", AppTheme.terracotta600, AppTheme.goldTint)
            case "missing": return ("Missing", AppTheme.terracotta600, AppTheme.terracotta.opacity(0.15))
            default: return ((status ?? "").capitalized, AppTheme.textSecondary, AppTheme.surface)
            }
        }()
        if !label.isEmpty {
            Text(label).font(.caption.weight(.semibold)).foregroundStyle(fg)
                .padding(.horizontal, 9).padding(.vertical, 4)
                .background(bg, in: Capsule())
        }
    }

    private func component(_ c: PlanningComponent) -> some View {
        let level = levelFor.map { $0(c) } ?? c.level
        return VStack(alignment: .leading, spacing: 10) {
            RubricComponentHeader(code: c.code, name: c.name)
            if let onLevel {
                HStack(spacing: 8) {
                    Text("Your level").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                    Menu {
                        ForEach([4, 3, 2, 1], id: \.self) { l in
                            Button("Level \(l) · \(AudioRubricComponent.levelNames[l] ?? "")") { onLevel(c.code, l) }
                        }
                        Button("Not enough evidence") { onLevel(c.code, nil) }
                    } label: {
                        HStack(spacing: 6) {
                            Text(level.map { "Level \($0) · \(AudioRubricComponent.levelNames[$0] ?? "")" } ?? "Not enough evidence")
                                .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                            Image(systemName: "chevron.up.chevron.down").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                        }
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 10))
                        .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(AppTheme.hairline))
                    }
                }
            }
            RubricLevelBadge(level: level, source: .plan, code: c.code)
            if let excerpts = c.excerpts, !excerpts.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    PlanExcerptList(excerpts: excerpts)
                }
            }
            if let explanation = c.explanation, !explanation.isEmpty {
                Text(explanation).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .rubricCard()
    }
}
