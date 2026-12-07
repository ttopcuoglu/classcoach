import SwiftUI
import UIKit

// Walkthrough Notes on the iPhone (web pages/walkthroughs/WalkthroughPages.tsx):
// the supervisor jots down what they saw on a short visit; Wivoza drafts a
// letter to the teacher (an introduction, mostly strengths, one thing to try,
// a warm ending); the supervisor edits it, picks a tone and format, and sends
// it. The teacher reads it under From my supervisor.

private struct WalkthroughRoute: Hashable, Identifiable {
    let id: String
}

// MARK: - The supervisor's list

struct WalkthroughsListView: View {
    @State private var rows: [Walkthrough]?
    @State private var error: String?
    @State private var route: WalkthroughRoute?
    @State private var creating = false
    @State private var confirm: ObservationConfirm?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("A short note to the teacher after a visit, ideally the same day, so they don’t wait for the meeting. Write down what you saw; Wivoza drafts the note, and you edit it and send it.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                ObservationPrimaryButton(title: "New Walkthrough Note") { creating = true }

                if let error {
                    Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
                }
                if rows == nil && error == nil {
                    ProgressView().frame(maxWidth: .infinity)
                }
                if let rows {
                    if rows.isEmpty {
                        Text("No walkthrough notes yet.")
                            .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                            .padding(16)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
                    } else {
                        VStack(spacing: 0) {
                            ForEach(Array(rows.enumerated()), id: \.element.id) { i, w in
                                row(w)
                                if i < rows.count - 1 { Divider().overlay(AppTheme.hairline) }
                            }
                        }
                        .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                    }
                }
            }
            .padding(16)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle("Walkthrough Notes")
        .navigationDestination(item: $route) { r in
            WalkthroughFlowView(id: r.id)
        }
        .sheet(isPresented: $creating) {
            NavigationStack {
                NewWalkthroughView { w in
                    creating = false
                    rows = [w] + (rows ?? [])
                    route = WalkthroughRoute(id: w.id)
                }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { creating = false } }
                }
            }
        }
        .observationConfirm($confirm)
        .task(id: route == nil) {
            // Back from a note: its status may have changed.
            guard route == nil else { return }
            do { rows = try await WalkthroughService.list() } catch { self.error = error.localizedDescription }
        }
        .refreshable {
            if let loaded = try? await WalkthroughService.list() { rows = loaded }
        }
    }

    private func row(_ w: Walkthrough) -> some View {
        let pill = WalkthroughFormat.status(w.status)
        return HStack(spacing: 10) {
            Button { route = WalkthroughRoute(id: w.id) } label: {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(w.teacherName).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                        if !w.metaLine.isEmpty {
                            Text(w.metaLine).font(.caption).foregroundStyle(AppTheme.textSecondary)
                        }
                    }
                    Spacer(minLength: 6)
                    Text(pill.label)
                        .font(.caption.weight(.semibold)).foregroundStyle(pill.fg)
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(pill.bg, in: Capsule())
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            Menu {
                Button("Delete", role: .destructive) {
                    confirm = ObservationConfirm(
                        message: w.sentAt != nil
                            ? "Delete the walkthrough note sent to \(w.teacherName)? It will also disappear from their page. This can’t be undone."
                            : "Delete the walkthrough note for \(w.teacherName)? This can’t be undone.",
                        button: "Delete", destructive: true
                    ) {
                        Task {
                            do {
                                try await WalkthroughService.delete(w.id)
                                rows?.removeAll { $0.id == w.id }
                            } catch { self.error = error.localizedDescription }
                        }
                    }
                }
            } label: {
                Image(systemName: "ellipsis").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .frame(width: 32, height: 32)
            }
            .accessibilityLabel("More for \(w.teacherName)")
        }
        .padding(.leading, 16).padding(.trailing, 8).padding(.vertical, 12)
    }
}

enum WalkthroughFormat {
    static func status(_ s: String) -> (label: String, fg: Color, bg: Color) {
        switch s {
        case "generating": return ("Writing", AppTheme.terracotta600, AppTheme.goldTint)
        case "draft": return ("Draft", AppTheme.forest, AppTheme.mintTint.opacity(0.7))
        case "failed": return ("Needs a retry", AppTheme.terracotta600, AppTheme.terracotta.opacity(0.15))
        case "sent": return ("Sent", AppTheme.cream, AppTheme.forest)
        default: return (s.capitalized, AppTheme.textSecondary, AppTheme.cream)
        }
    }

