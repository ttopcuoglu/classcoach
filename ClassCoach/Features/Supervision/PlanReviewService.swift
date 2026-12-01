import Foundation

/// Lesson Plan Eval (`/api/plan-reviews`) and the supervisor's Self
/// Evaluations review (`/api/self-eval-shares`). Mirrors web/src/lib/api.ts.
enum PlanReviewService {
    // MARK: Lesson Plan Eval, the supervisor's side

    static func list() async throws -> [PlanReviewSummary] {
        try await APIClient.shared.request("/api/plan-reviews")
    }

    static func get(_ id: String) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/\(id)")
    }

    /// Teachers at the supervisor's school, their own teachers first.
    static func findTeachers(_ q: String) async throws -> [PlanReviewTeacherOption] {
        let trimmed = q.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return try await APIClient.shared.request("/api/observations/teachers") }
        let encoded = trimmed.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed.subtracting(CharacterSet(charactersIn: "&=+?#"))) ?? trimmed
        return try await APIClient.shared.request("/api/observations/teachers?q=\(encoded)")
    }

    /// A file to send with a new review.
    struct PlanFile {
        let data: Data
        let filename: String
    }

    /// A new review from a file or pasted text; the draft is written in the background.
    static func create(teacherId: String?, teacherName: String, lessonTitle: String?, gradeLevel: String?, file: PlanFile?, text: String?) async throws -> PlanReview {
        var fields: [(String, String)] = []
        if let teacherId, !teacherId.isEmpty { fields.append(("teacherId", teacherId)) }
        fields.append(("teacherName", teacherName))
        if let lessonTitle, !lessonTitle.isEmpty { fields.append(("lessonTitle", lessonTitle)) }
        if let gradeLevel, !gradeLevel.isEmpty { fields.append(("gradeLevel", gradeLevel)) }
        if file == nil { fields.append(("text", text ?? "")) }
        return try await multipart("/api/plan-reviews", fields: fields, file: file)
    }

    struct LinkTeacherBody: Encodable { let teacherId: String? }

    static func linkTeacher(_ id: String, teacherId: String) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/\(id)", method: "PATCH", body: LinkTeacherBody(teacherId: teacherId))
    }

    /// `{ levels: { code: level|null } }`; null must go up as JSON null.
    struct LevelsBody: Encodable {
        let code: String
        let level: Int?
        private struct Key: CodingKey {
            var stringValue: String
            var intValue: Int? { nil }
            init(stringValue: String) { self.stringValue = stringValue }
            init?(intValue: Int) { nil }
        }
        func encode(to encoder: Encoder) throws {
            var outer = encoder.container(keyedBy: Key.self)
            var inner = outer.nestedContainer(keyedBy: Key.self, forKey: Key(stringValue: "levels"))
            if let level { try inner.encode(level, forKey: Key(stringValue: code)) } else { try inner.encodeNil(forKey: Key(stringValue: code)) }
        }
    }

    struct CommentsBody: Encodable { let comments: String }

    static func saveLevel(_ id: String, code: String, level: Int?) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/\(id)/report", method: "PUT", body: LevelsBody(code: code, level: level))
    }

    static func saveComments(_ id: String, comments: String) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/\(id)/report", method: "PUT", body: CommentsBody(comments: comments))
    }

    static func regenerate(_ id: String) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/\(id)/generate", method: "POST")
    }

    static func send(_ id: String) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/\(id)/send", method: "POST")
    }

    static func delete(_ id: String) async throws {
        try await APIClient.shared.send("/api/plan-reviews/\(id)", method: "DELETE")
    }

    // MARK: Lesson Plan Eval, the teacher's side

    static func received() async throws -> [PlanReviewSummary] {
        try await APIClient.shared.request("/api/plan-reviews/received")
    }

    static func receivedOne(_ id: String) async throws -> PlanReview {
        try await APIClient.shared.request("/api/plan-reviews/received/\(id)")
    }

    // MARK: Self Evaluations shared with me

    static func workspace() async throws -> SupervisorWorkspace {
        try await APIClient.shared.request("/api/self-eval-shares/workspace")
    }

    static func sharedSelfEval(_ sessionId: String) async throws -> SharedSelfEvalDetail {
        try await APIClient.shared.request("/api/self-eval-shares/\(sessionId)")
    }

    struct FeedbackBody: Encodable { let feedback: String }
    struct ReviewedBody: Encodable { let reviewed: Bool }

    static func saveFeedback(_ sessionId: String, feedback: String) async throws -> SelfEvalFeedbackResult {
        try await APIClient.shared.request("/api/self-eval-shares/\(sessionId)/feedback", method: "PUT", body: FeedbackBody(feedback: feedback))
    }

    static func setReviewed(_ sessionId: String, reviewed: Bool) async throws -> SelfEvalReviewedResult {
        try await APIClient.shared.request("/api/self-eval-shares/\(sessionId)/reviewed", method: "PUT", body: ReviewedBody(reviewed: reviewed))
    }

    // MARK: Multipart with text fields

    /// `APIClient.upload` sends one file and nothing else; a new review needs
    /// the teacher and lesson fields beside it. Same auth and error handling.
    private static func multipart<Response: Decodable>(_ path: String, fields: [(String, String)], file: PlanFile?) async throws -> Response {
        let boundary = "Boundary-\(UUID().uuidString)"
        var request = URLRequest(url: APIClient.shared.uploadBaseURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.timeoutInterval = 180
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        if let token = await AuthManager.shared.token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        var body = Data()
        func line(_ s: String) { body.append(s.data(using: .utf8)!) }
        for (name, value) in fields {
            line("--\(boundary)\r\n")
            line("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n")
            line("\(value)\r\n")
        }
        if let file {
            let safeName = file.filename.replacingOccurrences(of: "\"", with: "'")
            let ext = (file.filename as NSString).pathExtension
            line("--\(boundary)\r\n")
            line("Content-Disposition: form-data; name=\"file\"; filename=\"\(safeName)\"\r\n")
            line("Content-Type: \(APIClient.mimeType(forExtension: ext))\r\n\r\n")
            body.append(file.data)
            line("\r\n")
        }
        line("--\(boundary)--\r\n")
        request.httpBody = body

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.data(for: request)
        } catch {
            throw APIError.transport(error)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let message = (try? JSONDecoder().decode(PlanReviewErrorBody.self, from: data))?.error ?? "Request failed (\(status))."
            throw APIError.server(status: status, message: message)
        }
        return try JSONDecoder().decode(Response.self, from: data)
    }
}

private struct PlanReviewErrorBody: Decodable { let error: String }
