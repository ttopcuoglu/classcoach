import SwiftUI

// Supervisor classroom observations — mirrors the Observation types in
// web/src/lib/api.ts (routes/observations.ts on the server).
//
// Decoded leniently on purpose: every field that could be null or missing is
// optional, status is a plain String, and the arrays default to empty. A
// single strict field once broke every live iPhone app.

// MARK: - Lenient decoding helpers

private extension KeyedDecodingContainer {
    func str(_ key: Key) -> String? { (try? decodeIfPresent(String.self, forKey: key)) ?? nil }
    func int(_ key: Key) -> Int? {
        if let v = (try? decodeIfPresent(Int.self, forKey: key)) ?? nil { return v }
        if let d = (try? decodeIfPresent(Double.self, forKey: key)) ?? nil { return Int(d.rounded()) }
        return nil
    }
    func double(_ key: Key) -> Double? { (try? decodeIfPresent(Double.self, forKey: key)) ?? nil }
    func bool(_ key: Key) -> Bool? { (try? decodeIfPresent(Bool.self, forKey: key)) ?? nil }
    func list<T: Decodable>(_ key: Key, _ type: T.Type) -> [T] {
        // One bad element must not cost the rest.
        guard let raw = (try? decodeIfPresent([ObsLenient<T>].self, forKey: key)) ?? nil else { return [] }
        return raw.compactMap(\.value)
    }
}

/// Decodes to nil instead of throwing.
struct ObsLenient<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) throws { value = try? T(from: decoder) }
}

// MARK: - Notes, components, report

struct ObservationNote: Decodable, Identifiable, Hashable {
    let noteId: String?
    let atSec: Double
    let text: String
    let code: String?
    var id: String { noteId ?? "\(atSec)-\(text)" }

    private enum K: String, CodingKey { case id, atSec, text, code }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        noteId = c.str(.id)
        atSec = c.double(.atSec) ?? 0
        text = c.str(.text) ?? ""
        code = c.str(.code)
    }
}

struct ObservationEvidenceMoment: Decodable, Hashable {
    let kind: String
    let timestampSec: Double
    let text: String

    private enum K: String, CodingKey { case kind, timestampSec, text }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        kind = c.str(.kind) ?? ""
        timestampSec = c.double(.timestampSec) ?? 0
        text = c.str(.text) ?? ""
    }
}

struct ObservationComponent: Decodable, Identifiable {
    var id: String { code }
    let code: String
    let name: String
    let domain: String
    let suggestedLevel: Int?
    var level: Int?
    let reason: String
    let observed: Observed?
    let notes: [ObservationNote]
    let recording: [ObservationEvidenceMoment]
    let disagreement: String?
    let nextStep: String?

    struct Observed: Decodable {
        let question: String?
        let answer: String?
    }

    private enum K: String, CodingKey { case code, name, domain, suggestedLevel, level, reason, observed, notes, recording, disagreement, nextStep }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        code = c.str(.code) ?? ""
        name = c.str(.name) ?? ""
        domain = c.str(.domain) ?? ""
        suggestedLevel = c.int(.suggestedLevel)
        level = c.int(.level)
        reason = c.str(.reason) ?? ""
        observed = (try? c.decodeIfPresent(Observed.self, forKey: .observed)) ?? nil
        notes = c.list(.notes, ObservationNote.self)
        recording = c.list(.recording, ObservationEvidenceMoment.self)
        disagreement = c.str(.disagreement)
        nextStep = c.str(.nextStep)
    }
}