    /// "2026-12-06" in the phone's own time zone: the day the visit was.
    static func day(_ d: Date) -> String {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }
}

// MARK: - A new walkthrough

struct NewWalkthroughView: View {
    let onCreated: (Walkthrough) -> Void

    @State private var teacher = ObservationTeacherPick(id: nil, name: "")
    @State private var lesson = ""
    @State private var grade = ""
    @State private var date = Date()
    @State private var notes = ""
    @State private var busy = false
    @State private var error: String?

    private var ready: Bool {
        !teacher.name.trimmingCharacters(in: .whitespaces).isEmpty
            && notes.trimmingCharacters(in: .whitespacesAndNewlines).count >= WalkthroughService.notesMin
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Who you visited and what you saw. Wivoza turns what you jotted down into a note you can edit before sending.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)

                VStack(alignment: .leading, spacing: 14) {
                    field("Teacher") {
                        ObservationTeacherBox(value: $teacher)
                    }
                    field("Subject/Lesson (optional)") {
                        TextField("For example: Math, ratios", text: $lesson)
                            .textFieldStyle(.plain)
                            .walkthroughInput()
                    }
                    HStack(alignment: .top, spacing: 12) {
                        field("Grade (optional)") {
                            Menu {
                                Button("Choose") { grade = "" }
                                ForEach(ObservationQuestions.grades, id: \.self) { g in
                                    Button("Grade \(g)") { grade = g }
                                }
                            } label: {
                                HStack {
                                    Text(grade.isEmpty ? "Choose" : "Grade \(grade)")
                                        .foregroundStyle(grade.isEmpty ? AppTheme.textSecondary : AppTheme.textPrimary)
                                    Spacer()
                                    Image(systemName: "chevron.up.chevron.down").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                                }
                                .walkthroughInput()
                            }
                        }
                        field("Date") {
                            DatePicker("Date", selection: $date, in: ...Date(), displayedComponents: .date)
                                .labelsHidden()
                                .tint(AppTheme.forest)
                        }
                    }
                    field("What you saw") {
                        TextEditor(text: $notes)
                            .font(.subheadline)
                            .frame(minHeight: 170)
                            .scrollContentBackground(.hidden)
                            .padding(8)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                            .overlay(alignment: .topLeading) {
                                if notes.isEmpty {
                                    Text("What you saw and heard: how the lesson opened, what students were doing, routines, questions, the room. Short phrases are fine.")
                                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                                        .padding(.horizontal, 13).padding(.vertical, 16).allowsHitTesting(false)
                                }
                            }
                            .onChange(of: notes) { _, new in if new.count > 6000 { notes = String(new.prefix(6000)) } }
                        Text("Only you see these. The teacher receives the note.")
                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                }
                .observationCard()
                .onChange(of: teacher) { _, t in
                    // A teacher from the school fills in what we know of them.
                    guard t.id != nil else { return }
                    if lesson.trimmingCharacters(in: .whitespaces).isEmpty, let s = t.subject { lesson = s }
                    let g = ObservationFormat.plainGrade(t.gradeLevel)
                    if grade.isEmpty, ObservationQuestions.grades.contains(g) { grade = g }
                }

                if let error {
                    Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
                }
                ObservationPrimaryButton(title: busy ? "Starting..." : "Write the note", disabled: busy || !ready) {
                    Task { await create() }
                }
                if teacher.name.trimmingCharacters(in: .whitespaces).isEmpty {
                    Text("Add the teacher first.").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                } else if notes.trimmingCharacters(in: .whitespacesAndNewlines).count < WalkthroughService.notesMin {
                    Text("Write a few words about what you saw.").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                }
            }
            .padding(16)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle("New Walkthrough Note")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func field<C: View>(_ label: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
            content()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func create() async {
        busy = true
        error = nil
        do {
            let w = try await WalkthroughService.create(
                teacherId: teacher.id,
                teacherName: teacher.name.trimmingCharacters(in: .whitespaces),
                lessonTitle: lesson.trimmingCharacters(in: .whitespaces),
                gradeLevel: grade,
                visitedAt: date,
                notes: notes
            )
            onCreated(w)
        } catch {
            self.error = error.localizedDescription
            busy = false
        }
    }
}

private extension View {
    func walkthroughInput() -> some View {
        font(.subheadline)
            .padding(.horizontal, 14).padding(.vertical, 11)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
    }
}

// MARK: - One walkthrough, whatever step it is at

struct WalkthroughFlowView: View {
    let id: String
    @Environment(\.dismiss) private var dismiss
    @State private var w: Walkthrough?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let error, w == nil {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                } else if let w {
                    if !w.metaLine.isEmpty {
                        Text(w.metaLine).font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    }
                    WalkthroughStepView(
                        walkthrough: w,
                        onChanged: { self.w = $0 },
                        onDeleted: { dismiss() },
                        retry: { try await WalkthroughService.regenerate(w.id) },
                        rewrite: nil
                    )
                    if let notes = w.notes, !notes.isEmpty, w.status != "draft" {
                        WalkthroughNotesBox(walkthrough: w, onRewrite: nil)
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
            }
            .padding(16)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle(w?.teacherName ?? "Walkthrough Note")
        .navigationBarTitleDisplayMode(.inline)
        .task { await reload() }
        .task(id: w?.status == "generating") {
            guard w?.status == "generating" else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(2.5))
                if Task.isCancelled { break }
                await reload()
            }
        }
    }

    private func reload() async {
        do { w = try await WalkthroughService.get(id) } catch { if w == nil { self.error = error.localizedDescription } }
    }
}

