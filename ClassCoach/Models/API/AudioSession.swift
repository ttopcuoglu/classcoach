import Foundation

/// Mirrors `web/src/lib/api.ts`'s Audio Coaching types. `status` drives
/// which screen shows (see server/prisma/schema.prisma / AudioCoaching.tsx):
/// setup/recording/paused → recording UI; transcribing → spinner;
/// tagging → speaker picker; analyzing → the wait while the server reads the
/// transcript; analyzed/locked → the six-tab report.
struct AudioHighlight: Decodable {
    let label: String
    let timestampSec: Double
    let excerpt: String
    let durationSec: Double?
}

struct AudioPhase: Decodable {
    let label: String
    let startSec: Double
    let endSec: Double
}

struct AudioQuote: Decodable {
    let quote: String
    let timestampSec: Double
}

struct AudioFollowUp: Decodable {
    let timestampSec: Double
    let text: String
}

struct AudioQuestionLogEntry: Decodable {
    let timestampSec: Double
    let type: String // "recall" | "higher_order"
    let waitTimeSec: Double?
    let text: String
    let followUps: [AudioFollowUp]
}

struct AudioReflectMessage: Decodable {
    let role: String
    let text: String
    let createdAt: String
}

struct AudioTopicTerm: Decodable {
    let term: String
    let count: Int
}

/// `topicTerms` can be the legacy flat `[String]` shape or the newer
/// teacher/student split — both decoded, caller picks whichever is non-nil.
/// One of the lesson's academic terms and how often each side said it —
/// chosen and counted by the server (server/src/lib/keyTerms.ts).
struct AudioKeyTerm: Decodable {
    let term: String
    let teacherCount: Int
    let studentCount: Int
}

struct AudioLessonContent: Decodable {
    let topicTermsFlat: [String]?
    let topicTermsSplit: TeacherStudentTerms?
    let statedObjectiveFound: Bool?
    let statedObjectiveQuote: String?
    let statedObjectiveTimestampSec: Double?
    /// Which detector answered — "phrase" or "model". Absent on reports
    /// analysed before Claude read the transcript for this.
    let statedObjectiveSource: String?
    /// What the lesson covered. Absent on those same older reports.
    let summary: String?
    let connections: [AudioQuote]
    let vocabulary: [AudioQuote]
    let subject: String?
    /// Ways into this topic from the world students live in — ideas for next
    /// time, not a reading of the lesson. Absent on older reports.
    let connectionIdeas: [String]?
    /// Absent on reports analysed before this shipped, and when the lesson
    /// had none.
    let keyTerms: [AudioKeyTerm]?

    struct TeacherStudentTerms: Decodable {
        let teacher: [AudioTopicTerm]
        let student: [AudioTopicTerm]
    }

    private enum CodingKeys: String, CodingKey {
        case topicTerms, statedObjective, summary, connections, vocabulary, subject, connectionIdeas, keyTerms
    }
    private enum ObjectiveKeys: String, CodingKey {
        case found, quote, timestampSec, source
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        if let flat = try? container.decode([String].self, forKey: .topicTerms) {
            topicTermsFlat = flat
            topicTermsSplit = nil
        } else {
            topicTermsFlat = nil
            topicTermsSplit = try? container.decode(TeacherStudentTerms.self, forKey: .topicTerms)
        }
        if let objective = try? container.nestedContainer(keyedBy: ObjectiveKeys.self, forKey: .statedObjective) {
            statedObjectiveFound = try? objective.decode(Bool.self, forKey: .found)
            statedObjectiveQuote = try? objective.decode(String.self, forKey: .quote)
            statedObjectiveTimestampSec = try? objective.decode(Double.self, forKey: .timestampSec)
            statedObjectiveSource = try? objective.decode(String.self, forKey: .source)
        } else {
            statedObjectiveFound = nil
            statedObjectiveQuote = nil
            statedObjectiveTimestampSec = nil
            statedObjectiveSource = nil
        }
        summary = try? container.decode(String.self, forKey: .summary)
        connections = (try? container.decode([AudioQuote].self, forKey: .connections)) ?? []
        vocabulary = (try? container.decode([AudioQuote].self, forKey: .vocabulary)) ?? []
        subject = try? container.decode(String.self, forKey: .subject)
        connectionIdeas = try? container.decode([String].self, forKey: .connectionIdeas)
        keyTerms = try? container.decode([AudioKeyTerm].self, forKey: .keyTerms)
    }
}

struct AudioContentNote: Decodable, Identifiable {
    let id: String
    let label: String
    let text: String
    let timestampSec: Double
    let excerpt: String
}

struct AudioContentNotes: Decodable {
    /// Optional because the server writes null whenever the lesson has no
    /// identifiable school subject — a recording that is an interview, a
    /// rehearsal, or anything the subject read cannot place.
    ///
    /// It was `String`, and that one declaration emptied whole teachers'
    /// session lists. Swift decodes the list as a single array, so a single
    /// row with a null subject fails the decode of all of them; the list came
    /// back empty, which the screen showed as "Sessions you record will show
    /// up here". With the list empty, reconcileLocalAudio then judged every
    /// recording on the phone to be one the server had never heard of and
    /// cancelled its upload — so a typing mistake in a field nothing displays
    /// presented as recordings that would not send. One account had carried
    /// such a row since September and had never once uploaded a lesson.
    ///
    /// Nothing in the app reads this. The web guards it already.
    let subject: String?
    let notes: [AudioContentNote]
    /// Ways into this topic from the world students live in — ideas for next
    /// time, not a reading of the lesson. Absent on older notes.
    let connectionIdeas: [String]?
    /// What trips students up in this topic — subject knowledge, not a reading
    /// of this lesson. Absent on notes written before it existed.
    let misconceptions: [String]?
}

/// Mirrors `web/src/lib/api.ts`'s `AudioRubricLens` — a session's evidence
/// organised under a teaching framework's components, each with a Danielson
/// level (1-4, nil = not enough evidence) for the teacher alone, and the
/// teacher's own note beside it. Every new field is optional so a lens built
/// before levels still decodes.
struct AudioRubricEvidence: Decodable {
    let kind: String
    let timestampSec: Double
    let text: String
}

struct AudioRubricComponent: Decodable, Identifiable {
    var id: String { code }
    let code: String
    let name: String
    let domain: String
    let audibility: String
    let level: Int?
    let summary: String
    let nextStep: String?
    let evidence: [AudioRubricEvidence]
    let teacherNote: String?

    static let levelNames = [1: "Emerging", 2: "Worth Revisiting", 3: "Meeting Expectations", 4: "Exceeding Expectations"]

    /// What each Danielson component looks at, in our own plain words (the
    /// framework's descriptors are licensed). Keyed by code so older lenses
    /// show it too. Mirrors web/src/components/RubricLevel.tsx.
    static let about: [String: String] = [
        "1a": "Whether the plan shows a sound grasp of the content and of how this content is best taught.",
        "1b": "Whether the plan takes these particular students into account: what they already know, what they need, and who they are.",
        "1c": "How clearly the plan says what students will learn and be able to do, and whether that asks for real thinking.",
        "1d": "Whether the materials, texts and tools chosen serve what students are meant to learn.",
        "1e": "Whether the activities, grouping and timing build step by step toward the learning goals.",
        "1f": "How the plan checks what students learned, what counts as success, and how results would shape what comes next.",
        "2a": "How the teacher and students treat each other: warmth, respect, and every student feeling they belong.",
        "2b": "Whether the room treats the work as important and worth the effort: high expectations, persistence, and pride in getting it right.",
        "2c": "How smoothly routines, transitions and group work run, so little time is lost and students know what to do.",
        "2d": "Whether expectations for behavior are clear and held consistently, and how respectfully the teacher responds when they are not met.",
        "2e": "How the room, furniture and materials are arranged so every student can learn safely and reach what they need.",
        "3a": "How clearly the teacher explains what students are learning and why, gives directions, and presents the content accurately.",
        "3b": "Whether questions ask students to think and explain, and whether discussion lets students build on each other\u{2019}s ideas.",
        "3c": "Whether the tasks ask every student to think hard about the content, at a pace that keeps them working.",
        "3d": "How the teacher checks what students understand during the lesson and gives feedback that helps them improve.",
        "3e": "How the teacher adjusts in the moment when students are confused, ready for more, or need another way in.",
    ]

