import SwiftUI

// MARK: - Level badge, shared by Self Evaluation, observations and plan reviews

/// Four steps, filled up to the level, with the framework's name beside it —
/// or a dashed "not enough evidence" when the recording (or plan) couldn't
/// place it. With a `code`, a closed "What this level looks like" follows.
/// Mirrors `RubricLevelBadge` in web/src/components/RubricLevel.tsx.
struct RubricLevelBadge: View {
    let level: Int?
    var source: Source = .recording
    var code: String?

    enum Source { case recording, plan }

    var body: some View {
        if let level, let name = AudioRubricComponent.levelNames[level] {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 10) {
                    HStack(spacing: 4) {
                        ForEach(1...4, id: \.self) { step in
                            Capsule()
                                .fill(step <= level ? Self.color(level) : AppTheme.hairline)
                                .frame(width: 24, height: 8)
                        }
                    }
                    .accessibilityHidden(true)
                    Text("Level \(level) · \(name)")
                        .font(.subheadline.weight(.bold)).foregroundStyle(AppTheme.forest)
                }
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Level \(level) of 4: \(name)")
                if let code {
                    RubricLevelGuide(code: code, level: level)
                }
            }
        } else {
            Text(source == .plan ? "Not enough evidence in the plan" : "Not enough evidence in this recording")
                .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                .padding(.horizontal, 10).padding(.vertical, 4)
                .overlay(Capsule().strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
        }
    }

    static func color(_ level: Int) -> Color {
        switch level {
        case 1: return AppTheme.terracotta
        case 2: return AppTheme.gold
        case 3: return Color(hex: 0x4F9187)
        default: return AppTheme.forest
        }
    }
}

/// A closed "What this level looks like": the level given and the next one up.
struct RubricLevelGuide: View {
    let code: String
    let level: Int

    var body: some View {
        if let looks = AudioRubricComponent.levelLooksLike[code], looks.count == 4, (1...4).contains(level),
           let name = AudioRubricComponent.levelNames[level] {
            DisclosureGroup {
                VStack(alignment: .leading, spacing: 8) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Level \(level) · \(name)").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                        Text(looks[level - 1]).font(.footnote).foregroundStyle(AppTheme.textPrimary)
                    }
                    if level < 4, let nextName = AudioRubricComponent.levelNames[level + 1] {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Next step up: Level \(level + 1) · \(nextName)").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                            Text(looks[level]).font(.footnote).foregroundStyle(AppTheme.textPrimary)
                        }
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                .padding(.top, 4)
            } label: {
                Text("What this level looks like").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
            }
            .tint(AppTheme.forest)
        }
    }
}