/// Writing, failed, sent or the draft: the same steps for a walkthrough of
/// its own and for an observation's Walkthrough Note tab.
struct WalkthroughStepView: View {
    let walkthrough: Walkthrough
    let onChanged: (Walkthrough) -> Void
    let onDeleted: () -> Void
    /// Try again after a failure.
    let retry: () async throws -> Walkthrough
    /// From an observation: write it again from the observation as it is now.
    let rewrite: (() async throws -> Walkthrough)?

    @State private var error: String?

    var body: some View {
        let w = walkthrough
        if w.status == "generating" {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 10) {
                    ProgressView()
                    Text("Writing the note...").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                }
                Text("This usually takes a few seconds.").font(.subheadline).foregroundStyle(AppTheme.textSecondary)
            }
            .observationCard()
        } else if w.status == "failed" {
            VStack(alignment: .leading, spacing: 10) {
                Text("The note couldn’t be written").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("\(w.failureReason ?? "Something went wrong.") Your notes are saved.")
                    .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                if let error { Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600) }
                ObservationPrimaryButton(title: "Try again") {
                    Task {
                        do { onChanged(try await retry()) } catch { self.error = error.localizedDescription }
                    }
                }
            }
            .observationCard()
        } else if w.status == "sent" || w.letter == nil {
            VStack(alignment: .leading, spacing: 14) {
                if let sentAt = w.sentAt {
                    Text("Sent to \(w.teacherName) on \(ObservationFormat.longDate(ObservationFormat.date(sentAt)) ?? "").")
                        .font(.subheadline).foregroundStyle(AppTheme.forest)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(AppTheme.mintTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 12))
                }
                if let letter = w.letter {
                    WalkthroughLetterCard(walkthrough: w, letter: letter)
                }
            }
        } else {
            WalkthroughDraftEditor(walkthrough: w, onChanged: onChanged, onDeleted: onDeleted, rewrite: rewrite)
        }
    }
}

// MARK: - The letter, as the teacher reads it