    /// What each level looks like per component, Level 1 to 4, in our own words.
    /// Mirrors web/src/components/RubricLevel.tsx RUBRIC_LEVEL_LOOKS_LIKE.
    static let levelLooksLike: [String: [String]] = [
        "1a": [
            "The plan shows gaps or errors in the content, or little thought about how this content is best taught.",
            "The content is mostly sound, but the plan teaches it one way without anticipating where students may stumble.",
            "The content is accurate, and the plan uses approaches suited to it, with likely misconceptions in mind.",
            "The plan links the content to what comes before and after, and meets likely misconceptions with specific moves."
        ],
        "1b": [
            "The plan could be for any class; it doesn't draw on what these students know or need.",
            "The plan speaks to the class as a whole, but not to differences among students.",
            "The plan builds on what these students already know and makes room for those who need something different.",
            "The plan names individual students' needs and interests and shapes the lesson around them."
        ],
        "1c": [
            "There is no clear learning goal, or the goal describes an activity rather than learning.",
            "A goal is stated, but it is vague or asks only for recall.",
            "Clear goals say what students will learn, ask for real thinking, and can be checked.",
            "Goals are clear and demanding, fit a larger sequence, and allow for different students."
        ],
        "1d": [
            "Materials are missing, or they don't fit the learning goal.",
            "Materials fit the topic, but few were chosen for this goal or these students.",
            "Materials were chosen to serve the goal and suit most students.",
            "Materials are varied, matched to different students, and some let students go further on their own."
        ],
        "1e": [
            "Activities don't connect to the goal or to each other, and the timing is unrealistic.",
            "Activities relate to the goal, but the sequence is uneven or relies on one kind of task.",
            "Activities build step by step toward the goal, with sensible grouping and timing.",
            "The sequence builds toward the goal, gives students real choices, and adjusts for different needs."
        ],
        "1f": [
            "The plan has no way to check what students learned.",
            "A check is planned, but it doesn't fully match the goal or say what success looks like.",
            "The check matches the goal, success is clear, and the plan says how the results will be used.",
            "Students help judge their own work, and results shape what comes next for groups or individuals."
        ],
        "2a": [
            "Talk between teacher and students, or among students, is often sharp, dismissive or unkind.",
            "Interactions are polite but flat, or the warmth reaches only some students.",
            "Talk is warm and respectful, and students treat each other well.",
            "Students show real care for one another, and the teacher responds to them as individuals."
        ],
        "2b": [
            "The work is treated as something to get through, and little effort is expected.",
            "The teacher says the work matters, but expectations are uneven or effort is modest.",
            "The teacher expects quality and persistence, and most students work to get it right.",
            "Students hold themselves to high standards, push each other, and take pride in their work."
        ],
        "2c": [
            "Routines are unclear, and a lot of time is lost in transitions and handing out materials.",
            "Some routines work, but transitions often need the teacher's direction and time slips away.",
            "Routines and transitions run smoothly with little lost time, and students know what to do.",
            "Students run many routines themselves, and almost no learning time is lost."
        ],
        "2d": [
            "Expectations are unclear, and misbehavior goes unaddressed or meets a harsh response.",
            "Expectations exist, but responses to them are inconsistent.",
            "Expectations are clear and held consistently, and responses are calm and respectful.",
            "Students largely manage their own behavior and remind each other; the teacher's responses are quiet and respectful."
        ],
        "2e": [
            "The room's arrangement gets in the way of learning or safety.",
            "The room is safe, but the layout only partly supports the lesson.",
            "The room is safe and arranged for the activity, and students can reach what they need.",
            "Students help shape the space and use its tools and resources on their own."
        ],
        "3a": [
            "The purpose is unclear, directions confuse students, or the content has errors.",
            "The purpose is stated, but explanations or directions need repeating and some students are lost.",
            "The purpose, directions and explanations are clear and accurate, in language that suits the students.",
            "Students can say what they are learning and why, and explanations connect to their own interests."
        ],
        "3b": [
            "Questions mostly ask for recall, and the teacher does most of the talking.",
            "Some questions ask for thinking, but talk runs back and forth through the teacher and few students join in.",
            "Most questions ask students to explain their thinking, and many students respond, sometimes to each other.",
            "Students ask many of the questions and build on each other's ideas with little steering."
        ],
        "3c": [
            "Few students are thinking hard about the content; the tasks mostly ask for compliance.",
            "Some students are engaged, but the tasks ask for little thinking or the pace drags or rushes.",
            "Most students do tasks that ask for real thinking, at a pace that keeps them working.",
            "Nearly every student is thinking hard, and some extend the work or choose how to do it."
        ],
        "3d": [
            "There is little checking for understanding, and feedback is missing or vague.",
            "The teacher checks with a few students or the whole class at once, and feedback is general.",
            "The teacher checks most students' understanding during the lesson and gives specific feedback.",
            "Checking is steady and reaches individuals, and students check their own and each other's work."
        ],
        "3e": [
            "The teacher sticks to the plan even when students are confused or finished.",
            "The teacher notices confusion but repeats the same explanation or moves on.",
            "The teacher adjusts when students struggle or are ready for more, trying another way in.",
            "The teacher adjusts smoothly in the moment, drawing on students' questions and interests."
        ]
    ]
}

/// Mirrors `web/src/lib/api.ts`'s `SelfEvalShareState`.
struct SelfEvalShareState: Decodable {
    let supervisorName: String?
    let sharedAt: String?
    /// The supervisor's written feedback; absent from older servers.
    let feedback: SelfEvalFeedback?
}

struct SelfEvalFeedback: Decodable {
    let text: String
    let fromName: String?
    let at: String?
}

struct AudioRubricNotObservable: Decodable, Identifiable {
    var id: String { code }
    let code: String
    let name: String
    let domain: String
    let reason: String
}

struct AudioRubricLens: Decodable {
    let framework: String
    let frameworkName: String
    let generatedAt: String
    let scored: Bool?
    let components: [AudioRubricComponent]
    let notObservable: [AudioRubricNotObservable]
    /// The lesson plan attached for Domain 1, and what was read from it.
    /// Both optional: older lenses and lessons without a plan have neither.
    let plan: SelfEvalAttachedPlan?
    let planning: SelfEvalPlanning?

    private enum CodingKeys: String, CodingKey {
        case framework, frameworkName, generatedAt, scored, components, notObservable, plan, planning
    }

    // The session decodes the whole lens with `try?`, so a plan stored in a
    // shape this build doesn't expect must cost only Domain 1, never the
    // teacher's Domains 2 and 3.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        framework = try c.decode(String.self, forKey: .framework)
        frameworkName = try c.decode(String.self, forKey: .frameworkName)
        generatedAt = try c.decode(String.self, forKey: .generatedAt)
        scored = try? c.decodeIfPresent(Bool.self, forKey: .scored)
        components = try c.decode([AudioRubricComponent].self, forKey: .components)
        notObservable = try c.decode([AudioRubricNotObservable].self, forKey: .notObservable)
        plan = try? c.decodeIfPresent(SelfEvalAttachedPlan.self, forKey: .plan)
        planning = try? c.decodeIfPresent(SelfEvalPlanning.self, forKey: .planning)
    }
}

struct SelfEvalAttachedPlan: Decodable {
    let source: String?
    let label: String
    let lessonPlanId: String?
    let sections: [PlanSection]?
    let attachedAt: String?
}

