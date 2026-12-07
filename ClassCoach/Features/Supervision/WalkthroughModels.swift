import Foundation

// Walkthrough Notes (`/api/walkthroughs`): a short classroom visit written up
// as a letter from the supervisor to the teacher. Mirrors the Walkthrough
// types and functions in web/src/lib/api.ts.
//
// Decoded leniently, like Observations: a single strict field once broke
// every live iPhone app.

private extension KeyedDecodingContainer {
    func str(_ key: Key) -> String? { (try? decodeIfPresent(String.self, forKey: key)) ?? nil }
    func strings(_ key: Key) -> [String] {
        guard let raw = (try? decodeIfPresent([ObsLenient<String>].self, forKey: key)) ?? nil else { return [] }
        return raw.compactMap(\.value)
    }
}

// MARK: - The letter

struct WalkthroughLetter: Decodable, Equatable {
    var summary: String
    var strengths: [String]
    var improvements: [String]
    var closing: String
    /// "list" (bullet points), "glow" (Glow and Grow) or "narrative".
    var format: String
    /// The tone last asked for; nil is Standard.
    var tone: String?
    let generatedAt: String?

    var isNarrative: Bool { format == "narrative" }

    /// The two list headings, the same words as the web and the copy.
    var strengthsHeading: String { format == "glow" ? "Glow" : "What stood out" }
    var improvementsHeading: String {
        if format == "glow" { return "Grow" }
        return improvements.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }.count > 1 ? "Two things to try" : "One thing to try"
    }

    private enum K: String, CodingKey { case summary, strengths, improvements, closing, format, tone, generatedAt }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        summary = c.str(.summary) ?? ""
        strengths = c.strings(.strengths)
        improvements = c.strings(.improvements)
        closing = c.str(.closing) ?? ""
        format = c.str(.format) ?? "list"
        tone = c.str(.tone)
        generatedAt = c.str(.generatedAt)
    }

    /// The letter as the page sends it back: what's on screen, format and tone included.
    var edit: [String: WalkthroughJSON] {
        [
            "summary": .string(summary),
            "strengths": .array(strengths.map { .string($0) }),
            "improvements": .array(improvements.map { .string($0) }),
            "closing": .string(closing),
            "format": .string(format),
            "tone": tone.map { .string($0) } ?? .null,
        ]
    }
}

/// Any JSON body (letter edits and their nulls).
indirect enum WalkthroughJSON: Encodable {
    case string(String)
    case bool(Bool)
    case null
    case array([WalkthroughJSON])
    case object([String: WalkthroughJSON])

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let s): try c.encode(s)
        case .bool(let b): try c.encode(b)
        case .null: try c.encodeNil()
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }
}

// MARK: - A walkthrough

struct Walkthrough: Decodable, Identifiable {
    let id: String
    let teacherId: String?
    let teacherName: String
    let lessonTitle: String?
    let gradeLevel: String?
    let visitedAt: String?
    /// generating, draft, failed or sent.
    let status: String
    let sentAt: String?
    /// The supervisor's own notes; never sent to the teacher.
    let notes: String?
    let failureReason: String?
    let letter: WalkthroughLetter?
    let supervisorName: String
    let greetingName: String
    let observationId: String?