/// Like an email from their supervisor (web WalkthroughLetterView).
struct WalkthroughLetterCard: View {
    let walkthrough: Walkthrough
    let letter: WalkthroughLetter

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            WalkthroughLetterHeader(walkthrough: walkthrough, letter: letter)
            VStack(alignment: .leading, spacing: 14) {
                Text("Dear \(walkthrough.greetingName),")
                paragraph(letter.summary)
                if letter.isNarrative {
                    ForEach(Array((letter.strengths + letter.improvements).enumerated()), id: \.offset) { _, p in paragraph(p) }
                } else {
                    list(letter.strengthsHeading, letter.strengths)
                    list(letter.improvementsHeading, letter.improvements)
                }
                if !letter.closing.isEmpty { paragraph(letter.closing) }
                Text("Best,\n\(walkthrough.supervisorName)")
            }
            .font(.subheadline)
            .foregroundStyle(AppTheme.textPrimary)
            .padding(18)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
    }

    private func paragraph(_ s: String) -> some View {
        Text(s).fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private func list(_ title: String, _ items: [String]) -> some View {
        if !items.isEmpty {
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                ForEach(Array(items.enumerated()), id: \.offset) { _, s in
                    HStack(alignment: .top, spacing: 8) {
                        Text("•").foregroundStyle(AppTheme.forest)
                        Text(s).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }
}

/// From, To, Subject, and Copy note.
struct WalkthroughLetterHeader: View {
    let walkthrough: Walkthrough
    let letter: WalkthroughLetter
    @State private var copied = false

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                line("From", walkthrough.supervisorName)
                line("To", walkthrough.teacherName)
                line("Subject", walkthrough.subject)
            }
            Spacer(minLength: 6)
            Button {
                UIPasteboard.general.string = WalkthroughCopy.text(walkthrough, letter)
                copied = true
                Task {
                    try? await Task.sleep(for: .seconds(2))
                    copied = false
                }
            } label: {
                Label(copied ? "Copied" : "Copy", systemImage: copied ? "checkmark" : "doc.on.doc")
                    .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(AppTheme.hairline))
            }
            .accessibilityLabel("Copy the note")
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.cream.opacity(0.5))
        .overlay(alignment: .bottom) { Divider().overlay(AppTheme.hairline) }
    }

    private func line(_ label: String, _ value: String) -> some View {
        (Text("\(label) ").foregroundColor(AppTheme.textSecondary) + Text(value).fontWeight(.semibold).foregroundColor(AppTheme.textPrimary))
            .font(.caption)
            .fixedSize(horizontal: false, vertical: true)
    }
}

/// The whole letter as plain text (web letterForCopy), to paste into an email.
enum WalkthroughCopy {
    static func text(_ w: Walkthrough, _ l: WalkthroughLetter) -> String {
        let strengths = l.strengths.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        let improvements = l.improvements.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        var parts = ["Dear \(w.greetingName),", l.summary]
        if l.isNarrative {
            parts += strengths + improvements
        } else {
            if !strengths.isEmpty { parts.append("\(l.strengthsHeading)\n" + strengths.map { "• \($0)" }.joined(separator: "\n")) }
            if !improvements.isEmpty { parts.append("\(l.improvementsHeading)\n" + improvements.map { "• \($0)" }.joined(separator: "\n")) }
        }
        parts.append(l.closing)
        parts.append("Best,\n\(w.supervisorName)")
        return parts.filter { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }.joined(separator: "\n\n")
    }
}

// MARK: - The draft

struct WalkthroughDraftEditor: View {
    let walkthrough: Walkthrough
    let onChanged: (Walkthrough) -> Void
    let onDeleted: () -> Void
    let rewrite: (() async throws -> Walkthrough)?

    @State private var letter: WalkthroughLetter
    @State private var teacher: ObservationTeacherPick
    @State private var busy = false
    @State private var error: String?
    @State private var confirm: ObservationConfirm?
    @FocusState private var focus: Part?

    enum Part: Hashable { case summary, strength(Int), improvement(Int), closing }