struct SelfEvalPlanning: Decodable {
    let generatedAt: String?
    let components: [PlanningComponent]
}

/// One section of a lesson plan as the server split it (`ref` is its heading
/// or position). Mirrors `PlanSection` in web/src/lib/api.ts.
struct PlanSection: Decodable, Hashable {
    let ref: String
    let text: String
}

/// A Domain 1 component read from a lesson plan. Shared by the teacher's Self
/// Evaluation, observation reports and Lesson Plan Eval. Mirrors
/// `PlanningComponent` in web/src/lib/api.ts; lenient on purpose.
struct PlanningComponent: Decodable, Identifiable {
    var id: String { code }
    let code: String
    let name: String
    let domain: String?
    /// Nil = the plan says too little to place it.
    let level: Int?
    let explanation: String?
    let excerpts: [PlanExcerpt]?
    let teacherNote: String?

    struct PlanExcerpt: Decodable, Hashable {
        let ref: String?
        let text: String
    }
}

/// The report a teacher sends their supervisor, exactly as previewed
/// (server lib/selfEvalReport.ts). Mirrors `SharedSelfEvalReport` in
/// web/src/lib/api.ts. Everything that can be absent is optional.
struct SharedSelfEvalReport: Decodable {
    let version: Int?
    let builtAt: String?
    let frameworkName: String?
    let about: About?
    let planning: Planning?
    let components: [Component]
    let notObservable: [AudioRubricNotObservable]?
    let additionalContent: AdditionalContent?
    /// What the teacher asked the supervisor to give feedback on.
    let feedbackRequest: String?

    struct About: Decodable {
        let heading: String?
        let text: String
    }

    struct Planning: Decodable {
        let label: String?
        let components: [PlanningComponent]
        let fullPlan: [PlanSection]?
    }

    struct Component: Decodable, Identifiable {
        var id: String { code }
        let code: String
        let name: String
        let domain: String
        let level: Int?
        let summary: String?
        let nextStep: String?
        let evidence: [AudioRubricEvidence]?
        let teacherNote: String?
        let contentNotes: [AudioContentNote]?
    }

    struct AdditionalContent: Decodable {
        let notes: [AudioContentNote]?
        let waysIn: [String]?
    }
}

/// `POST /api/audio-sessions/:id/self-eval/preview`.
struct SelfEvalPreview: Decodable {
    let supervisorName: String?
    let report: SharedSelfEvalReport
    let aboutError: String?
}

/// Mirrors `web/src/lib/api.ts`'s `AudioEscalation` — whether a bid for the
/// room's attention HELD, rather than how many redirections there were.
///
/// A count tells you which group a teacher has, not what they did, which is
/// why `redirectionCount` was retired from My Growth. A run of asks in close
/// succession that climbs toward a consequence is the spiral teachers
/// describe, and it is readable from the teacher's own speech alone.
///
/// EVERY FIELD IS OPTIONAL, including ones the server always writes today.
/// These are stored JSON rather than a versioned contract, the session
/// decodes this with `try?`, and the Hard Look has already taught this
/// lesson once: a single required field that an older row lacked made the
/// whole section vanish silently, leaving a button that did nothing.
struct AudioEscalationCluster: Decodable, Identifiable {
    var id: String { "\(startSec ?? 0)|\(topRung ?? "")" }
    let startSec: Double?
    let endSec: Double?
    let fromRung: String?
    let topRung: String?
    let climbed: Bool?
    /// Null when the transcript's wording was too rough to put in the
    /// teacher's mouth. The moment is still real; only the quote is withheld.
    let quote: String?
}

struct AudioEscalationRepeat: Decodable, Identifiable {
    var id: String { "\(timestampSec ?? 0)" }
    let timestampSec: Double?
    let quote: String?
}

/// One stretch of reminders that came as a pattern
/// (server/src/lib/escalation.ts findEpisodes). The title, pattern and next
/// step are written on the server so web and iOS say the same thing; iOS only
/// renders them. Never carries a count. Every field optional, and
/// `expectation` stays a string so a new value can't break the decode.
struct AudioOnTrackEpisode: Decodable, Identifiable {
    var id: String { "\(startSec ?? 0)|\(title ?? "")" }
    let startSec: Double?
    let endSec: Double?
    let expectation: String?
    let interruptedExplanation: Bool?
    let quickRepeats: Bool?
    let climbed: Bool?
    let backReference: Bool?
    let lead: AudioEscalationRepeat?
    let more: [AudioEscalationRepeat]?
    let title: String?
    let pattern: String?
    let nextStep: String?
}

/// "Did the teacher repeatedly address the same behavior?" — mirrors
/// `web/src/lib/api.ts`'s `AudioRepeatedRedirections`
/// (server/src/lib/repeatedRedirections.ts). All copy is written on the
/// server and iOS only renders it; it never claims a correction failed and
/// never carries a count. Decoded as leniently as `AudioEscalation`: every
/// field optional, strings rather than enums, and arrays that drop a bad
/// element instead of failing.
struct AudioRepeatedRedirections: Decodable {
    struct Stretch: Decodable {
        let startSec: Double?
        let endSec: Double?
    }

    struct Finding: Decodable {
        let expectation: String?
        /// "stretch" | "recurring"
        let kind: String?
        let startSec: Double?
        let endSec: Double?
        let title: String?
        let pattern: String?
        let lead: AudioEscalationRepeat?
        let more: [AudioEscalationRepeat]?
    }

    struct Correction: Decodable {
        let quote: String?
        let timestampSec: Double?
        let expectation: String?
        let label: String?
    }

    /// "found" | "none" | "not_measurable" | "unread"
    let state: String?
    /// The answer, in bold. Null when found: the findings are the answer.
    let headline: String?
    let coverageNote: String?
    let heardThroughout: Bool?
    let silentStretches: [Stretch]
    let findings: [Finding]
    let corrections: [Correction]

    private enum CodingKeys: String, CodingKey {
        case state, headline, coverageNote, heardThroughout, silentStretches, findings, corrections
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        state = try? c.decodeIfPresent(String.self, forKey: .state)
        headline = try? c.decodeIfPresent(String.self, forKey: .headline)
        coverageNote = try? c.decodeIfPresent(String.self, forKey: .coverageNote)
        heardThroughout = try? c.decodeIfPresent(Bool.self, forKey: .heardThroughout)
        silentStretches = (try? c.decodeIfPresent([LossyDecodable<Stretch>].self, forKey: .silentStretches))?.compactMap(\.value) ?? []
        findings = (try? c.decodeIfPresent([LossyDecodable<Finding>].self, forKey: .findings))?.compactMap(\.value) ?? []
        corrections = (try? c.decodeIfPresent([LossyDecodable<Correction>].self, forKey: .corrections))?.compactMap(\.value) ?? []
    }
}

/// Decodes one array element, or nil if that element is malformed, so a
/// single bad row costs that row rather than the array.
struct LossyDecodable<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) throws { value = try? T(from: decoder) }
}

struct AudioEscalation: Decodable {
    /// "found" | "confirmed_none" | "not_measurable". Optional like the rest;
    /// an unrecognised or missing state renders nothing rather than guessing.
    let state: String?
    let reason: String?
    let peakRung: String?
    /// Most severe first. The report shows the first and not the list,
    /// because the hardest run repeats across readings and a marginal one
    /// does not.
    let clusters: [AudioEscalationCluster]?
    let repeatedAsks: [AudioEscalationRepeat]?
    let capturedSharePct: Int?
    /// Keeping learning on track: stretches where reminders came as a
    /// pattern, strongest first. Nil on reads made before it existed, which
    /// is what tells the report to fall back to whether an ask held.
    let episodes: [AudioOnTrackEpisode]?
    /// Every ask that broke into an explanation, which then resumed.
    let interruptions: [AudioEscalationRepeat]?
    /// What Climate & Routines shows when present. Nil on reads made before
    /// it, which keep the Keeping learning on track view.
    let repeatedRedirections: AudioRepeatedRedirections?