/// The component's code chip and name, then what it looks at.
struct RubricComponentHeader: View {
    let code: String
    let name: String
    var muted = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(code)
                    .font(.caption.weight(.bold)).foregroundStyle(muted ? AppTheme.textSecondary : AppTheme.forest)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(muted ? AppTheme.hairline : AppTheme.gold, in: RoundedRectangle(cornerRadius: 5))
                Text(name)
                    .font(.subheadline.weight(.bold)).foregroundStyle(muted ? AppTheme.textSecondary : AppTheme.forest)
            }
            if let about = AudioRubricComponent.about[code] {
                Text(about).font(.caption.italic()).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// Quoted lines from the plan behind a Domain 1 level.
struct PlanExcerptList: View {
    let excerpts: [PlanningComponent.PlanExcerpt]

    var body: some View {
        ForEach(Array(excerpts.enumerated()), id: \.offset) { _, e in
            HStack(alignment: .top, spacing: 8) {
                Rectangle().fill(AppTheme.gold.opacity(0.6)).frame(width: 2)
                VStack(alignment: .leading, spacing: 2) {
                    Text("\u{201C}\(e.text)\u{201D}").font(.footnote).foregroundStyle(AppTheme.textPrimary)
                    if let ref = e.ref, !ref.isEmpty {
                        Text("Plan · \(ref)").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                    }
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }
}

extension View {
    /// The cream card every rubric component sits on.
    func rubricCard() -> some View {
        padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(AppTheme.card, in: RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
    }
}

// MARK: - The report a teacher sends their supervisor

/// The Self Evaluation report a teacher sends their supervisor, drawn the same
/// way in the teacher's preview and on the supervisor's screen, so the
/// preview cannot show something the supervisor won't get. Order: About This
/// Lesson, Domain 1 from the plan (when attached), Domains 2 and 3 from the
/// recording, then any extra Content Specialist feedback.
/// Mirrors web/src/components/SelfEvalReportView.tsx. A VStack of cards, no
/// ScrollView: the caller scrolls.
struct SelfEvalReportView<AboutActions: View, AboutBody: View, AboutMissing: View>: View {
    let report: SharedSelfEvalReport
    /// The teacher's preview: the Content Specialist's notes are left off the
    /// screen (the user's call, 2026-11-19), though the supervisor's copy
    /// still has them.
    var teacherPreview = false
    /// Edit / Write it again, beside the About heading (preview only).
    var aboutActions: AboutActions
    /// Replaces the About paragraph (the teacher's editor, in the preview).
    var aboutBody: AboutBody?
    /// Shown in place of About when there is none (preview only).
    var aboutMissing: AboutMissing?

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            if report.about != nil || aboutMissing != nil {
                aboutSection
            }
            if let planning = report.planning {
                planningSection(planning)
            }
            ForEach(domains, id: \.self) { domain in
                VStack(alignment: .leading, spacing: 10) {
                    Text(domain).font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    ForEach(report.components.filter { $0.domain == domain }) { c in
                        componentCard(c)
                    }
                    ForEach((report.notObservable ?? []).filter { $0.domain == domain }) { c in
                        VStack(alignment: .leading, spacing: 4) {
                            (Text("\(c.code) \(c.name): ").fontWeight(.semibold) + Text("not in a recording. \(c.reason)"))
                                .font(.footnote).foregroundStyle(AppTheme.textSecondary)
                            if let about = AudioRubricComponent.about[c.code] {
                                Text(about).font(.caption.italic()).foregroundStyle(AppTheme.textSecondary)
                            }
                        }
                        .padding(14)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
                    }
                }
            }
            if !teacherPreview, let extra = report.additionalContent,
               !(extra.notes ?? []).isEmpty || !(extra.waysIn ?? []).isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("More from the Content Specialist").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                        Text("Other coaching suggestions on this lesson\u{2019}s content. They don\u{2019}t change any level above.")
                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    ForEach(extra.notes ?? []) { SpecialistNoteCard(note: $0) }
                    if let ways = extra.waysIn, !ways.isEmpty {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Ways in, next time").font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
                            ForEach(Array(ways.enumerated()), id: \.offset) { _, w in
                                Text("• \(w)").font(.footnote).foregroundStyle(AppTheme.textPrimary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
                        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
                    }
                }
            }
        }
    }

    private var domains: [String] {
        var seen: [String] = []
        for c in report.components where !seen.contains(c.domain) { seen.append(c.domain) }
        return seen
    }

    private var aboutSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                (Text("About This Lesson")
                    + Text(report.about?.heading.map { " · \($0)" } ?? "").foregroundColor(AppTheme.textSecondary))
                    .font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Spacer(minLength: 8)
                aboutActions
            }
            if let aboutBody {
                aboutBody
            } else if let about = report.about {
                Text(about.text).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            } else if let aboutMissing {
                aboutMissing
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.mintTint.opacity(0.35), in: RoundedRectangle(cornerRadius: 18))
        .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.forest.opacity(0.2)))
    }

    private func planningSection(_ planning: SharedSelfEvalReport.Planning) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Domain 1: Planning and Preparation").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                Text("From the lesson plan: \(planning.label ?? "attached plan"). Each level is suggested from the plan as written.")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
            }
            ForEach(planning.components) { c in
                VStack(alignment: .leading, spacing: 8) {
                    RubricComponentHeader(code: c.code, name: c.name)
                    RubricLevelBadge(level: c.level, source: .plan, code: c.code)
                    PlanExcerptList(excerpts: c.excerpts ?? [])
                    if let explanation = c.explanation, !explanation.isEmpty {
                        Text(explanation).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    }
                    ReportTeacherNote(note: c.teacherNote)
                }
                .rubricCard()
            }
            if let full = planning.fullPlan, !full.isEmpty {
                DisclosureGroup {
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(Array(full.enumerated()), id: \.offset) { _, s in
                            VStack(alignment: .leading, spacing: 2) {
                                Text(s.ref.uppercased()).font(.caption2.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                                Text(s.text).font(.footnote).foregroundStyle(AppTheme.textPrimary)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    .padding(.top, 8)
                } label: {
                    Text("The full lesson plan").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                }
                .tint(AppTheme.forest)
                .padding(14)
                .background(Color.white, in: RoundedRectangle(cornerRadius: 18))
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(AppTheme.hairline))
            }
        }
    }

    private func componentCard(_ c: SharedSelfEvalReport.Component) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            RubricComponentHeader(code: c.code, name: c.name)
            RubricLevelBadge(level: c.level, code: c.code)
            if let summary = c.summary, !summary.isEmpty {
                Text(summary).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ForEach(Array((c.evidence ?? []).enumerated()), id: \.offset) { _, item in
                HStack(alignment: .top, spacing: 8) {
                    Rectangle().fill(AppTheme.gold.opacity(0.6)).frame(width: 2)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\u{201C}\(item.text)\u{201D}").font(.footnote).foregroundStyle(AppTheme.textPrimary)
                        Text("\(ReportConfidence.formatDuration(item.timestampSec)) · \(item.kind)")
                            .font(.caption2).foregroundStyle(AppTheme.textSecondary)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            if !teacherPreview, let notes = c.contentNotes, !notes.isEmpty {
                Text("FROM THE CONTENT SPECIALIST").font(.caption2.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                    .padding(.top, 4)
                ForEach(notes) { SpecialistNoteCard(note: $0) }
            }
            if let nextStep = c.nextStep, !nextStep.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    Text("NEXT STEP").font(.caption2.weight(.bold)).foregroundStyle(AppTheme.terracotta600)
                    Text(nextStep).font(.footnote).foregroundStyle(AppTheme.textPrimary)
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.goldTint.opacity(0.6), in: RoundedRectangle(cornerRadius: 12))
            }
            ReportTeacherNote(note: c.teacherNote)
        }
        .rubricCard()
    }
}

extension SelfEvalReportView where AboutActions == EmptyView, AboutBody == EmptyView, AboutMissing == EmptyView {
    /// The plain report, as the supervisor reads it.
    init(report: SharedSelfEvalReport, teacherPreview: Bool = false) {
        self.report = report
        self.teacherPreview = teacherPreview
        self.aboutActions = EmptyView()
        self.aboutBody = nil
        self.aboutMissing = nil
    }
}

private struct ReportTeacherNote: View {
    let note: String?

    var body: some View {
        if let note, !note.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Text("TEACHER\u{2019}S NOTE").font(.caption2.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                Text(note).font(.footnote).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
        }
    }
}

struct SpecialistNoteCard: View {
    let note: AudioContentNote

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(note.label).font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
            Text(note.text).font(.footnote).foregroundStyle(AppTheme.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
            Text("\u{201C}\(note.excerpt)\u{201D} · \(ReportConfidence.formatDuration(note.timestampSec))")
                .font(.caption2).foregroundStyle(AppTheme.textSecondary)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
    }
}
