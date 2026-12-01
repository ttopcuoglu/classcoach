import SwiftUI

/// A classroom observation as the teacher receives it, and as the supervisor
/// edits it before sending (the same view, so the draft can't show something
/// the teacher won't get). Each component shows its evidence by source:
/// Observed (the supervisor's answer), Observer notes, From the recording.
/// Mirrors web/src/components/ObservationReportView.tsx.
struct ObservationReportContent: View {
    let observation: Observation
    let report: ObservationReport
    /// The supervisor's draft: a level picker on every component.
    var onLevel: ((String, Int?) -> Void)? = nil
    /// Levels changed on this screen, shown at once while they save.
    var levelOverrides: [String: Int?] = [:]
    var showComments = true

    private var domains: [String] {
        var seen: [String] = []
        for c in report.components where !seen.contains(c.domain) { seen.append(c.domain) }
        return seen
    }

    private func level(_ code: String, _ base: Int?) -> Int? {
        if let o = levelOverrides[code] { return o }
        return base
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            about

            if showComments, let comments = report.comments, !comments.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Observer’s comments").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    Text(comments).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .observationCard()
            }

            if let planning = report.planning, !planning.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Domain 1: Planning and Preparation").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                        Text("From the lesson plan, as written.").font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    ForEach(planning) { c in
                        planningCard(c)
                    }
                }
            }

            ForEach(domains, id: \.self) { domain in
                VStack(alignment: .leading, spacing: 10) {
                    Text(domain).font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                    ForEach(report.components.filter { $0.domain == domain }) { c in
                        componentCard(c)
                    }
                }
            }
        }
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("About This Lesson").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
            Text(ObservationFormat.heading(observation)).font(.subheadline).foregroundStyle(AppTheme.textSecondary)
            if let about = report.about, !about.isEmpty {
                Text(about).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let pvl = report.planVsLesson, !pvl.isEmpty {
                (Text("Plan and lesson: ").fontWeight(.semibold) + Text(pvl))
                    .font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if report.recordingMissing {
                Text("There was no usable recording, so this report rests on what the observer saw\(report.planning != nil ? " and the lesson plan" : "").")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.mintTint.opacity(0.3), in: RoundedRectangle(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(AppTheme.forest.opacity(0.2)))
    }

    private func planningCard(_ c: PlanningComponent) -> some View {
        let lv = level(c.code, c.level)
        return VStack(alignment: .leading, spacing: 10) {
            RubricComponentHeader(code: c.code, name: c.name)
            if let onLevel {
                ObservationLevelPicker(value: lv, suggested: nil) { onLevel(c.code, $0) }
            }
            RubricLevelBadge(level: lv, source: .plan, code: c.code)
            if let excerpts = c.excerpts, !excerpts.isEmpty {
                sourceLabel("From the plan")
                PlanExcerptList(excerpts: excerpts)
            }
            if let ex = c.explanation, !ex.isEmpty {
                Text(ex).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .rubricCard()
    }

    private func componentCard(_ c: ObservationComponent) -> some View {
        let lv = level(c.code, c.level)
        return VStack(alignment: .leading, spacing: 10) {
            RubricComponentHeader(code: c.code, name: c.name)
            if let onLevel {
                ObservationLevelPicker(value: lv, suggested: c.suggestedLevel, showSuggested: true) { onLevel(c.code, $0) }
            }
            RubricLevelBadge(level: lv, source: .recording, code: c.code)
            if !c.reason.isEmpty {
                Text(c.reason).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if let observed = c.observed, let answer = observed.answer {
                VStack(alignment: .leading, spacing: 3) {
                    sourceLabel("Observed")
                    if let q = observed.question {
                        Text(q).font(.caption).foregroundStyle(AppTheme.textSecondary)
                    }
                    Text(answer).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                }
                .evidenceBox()
            }

            if !c.notes.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    sourceLabel("Observer notes")
                    ForEach(Array(c.notes.enumerated()), id: \.offset) { _, n in
                        (Text("\(ObservationFormat.clock(n.atSec)) · ").font(.caption).foregroundColor(AppTheme.textSecondary)
                         + Text(n.text).font(.subheadline).foregroundColor(AppTheme.textPrimary))
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .evidenceBox()
            }

            if !c.recording.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    sourceLabel("From the recording")
                    ForEach(Array(c.recording.enumerated()), id: \.offset) { _, e in
                        HStack(alignment: .top, spacing: 8) {
                            Rectangle().fill(AppTheme.gold.opacity(0.6)).frame(width: 2)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("\u{201C}\(e.text)\u{201D}").font(.footnote).foregroundStyle(AppTheme.textPrimary)
                                Text("\(ObservationFormat.clock(e.timestampSec)) · \(e.kind)").font(.caption2).foregroundStyle(AppTheme.textSecondary)
                            }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }

            if let d = c.disagreement, !d.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    sourceLabel("Where the sources differ")
                    Text(d).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.goldTint.opacity(0.4), in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.gold.opacity(0.5)))
            }

            if let next = c.nextStep, !next.isEmpty {
                VStack(alignment: .leading, spacing: 3) {
                    Text("NEXT STEP").font(.caption2.weight(.bold)).tracking(0.8).foregroundStyle(AppTheme.terracotta600)
                    Text(next).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.goldTint.opacity(0.5), in: RoundedRectangle(cornerRadius: 12))
            }
        }
        .rubricCard()
    }

    private func sourceLabel(_ s: String) -> some View {
        Text(s.uppercased()).font(.caption2.weight(.semibold)).tracking(0.8).foregroundStyle(AppTheme.textSecondary)
    }
}

private extension View {
    func evidenceBox() -> some View {
        padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.white, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(AppTheme.hairline))
    }
}

/// "Your level", with Wivoza's suggestion beside it.
struct ObservationLevelPicker: View {
    let value: Int?
    let suggested: Int?
    var showSuggested = false
    let onChange: (Int?) -> Void

    private func name(_ l: Int?) -> String {
        guard let l, let n = AudioRubricComponent.levelNames[l] else { return "Not enough evidence" }
        return "Level \(l) · \(n)"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Text("Your level").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                Menu {
                    ForEach([4, 3, 2, 1], id: \.self) { l in
                        Button(name(l)) { onChange(l) }
                    }
                    Button("Not enough evidence") { onChange(nil) }
                } label: {
                    HStack(spacing: 4) {
                        Text(name(value)).lineLimit(1)
                        Image(systemName: "chevron.up.chevron.down").font(.caption2)
                    }
                    .font(.subheadline.weight(.medium)).foregroundStyle(AppTheme.textPrimary)
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 10))
                    .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(AppTheme.hairline))
                }
            }
            if showSuggested {
                Text("Wivoza suggested \(suggested == nil ? "not enough evidence" : name(suggested))\(value != suggested ? " · changed by you" : "")")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}