    private enum CodingKeys: String, CodingKey {
        case state, reason, peakRung, clusters, repeatedAsks, capturedSharePct, episodes, interruptions, repeatedRedirections
    }

    /// Hand-written so that nothing new can take the whole section down: a
    /// strict decode of a new shape emptied every live iPhone app on
    /// 2026-10-18. Each field is `try?`, and the two newest arrays drop a
    /// malformed element rather than failing the array.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        state = try? c.decodeIfPresent(String.self, forKey: .state)
        reason = try? c.decodeIfPresent(String.self, forKey: .reason)
        peakRung = try? c.decodeIfPresent(String.self, forKey: .peakRung)
        clusters = try? c.decodeIfPresent([AudioEscalationCluster].self, forKey: .clusters)
        repeatedAsks = try? c.decodeIfPresent([AudioEscalationRepeat].self, forKey: .repeatedAsks)
        capturedSharePct = try? c.decodeIfPresent(Int.self, forKey: .capturedSharePct)
        episodes = (try? c.decodeIfPresent([LossyDecodable<AudioOnTrackEpisode>].self, forKey: .episodes))?.compactMap(\.value)
        interruptions = (try? c.decodeIfPresent([LossyDecodable<AudioEscalationRepeat>].self, forKey: .interruptions))?.compactMap(\.value)
        repeatedRedirections = try? c.decodeIfPresent(AudioRepeatedRedirections.self, forKey: .repeatedRedirections)
    }

    /// How much force the teacher had brought to bear, in the same words the
    /// web report uses, so a teacher reading both sees one vocabulary.
    static func rungPhrase(_ rung: String?) -> String? {
        switch rung {
        case "attention": return "asking for the room\u{2019}s attention"
        case "behaviour": return "telling the room what to stop or start"
        case "named": return "naming a student"
        case "consequence": return "naming a consequence"
        case "removal": return "separating a student from the group"
        default: return nil
        }
    }
}

/// Mirrors `web/src/lib/api.ts`'s `AudioHardLook` — the least generous honest
/// reading of the same evidence Rubric Lens organises. Each of the four
/// sections comes back as either a criticism with quotes behind it or an
/// explicit clear, and a clear is a real result rather than a blank.
struct AudioHardLookCritique: Decodable, Identifiable {
    /// The headline, not the section: a section carries several findings now,
    /// and keying on it gave every finding in a section the same id, which
    /// SwiftUI resolves by rendering one of them.
    var id: String { "\(section)|\(headline)" }
    let section: String
    let headline: String
    let critique: String
    /// Optional because these are stored JSON, not a versioned contract, and a
    /// row written before a field existed still has to decode.
    ///
    /// `nextStep` was added when the Hard Look was reworked, and reports
    /// generated before that have critiques without it. Required here, those
    /// rows failed to decode — and because the session decodes hardLook with
    /// `try?`, the failure was silent: the whole Hard Look vanished and the
    /// app offered to build one, while the server kept returning the stored
    /// copy it could not read. A button that did nothing, with nothing on
    /// screen to say why.
    let likelyCost: String?
    let nextStep: String?
    let evidence: [AudioRubricEvidence]?
}

struct AudioHardLookClear: Decodable, Identifiable {
    var id: String { section }
    let section: String
    let reason: String
}

/// What the audible student talk was about — the only signal in this report
/// that can tell a discussion from a room talking over itself, since both
/// produce the same student talk share. Null means not measured, never zero.
struct AudioStudentTurnFocus: Decodable {
    let timestampSec: Double
    let text: String
    let kind: String
}

/// One thing to do next lesson per Insights section, written with the class
/// summary. A section with nothing worth suggesting is nil.
struct AudioNextSteps: Decodable {
    let talk: String?
    let questions: String?
    let climate: String?
}

/// The one moment most worth a second look, chosen by a read of the transcript
/// (server/src/lib/momentToRevisit.ts). Only "found" carries a moment; "thin",
/// "not_a_lesson" and "clear" are the read saying it has none to give.
struct AudioMomentToRevisit: Decodable {
    let status: String
    let headline: String?
    /// The transcript's own words, never a paraphrase.
    let quote: String?
    let timestampSec: Double?
    let whyItMatters: String?
    let tryNext: String?
}

struct AudioStudentTalkFocus: Decodable {
    let classified: Int
    let sampled: Bool
    let onTopic: Int
    let procedural: Int
    let offTopic: Int
    let unclear: Int
    let examples: [AudioStudentTurnFocus]
}

/// Mirrors `web/src/lib/api.ts`'s `DebriefSchoolFocusIdea`: one idea for next
/// time, connected to a school focus the teacher chose, asked for on request.
/// Either `text` (with the teacher's own words in `quote`) or `none`.
struct AudioSchoolFocusIdea: Decodable {
    struct Quote: Decodable {
        let atSec: Double
        let text: String
    }
    let priorityId: String
    let name: String
    let quote: Quote?
    let text: String?
    let none: String?
    let dismissed: Bool?
}

struct AudioHardLook: Decodable {
    let generatedAt: String
    let critiques: [AudioHardLookCritique]
    let cleared: [AudioHardLookClear]
}

/// What the teacher said and did, read from the transcript — mirrors
/// `AudioTeachingMoves` in web/src/lib/api.ts. Only the parts the Summary
/// page reads are decoded; every field is optional and decoded with `try?`,
/// so a shape this app does not know yet hides a card instead of the lesson.
struct AudioTeachingMoves: Decodable {
    /// A moment in the teacher's own words. `kind` and `format` are set by
    /// the reads that sort them (explanation kind, invitation format, …).
    struct Quoted: Decodable {
        let quote: String
        let timestampSec: Double
        var kind: String? = nil
        var format: String? = nil
    }
    struct QuestionKind: Decodable {
        let timestampSec: Double
        let kind: String
        /// Whether the question was also a deliberate pause to take stock.
        /// Optional because array decoding is all-or-nothing: one row without
        /// it would empty the whole list, which is how every live iPhone lost
        /// its lessons in October.
        let check: String?
    }
    struct Direction: Decodable {
        let quote: String
        let timestampSec: Double
        let parts: [String]
    }
    struct Redirection: Decodable {
        let quote: String
        let timestampSec: Double
        let clarity: String?
    }
    struct Participation: Decodable {
        let invitations: [Quoted]
        var extending: [Quoted]? = nil
        var widening: [Quoted]? = nil
    }
    struct Routines: Decodable {
        struct DirectionType: Decodable {
            let timestampSec: Double
            let type: String
        }
        let directionTypes: [DirectionType]
        let helpInvites: [Quoted]
    }
    struct Stretch: Decodable {
        struct Break: Decodable {
            let quote: String
            let atSec: Double
            let closes: String
            let move: String
        }
        let startSec: Double
        let endSec: Double
        let about: String?
        let breakAfter: Break?
    }
    struct ArcStage: Decodable {
        let role: String
        let title: String
        let startSec: Double
        let endSec: Double
    }
    /// The Summary headline: the one pattern across the sections (server
    /// lib/summaryHeadline.ts). `section` is where it points the next step.
    struct Headline: Decodable {
        let text: String
        let section: String?
    }

    let questionKinds: [QuestionKind]?
    let directions: [Direction]?
    let explanations: [Quoted]?
    let invitations: [Quoted]?
    let redirections: [Redirection]?
    let participation: Participation?
    let arc: [ArcStage]?
    let headline: Headline?
    let revisionPrompts: [Quoted]?
    let connections: [Quoted]?
    let routines: Routines?
    let stretch: Stretch?
    /// Questions the teacher answered themselves — left out of Teacher Pause
    /// Time, as on the web.
    let selfAnswered: [Quoted]?
    /// Questions about logistics, not the learning ("where is it?"). Counted
    /// nowhere as questions; absent on lessons read before it existed.
    let housekeeping: [Quoted]?