struct ObservationReport: Decodable {
    let generatedAt: String?
    let frameworkName: String?
    let about: String?
    let planVsLesson: String?
    var planning: [PlanningComponent]?
    var components: [ObservationComponent]
    var comments: String?
    let recordingMissing: Bool
    /// A school's own rubric's levels, lowest first; nil on Danielson (1-4).
    let scale: [RubricScaleLevel]?
    /// Items the supervisor rates by hand: Danielson's Domain 4, or a school
    /// rubric's items a lesson can't show. Blank until the supervisor fills them.
    var professional: [ProfessionalItem]
    /// One combined note per component, in the observer's voice: the sources
    /// it was written from are the observer's alone (web report.combined).
    let combined: Bool
    /// The closing "Summary of the evaluation" paragraph.
    let overall: String?
    /// Codes whose level the observer confirmed; every rated one must be
    /// before sending (2026-12-08). Missing on older drafts = none.
    let confirmed: [String]

    private enum K: String, CodingKey { case generatedAt, frameworkName, about, planVsLesson, planning, components, comments, recordingMissing, scale, professional, combined, overall, confirmed }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        generatedAt = c.str(.generatedAt)
        frameworkName = c.str(.frameworkName)
        about = c.str(.about)
        planVsLesson = c.str(.planVsLesson)
        let plan = (try? c.decodeIfPresent([ObsLenient<PlanningComponent>].self, forKey: .planning)) ?? nil
        planning = plan?.compactMap(\.value)
        components = c.list(.components, ObservationComponent.self)
        comments = c.str(.comments)
        recordingMissing = c.bool(.recordingMissing) ?? false
        let sc = c.list(.scale, RubricScaleLevel.self)
        scale = sc.count >= 2 ? sc : nil
        professional = c.list(.professional, ProfessionalItem.self)
        combined = c.bool(.combined) ?? false
        overall = c.str(.overall)
        confirmed = c.list(.confirmed, String.self)
    }

    /// Rated items whose level isn't confirmed yet, given the levels as shown
    /// and what was confirmed on this screen. Mirrors unconfirmedCodes on the server.
    func unconfirmed(level: (String, Int?) -> Int?, confirmedHere: Set<String>) -> [String] {
        let done = Set(confirmed).union(confirmedHere)
        let planned: [(String, Int?)] = (planning ?? []).map { ($0.code, level($0.code, $0.level)) }
        let observed: [(String, Int?)] = components.map { ($0.code, level($0.code, $0.level)) }
        return (planned + observed).filter { $0.1 != nil && !done.contains($0.0) }.map(\.0)
    }

    /// The levels this report is rated on.
    var levels: [RubricScaleLevel] { scale ?? RubricScaleLevel.danielson }
    var isSchoolRubric: Bool { scale != nil }

    /// The final scoring from the levels as set: rated items only, by domain
    /// and overall, halves rounding up. Mirrors observationScore on the
    /// server and the web. `level` resolves a code to its level as shown.
    func score(level: (String, Int?) -> Int?) -> ObservationScore? {
        var all: [(domain: String, level: Int?)] = []
        for c in planning ?? [] { all.append((c.domain ?? "Domain 1: Planning and Preparation", level(c.code, c.level))) }
        for c in components { all.append((c.domain, level(c.code, c.level))) }
        // Domain 4 (and a school rubric's hand-rated items) count only where rated.
        for c in professional { if let l = level(c.code, c.level) { all.append((c.domain, l)) } }
        let round1 = { (n: Double) in (n * 10).rounded() / 10 }
        let avg = { (xs: [Int]) -> Double? in xs.isEmpty ? nil : round1(Double(xs.reduce(0, +)) / Double(xs.count)) }
        let rated = all.compactMap(\.level)
        guard let average = avg(rated) else { return nil }
        var domains: [String] = []
        for c in all where !domains.contains(c.domain) { domains.append(c.domain) }
        let top = levels.count
        return ObservationScore(
            average: average,
            level: min(top, max(1, Int((average + 0.5).rounded(.down)))),
            rated: rated.count,
            of: all.count,
            domains: domains.compactMap { d in avg(all.filter { $0.domain == d }.compactMap(\.level)).map { (d, $0) } }
        )
    }
}

