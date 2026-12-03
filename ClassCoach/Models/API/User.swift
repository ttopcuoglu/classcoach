import Foundation

/// Mirrors the safe `User` JSON shape returned by the server
/// (`SAFE_USER_OMIT`/`USER_INCLUDE_ORG` in server/src/lib/auth.ts) — only
/// the fields the app currently uses are decoded; unknown fields are
/// ignored by `Codable`.
struct User: Codable, Identifiable {
    let id: String
    let email: String
    let name: String?
    let role: String
    let plan: String
    let organization: Organization?
    /// Comma-separated free text, not arrays — the server stores these as
    /// plain strings (see server/src/routes/profile.ts).
    let gradeLevels: String?
    let subjects: String?
    /// One of `ExperienceLevel.all`'s ids, or nil if never answered.
    let experienceLevel: String?
    let onboardingProgress: String?
    /// One of `TalkVoice.all`'s ids, or nil for the default voice.
    let talkVoice: String?
    /// Coach's short running note about the teacher — nil until built up.
    let coachMemory: String?
    /// Optional so an older server response without the field still decodes.
    let coachMemoryEnabled: Bool?
    /// Consent for Coach drawing on what this teacher's own class recordings
    /// measured, separate from `coachMemoryEnabled` and off by default.
    /// Optional for the same reason as the field above.
    let coachDigestEnabled: Bool?
    /// When the teacher went through the before-your-first-recording notice
    /// (see `RecordingNotice`). Nil until then, and on an older server.
    let recordingNoticeAt: String?
    /// How many teachers this person supervises; only /me sends it. Any
    /// supervisor gets the supervisor workspace.
    var supervisesCount: Int?
    /// Observations and lesson plan reviews a supervisor sent this person.
    var observationsReceived: Int?
    var planReviewsReceived: Int?
    /// A supervisor who also teaches keeps the teacher tools (set by the
    /// school admin). Without it a supervisor sees only the workspace.
    var alsoTeaches: Bool?

    var isSupervisor: Bool { (supervisesCount ?? 0) > 0 }
    /// Has the supervisor pages (Observations, Lesson Plan Eval, Self
    /// Evaluations): a supervisor, or a school's principal (org_admin), who
    /// gets them whether or not anyone is assigned (web, 2026-12-03).
    var canSupervise: Bool { isSupervisor || (role == "org_admin" && organization != nil) }
    /// No teacher tools: a supervisor or principal who doesn't teach (the
    /// school admin turns on Also teaches in Supervisor Assignments).
    var isSupervisorOnly: Bool { canSupervise && alsoTeaches != true }
    var hasFromSupervisor: Bool { (observationsReceived ?? 0) + (planReviewsReceived ?? 0) > 0 }

    struct Organization: Codable {
        let name: String
    }
}

/// `POST /api/auth/google|login|signup` return the user plus a bearer
/// token (see server/src/routes/auth.ts) — decode both in one shot.
struct AuthResponse: Codable {
    let user: User
    let token: String

    private enum CodingKeys: String, CodingKey {
        case token
    }

    init(from decoder: Decoder) throws {
        user = try User(from: decoder)
        let container = try decoder.container(keyedBy: CodingKeys.self)
        token = try container.decode(String.self, forKey: .token)
    }
}

/// Mirrors `EXPERIENCE_OPTIONS` in web/src/lib/experience.ts. The server uses
/// the answer to adjust the coach's tone and depth; the app uses it to pick
/// starting points (see `isExperienced`).
enum ExperienceLevel {
    static let all: [(id: String, label: String)] = [
        ("first_year", "First year"),
        ("early", "2–5 years"),
        ("established", "6–15 years"),
        ("veteran", "15+ years"),
    ]

    /// Six or more years in — refinement-focused starters and no First 30
    /// Days. Anyone who hasn't answered keeps the original experience.
    static func isExperienced(_ id: String?) -> Bool {
        id == "established" || id == "veteran"
    }
}