    init(walkthrough: Walkthrough, onChanged: @escaping (Walkthrough) -> Void, onDeleted: @escaping () -> Void, rewrite: (() async throws -> Walkthrough)?) {
        self.walkthrough = walkthrough
        self.onChanged = onChanged
        self.onDeleted = onDeleted
        self.rewrite = rewrite
        _letter = State(initialValue: walkthrough.letter!)
        _teacher = State(initialValue: ObservationTeacherPick(id: walkthrough.teacherId, name: walkthrough.teacherName))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("Draft. Only you can see it until you send it. Change any part of the note; it saves as you go.")
                .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))

            if walkthrough.teacherId == nil {
                VStack(alignment: .leading, spacing: 10) {
                    (Text(walkthrough.teacherName).bold() + Text(" isn’t linked to a Wivoza account. Choose them from your school to send the note."))
                        .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    ObservationTeacherBox(value: $teacher)
                    ObservationSecondaryButton(title: "Link teacher", disabled: busy || teacher.id == nil) {
                        guard let tid = teacher.id else { return }
                        run { try await WalkthroughService.linkTeacher(walkthrough.id, teacherId: tid) }
                    }
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.goldTint.opacity(0.3), in: RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.gold.opacity(0.5)))
            }

            WalkthroughStyleCard(walkthrough: walkthrough, letter: letter, onChanged: onChanged)

            letterEditor

            WalkthroughAskCard(walkthrough: walkthrough, letter: letter, onChanged: onChanged)

            if rewrite == nil {
                WalkthroughNotesBox(walkthrough: walkthrough) { notes in
                    confirm = ObservationConfirm(message: "Save what you saw and write the note again? Your edits to the note will be replaced.", button: "Write it again") {
                        run {
                            _ = try await WalkthroughService.saveNotes(walkthrough.id, notes: notes)
                            return try await WalkthroughService.regenerate(walkthrough.id)
                        }
                    }
                }
            }

            if let error {
                Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600)
            }
            FlowLayout(spacing: 10) {
                ObservationPrimaryButton(title: "Send to \(walkthrough.teacherName)", disabled: busy || walkthrough.teacherId == nil || letter.summary.trimmingCharacters(in: .whitespaces).isEmpty) {
                    confirm = ObservationConfirm(message: "Send this note to \(walkthrough.teacherName)? It can't be changed after sending.", button: "Send") {
                        run {
                            _ = try? await WalkthroughService.saveLetter(walkthrough.id, letter.edit)
                            return try await WalkthroughService.send(walkthrough.id)
                        }
                    }
                }
                ObservationSecondaryButton(title: "Write it again", disabled: busy) {
                    confirm = ObservationConfirm(message: "Write the note again from \(rewrite == nil ? "what you saw" : "your observation")? Your edits will be replaced.", button: "Write it again") {
                        run { try await (rewrite ?? { try await WalkthroughService.regenerate(walkthrough.id) })() }
                    }
                }
                Button("Delete draft") {
                    confirm = ObservationConfirm(message: "Delete this draft? This can’t be undone.", button: "Delete", destructive: true) {
                        Task {
                            try? await WalkthroughService.delete(walkthrough.id)
                            onDeleted()
                        }
                    }
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.terracotta600)
                .padding(.vertical, 10)
            }
        }
        // A rewrite, an undo or Write it again brings a new letter.
        .onChange(of: walkthrough.letter) { _, new in if let new { letter = new } }
        // Saves as you go: when a part loses focus.
        .onChange(of: focus) { old, _ in if old != nil { save() } }
        .observationConfirm($confirm)
    }

    private var letterEditor: some View {
        VStack(alignment: .leading, spacing: 0) {
            WalkthroughLetterHeader(walkthrough: walkthrough, letter: letter)
            VStack(alignment: .leading, spacing: 14) {
                Text("Dear \(walkthrough.greetingName),")
                grow($letter.summary, .summary, label: "Introduction")
                listPart(
                    title: letter.isNarrative ? "Strengths paragraph" : letter.strengthsHeading,
                    items: $letter.strengths, part: { .strength($0) }, max: 6,
                    addLabel: letter.isNarrative ? "Add a paragraph about strengths" : "Add a strength"
                )
                listPart(
                    title: letter.isNarrative ? "Next step paragraph" : letter.improvementsHeading,
                    items: $letter.improvements, part: { .improvement($0) }, max: 2,
                    addLabel: letter.isNarrative ? "Add a next-step paragraph" : "Add a next step"
                )
                grow($letter.closing, .closing, label: "Conclusion")
                Text("Best,\n\(walkthrough.supervisorName)")
            }
            .font(.subheadline)
            .foregroundStyle(AppTheme.textPrimary)
            .padding(16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white, in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
    }

    private func grow(_ text: Binding<String>, _ part: Part, label: String) -> some View {
        TextField(label, text: text, axis: .vertical)
            .focused($focus, equals: part)
            .accessibilityLabel(label)
            .padding(.horizontal, 10).padding(.vertical, 8)
            .background(focus == part ? Color.white : AppTheme.cream.opacity(0.35), in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(focus == part ? AppTheme.forest : Color.clear))
            .onChange(of: text.wrappedValue) { _, new in if new.count > 1500 { text.wrappedValue = String(new.prefix(1500)) } }
    }

    private func listPart(title: String, items: Binding<[String]>, part: @escaping (Int) -> Part, max: Int, addLabel: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if !letter.isNarrative {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
            }
            ForEach(items.wrappedValue.indices, id: \.self) { i in
                HStack(alignment: .top, spacing: 6) {
                    if !letter.isNarrative { Text("•").foregroundStyle(AppTheme.forest).padding(.top, 8) }
                    grow(Binding(get: { items.wrappedValue.indices.contains(i) ? items.wrappedValue[i] : "" },
                                 set: { if items.wrappedValue.indices.contains(i) { items.wrappedValue[i] = $0 } }),
                         part(i), label: "\(title) \(i + 1)")
                    Button {
                        focus = nil
                        items.wrappedValue.remove(at: i)
                        save()
                    } label: {
                        Image(systemName: "xmark").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                            .frame(width: 28, height: 32)
                    }
                    .accessibilityLabel("Remove \(title.lowercased()) \(i + 1)")
                }
            }
            if items.wrappedValue.count < max {
                Button("+ \(addLabel)") {
                    items.wrappedValue.append("")
                    focus = part(items.wrappedValue.count - 1)
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
            }
        }
    }

    private func save() {
        var edit = letter.edit
        // Empty list items are dropped, as on the web.
        edit["strengths"] = .array(letter.strengths.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.map { .string($0) })
        edit["improvements"] = .array(letter.improvements.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.map { .string($0) })
        Task {
            do { _ = try await WalkthroughService.saveLetter(walkthrough.id, edit) } catch { self.error = error.localizedDescription }
        }
    }

    private func run(_ fn: @escaping () async throws -> Walkthrough) {
        busy = true
        error = nil
        Task {
            do { onChanged(try await fn()) } catch { self.error = error.localizedDescription }
            busy = false
        }
    }
}

// MARK: - Tone and format

/// Pick a tone, a format and whether to make it shorter, then one rewrite
/// applies them all (web StyleBar). One step of undo.
struct WalkthroughStyleCard: View {
    let walkthrough: Walkthrough
    let letter: WalkthroughLetter
    let onChanged: (Walkthrough) -> Void

    @State private var tone = "standard"
    @State private var format = "list"
    @State private var shorter = false
    @State private var busy = false
    @State private var error: String?
    @State private var before: WalkthroughLetter?

    private var nowTone: String { WalkthroughStyle.tone(of: letter) }
    private var nowFormat: String { WalkthroughStyle.formats.contains { $0.key == letter.format } ? letter.format : "list" }
    private var changed: Bool { tone != nowTone || format != nowFormat || shorter }
    private func toneLabel(_ key: String) -> String { WalkthroughStyle.tones.first { $0.key == key }?.label ?? "Standard" }
    private func formatLabel(_ key: String) -> String { WalkthroughStyle.formats.first { $0.key == key }?.label ?? "Bullets" }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Tone and format").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("Choose how the note should sound and look, then rewrite it. Everything it says is kept, including your edits.")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                (Text("Now: ") + Text("\(toneLabel(nowTone)) · \(formatLabel(nowFormat))").fontWeight(.semibold))
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
            }

            VStack(alignment: .leading, spacing: 6) {
                Text("TONE").font(.caption2.weight(.semibold)).tracking(0.8).foregroundStyle(AppTheme.textSecondary)
                Menu {
                    ForEach(WalkthroughStyle.groups) { g in
                        Section(g.label) {
                            ForEach(g.tones) { t in
                                Button { tone = t.key } label: {
                                    if tone == t.key { Label(t.label, systemImage: "checkmark") } else { Text(t.label) }
                                }
                            }
                        }
                    }
                } label: {
                    HStack {
                        Text(toneLabel(tone) + (tone == nowTone ? " (now)" : "")).foregroundStyle(AppTheme.textPrimary)
                        Spacer()
                        Image(systemName: "chevron.up.chevron.down").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                    }
                    .walkthroughInput()
                }
                .disabled(busy)
                if let hint = WalkthroughStyle.tones.first(where: { $0.key == tone })?.hint {
                    Text(hint).font(.caption).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            VStack(alignment: .leading, spacing: 6) {
                Text("FORMAT").font(.caption2.weight(.semibold)).tracking(0.8).foregroundStyle(AppTheme.textSecondary)
                Picker("Format", selection: $format) {
                    ForEach(WalkthroughStyle.formats, id: \.key) { f in Text(f.label).tag(f.key) }
                }
                .pickerStyle(.segmented)
                .disabled(busy)
                if let hint = WalkthroughStyle.formats.first(where: { $0.key == format })?.hint {
                    Text(hint).font(.caption).foregroundStyle(AppTheme.textSecondary)
                }
            }

            Toggle("Also make it shorter", isOn: $shorter)
                .font(.subheadline)
                .tint(AppTheme.forest)
                .disabled(busy)

            if let error { Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600) }
            FlowLayout(spacing: 10) {
                ObservationPrimaryButton(title: busy ? "Rewriting..." : "Rewrite the note", disabled: busy || !changed) {
                    Task { await apply() }
                }
                if let before, !busy {
                    ObservationSecondaryButton(title: "Undo the rewrite") {
                        Task {
                            do {
                                onChanged(try await WalkthroughService.saveLetter(walkthrough.id, before.edit))
                                self.before = nil
                            } catch { self.error = error.localizedDescription }
                        }
                    }
                }
            }
        }
        .observationCard()
        // A new letter (a rewrite, an undo, Write it again) resets the choices to it.
        .task(id: "\(nowTone)-\(nowFormat)-\(letter.generatedAt ?? "")") {
            tone = nowTone
            format = nowFormat
            shorter = false
        }
    }

    private func apply() async {
        guard changed, !busy else { return }
        busy = true
        error = nil
        let was = letter
        do {
            onChanged(try await WalkthroughService.restyle(
                walkthrough.id,
                tone: tone != nowTone ? tone : nil,
                format: format != nowFormat ? format : nil,
                shorter: shorter,
                letter: was
            ))
            before = was
        } catch {
            self.error = error.localizedDescription
        }
        busy = false
    }
}

