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
    /// The supervisor's draft: Agree with a level as it stands.
    var onConfirm: ((String) -> Void)? = nil
    /// Codes confirmed on this screen, on top of report.confirmed.
    var confirmedHere: Set<String> = []
    var showComments = true
    /// "Save as PDF", for the share sheet (Print, Files, Mail).
    var pdfButton = true

    @State private var pdf: ObservationPDFFile?
    @State private var pdfError: String?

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

            professionalSection

            summarySection

            if pdfButton {
                VStack(alignment: .leading, spacing: 6) {
                    ObservationSecondaryButton(title: "Save as PDF") { makePDF() }
                    if let pdfError { Text(pdfError).font(.footnote).foregroundStyle(AppTheme.terracotta600) }
                }
            }
        }
        .sheet(item: $pdf) { f in ObservationShareSheet(items: [f.url]) }
    }

    private func makePDF() {
        do {
            let url = try ObservationPDF.make(observation: observation, report: report, level: level)
            pdf = ObservationPDFFile(url: url)
            pdfError = nil
        } catch {
            pdfError = "Couldn’t make the PDF. Please try again."
        }
    }

    // MARK: Summary of the evaluation

    @ViewBuilder private var summarySection: some View {
        let score = report.score(level: level)
        if (report.overall?.isEmpty == false) || score != nil {
            VStack(alignment: .leading, spacing: 10) {
                Text("Summary of the evaluation").font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                if let overall = report.overall, !overall.isEmpty {
                    Text(overall).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let score {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("FINAL SCORING").font(.caption2.weight(.semibold)).tracking(0.8).foregroundStyle(AppTheme.textSecondary)
                        Text("\(String(format: "%.1f", score.average)) · \(RubricScaleLevel.name(report.levels, score.level))")
                            .font(.heading(.title3)).foregroundStyle(AppTheme.forest)
                        Text("Average of \(score.rated) rated component\(score.rated == 1 ? "" : "s")\(score.rated < score.of ? " (\(score.of - score.rated) without enough evidence not counted)" : "")")
                            .font(.caption).foregroundStyle(AppTheme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                        ForEach(score.domains, id: \.domain) { d in
                            HStack(alignment: .top) {
                                Text(d.domain).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                                Spacer(minLength: 8)
                                Text(String(format: "%.1f", d.average)).font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.textPrimary)
                            }
                        }
                    }
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(AppTheme.mintTint.opacity(0.3), in: RoundedRectangle(cornerRadius: 14))
                    .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(AppTheme.forest.opacity(0.2)))
                }
            }
            .observationCard()
        }
    }

    // MARK: Rated by the supervisor alone

    private func filled(_ c: ProfessionalItem) -> Bool {
        level(c.code, c.level) != nil || !c.reason.trimmingCharacters(in: .whitespaces).isEmpty
    }

    /// Danielson's Domain 4, or a school rubric's items a lesson can't show.
    /// Wivoza never rates them; the teacher sees only the ones filled in.
    @ViewBuilder private var professionalSection: some View {
        let shown = onLevel != nil ? report.professional : report.professional.filter(filled)
        if !shown.isEmpty {
            let groups: [String] = shown.reduce(into: []) { acc, c in if !acc.contains(c.domain) { acc.append(c.domain) } }
            ForEach(Array(groups.enumerated()), id: \.element) { i, domain in
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(domain.isEmpty ? "Domain 4: Principled Teaching" : domain).font(.heading(.headline)).foregroundStyle(AppTheme.forest)
                        if i == 0 {
                            Text(onLevel != nil
                                 ? "Yours to rate from what you know of their work beyond this lesson. Wivoza doesn’t rate \(report.isSchoolRubric ? "items a lesson can’t show" : "these"); any you leave blank stay out of the report and the final scoring."
                                 : "From the observer’s own knowledge of your work beyond this lesson.")
                                .font(.caption).foregroundStyle(AppTheme.textSecondary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    ForEach(shown.filter { $0.domain == domain }) { c in
                        professionalCard(c)
                    }
                }
            }
        }
    }

    private func professionalCard(_ c: ProfessionalItem) -> some View {
        let lv = level(c.code, c.level)
        return VStack(alignment: .leading, spacing: 10) {
            RubricComponentHeader(code: c.code, name: c.name)
            if let onLevel {
                ObservationLevelPicker(value: lv, suggested: nil, levels: report.levels, emptyLabel: "Not rated") { onLevel(c.code, $0) }
            } else if let lv {
                if report.isSchoolRubric {
                    ScaleLevelBadge(level: lv, levels: report.levels)
                } else {
                    RubricLevelBadge(level: lv)
                }
            }
            if !c.reason.isEmpty {
                Text(c.reason).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            } else if onLevel != nil {
                Text("Notes on these can be written on the web.").font(.caption).foregroundStyle(AppTheme.textSecondary)
            }
        }
        .rubricCard()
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
                confirmButton(c.code, lv)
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
                ObservationLevelPicker(value: lv, suggested: c.suggestedLevel, showSuggested: true, levels: report.levels) { onLevel(c.code, $0) }
                confirmButton(c.code, lv)
            }
            if report.isSchoolRubric {
                ScaleLevelBadge(level: lv, levels: report.levels)
            } else {
                RubricLevelBadge(level: lv, source: .recording, code: c.code)
            }
            if !c.reason.isEmpty {
                Text(c.reason).font(.subheadline).foregroundStyle(AppTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }

            // One combined note per item (web report.combined): the sources
            // it was written from are the observer's alone, behind a toggle
            // on the draft and never shown to the teacher.
            if !report.combined {
                sources(c)
            } else if onLevel != nil {
                DisclosureGroup {
                    sources(c).padding(.top, 6)
                } label: {
                    Text("What this note was written from (only you see this)")
                        .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                }
                .tint(AppTheme.textSecondary)
            }
        }
        .rubricCard()
    }

    /// Agree with the level as shown, or a mark that it is confirmed. Every
    /// rated level needs one before the draft can be sent (2026-12-08).
    @ViewBuilder private func confirmButton(_ code: String, _ lv: Int?) -> some View {
        if let onConfirm, let lv {
            if report.confirmed.contains(code) || confirmedHere.contains(code) {
                Label("Confirmed", systemImage: "checkmark")
                    .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(AppTheme.mintTint, in: Capsule())
            } else {
                Button("Agree with Level \(lv)") { onConfirm(code) }
                    .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.forest)
                    .padding(.horizontal, 12).padding(.vertical, 5)
                    .overlay(Capsule().strokeBorder(AppTheme.forest))
                    .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder private func sources(_ c: ObservationComponent) -> some View {
        VStack(alignment: .leading, spacing: 10) {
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
    /// The scale, lowest first: Danielson's four or a school rubric's own.
    var levels: [RubricScaleLevel] = RubricScaleLevel.danielson
    var emptyLabel = "Not enough evidence"
    let onChange: (Int?) -> Void

    private func name(_ l: Int?) -> String {
        guard let l else { return emptyLabel }
        return "Level \(l) · \(RubricScaleLevel.name(levels, l))"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 8) {
                Text("Your level").font(.subheadline.weight(.semibold)).foregroundStyle(AppTheme.forest)
                Menu {
                    ForEach(levels.map(\.value).reversed(), id: \.self) { l in
                        Button(name(l)) { onChange(l) }
                    }
                    Button(emptyLabel) { onChange(nil) }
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
                Text("Wivoza suggested \(suggested.map { name($0) } ?? "not enough evidence")\(value != suggested ? " · changed by you" : "")")
                    .font(.caption).foregroundStyle(AppTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// A level on a school's own rubric: its name, no Danielson descriptions.
/// Mirrors `ScaleBadge` in web/src/components/ObservationReportView.tsx.
struct ScaleLevelBadge: View {
    let level: Int?
    let levels: [RubricScaleLevel]

    var body: some View {
        if let level {
            HStack(spacing: 10) {
                HStack(spacing: 4) {
                    ForEach(levels.map(\.value), id: \.self) { step in
                        Capsule()
                            .fill(step <= level ? AppTheme.forest : AppTheme.hairline)
                            .frame(width: levels.count > 4 ? 18 : 24, height: 8)
                    }
                }
                .accessibilityHidden(true)
                Text("Level \(level) · \(RubricScaleLevel.name(levels, level))")
                    .font(.subheadline.weight(.bold)).foregroundStyle(AppTheme.forest)
            }
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Level \(level) of \(levels.count): \(RubricScaleLevel.name(levels, level))")
        } else {
            Text("Not enough evidence in this recording")
                .font(.caption.weight(.semibold)).foregroundStyle(AppTheme.textSecondary)
                .padding(.horizontal, 10).padding(.vertical, 4)
                .overlay(Capsule().strokeBorder(AppTheme.hairline, style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
        }
    }
}

// MARK: - Save as PDF

struct ObservationPDFFile: Identifiable {
    let url: URL
    var id: String { url.path }
}

/// The share sheet: Print, Save to Files, Mail and the rest.
struct ObservationShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    func updateUIViewController(_ vc: UIActivityViewController, context: Context) {}
}

/// The observation as a printable PDF: what the teacher receives, the way the
/// web's "Print or save as PDF" prints it. Editing controls and the sources
/// of a combined note stay out; Domain 4 items left blank stay out.
enum ObservationPDF {
    static func make(observation o: Observation, report r: ObservationReport, level: (String, Int?) -> Int?) throws -> URL {
        let html = self.html(o, r, level)
        let page = CGRect(x: 0, y: 0, width: 612, height: 792) // US Letter
        let renderer = UIPrintPageRenderer()
        renderer.addPrintFormatter(UIMarkupTextPrintFormatter(markupText: html), startingAtPageAt: 0)
        renderer.setValue(page, forKey: "paperRect")
        renderer.setValue(page.insetBy(dx: 50, dy: 50), forKey: "printableRect")
        let data = NSMutableData()
        UIGraphicsBeginPDFContextToData(data, page, [kCGPDFContextTitle as String: "Classroom Observation"])
        renderer.prepare(forDrawingPages: NSRange(location: 0, length: renderer.numberOfPages))
        for i in 0..<renderer.numberOfPages {
            UIGraphicsBeginPDFPage()
            renderer.drawPage(at: i, in: UIGraphicsGetPDFContextBounds())
        }
        UIGraphicsEndPDFContext()

        let name = ["Observation", o.teacherName, ObservationFormat.shortDate(o.observedDate)]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " - ")
            .replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(name).pdf")
        try data.write(to: url, options: .atomic)
        return url
    }

    private static func esc(_ s: String) -> String {
        s.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\n", with: "<br>")
    }

    private static func levelText(_ r: ObservationReport, _ l: Int?) -> String {
        guard let l else { return "Not enough evidence" }
        return "Level \(l) · \(RubricScaleLevel.name(r.levels, l))"
    }

    static func html(_ o: Observation, _ r: ObservationReport, _ level: (String, Int?) -> Int?) -> String {
        var b = ""
        b += "<p class='eyebrow'>WIVOZA · CLASSROOM OBSERVATION</p>"
        b += "<h1>\(esc(o.lessonTitle?.isEmpty == false ? o.lessonTitle! : "Observed lesson"))</h1>"
        b += "<p class='meta'>\(esc(ObservationFormat.heading(o)))\(o.observerName.map { esc(" · Observed by \($0)") } ?? "")</p>"
        if let fw = r.frameworkName, !fw.isEmpty { b += "<p class='meta'>\(esc(fw))</p>" }

        b += "<h2>About This Lesson</h2>"
        if let about = r.about, !about.isEmpty { b += "<p>\(esc(about))</p>" }
        if let pvl = r.planVsLesson, !pvl.isEmpty { b += "<p><b>Plan and lesson: </b>\(esc(pvl))</p>" }
        if r.recordingMissing { b += "<p class='small'>There was no usable recording, so this report rests on what the observer saw.</p>" }

        if let comments = r.comments, !comments.isEmpty {
            b += "<h2>Observer’s comments</h2><p>\(esc(comments))</p>"
        }

        if let planning = r.planning, !planning.isEmpty {
            b += "<h2>Domain 1: Planning and Preparation</h2><p class='small'>From the lesson plan, as written.</p>"
            for c in planning {
                b += item(c.code, c.name, levelText(r, level(c.code, c.level)), c.explanation ?? "", nil)
            }
        }

        var domains: [String] = []
        for c in r.components where !domains.contains(c.domain) { domains.append(c.domain) }
        for d in domains {
            b += "<h2>\(esc(d))</h2>"
            for c in r.components where c.domain == d {
                // A combined note stands alone; an older report keeps its next step.
                b += item(c.code, c.name, levelText(r, level(c.code, c.level)), c.reason, r.combined ? nil : c.nextStep)
            }
        }

        // Rated by the supervisor alone: only what was filled in.
        let filled = r.professional.filter { level($0.code, $0.level) != nil || !$0.reason.trimmingCharacters(in: .whitespaces).isEmpty }
        var pdomains: [String] = []
        for c in filled where !pdomains.contains(c.domain) { pdomains.append(c.domain) }
        for d in pdomains {
            b += "<h2>\(esc(d.isEmpty ? "Domain 4: Principled Teaching" : d))</h2>"
            for c in filled where c.domain == d {
                let l = level(c.code, c.level)
                b += item(c.code, c.name, l == nil ? "" : levelText(r, l), c.reason, nil)
            }
        }

        let score = r.score(level: level)
        if (r.overall?.isEmpty == false) || score != nil {
            b += "<h2>Summary of the evaluation</h2>"
            if let overall = r.overall, !overall.isEmpty { b += "<p>\(esc(overall))</p>" }
            if let s = score {
                b += "<div class='score'><p class='eyebrow2'>FINAL SCORING</p>"
                b += "<p class='big'>\(String(format: "%.1f", s.average)) · \(esc(RubricScaleLevel.name(r.levels, s.level)))</p>"
                b += "<p class='small'>Average of \(s.rated) rated component\(s.rated == 1 ? "" : "s")\(s.rated < s.of ? " (\(s.of - s.rated) without enough evidence not counted)" : "")</p><table>"
                for d in s.domains { b += "<tr><td>\(esc(d.domain))</td><td class='num'>\(String(format: "%.1f", d.average))</td></tr>" }
                b += "</table></div>"
            }
        }

        let css = """
        body { font-family: -apple-system, Helvetica, sans-serif; font-size: 11pt; color: #1f2a24; line-height: 1.45; }
        h1 { font-size: 20pt; color: #1F3D33; margin: 2pt 0 4pt; }
        h2 { font-size: 13pt; color: #1F3D33; margin: 16pt 0 6pt; border-bottom: 1px solid #ddd5c4; padding-bottom: 3pt; }
        .eyebrow { font-size: 8pt; letter-spacing: 1.5pt; color: #B8892E; font-weight: bold; margin: 0; }
        .eyebrow2 { font-size: 8pt; letter-spacing: 1pt; color: #6b6b6b; font-weight: bold; margin: 0; }
        .meta { color: #5b6660; margin: 0 0 2pt; font-size: 10pt; }
        .small { color: #5b6660; font-size: 9pt; }
        .item { margin: 0 0 10pt; page-break-inside: avoid; }
        .code { background: #E9C46A; color: #1F3D33; font-weight: bold; font-size: 9pt; padding: 1pt 4pt; border-radius: 3pt; }
        .name { font-weight: bold; color: #1F3D33; }
        .level { font-weight: bold; color: #1F3D33; font-size: 10pt; margin: 3pt 0; }
        .next { background: #FBF3DE; padding: 5pt 7pt; border-radius: 4pt; }
        .score { border: 1px solid #c9d8d0; background: #EEF5F1; padding: 8pt 10pt; border-radius: 6pt; page-break-inside: avoid; }
        .big { font-size: 15pt; font-weight: bold; color: #1F3D33; margin: 2pt 0; }
        table { width: 100%; border-collapse: collapse; margin-top: 4pt; }
        td { padding: 2pt 0; } .num { text-align: right; font-weight: bold; }
        """
        return "<html><head><meta charset='utf-8'><style>\(css)</style></head><body>\(b)</body></html>"
    }

    private static func item(_ code: String, _ name: String, _ level: String, _ note: String, _ next: String?) -> String {
        var s = "<div class='item'><p><span class='code'>\(esc(code))</span> <span class='name'>\(esc(name))</span></p>"
        if !level.isEmpty { s += "<p class='level'>\(esc(level))</p>" }
        if !note.isEmpty { s += "<p>\(esc(note))</p>" }
        if let next, !next.isEmpty { s += "<p class='next'><b>Next step: </b>\(esc(next))</p>" }
        return s + "</div>"
    }
}
