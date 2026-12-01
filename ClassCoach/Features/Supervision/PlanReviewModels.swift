import Foundation

// Lesson Plan Eval (server routes/planReviews.ts) and the supervisor's Self
// Evaluations review (routes/selfEvalShares.ts). Mirrors web/src/lib/api.ts.
// Decoded leniently on purpose: every field that can be null or absent is
// optional, and status stays a String, so one new value can never empty a
// supervisor's list.

// MARK: - Lesson Plan Eval

struct PlanReviewFormatSection: Decodable, Hashable {
    let title: String
    /// "present" | "thin" | "missing"
    let status: String?
    let note: String?
}

struct PlanReviewFormat: Decodable {
    let name: String?
    let sections: [PlanReviewFormatSection]?
}

struct PlanReviewReport: Decodable {
    let version: Int?
    let generatedAt: String?
    let about: String?
    let planning: [PlanningComponent]?
    let format: PlanReviewFormat?
    let strengths: [String]?
    let nextSteps: [String]?
    let comments: String?
}

/// A row of the supervisor's list or the teacher's received list.
struct PlanReviewSummary: Decodable, Identifiable, Hashable {
    let id: String
    let teacherId: String?
    let teacherName: String
    let lessonTitle: String?
    let gradeLevel: String?
    let planLabel: String?
    /// pending | generating | draft | failed | sent
    let status: String?
    let sentAt: String?
    let createdAt: String?
    /// Only on the teacher's received list.
    let reviewerName: String?
}

/// One review, whatever step it is at. `reviewerName` is set only on the
/// teacher's received copy.
struct PlanReview: Decodable, Identifiable {
    let id: String
    let teacherId: String?
    let teacherName: String
    let lessonTitle: String?
    let gradeLevel: String?
    let planLabel: String?
    let status: String?
    let sentAt: String?
    let createdAt: String?
    let failureReason: String?
    let plan: [PlanSection]?
    var report: PlanReviewReport?
    let reviewerName: String?

    var isPreparing: Bool { status == "pending" || status == "generating" }
}

/// A teacher at the supervisor's school (`GET /api/observations/teachers?q=`).
struct PlanReviewTeacherOption: Decodable, Identifiable, Hashable {
    let id: String
    let name: String
    let email: String?
    let subject: String?
    let gradeLevel: String?
    let mine: Bool?
}

// MARK: - Self Evaluations shared with me

struct SupervisorWorkspaceTeacher: Decodable, Identifiable {
    var id: String { teacherId }
    let teacherId: String
    let teacherName: String
    let subjects: [String]?
    let gradeLevels: [String]?
}

/// A shared Self Evaluation as the workspace lists it. The workspace also
/// carries components and notes for the (switched off) Overview and Reports;
/// they are not decoded here.
struct SharedSelfEvalSummary: Decodable, Identifiable, Hashable {
    var id: String { sessionId }
    let sessionId: String
    let teacherId: String
    let teacherName: String
    let lessonTitle: String?
    let classSubject: String?
    let period: String?
    let gradeLevel: String?
    let sessionDate: String?
    let sharedAt: String?
    /// awaiting | replied
    let status: String?
    let isNew: Bool?
    let reviewed: Bool?
    let hasPlanning: Bool?
}

/// `GET /api/self-eval-shares/workspace`, only the parts the live page uses.
struct SupervisorWorkspace: Decodable {
    let teachers: [SupervisorWorkspaceTeacher]?
    let shares: [SharedSelfEvalSummary]?
}

/// `GET /api/self-eval-shares/:sessionId`.
struct SharedSelfEvalDetail: Decodable {
    let sessionId: String
    let teacherId: String?
    let teacherName: String
    let lessonTitle: String?
    let classSubject: String?
    let period: String?
    let gradeLevel: String?
    let sessionDate: String?
    let sharedAt: String?
    let status: String?
    let isNew: Bool?
    let reviewed: Bool?
    let report: SharedSelfEvalReport
    var feedback: String?
    var feedbackAt: String?
}

struct SelfEvalFeedbackResult: Decodable {
    let feedback: String?
    let feedbackAt: String?
}

struct SelfEvalReviewedResult: Decodable {
    let reviewed: Bool?
}

// MARK: - Formatting shared by these screens

enum SupervisionFormat {
    static func date(_ iso: String?) -> Date? {
        guard let iso else { return nil }
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return withFraction.date(from: iso) ?? ISO8601DateFormatter().date(from: iso)
    }

    /// "Nov 24" or "Nov 24, 2026", like the web's toLocaleDateString.
    static func short(_ iso: String?, withYear: Bool = false) -> String? {
        guard let d = date(iso) else { return nil }
        let f = DateFormatter()
        f.setLocalizedDateFormatFromTemplate(withYear ? "MMMdy" : "MMMd")
        return f.string(from: d)
    }

    /// "November 24, 2026".
    static func long(_ iso: String?) -> String? {
        guard let d = date(iso) else { return nil }
        let f = DateFormatter()
        f.setLocalizedDateFormatFromTemplate("MMMMdy")
        return f.string(from: d)
    }

    static func gradeNumber(_ grade: String?) -> String? {
        guard let grade, !grade.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        return grade.replacingOccurrences(of: "(st|nd|rd|th)$", with: "", options: [.regularExpression, .caseInsensitive])
    }

    static func gradeLabel(_ grade: String?) -> String? {
        gradeNumber(grade).map { "Grade \($0)" }
    }

    /// web planReviewHeading: teacher · lesson · Grade N · date.
    static func planReviewHeading(teacherName: String?, lessonTitle: String?, gradeLevel: String?, createdAt: String?) -> String {
        [teacherName, lessonTitle, gradeLabel(gradeLevel), short(createdAt, withYear: true)]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    /// web teacherMeta: "Science, Math · Grade 7, 8".
    static func teacherMeta(subjects: [String]?, gradeLevels: [String]?) -> String {
        let subj = (subjects ?? []).joined(separator: ", ")
        let grades = (gradeLevels ?? []).compactMap { gradeNumber($0) }
        return [subj, grades.isEmpty ? "" : "Grade \(grades.joined(separator: ", "))"]
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    static func initials(_ name: String) -> String {
        let base = name.replacingOccurrences(of: "@.*", with: "", options: .regularExpression)
        let parts = base.split(whereSeparator: { " ._-".contains($0) }).map(String.init)
        let first = parts.first?.first.map(String.init) ?? ""
        let last = parts.count > 1 ? (parts.last?.first.map(String.init) ?? "") : ""
        let out = (first + last).uppercased()
        return out.isEmpty ? "?" : out
    }
}