struct ObservationScore {
    let average: Double
    let level: Int
    let rated: Int
    let of: Int
    let domains: [(domain: String, average: Double)]
}

// MARK: - A school's own rubric (server/src/lib/schoolRubric.ts)

struct RubricScaleLevel: Decodable, Hashable {
    let value: Int
    let name: String

    static let danielson: [RubricScaleLevel] = (1...4).map { RubricScaleLevel(value: $0, name: AudioRubricComponent.levelNames[$0] ?? "") }

    init(value: Int, name: String) { self.value = value; self.name = name }
    private enum K: String, CodingKey { case value, name }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        guard let v = c.int(.value) else { throw DecodingError.dataCorruptedError(forKey: .value, in: c, debugDescription: "no value") }
        value = v
        name = c.str(.name) ?? "Level \(v)"
    }

    static func name(_ levels: [RubricScaleLevel], _ value: Int) -> String {
        levels.first { $0.value == value }?.name ?? "Level \(value)"
    }
}

/// An item the supervisor rates by hand.
struct ProfessionalItem: Decodable, Identifiable {
    var id: String { code }
    let code: String
    let name: String
    let domain: String
    var level: Int?
    let reason: String

    private enum K: String, CodingKey { case code, name, domain, level, reason }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        guard let code = c.str(.code) else { throw DecodingError.dataCorruptedError(forKey: .code, in: c, debugDescription: "no code") }
        self.code = code
        name = c.str(.name) ?? code
        domain = c.str(.domain) ?? ""
        level = c.int(.level)
        reason = c.str(.reason) ?? ""
    }
}

/// The rubric an observation started under (a copy; later edits never reach it).
struct ObservationRubric: Decodable {
    let name: String
    let components: [Item]
    let questions: [ObservationQuestion]

    struct Item: Decodable {
        let code: String
        let name: String
        let description: String
        let observable: Bool

        private enum K: String, CodingKey { case code, name, description, observable }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: K.self)
            guard let code = c.str(.code) else { throw DecodingError.dataCorruptedError(forKey: .code, in: c, debugDescription: "no code") }
            self.code = code
            name = c.str(.name) ?? code
            description = c.str(.description) ?? ""
            observable = c.bool(.observable) ?? true
        }
    }

    private struct RawQuestion: Decodable {
        let id: String
        let codes: [String]
        let title: String
        let text: String
        let options: [RawOption]
    }
    private struct RawOption: Decodable { let key: String; let label: String }

    private enum K: String, CodingKey { case name, components, questions }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        name = c.str(.name) ?? "School rubric"
        components = c.list(.components, Item.self)
        questions = c.list(.questions, RawQuestion.self).map {
            ObservationQuestion(id: $0.id, codes: $0.codes, title: $0.title, text: $0.text, options: $0.options.map { (key: $0.key, label: $0.label) })
        }
    }
}

/// PlanningComponent's fields are `let`; a changed level is kept beside it.
extension ObservationReport {
    mutating func setLevel(_ level: Int?, code: String) {
        for i in components.indices where components[i].code == code { components[i].level = level }
        for i in professional.indices where professional[i].code == code { professional[i].level = level }
    }
}

// MARK: - Observation

/// What the list, the detail and the teacher's received view all read. One
/// type for all three: the detail fields are simply absent on a list row.
struct Observation: Decodable, Identifiable {
    let id: String
    let teacherId: String?
    let teacherName: String
    let lessonTitle: String?
    let subject: String?
    let gradeLevel: String?
    let observedAt: String?
    let durationSec: Double?
    let status: String
    let sentAt: String?
    let recordingNow: Bool
    /// The list only: what's really next when the status alone would mislead
    /// (server observationStep): not_recorded, processing, pick_voice, add_answers.
    let step: String?