// MARK: - Ask Wivoza

/// The supervisor says what to change in their own words; Wivoza changes
/// only that (web AskWivoza). One step of undo.
struct WalkthroughAskCard: View {
    let walkthrough: Walkthrough
    let letter: WalkthroughLetter
    let onChanged: (Walkthrough) -> Void

    @State private var ask = ""
    @State private var busy = false
    @State private var error: String?
    @State private var before: WalkthroughLetter?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Ask Wivoza to change it").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("Say what you’d like in your own words. Wivoza changes only that and keeps the rest.")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            TextField("For example: make it shorter, or mention the exit ticket.", text: $ask, axis: .vertical)
                .lineLimit(2...5)
                .disabled(busy)
                .walkthroughInput()
                .onChange(of: ask) { _, new in if new.count > 1000 { ask = String(new.prefix(1000)) } }
            if let error { Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600) }
            FlowLayout(spacing: 10) {
                ObservationPrimaryButton(title: busy ? "Changing the note..." : "Make the change", disabled: busy || ask.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) {
                    Task { await submit() }
                }
                if let before, !busy {
                    ObservationSecondaryButton(title: "Undo the change") {
                        Task {
                            do {
                                onChanged(try await WalkthroughService.saveLetter(walkthrough.id, before.edit))
                                self.before = nil
                            } catch { self.error = error.localizedDescription }
                        }
                    }
                }
            }
        }
        .observationCard()
    }

    private func submit() async {
        let text = ask.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, !busy else { return }
        busy = true
        error = nil
        let was = letter
        do {
            onChanged(try await WalkthroughService.revise(walkthrough.id, request: text, letter: was))
            before = was
            ask = ""
        } catch {
            self.error = error.localizedDescription
        }
        busy = false
    }
}