    private enum CodingKeys: String, CodingKey {
        case questionKinds, directions, explanations, invitations, redirections, participation, arc, headline,
             revisionPrompts, connections, routines, stretch, selfAnswered, housekeeping
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        questionKinds = try? c.decodeIfPresent([QuestionKind].self, forKey: .questionKinds)
        directions = try? c.decodeIfPresent([Direction].self, forKey: .directions)
        explanations = try? c.decodeIfPresent([Quoted].self, forKey: .explanations)
        invitations = try? c.decodeIfPresent([Quoted].self, forKey: .invitations)
        redirections = try? c.decodeIfPresent([Redirection].self, forKey: .redirections)
        participation = try? c.decodeIfPresent(Participation.self, forKey: .participation)
        arc = try? c.decodeIfPresent([ArcStage].self, forKey: .arc)
        headline = try? c.decodeIfPresent(Headline.self, forKey: .headline)
        revisionPrompts = try? c.decodeIfPresent([Quoted].self, forKey: .revisionPrompts)
        connections = try? c.decodeIfPresent([Quoted].self, forKey: .connections)
        routines = try? c.decodeIfPresent(Routines.self, forKey: .routines)
        stretch = try? c.decodeIfPresent(Stretch.self, forKey: .stretch)
        selfAnswered = (try? c.decodeIfPresent([LossyDecodable<Quoted>].self, forKey: .selfAnswered))?.compactMap(\.value)
        housekeeping = (try? c.decodeIfPresent([LossyDecodable<Quoted>].self, forKey: .housekeeping))?.compactMap(\.value)
    }
}

/// The one focus for next lesson the teacher picked from Try next time, and
/// the short lines written for the items made the focus (server
/// lib/focusLine.ts), keyed by `FocusLine.key(for:)` of the item's text.
/// Each part decodes on its own, so an unexpected value in one never loses
/// the other.
struct AudioLessonFocus: Decodable {
    struct Next: Decodable {
        let itemId: String
    }
    var next: Next?
    var lines: [String: FocusLine]?

    private enum CodingKeys: String, CodingKey { case next, lines }

    init(next: Next?, lines: [String: FocusLine]?) {
        self.next = next
        self.lines = lines
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        next = try? c.decodeIfPresent(Next.self, forKey: .next)
        lines = try? c.decodeIfPresent([String: FocusLine].self, forKey: .lines)
    }
}

/// The focus said simply: what went well, when the suggestion says so, and
/// one thing to do.
struct FocusLine: Decodable {
    let well: String?
    let tryLine: String

    private enum CodingKeys: String, CodingKey {
        case well
        case tryLine = "try"
    }

    /// FNV-1a over the version and the trimmed text, as 8 hex digits — the
    /// key the server stores a line under. Must match server and web
    /// exactly, version included.
    static func key(for text: String) -> String {
        var h: UInt32 = 0x811c9dc5
        for scalar in ("v2:" + text.trimmingCharacters(in: .whitespacesAndNewlines)).unicodeScalars {
            h ^= scalar.value
            h = h &* 0x01000193
        }
        let hex = String(h, radix: 16)
        return String(repeating: "0", count: 8 - hex.count) + hex
    }

    /// Three seconds or more after a thinking question gives most students
    /// time to think, as the report says under Teacher Pause Time.
    static let pauseGoalSec = 3.0

    /// A line telling the teacher to pause after ASKING — in either order,
    /// "pause after asking why" or "after asking why…, pause". Must match the
    /// server's asksForPauseAfterQuestion (server lib/focusLine.ts).
    static func asksForPauseAfterQuestion(_ line: String) -> Bool {
        let asking = "(asking|you ask|a question|each question|your question|the question)"
        let patterns = [
            "\\b(pause|wait)\\w*\\b[^.,;]*?\\bafter \(asking)",
            "\\bafter \(asking)[^.;]*?\\b(pause|wait)\\b(?! for (a|the|their) (student'?s? )?answer)",
        ]
        return patterns.contains { line.range(of: $0, options: [.regularExpression, .caseInsensitive]) != nil }
    }

    /// A stored line or suggestion out of date because the lesson's Teacher
    /// Pause Time already met the goal.
    static func ignoresPause(_ text: String?, pauseSec: Double?) -> Bool {
        guard let text, let pauseSec, pauseSec >= pauseGoalSec else { return false }
        return asksForPauseAfterQuestion(text)
    }
}

/// A number, or nothing for any other JSON value — so one unexpected value
/// in metricsDetail is skipped instead of failing the whole lesson.
struct LenientNumber: Decodable {
    let value: Double?
    init(from decoder: Decoder) throws {
        value = try? decoder.singleValueContainer().decode(Double.self)
    }
}

/// A check for understanding — mirrors `AudioCfuLogEntry`. `loop` is who it
/// asked and whether the teacher acted on what came back.
struct AudioCfuEntry: Decodable {
    struct Loop: Decodable {
        struct Acted: Decodable {
            let how: String
            let text: String?
            let atSec: Double
        }
        let who: String
        let acted: Acted?
    }
    let timestampSec: Double
    let text: String
    let loop: Loop?
}

/// One logged line — feedback (`kind` generic/specific), tone (positive/
/// corrective) or a redirection (no kind).
struct AudioLogLine: Decodable {
    let timestampSec: Double
    let text: String
    let kind: String?
}

struct AudioAnswer: Decodable {
    let timestampSec: Double
    let followed: Bool
}

/// What the teacher said after a student answer, from the phrase scan.
struct AudioFollowUpLine: Decodable {
    let timestampSec: Double
    let text: String
}

private struct MetricsLogs: Decodable {
    let answerLog: [AudioAnswer]?
    let followUpLog: [AudioFollowUpLine]?
    let roomTrace: String?
}

/// Read on its own, so a teacherPause this build cannot read costs only the
/// pause and never the answer log or room trace beside it.
private struct TeacherPauseLog: Decodable {
    let teacherPause: StoredTeacherPause?
}

/// Read on its own for the same reason as TeacherPauseLog.
private struct PauseGatesLog: Decodable {
    let pauseGates: StoredPauseGates?
}

/// Read on its own for the same reason as TeacherPauseLog.
private struct ThinkTimeLog: Decodable {
    let thinkTime: StoredThinkTime?
}

/// Read on its own for the same reason as TeacherPauseLog.
private struct CalledOnLog: Decodable {
    struct Moment: Decodable { let timestampSec: Double }
    let calledOnLog: [Moment]?
}

/// Read on its own for the same reason as TeacherPauseLog.
private struct StudentSpansLog: Decodable {
    let studentSpans: [StudentSpan]?
}

/// Words a student said inside a line the transcript gave the teacher, found
/// by the server from the conversation (server/src/lib/studentWords.ts) and
/// already counted in the room trace's Student Talk. `text` is the
/// transcript's own words.
struct StudentSpan: Decodable {
    let lineStartSec: Double
    let startSec: Double
    let endSec: Double
    let text: String
}

/// Think Time as the server stored it (server/src/lib/thinkTime.ts): after
/// each question, how long until anyone spoke, teacher or student. It needs
/// no voices told apart, so it is the Summary's tile.
struct StoredThinkTime: Decodable {
    struct Question: Decodable {
        let timestampSec: Double
        let sec: Double?
    }
    let average: Double?
    /// no_questions or none_timed — nil when there is an average.
    let reason: String?
    let questions: [Question]
}