    // Detail (supervisor)
    let failureReason: String?
    let answers: [String: String]
    let notes: [ObservationNote]
    let closingNote: String?
    let answeredAt: String?
    let hasRecording: Bool
    let sessionId: String?
    let sessionStatus: String?
    let plan: Plan?
    var report: ObservationReport?
    /// The school's own rubric this observation uses; nil for Danielson.
    let rubric: ObservationRubric?

    // Received (teacher)
    let observerName: String?
    let hasLesson: Bool

    struct Plan: Decodable {
        let label: String?
        let sections: Int?
    }

    private enum K: String, CodingKey {
        case id, teacherId, teacherName, lessonTitle, subject, gradeLevel, observedAt, durationSec, status, sentAt, recordingNow, step
        case failureReason, answers, notes, closingNote, answeredAt, hasRecording, sessionId, sessionStatus, plan, report, rubric
        case observerName, hasLesson
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        id = try c.decode(String.self, forKey: .id)
        teacherId = c.str(.teacherId)
        teacherName = c.str(.teacherName) ?? ""
        lessonTitle = c.str(.lessonTitle)
        subject = c.str(.subject)
        gradeLevel = c.str(.gradeLevel)
        observedAt = c.str(.observedAt)
        durationSec = c.double(.durationSec)
        status = c.str(.status) ?? ""
        sentAt = c.str(.sentAt)
        recordingNow = c.bool(.recordingNow) ?? false
        step = c.str(.step)
        failureReason = c.str(.failureReason)
        // Values are option keys; anything that isn't a string is dropped.
        if let raw = (try? c.decodeIfPresent([String: ObsLenient<String>].self, forKey: .answers)) ?? nil {
            answers = raw.compactMapValues(\.value)
        } else {
            answers = [:]
        }
        notes = c.list(.notes, ObservationNote.self)
        closingNote = c.str(.closingNote)
        answeredAt = c.str(.answeredAt)
        hasRecording = c.bool(.hasRecording) ?? false
        sessionId = c.str(.sessionId)
        sessionStatus = c.str(.sessionStatus)
        plan = (try? c.decodeIfPresent(Plan.self, forKey: .plan)) ?? nil
        report = (try? c.decodeIfPresent(ObservationReport.self, forKey: .report)) ?? nil
        rubric = (try? c.decodeIfPresent(ObservationRubric.self, forKey: .rubric)) ?? nil
        observerName = c.str(.observerName)
        hasLesson = c.bool(.hasLesson) ?? false
    }

    var observedDate: Date? { ObservationFormat.date(observedAt) }
}

struct ObservableTeacher: Decodable, Identifiable {
    let id: String
    let name: String
    let email: String?
    let subject: String?
    let gradeLevel: String?
    let mine: Bool

    private enum K: String, CodingKey { case id, name, email, subject, gradeLevel, mine }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        id = try c.decode(String.self, forKey: .id)
        email = c.str(.email)
        name = c.str(.name) ?? email ?? ""
        subject = c.str(.subject)
        gradeLevel = c.str(.gradeLevel)
        mine = c.bool(.mine) ?? false
    }
}

struct ObservationNotesResponse: Decodable {
    let notes: [ObservationNote]
    private enum K: String, CodingKey { case notes }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        notes = c.list(.notes, ObservationNote.self)
    }
}

// MARK: - The five questions (web/src/lib/observationQuestions.ts)

struct ObservationQuestion: Identifiable {
    let id: String
    let codes: [String]
    let title: String
    let text: String
    let options: [(key: String, label: String)]
}

enum ObservationQuestions {
    private static let notObserved = (key: "not_observed", label: "Not observed")