    private enum K: String, CodingKey {
        case id, teacherId, teacherName, lessonTitle, gradeLevel, visitedAt, status, sentAt, notes, failureReason, letter, supervisorName, greetingName, observationId
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: K.self)
        id = try c.decode(String.self, forKey: .id)
        teacherId = c.str(.teacherId)
        teacherName = c.str(.teacherName) ?? ""
        lessonTitle = c.str(.lessonTitle)
        gradeLevel = c.str(.gradeLevel)
        visitedAt = c.str(.visitedAt)
        status = c.str(.status) ?? ""
        sentAt = c.str(.sentAt)
        notes = c.str(.notes)
        failureReason = c.str(.failureReason)
        letter = (try? c.decodeIfPresent(WalkthroughLetter.self, forKey: .letter)) ?? nil
        supervisorName = c.str(.supervisorName) ?? "Your supervisor"
        greetingName = c.str(.greetingName) ?? (c.str(.teacherName) ?? "")
        observationId = c.str(.observationId)
    }

    var visitedDate: Date? { ObservationFormat.date(visitedAt) }

    /// "Notes from today’s visit: Math, Grade 7" (web walkthroughSubject).
    var subject: String {
        let lesson = [lessonTitle, gradeLevel.map { "Grade \($0)" }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
        let when: String = {
            guard let d = visitedDate else { return "the visit" }
            if Calendar.current.isDateInToday(d) { return "today’s visit" }
            return "the visit on \(d.formatted(.dateTime.month(.abbreviated).day()))"
        }()
        return "Notes from \(when)\(lesson.isEmpty ? "" : ": \(lesson)")"
    }

    var metaLine: String {
        [lessonTitle, gradeLevel.map { "Grade \($0)" }, ObservationFormat.shortDate(visitedDate)]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

/// Decodes the from-observation answer: a walkthrough, or JSON null.
struct OptionalWalkthrough: Decodable {
    let value: Walkthrough?
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        value = c.decodeNil() ? nil : try c.decode(Walkthrough.self)
    }
}

// MARK: - Tone and format (web WalkthroughPages StyleBar)

enum WalkthroughStyle {
    struct Tone: Identifiable { let key: String; let label: String; let hint: String; var id: String { key } }
    struct Group: Identifiable { let label: String; let tones: [Tone]; var id: String { label } }

    static let groups: [Group] = [
        Group(label: "For the teacher", tones: [
            Tone(key: "standard", label: "Standard", hint: "Wivoza’s usual voice: warm, specific and professional."),
            Tone(key: "coaching", label: "Coaching", hint: "Reflective questions that lead the teacher to the next step."),
            Tone(key: "supportive", label: "Supportive", hint: "For a new or struggling teacher: one small step and an offer of help."),
            Tone(key: "celebratory", label: "Celebratory", hint: "For a strong lesson: recognition, and a way to build on it or share it."),
        ]),
        Group(label: "For the record", tones: [
            Tone(key: "firmer", label: "Firmer", hint: "Direct: the next step as a clear expectation you will look for."),
            Tone(key: "formal", label: "More formal", hint: "A professional register, for a document in the file."),
        ]),
    ]
    static var tones: [Tone] { groups.flatMap(\.tones) }

    static let formats: [(key: String, label: String, hint: String)] = [
        ("list", "Bullets", "Strengths and next steps as bullet points."),
        ("glow", "Glow & Grow", "Bullet points under “Glow” and “Grow”."),
        ("narrative", "Narrative", "Paragraphs only, no bullet points."),
    ]

    /// The tone as the menu shows it; one no longer offered reads as Standard.
    static func tone(of letter: WalkthroughLetter) -> String {
        tones.first { $0.key == letter.tone }?.key ?? "standard"
    }
}

// MARK: - Service

enum WalkthroughService {
    static let notesMin = 20

    static func list() async throws -> [Walkthrough] {
        let rows: [ObsLenient<Walkthrough>] = try await APIClient.shared.request("/api/walkthroughs")
        return rows.compactMap(\.value)
    }

    static func get(_ id: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)")
    }

    static func create(teacherId: String?, teacherName: String, lessonTitle: String?, gradeLevel: String?, visitedAt: Date, notes: String) async throws -> Walkthrough {
        let day = visitedAt.formatted(.iso8601.year().month().day())
        var body: [String: WalkthroughJSON] = [
            "teacherName": .string(teacherName),
            "visitedAt": .string(day),
            "notes": .string(notes),
        ]
        if let teacherId { body["teacherId"] = .string(teacherId) }
        if let lessonTitle, !lessonTitle.isEmpty { body["lessonTitle"] = .string(lessonTitle) }
        if let gradeLevel, !gradeLevel.isEmpty { body["gradeLevel"] = .string(gradeLevel) }
        return try await APIClient.shared.request("/api/walkthroughs", method: "POST", body: WalkthroughJSON.object(body))
    }

    static func linkTeacher(_ id: String, teacherId: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)", method: "PATCH", body: WalkthroughJSON.object(["teacherId": .string(teacherId)]))
    }

    static func saveNotes(_ id: String, notes: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)", method: "PATCH", body: WalkthroughJSON.object(["notes": .string(notes)]))
    }

    static func saveLetter(_ id: String, _ edit: [String: WalkthroughJSON]) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)/letter", method: "PUT", body: WalkthroughJSON.object(edit))
    }

    static func regenerate(_ id: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)/generate", method: "POST")
    }

    static func restyle(_ id: String, tone: String?, format: String?, shorter: Bool, letter: WalkthroughLetter) async throws -> Walkthrough {
        var body: [String: WalkthroughJSON] = ["letter": .object(letter.edit)]
        if let tone { body["tone"] = .string(tone) }
        if let format { body["format"] = .string(format) }
        if shorter { body["shorter"] = .bool(true) }
        return try await APIClient.shared.request("/api/walkthroughs/\(id)/restyle", method: "POST", body: WalkthroughJSON.object(body))
    }

    static func revise(_ id: String, request: String, letter: WalkthroughLetter) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)/revise", method: "POST",
                                           body: WalkthroughJSON.object(["request": .string(request), "letter": .object(letter.edit)]))
    }

    static func send(_ id: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/\(id)/send", method: "POST")
    }

    static func delete(_ id: String) async throws {
        try await APIClient.shared.send("/api/walkthroughs/\(id)", method: "DELETE")
    }

    // MARK: The teacher's side

    static func received() async throws -> [Walkthrough] {
        let rows: [ObsLenient<Walkthrough>] = try await APIClient.shared.request("/api/walkthroughs/received")
        return rows.compactMap(\.value)
    }

    static func receivedOne(_ id: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/received/\(id)")
    }

    // MARK: An observation's Walkthrough Note tab

    static func forObservation(_ observationId: String) async throws -> Walkthrough? {
        let w: OptionalWalkthrough = try await APIClient.shared.request("/api/walkthroughs/from-observation/\(observationId)")
        return w.value
    }

    static func writeForObservation(_ observationId: String) async throws -> Walkthrough {
        try await APIClient.shared.request("/api/walkthroughs/from-observation/\(observationId)", method: "POST")
    }
}