/// Whether wait time and the pause after an answer may be shown, as the
/// server decided when the lesson was analysed (server/src/lib/pauseGates.ts).
/// Every screen follows it; none decides for itself.
struct StoredPauseGates: Decodable {
    struct Gate: Decodable {
        let shown: Bool
        /// no_student_voice, answers_in_teacher_voice, not_counted, no_answers_heard,
        /// too_few_answers — nil when shown.
        let reason: String?
    }
    let waitTime: Gate?
    let waitTime2: Gate?
}

/// Teacher Pause Time as the server stored it when the lesson was analysed
/// (server/src/lib/teacherPause.ts). Shown as stored and never worked out
/// on the phone, so it reads the same on the web, here, and on every visit.
struct StoredTeacherPause: Decodable {
    /// One thinking question's pause. `sec` is nil where it could not be
    /// timed; `folded`: a short answer was transcribed inside the teacher's
    /// line, and sits inside the pause.
    struct Question: Decodable {
        let timestampSec: Double
        let text: String
        let sec: Double?
        let answered: Bool
        let keptTalking: Bool?
        let folded: Bool?
    }
    let average: Double?
    /// no_thinking_questions, no_student_voice, answers_in_teacher_voice,
    /// none_timed — or nil when there is an average.
    let reason: String?
    let thinking: [Question]
}

struct AudioSession: Decodable, Identifiable {
    let id: String
    let teacherName: String?
    let classSubject: String?
    let period: String?
    let gradeLevel: String?
    let sessionDate: String
    let consentConfirmed: Bool
    let status: String
    let durationSec: Double?
    /// Set when the server took the audio. Absent on sessions recorded before
    /// transcription became a background job, and while an upload is still in
    /// flight — a row with no start time simply shows no percentage.
    let transcribeStartedAt: String?
    let failureReason: String?
    let teacherTalkPct: Double?
    let studentTalkPct: Double?
    let questionCount: Int?
    let higherOrderPct: Double?
    let avgWaitTimeSec: Double?
    let cfuCount: Int?
    let metricsDetail: [String: Double]?
    /// Each student answer the recording heard, and whether you followed it
    /// up — sent as metricsLogs.answerLog. Absent on older lessons.
    let answerLog: [AudioAnswer]?
    /// The follow-ups those answers got — metricsLogs.followUpLog.
    let followUpLog: [AudioFollowUpLine]?
    /// What each second of the lesson was, one character a second — see
    /// RoomBreakdown. metricsLogs.roomTrace; absent on older lessons.
    let roomTrace: String?
    /// metricsLogs.teacherPause; absent on lessons not yet worked out.
    let teacherPause: StoredTeacherPause?
    /// metricsLogs.pauseGates; absent on lessons not yet worked out.
    let pauseGates: StoredPauseGates?
    /// metricsLogs.thinkTime; absent on lessons not yet worked out.
    let thinkTime: StoredThinkTime?
    /// metricsLogs.calledOnLog: the start of each teacher line that called
    /// on a student by name; absent on lessons not yet worked out.
    let calledOnTimes: [Double]?
    /// metricsLogs.studentSpans; absent on lessons not yet read for them.
    let studentSpans: [StudentSpan]?
    let highlights: [AudioHighlight]?
    let phases: [AudioPhase]?
    let questionLog: [AudioQuestionLogEntry]?
    let reflectConversation: [AudioReflectMessage]?
    let lessonContent: AudioLessonContent?
    let contentNotes: AudioContentNotes?
    let teachingMoves: AudioTeachingMoves?
    let cfuLog: [AudioCfuEntry]?
    let feedbackLog: [AudioLogLine]?
    let toneLog: [AudioLogLine]?
    let redirectionLog: [AudioLogLine]?
    /// `var` so a pick on Summary shows at once, before the save returns.
    var lessonFocus: AudioLessonFocus?

    /// ISO-8601, with or without fractional seconds depending on the driver.
    var transcribeStartedAtDate: Date? {
        guard let transcribeStartedAt else { return nil }
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return withFraction.date(from: transcribeStartedAt) ?? ISO8601DateFormatter().date(from: transcribeStartedAt)
    }
    let rubricLens: AudioRubricLens?
    /// Null unless the teacher has asked for it — never generated with the report.
    let hardLook: AudioHardLook?
    /// Null unless the teacher asked for an idea connected to a school focus
    /// they chose. Never shown in an export.
    let schoolFocusIdea: AudioSchoolFocusIdea?
    /// Absent on every report analyzed before this existed; re-analyzing
    /// fills it. Nil is never "no escalation" — see AudioEscalation's states.
    let escalation: AudioEscalation?
    /// Null unless the lesson had enough audible student turns to characterise.
    let studentTalkFocus: AudioStudentTalkFocus?
    /// Null until the lesson has been read for it — the Summary tab asks.
    let momentToRevisit: AudioMomentToRevisit?
    /// Null on reports summarised before this existed. Var: a line asking for
    /// a pause the lesson already shows is rewritten in place.
    var nextSteps: AudioNextSteps?
    /// A plain-language "Lesson at a glance" paragraph, generated after analysis.
    let classSummary: String?
    /// Narrative for the Checks & Feedback section, written in the same model
    /// call as `classSummary`. Absent on reports made before it existed.
    let checksNarrative: String?
    /// Narrative for Climate & Routines, from the same call.
    let climateNarrative: String?
    /// Content Specialist Notes — one expert narrative for Clarity & Content.
    let contentNarrative: String?
    let talkNarrative: String?
    let questionsNarrative: String?
    let strengths: String?
    let growthAreas: String?
    let nextStep: String?
    let followUpDate: String?
    let createdAt: String
    let updatedAt: String