// MARK: - The supervisor's own notes

/// What the note was written from: read-only once sent, editable (then
/// written again) on a draft.
struct WalkthroughNotesBox: View {
    let walkthrough: Walkthrough
    let onRewrite: ((String) -> Void)?

    @State private var open = false
    @State private var editing = false
    @State private var notes = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button {
                withAnimation { open.toggle() }
            } label: {
                HStack {
                    Text(walkthrough.observationId != nil ? "What the note was written from (only you see this)" : "What you saw on the visit (only you see this)")
                        .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                        .multilineTextAlignment(.leading)
                    Spacer()
                    Image(systemName: open ? "chevron.up" : "chevron.down").font(.caption).foregroundStyle(AppTheme.textSecondary)
                }
            }
            .buttonStyle(.plain)
            if open {
                if editing {
                    TextEditor(text: $notes)
                        .font(.subheadline)
                        .frame(minHeight: 150)
                        .scrollContentBackground(.hidden)
                        .padding(8)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    FlowLayout(spacing: 10) {
                        ObservationPrimaryButton(title: "Save and write the note again",
                                                 disabled: notes.trimmingCharacters(in: .whitespacesAndNewlines).count < WalkthroughService.notesMin) {
                            onRewrite?(notes)
                            editing = false
                        }
                        ObservationSecondaryButton(title: "Cancel") { editing = false }
                    }
                } else {
                    Text(walkthrough.notes ?? "").font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    if onRewrite != nil {
                        ObservationSecondaryButton(title: "Edit notes") {
                            notes = walkthrough.notes ?? ""
                            editing = true
                        }
                    }
                }
            }
        }
        .observationCard()
    }
}