    /// Mirrors server/src/lib/observationReport.ts: the server only accepts
    /// these ids and option keys.
    static let all: [ObservationQuestion] = [
        ObservationQuestion(
            id: "management", codes: ["2c", "2d"], title: "Classroom management",
            text: "How smoothly did routines, transitions, and student behavior support learning?",
            options: [("smooth", "Smoothly"), ("some", "Some interruptions"), ("frequent", "Frequent interruptions"), notObserved]
        ),
        ObservationQuestion(
            id: "climate", codes: ["2a"], title: "Classroom climate",
            text: "How respectful and supportive were interactions among students and with the teacher?",
            options: [("warm", "Warm and respectful"), ("mostly", "Mostly respectful"), ("unkind", "Some unkind or dismissive interactions"), notObserved]
        ),
        ObservationQuestion(
            id: "understanding", codes: ["3d"], title: "Student understanding",
            text: "Among the students whose work or responses you checked, how many showed understanding of the lesson?",
            options: [("most", "Most"), ("some", "Some"), ("few", "Few"), notObserved]
        ),
        ObservationQuestion(
            id: "physical", codes: ["2e"], title: "Physical organization",
            text: "Did the room layout, visibility, and access to materials support student participation?",
            options: [("yes", "Yes"), ("partly", "Partly"), ("no", "No"), notObserved]
        ),
        ObservationQuestion(
            id: "engagement", codes: ["3c"], title: "Student engagement",
            text: "About how many students were actively participating in the learning task?",
            options: [("all", "All or almost all"), ("most", "Most"), ("half", "About half"), ("few", "Few"), notObserved]
        ),
    ]

    /// Plain names for tagging a note with a component, in Danielson order.
    static let noteTags: [(code: String, label: String)] = [
        ("2a", "Classroom climate"),
        ("2b", "Effort and persistence"),
        ("2c", "Routines and transitions"),
        ("2d", "Student behavior"),
        ("2e", "Physical organization"),
        ("3a", "What students are learning"),
        ("3b", "Student discussion"),
        ("3c", "Student engagement"),
        ("3d", "Student understanding"),
        ("3e", "Help for students who need it"),
    ]

    static func tagLabel(_ code: String?) -> String? {
        guard let code else { return nil }
        return noteTags.first { $0.code == code }?.label ?? code
    }

    /// Note starters for what the five questions don't ask.
    static let notePrompts: [(code: String, label: String, placeholder: String)] = [
        ("2b", "Effort and persistence", "Did students stick with hard parts, revise, care about getting it right?"),
        ("3a", "What students said they were learning", "What did students say when you asked what they were learning and why?"),
        ("3b", "Pair and group discussion", "Were pairs or groups discussing the content? How many?"),
        ("3e", "Help for students who struggled or finished early", "What happened when students got stuck or finished early?"),
    ]

    static let grades = ["6", "7", "8", "9", "10", "11", "12"]

    // A school's own rubric (web/src/lib/observationQuestions.ts): its
    // questions, and its observable items as note tags.

    static func questions(for rubric: ObservationRubric?) -> [ObservationQuestion] {
        guard let rubric, !rubric.questions.isEmpty else { return rubric == nil ? all : [] }
        return rubric.questions
    }

    static func tags(for rubric: ObservationRubric?) -> [(code: String, label: String)] {
        guard let rubric else { return noteTags }
        return rubric.components.filter(\.observable).map { ($0.code, "\($0.code) \($0.name)") }
    }

    static func tagLabel(_ code: String?, rubric: ObservationRubric?) -> String? {
        guard let code else { return nil }
        return tags(for: rubric).first { $0.code == code }?.label ?? code
    }

    /// On a school's rubric, its first four observable items no question asks about.
    static func prompts(for rubric: ObservationRubric?) -> [(code: String, label: String, placeholder: String)] {
        guard let rubric else { return notePrompts }
        let asked = Set(rubric.questions.flatMap(\.codes))
        return rubric.components.filter { $0.observable && !asked.contains($0.code) }.prefix(4).map {
            ($0.code, $0.name, $0.description.isEmpty ? "What did you see of \($0.name.lowercased())?" : $0.description)
        }
    }
}

// MARK: - Formatting

enum ObservationFormat {
    static func date(_ iso: String?) -> Date? {
        guard let iso else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }

    static func clock(_ sec: Double) -> String {
        let s = max(0, Int(sec))
        return "\(s / 60):" + String(format: "%02d", s % 60)
    }

    static func shortDate(_ d: Date?) -> String? {
        d.map { $0.formatted(.dateTime.month(.abbreviated).day().year()) }
    }

    static func longDate(_ d: Date?) -> String? {
        d.map { $0.formatted(.dateTime.month(.wide).day().year()) }
    }

    static func time(_ d: Date?) -> String? {
        d.map { $0.formatted(date: .omitted, time: .shortened) }
    }

    static func plainGrade(_ g: String?) -> String {
        guard let g else { return "" }
        return g.replacingOccurrences(of: "(st|nd|rd|th)$", with: "", options: [.regularExpression, .caseInsensitive])
    }

    /// Mirrors `observationHeading` in web/src/components/ObservationReportView.tsx.
    static func heading(teacherName: String, lessonTitle: String?, subject: String?, gradeLevel: String?, observedAt: String?, durationSec: Double?) -> String {
        let lesson = lessonTitle ?? ""
        let shownSubject: String? = {
            guard let subject, !subject.isEmpty else { return nil }
            return lesson.lowercased().contains(subject.lowercased()) ? nil : subject
        }()
        let gradeSubject = [gradeLevel.flatMap { $0.isEmpty ? nil : "Grade \(plainGrade($0))" }, shownSubject]
            .compactMap { $0 }.joined(separator: " ")
        let parts: [String?] = [
            teacherName.isEmpty ? nil : teacherName,
            lesson.isEmpty ? nil : lesson,
            gradeSubject.isEmpty ? nil : gradeSubject,
            shortDate(date(observedAt)),
            durationSec.flatMap { $0 > 0 ? "\(max(1, Int(($0 / 60).rounded()))) min" : nil },
        ]
        return parts.compactMap { $0 }.joined(separator: " · ")
    }

    static func heading(_ o: Observation, includeTeacher: Bool = true, includeLesson: Bool = true) -> String {
        heading(
            teacherName: includeTeacher ? o.teacherName : "",
            lessonTitle: includeLesson ? o.lessonTitle : nil,
            subject: o.subject, gradeLevel: o.gradeLevel, observedAt: o.observedAt, durationSec: o.durationSec
        )
    }

    /// The list's status pill (STATUS_LABEL on the web).
    static func statusLabel(_ o: Observation) -> (label: String, fg: Color, bg: Color) {
        if o.recordingNow { return ("Recording now", AppTheme.terracotta600, AppTheme.terracotta.opacity(0.15)) }
        // A recording that arrived from the watch stays "recording" until its
        // questions are answered; the server says what's really next.
        switch o.step {
        case "not_recorded": return ("Not recorded yet", AppTheme.textSecondary, AppTheme.cream)
        case "processing": return ("In progress", AppTheme.terracotta600, AppTheme.goldTint)
        case "pick_voice": return ("Pick the teacher’s voice", AppTheme.terracotta600, AppTheme.goldTint)
        case "add_answers": return ("Add your answers", AppTheme.terracotta600, AppTheme.goldTint)
        default: break
        }
        switch o.status {
        case "recording": return ("Not recorded yet", AppTheme.textSecondary, AppTheme.cream)
        case "transcribing", "transcribed", "no_recording": return ("In progress", AppTheme.terracotta600, AppTheme.goldTint)
        case "pending", "generating": return ("Preparing report", AppTheme.terracotta600, AppTheme.goldTint)
        case "draft": return ("Draft", AppTheme.forest, AppTheme.mintTint.opacity(0.7))
        case "failed": return ("Needs a retry", AppTheme.terracotta600, AppTheme.terracotta.opacity(0.15))
        case "sent": return ("Sent", AppTheme.cream, AppTheme.forest)
        default: return (o.status.capitalized, AppTheme.textSecondary, AppTheme.cream)
        }
    }
}