    private enum CodingKeys: String, CodingKey {
        case id, teacherName, classSubject, period, gradeLevel, sessionDate, consentConfirmed, status,
             durationSec, transcribeStartedAt, failureReason,
             teacherTalkPct, studentTalkPct, questionCount, higherOrderPct, avgWaitTimeSec,
             cfuCount, metricsDetail, highlights, phases, questionLog, reflectConversation, lessonContent,
             contentNotes, teachingMoves, lessonFocus, metricsLogs, cfuLog, feedbackLog, toneLog, redirectionLog, rubricLens, hardLook, schoolFocusIdea, escalation, studentTalkFocus, momentToRevisit, nextSteps, classSummary, checksNarrative, climateNarrative, contentNarrative, talkNarrative, questionsNarrative, strengths, growthAreas, nextStep, followUpDate, createdAt, updatedAt
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(String.self, forKey: .id)
        teacherName = try container.decodeIfPresent(String.self, forKey: .teacherName)
        classSubject = try container.decodeIfPresent(String.self, forKey: .classSubject)
        period = try container.decodeIfPresent(String.self, forKey: .period)
        gradeLevel = try container.decodeIfPresent(String.self, forKey: .gradeLevel)
        sessionDate = try container.decode(String.self, forKey: .sessionDate)
        consentConfirmed = try container.decode(Bool.self, forKey: .consentConfirmed)
        status = try container.decode(String.self, forKey: .status)
        durationSec = try container.decodeIfPresent(Double.self, forKey: .durationSec)
        transcribeStartedAt = try container.decodeIfPresent(String.self, forKey: .transcribeStartedAt)
        failureReason = try container.decodeIfPresent(String.self, forKey: .failureReason)
        teacherTalkPct = try container.decodeIfPresent(Double.self, forKey: .teacherTalkPct)
        studentTalkPct = try container.decodeIfPresent(Double.self, forKey: .studentTalkPct)
        questionCount = try container.decodeIfPresent(Int.self, forKey: .questionCount)
        higherOrderPct = try container.decodeIfPresent(Double.self, forKey: .higherOrderPct)
        avgWaitTimeSec = try container.decodeIfPresent(Double.self, forKey: .avgWaitTimeSec)
        cfuCount = try container.decodeIfPresent(Int.self, forKey: .cfuCount)
        // The server's metricsDetail is `Record<string, number | null>` —
        // e.g. positiveToCorrectiveRatio is null whenever there's no
        // positive/corrective language to compute a ratio from, a normal,
        // common case (see server/src/lib/audioAnalysis.ts). Decoding
        // straight to [String: Double] throws on the first null value,
        // which silently dropped that session — and every other session in
        // the same list response — from the UI with no visible error.
        // Decoding as [String: Double?] and dropping null entries matches
        // how every call site already treats a missing key.
        //
        // Anything that is not a number is skipped, not thrown on. Lists went
        // into metricsDetail on the server (answerLog, followUpLog) and one
        // list failed the decode of every lesson in the list — an empty list
        // here, and uploads cancelled as unknown to the server. The server now
        // sends them as metricsLogs; this keeps the next such field harmless.
        let rawMetrics = try? container.decodeIfPresent([String: LenientNumber].self, forKey: .metricsDetail)
        metricsDetail = rawMetrics?.compactMapValues { $0.value }
        let logs = try? container.decodeIfPresent(MetricsLogs.self, forKey: .metricsLogs)
        answerLog = logs?.answerLog
        followUpLog = logs?.followUpLog
        roomTrace = logs?.roomTrace
        teacherPause = (try? container.decodeIfPresent(TeacherPauseLog.self, forKey: .metricsLogs))?.teacherPause
        pauseGates = (try? container.decodeIfPresent(PauseGatesLog.self, forKey: .metricsLogs))?.pauseGates
        thinkTime = (try? container.decodeIfPresent(ThinkTimeLog.self, forKey: .metricsLogs))?.thinkTime
        calledOnTimes = (try? container.decodeIfPresent(CalledOnLog.self, forKey: .metricsLogs))?.calledOnLog?.map(\.timestampSec)
        studentSpans = (try? container.decodeIfPresent(StudentSpansLog.self, forKey: .metricsLogs))?.studentSpans
        highlights = try container.decodeIfPresent([AudioHighlight].self, forKey: .highlights)
        phases = try container.decodeIfPresent([AudioPhase].self, forKey: .phases)
        questionLog = try container.decodeIfPresent([AudioQuestionLogEntry].self, forKey: .questionLog)
        reflectConversation = try container.decodeIfPresent([AudioReflectMessage].self, forKey: .reflectConversation)
        lessonContent = try container.decodeIfPresent(AudioLessonContent.self, forKey: .lessonContent)
        contentNotes = try container.decodeIfPresent(AudioContentNotes.self, forKey: .contentNotes)
        teachingMoves = try? container.decodeIfPresent(AudioTeachingMoves.self, forKey: .teachingMoves)
        cfuLog = try? container.decodeIfPresent([AudioCfuEntry].self, forKey: .cfuLog)
        feedbackLog = try? container.decodeIfPresent([AudioLogLine].self, forKey: .feedbackLog)
        toneLog = try? container.decodeIfPresent([AudioLogLine].self, forKey: .toneLog)
        redirectionLog = try? container.decodeIfPresent([AudioLogLine].self, forKey: .redirectionLog)
        lessonFocus = try? container.decodeIfPresent(AudioLessonFocus.self, forKey: .lessonFocus)
        // try? so an unexpected shape hides the lens instead of dropping the whole session.
        rubricLens = try? container.decodeIfPresent(AudioRubricLens.self, forKey: .rubricLens)
        hardLook = try? container.decodeIfPresent(AudioHardLook.self, forKey: .hardLook)
        schoolFocusIdea = try? container.decodeIfPresent(AudioSchoolFocusIdea.self, forKey: .schoolFocusIdea)
        escalation = try? container.decodeIfPresent(AudioEscalation.self, forKey: .escalation)
        studentTalkFocus = try? container.decodeIfPresent(AudioStudentTalkFocus.self, forKey: .studentTalkFocus)
        momentToRevisit = try? container.decodeIfPresent(AudioMomentToRevisit.self, forKey: .momentToRevisit)
        nextSteps = try? container.decodeIfPresent(AudioNextSteps.self, forKey: .nextSteps)
        classSummary = try? container.decodeIfPresent(String.self, forKey: .classSummary)
        checksNarrative = try? container.decodeIfPresent(String.self, forKey: .checksNarrative)
        climateNarrative = try? container.decodeIfPresent(String.self, forKey: .climateNarrative)
        contentNarrative = try? container.decodeIfPresent(String.self, forKey: .contentNarrative)
        talkNarrative = try? container.decodeIfPresent(String.self, forKey: .talkNarrative)
        questionsNarrative = try? container.decodeIfPresent(String.self, forKey: .questionsNarrative)
        strengths = try container.decodeIfPresent(String.self, forKey: .strengths)
        growthAreas = try container.decodeIfPresent(String.self, forKey: .growthAreas)
        nextStep = try container.decodeIfPresent(String.self, forKey: .nextStep)
        followUpDate = try container.decodeIfPresent(String.self, forKey: .followUpDate)
        createdAt = try container.decode(String.self, forKey: .createdAt)
        updatedAt = try container.decode(String.self, forKey: .updatedAt)
    }
}

struct TranscriptSegment: Decodable, Identifiable {
    let id: String
    let speakerLabel: String
    let rawSpeakerTag: String
    let startSec: Double
    let endSec: Double
    let text: String
}

/// Worked out by the server from the loudness envelope, for recordings that
/// carried one. `seconds` is one character per second of the lesson: w words,
/// q quiet, s sound with no words, - no reading.
struct SoundTimeline: Decodable {
    struct Run: Decodable {
        let startSec: Double
        let endSec: Double
    }
    let seconds: String
    let wordsSec: Double
    let soundSec: Double
    let quietSec: Double
    let soundRuns: [Run]
}

struct AudioSessionWithSegments: Decodable, Identifiable {
    var id: String { session.id }
    var session: AudioSession
    let segments: [TranscriptSegment]
    var soundTimeline: SoundTimeline? = nil

    // Flattened accessors so call sites can read `withSegments.teacherTalkPct`
    // the same way the web app reads straight off the session object.
    var status: String { session.status }
    var checksNarrative: String? { session.checksNarrative }
    var climateNarrative: String? { session.climateNarrative }
    var contentNarrative: String? { session.contentNarrative }
    var talkNarrative: String? { session.talkNarrative }
    var questionsNarrative: String? { session.questionsNarrative }
    var classSubject: String? { session.classSubject }
    var teacherName: String? { session.teacherName }
    var period: String? { session.period }
    var gradeLevel: String? { session.gradeLevel }
    var sessionDate: String { session.sessionDate }
    var durationSec: Double? { session.durationSec }
    var failureReason: String? { session.failureReason }
    var teacherTalkPct: Double? { session.teacherTalkPct }
    var studentTalkPct: Double? { session.studentTalkPct }
    var questionCount: Int? { session.questionCount }
    var higherOrderPct: Double? { session.higherOrderPct }
    var avgWaitTimeSec: Double? { session.avgWaitTimeSec }
    var cfuCount: Int? { session.cfuCount }
    var metricsDetail: [String: Double]? { session.metricsDetail }
    var answerLog: [AudioAnswer]? { session.answerLog }
    var followUpLog: [AudioFollowUpLine]? { session.followUpLog }
    var roomTrace: String? { session.roomTrace }
    var teacherPause: StoredTeacherPause? { session.teacherPause }
    var thinkTime: StoredThinkTime? { session.thinkTime }
    var calledOnTimes: [Double]? { session.calledOnTimes }
    var studentSpans: [StudentSpan]? { session.studentSpans }
    var highlights: [AudioHighlight]? { session.highlights }
    var phases: [AudioPhase]? { session.phases }
    var questionLog: [AudioQuestionLogEntry]? { session.questionLog }
    var reflectConversation: [AudioReflectMessage]? { session.reflectConversation }
    var lessonContent: AudioLessonContent? { session.lessonContent }
    /// Forwarded so the report header names the lesson the same way the
    /// list does — see AudioSession.displayTitle.
    var displayTitle: String { session.displayTitle }
    var contentNotes: AudioContentNotes? { session.contentNotes }
    var teachingMoves: AudioTeachingMoves? { session.teachingMoves }
    var cfuLog: [AudioCfuEntry]? { session.cfuLog }
    var feedbackLog: [AudioLogLine]? { session.feedbackLog }
    var toneLog: [AudioLogLine]? { session.toneLog }
    var redirectionLog: [AudioLogLine]? { session.redirectionLog }
    var lessonFocus: AudioLessonFocus? { session.lessonFocus }
    var rubricLens: AudioRubricLens? { session.rubricLens }
    var hardLook: AudioHardLook? { session.hardLook }
    var escalation: AudioEscalation? { session.escalation }
    var studentTalkFocus: AudioStudentTalkFocus? { session.studentTalkFocus }
    var momentToRevisit: AudioMomentToRevisit? { session.momentToRevisit }
    var nextSteps: AudioNextSteps? { session.nextSteps }
    var classSummary: String? { session.classSummary }
    var strengths: String? { session.strengths }
    var growthAreas: String? { session.growthAreas }
    var nextStep: String? { session.nextStep }
    var followUpDate: String? { session.followUpDate }