// MARK: - An observation's Walkthrough Note tab

/// The observation written up as a walkthrough letter: written on request
/// from the observer's notes, answers and the draft report, then edited and
/// sent like any walkthrough (web ObservationWalkthrough).
struct ObservationWalkthroughTab: View {
    let observationId: String
    let canWrite: Bool

    @State private var w: Walkthrough??
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            switch w {
            case .none:
                if let error { Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600) } else { ProgressView().frame(maxWidth: .infinity) }
            case .some(.none):
                VStack(alignment: .leading, spacing: 10) {
                    Text("Walkthrough note").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text("Turn this observation into a short note to the teacher, ideally the same day: a positive summary, mostly strengths, one thing to try, and a warm ending. Wivoza writes it from your notes, your answers and the report; you edit it and send it.")
                        .font(.subheadline).foregroundStyle(AppTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                    if let error { Text(error).font(.footnote).foregroundStyle(AppTheme.terracotta600) }
                    ObservationPrimaryButton(title: busy ? "Starting..." : "Write the walkthrough note", disabled: busy || !canWrite) {
                        Task {
                            busy = true
                            error = nil
                            do { w = .some(try await WalkthroughService.writeForObservation(observationId)) } catch { self.error = error.localizedDescription }
                            busy = false
                        }
                    }
                    if !canWrite {
                        Text("Available once the observation report is ready.").font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                }
                .observationCard()
            case .some(.some(let walk)):
                WalkthroughStepView(
                    walkthrough: walk,
                    onChanged: { w = .some($0) },
                    onDeleted: { w = .some(nil) },
                    retry: { try await WalkthroughService.writeForObservation(observationId) },
                    rewrite: { try await WalkthroughService.writeForObservation(observationId) }
                )
            }
        }
        .task { await reload() }
        .task(id: isWriting) {
            guard isWriting else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(2.5))
                if Task.isCancelled { break }
                await reload()
            }
        }
    }

    private var isWriting: Bool {
        if case .some(.some(let walk)) = w { return walk.status == "generating" }
        return false
    }

    private func reload() async {
        do { w = .some(try await WalkthroughService.forObservation(observationId)) } catch { if w == nil { self.error = error.localizedDescription } }
    }
}

// MARK: - The teacher's side

/// Teacher: walkthrough notes a supervisor sent, as a section for From my
/// supervisor. Draws nothing when there are none.
struct ReceivedWalkthroughsList: View {
    @State private var rows: [Walkthrough] = []

    var body: some View {
        Group {
            if !rows.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Walkthrough Notes").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    VStack(spacing: 0) {
                        ForEach(rows) { w in
                            NavigationLink {
                                ReceivedWalkthroughView(id: w.id)
                            } label: {
                                HStack(spacing: 10) {
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(w.lessonTitle?.isEmpty == false ? w.lessonTitle! : "Classroom visit")
                                            .font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                                            .multilineTextAlignment(.leading)
                                        Text(["Walkthrough Note", "from \(w.supervisorName)", ObservationFormat.shortDate(ObservationFormat.date(w.sentAt) ?? w.visitedDate)]
                                            .compactMap { $0 }.joined(separator: " · "))
                                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                                    }
                                    Spacer(minLength: 6)
                                    Image(systemName: "chevron.right").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                                }
                                .padding(.horizontal, 16).padding(.vertical, 14)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            if w.id != rows.last?.id { Divider().overlay(AppTheme.hairline) }
                        }
                    }
                    .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
                    .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
                }
            }
        }
        .task {
            if let loaded = try? await WalkthroughService.received() { rows = loaded }
        }
    }
}

/// The teacher's copy of a walkthrough letter, read-only.
struct ReceivedWalkthroughView: View {
    let id: String
    @State private var w: Walkthrough?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let error {
                    Text(error).font(.subheadline).foregroundStyle(AppTheme.terracotta600)
                } else if let w, let letter = w.letter {
                    WalkthroughLetterCard(walkthrough: w, letter: letter)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                }
            }
            .padding(16)
        }
        .background(AppTheme.background.ignoresSafeArea())
        .navigationTitle("Walkthrough Note")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do { w = try await WalkthroughService.receivedOne(id) } catch { self.error = error.localizedDescription }
        }
    }
}