    init(session: AudioSession, segments: [TranscriptSegment]) {
        self.session = session
        self.segments = segments
    }

    init(from decoder: Decoder) throws {
        session = try AudioSession(from: decoder)
        let container = try decoder.container(keyedBy: DynamicKey.self)
        segments = (try? container.decode([TranscriptSegment].self, forKey: DynamicKey(stringValue: "segments")!)) ?? []
        soundTimeline = try? container.decode(SoundTimeline.self, forKey: DynamicKey(stringValue: "soundTimeline")!)
    }

    private struct DynamicKey: CodingKey {
        var stringValue: String
        init?(stringValue: String) { self.stringValue = stringValue }
        var intValue: Int? { nil }
        init?(intValue: Int) { nil }
    }
}

/// One voice diarization found, as the "Which voice is the teacher?" cards
/// show it. The server sends them most-talk-first and carries how much each
/// voice spoke: a card showing only a speaker number and one line of text
/// gave a teacher no way to tell the voice that talked all lesson from the
/// one that said nine things, and tagging the wrong one swaps every talk
/// number in the report. Optional so a response from a server that predates
/// those counts still decodes.
struct SpeakerSample: Decodable {
    let rawSpeakerTag: String
    let sample: String
    let totalSec: Double?
    let utteranceCount: Int?
    /// What this voice is tagged as now: "teacher", "video" or "student".
    /// nil from a server that predates it.
    let role: String?

    private enum CodingKeys: String, CodingKey {
        case rawSpeakerTag, sample, totalSec, utteranceCount, role
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        rawSpeakerTag = try container.decode(String.self, forKey: .rawSpeakerTag)
        sample = (try? container.decode(String.self, forKey: .sample)) ?? ""
        totalSec = try? container.decodeIfPresent(Double.self, forKey: .totalSec)
        utteranceCount = try? container.decodeIfPresent(Int.self, forKey: .utteranceCount)
        role = try? container.decodeIfPresent(String.self, forKey: .role)
    }
}

/// Matches `web/src/lib/api.ts`'s `FocusMetric` union exactly.
/// A teacher's chosen My Growth focus, persisted on the account.
///
/// Retired members are kept rather than deleted: the column holds whatever was
/// chosen when it was chosen, and a value this enum no longer admits would
/// fail to decode on a real account. What changed is which ones My Growth
/// offers and charts — see FocusMetrics.trendable.
enum FocusMetric: String, Codable, CaseIterable {
    case talkRatio, higherOrderPct, avgWaitTime, cfuCount, followUpQuestionCount
    case redirectionCount, toneRatio, directiveCount, nameMentionCount, feedbackSpecificity
    // Added with the trend redesign.
    case teacherPace, waitTime2, longestMonologue
}

extension AudioSession {
    /// What to call this recording in a list.
    ///
    /// "Untitled lesson" was accurate and useless: every card said it, so the
    /// list told a teacher nothing about which class was which. Analysis
    /// already works out what the lesson covered — `lessonContent.summary`,
    /// written by the model read that runs on every recording — so the title
    /// is the lesson's own subject matter, at no extra cost and for recordings
    /// already made. Falls back to the room the teacher labelled, then the
    /// period, and only then to having nothing to say.
    var displayTitle: String {
        if let line = AudioSession.titleSentence(lessonContent?.summary) { return line }
        if let classSubject, !classSubject.isEmpty { return classSubject }
        // Recordings analysed before the lesson summary shipped (2026-09-28)
        // have no summary to title from, but most of them did detect a
        // subject — "Science" beats "Untitled lesson" for telling two old
        // recordings apart.
        if let detected = lessonContent?.subject, !detected.isEmpty { return detected }
        if let period, !period.isEmpty { return period }
        return "Untitled lesson"
    }

    /// "The lesson covers…" opens nearly every summary and says nothing a
    /// title needs: "Adding and subtracting polynomials" is the headline.
    private static let titleOpener = try! NSRegularExpression(
        pattern: "^(?:in\\s+)?(?:this|the|today['’]s)\\s+(?:lesson|class|session|period)\\s*,?\\s+(?:covers|covered|focuses on|focused on|explores|explored|is about|was about|introduces|introduced|reviews|reviewed|teaches|taught|works on|worked on|looks at|looked at|centers on|centered on)\\s+",
        options: .caseInsensitive)
    /// Where a sentence pauses: punctuation, or a word that starts a new
    /// phrase ("…polynomials by identifying like terms").
    private static let titlePause = try! NSRegularExpression(
        pattern: "\\s*(?:,|;|:|—|–|\\s-\\s|\\()|\\s+(?=(?:by|through|using|with|via|including|while|before|after|so that|in order to)\\s)",
        options: .caseInsensitive)

    /// A short headline from the summary's first sentence — mirrors
    /// sessionTitle on the web: the "The lesson covers" opener dropped, whole
    /// up to 50 characters, else cut at the first pause at least 25 in, and a
    /// word clip with an ellipsis only when there is none before 60.
    static func titleSentence(_ text: String?, whole: Int = 50, limit: Int = 60) -> String? {
        guard let text else { return nil }
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        // A sentence end only counts if a space or the end follows it, and not
        // in the first few words — otherwise "Mr." or "e.g." ends the title.
        // (A summary under 20 characters has no range to search, and is its
        // own title.)
        let chars = Array(trimmed)
        var cut: Int?
        for i in stride(from: 20, to: chars.count, by: 1) where ".!?".contains(chars[i]) {
            if i + 1 >= chars.count || chars[i + 1] == " " { cut = i; break }
        }
        var out = cut.map { String(chars[0...$0]) } ?? trimmed
        out = titleOpener.stringByReplacingMatches(in: out, range: NSRange(out.startIndex..., in: out), withTemplate: "")
        out = out.prefix(1).uppercased() + out.dropFirst()
        if out.count > whole {
            let head = String(out.prefix(limit + 1))
            let pause = titlePause.matches(in: head, range: NSRange(head.startIndex..., in: head))
                .compactMap { Range($0.range, in: head).map { head.distance(from: head.startIndex, to: $0.lowerBound) } }
                .first { $0 >= 25 }
            if let pause {
                out = String(out.prefix(pause))
            } else if out.count > limit {
                let clipped = String(out.prefix(limit))
                out = (clipped.lastIndex(of: " ").map { String(clipped[..<$0]) } ?? clipped) + "…"
            }
        }
        out = out.trimmingCharacters(in: CharacterSet(charactersIn: " ."))
        return out.isEmpty ? nil : out
    }
}
