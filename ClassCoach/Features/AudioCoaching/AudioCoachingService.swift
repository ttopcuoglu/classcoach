import Foundation

/// Request builders for Audio Coaching ("Lesson Debrief") — mirrors the
/// matching functions in `web/src/lib/api.ts` against `/api/audio-sessions`.
enum AudioCoachingService {
    static func getSessions() async throws -> [AudioSession] {
        try await APIClient.shared.request("/api/audio-sessions")
    }

    static func getSession(id: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(id)")
    }

    private struct CreateBody: Encodable {
        let teacherName: String?
        let sessionDate: String
        let consentConfirmed: Bool
    }

    static func createSession(teacherName: String?) async throws -> AudioSession {
        try await APIClient.shared.request(
            "/api/audio-sessions",
            method: "POST",
            body: CreateBody(teacherName: teacherName, sessionDate: ISO8601DateFormatter().string(from: Date()), consentConfirmed: true)
        )
    }

    private struct UpdateBody: Encodable {
        var status: String?
        var durationSec: Double?
        var strengths: String?
        var growthAreas: String?
        var nextStep: String?
        var followUpDate: String?
    }

    static func updateSession(
        id: String, status: String? = nil, durationSec: Double? = nil,
        strengths: String? = nil, growthAreas: String? = nil, nextStep: String? = nil, followUpDate: String? = nil
    ) async throws -> AudioSession {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(id)",
            method: "PATCH",
            body: UpdateBody(
                status: status, durationSec: durationSec, strengths: strengths,
                growthAreas: growthAreas, nextStep: nextStep, followUpDate: followUpDate
            )
        )
    }

    /// `focusItemId` is always sent — null is what puts the suggestion back,
    /// so it cannot be left out the way the other fields are.
    private struct FocusBody: Encodable {
        let focusItemId: String?
        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(focusItemId, forKey: .focusItemId)
        }
        private enum CodingKeys: String, CodingKey { case focusItemId }
    }

    /// The one focus for next lesson, picked from Try next time; nil goes back
    /// to the suggested one. Mirrors `updateAudioSession(id, { focusItemId })`.
    static func setLessonFocus(sessionId: String, itemId: String?) async throws {
        let _: AudioSession = try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)",
            method: "PATCH",
            body: FocusBody(focusItemId: itemId)
        )
    }

    private struct TranscribeResponse: Decodable {
        let speakers: [SpeakerSample]
    }

    /// Hands the recording to a background `URLSession` and returns at once.
    /// The system finishes the transfer even if the teacher locks the phone,
    /// and the server transcribes without us — mirrors `startTranscription` in
    /// `web/src/lib/api.ts`.
    static func startTranscription(sessionId: String, audioFileURL: URL, durationSec: Double, levelTrace: [Double]? = nil) async throws {
        // Recording is uncompressed so an interrupted lesson survives; the
        // upload does not have to be. See AudioCompressor. Every upload goes
        // through here, so Stop and recovery both get it.
        let upload = AudioCompressor.compressedForUpload(audioFileURL)
        defer { AudioCompressor.discardCopy(upload, original: audioFileURL) }
        try BackgroundUploader.shared.startTranscription(
            sessionId: sessionId,
            audioFileURL: upload,
            durationSec: durationSec,
            levelTrace: levelTrace,
            token: await AuthManager.shared.token,
            baseURL: APIClient.shared.uploadBaseURL
        )
    }

    /// The speaker cards, once transcription has finished — the upload no
    /// longer waits around to return them.
    static func speakers(sessionId: String) async throws -> [SpeakerSample] {
        let result: TranscribeResponse = try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/speakers")
        return result.speakers
    }

    /// Uploads the recorded audio as multipart form data — same pattern as
    /// `web/src/lib/api.ts`'s `transcribeAudioSession` (field name `audio`).
    static func transcribe(sessionId: String, audioFileURL: URL) async throws -> [SpeakerSample] {
        let audioData = try Data(contentsOf: audioFileURL)
        let result: TranscribeResponse = try await APIClient.shared.upload(
            "/api/audio-sessions/\(sessionId)/transcribe",
            fileData: audioData,
            fieldName: "audio",
            filename: "session-audio.\(audioFileURL.pathExtension)",
            mimeType: RecordingStore.mimeType(for: audioFileURL)
        )
        return result.speakers
    }

    private struct TagSpeakersBody: Encodable {
        let rawSpeakerTags: [String]
        /// Voices that were a video playing, left out of the lesson rather
        /// than counted as students.
        let videoSpeakerTags: [String]
        /// Omitted, the server runs the analysis inside the request and
        /// answers with the finished session — which is what builds already
        /// in teachers' hands still do.
        var mode: String?
    }

    /// Tags the speakers and leaves the analysis running on the server.
    ///
    /// The synchronous form held one HTTP request open for the whole
    /// analysis. On a 22-minute lesson the two transcript reads alone took
    /// 12.6s and the request also wrote the class summary, so a full class
    /// period ran past URLSession's 60s timeout: the phone told the teacher
    /// it had failed while the server was finishing successfully. The server
    /// now answers 202 as soon as the row says "analyzing", so there is no
    /// session here to decode — the report arrives by polling
    /// `getSession(id:)` instead. Same `startTranscription` shape, where the
    /// upload stopped waiting for the transcript.
    static func tagSpeakers(sessionId: String, rawSpeakerTags: [String], videoSpeakerTags: [String] = []) async throws {
        struct EmptyResponse: Decodable {}
        let _: EmptyResponse = try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/tag-speaker",
            method: "POST",
            body: TagSpeakersBody(rawSpeakerTags: rawSpeakerTags, videoSpeakerTags: videoSpeakerTags, mode: "async")
        )
    }

    static func deleteSession(id: String) async throws {
        struct EmptyResponse: Decodable {}
        let _: EmptyResponse = try await APIClient.shared.request("/api/audio-sessions/\(id)", method: "DELETE")
    }

    private struct ReflectBody: Encodable {
        let message: String?
        let context: [String]
        let spoken: Bool
    }

    /// `spoken` tells the coach it is being heard rather than read — one or
    /// two sentences, one question, no lists.
    static func sendReflectMessage(
        sessionId: String,
        message: String?,
        context: [String],
        spoken: Bool = false
    ) async throws -> AudioSession {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/reflect-chat",
            method: "POST",
            body: ReflectBody(message: message, context: context, spoken: spoken)
        )
    }

    private struct ReflectStreamFrame: Decodable {
        let type: String
        let text: String?
        let session: AudioSession?
        let error: String?
    }

    /// The same turn, streamed a sentence at a time — mirrors
    /// `streamReflectMessage` in `web/src/lib/api.ts` and
    /// `TalkToMeService.streamReply`. Reflect made the teacher watch a
    /// progress ring until the whole reply existed while Talk It Through was
    /// already reading its first sentence aloud; the sentences handed to
    /// `onSentence` are exactly the text that ends up saved on the returned
    /// session. A locked report, the turn cap and the daily limit are all
    /// rejected before the stream starts, so they still arrive as the same
    /// status codes `sendReflectMessage` throws.
    static func streamReflectMessage(
        sessionId: String,
        message: String?,
        context: [String],
        spoken: Bool = false,
        onSentence: @MainActor @escaping (String) -> Void
    ) async throws -> AudioSession {
        var result: AudioSession?
        try await APIClient.shared.streamLines(
            "/api/audio-sessions/\(sessionId)/reflect-chat/stream",
            body: ReflectBody(message: message, context: context, spoken: spoken)
        ) { line in
            guard let data = line.data(using: .utf8),
                  let frame = try? JSONDecoder().decode(ReflectStreamFrame.self, from: data) else { return }
            switch frame.type {
            case "sentence":
                if let text = frame.text { await onSentence(text) }
            case "done":
                result = frame.session
            case "error":
                throw APIError.server(status: 502, message: frame.error ?? "Could not reach Coach. Please try again.")
            default:
                break
            }
        }
        guard let result else {
            throw APIError.server(status: 502, message: "Could not reach Coach. Please try again.")
        }
        return result
    }

    struct ReflectSummary: Decodable {
        let strengths: String?
        let growthAreas: String?
        let nextStep: String?
    }

    static func summarizeReflectConversation(sessionId: String) async throws -> ReflectSummary {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/reflect-summary", method: "POST")
    }

    static func generateContentNotes(sessionId: String) async throws -> AudioSession {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/content-notes", method: "POST")
    }

    static func generateRubricLens(sessionId: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/rubric-lens", method: "POST")
    }

    /// The teacher's note beside a Rubric Lens level. An empty note removes it.
    static func saveRubricLensNote(sessionId: String, code: String, note: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/rubric-lens/note",
            method: "PUT",
            body: RubricNoteBody(code: code, note: note)
        )
    }

    private struct RubricNoteBody: Encodable {
        let code: String
        let note: String
    }

    /// Self Evaluation sharing with the supervisor a superadmin assigned.
    static func fetchSelfEvalShare(sessionId: String) async throws -> SelfEvalShareState {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/self-eval/share")
    }

    /// Sharing sends the report the preview showed: `previewed` plus the
    /// teacher's optional question. Stopping sends `share: false` alone.
    static func setSelfEvalShare(sessionId: String, share: Bool, feedbackRequest: String? = nil) async throws -> SelfEvalShareState {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/self-eval/share",
            method: "POST",
            body: share
                ? ShareBody(share: true, previewed: true, feedbackRequest: feedbackRequest)
                : ShareBody(share: false, previewed: nil, feedbackRequest: nil)
        )
    }

    private struct ShareBody: Encodable {
        let share: Bool
        let previewed: Bool?
        let feedbackRequest: String?
    }

    /// The exact report the supervisor will receive, built by the server with
    /// the same function the share uses (server lib/selfEvalReport.ts).
    static func previewSelfEvalReport(sessionId: String) async throws -> SelfEvalPreview {
        struct Empty: Encodable {}
        return try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/self-eval/preview", method: "POST", body: Empty())
    }

    /// The teacher's own wording for About This Lesson; empty has it written again.
    static func saveSelfEvalAbout(sessionId: String, text: String) async throws {
        struct Body: Encodable { let text: String }
        struct Ok: Decodable {}
        let _: Ok = try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/self-eval/about", method: "PUT", body: Body(text: text))
    }

    /// Domain 1 from a lesson plan: pasted text or a Planning Coach plan.
    static func attachSelfEvalPlan(sessionId: String, text: String? = nil, lessonPlanId: String? = nil) async throws -> AudioSessionWithSegments {
        struct Body: Encodable { let text: String?; let lessonPlanId: String? }
        return try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/self-eval/plan",
            method: "POST",
            body: Body(text: text, lessonPlanId: lessonPlanId)
        )
    }

    /// Domain 1 from an uploaded plan file (pdf, docx, pptx, txt).
    static func attachSelfEvalPlanFile(sessionId: String, fileURL: URL) async throws -> AudioSessionWithSegments {
        let accessing = fileURL.startAccessingSecurityScopedResource()
        defer { if accessing { fileURL.stopAccessingSecurityScopedResource() } }
        let data = try Data(contentsOf: fileURL)
        let mime: String
        switch fileURL.pathExtension.lowercased() {
        case "pdf": mime = "application/pdf"
        case "docx": mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        case "pptx": mime = "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        default: mime = "text/plain"
        }
        return try await APIClient.shared.upload(
            "/api/audio-sessions/\(sessionId)/self-eval/plan",
            fileData: data,
            fieldName: "file",
            filename: fileURL.lastPathComponent,
            mimeType: mime
        )
    }

    static func removeSelfEvalPlan(sessionId: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/self-eval/plan", method: "DELETE")
    }

    /// Every Planning Coach plan, newest first (the web's getLessonPlans()).
    static func allLessonPlans() async throws -> [LessonPlan] {
        try await APIClient.shared.request("/api/lesson-plans")
    }

    /// The school focuses the teacher's school shared, with the teacher's own
    /// answer for each. Only the ones they turned on can be asked about.
    static func fetchSchoolFocuses() async throws -> [SchoolFocusChoice] {
        let response: SchoolFocusList = try await APIClient.shared.request("/api/school-focus")
        return response.items
    }

    static func requestSchoolFocusIdea(sessionId: String, priorityId: String?) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/school-focus-idea",
            method: "POST",
            body: SchoolFocusIdeaBody(priorityId: priorityId)
        )
    }

    /// Answers 204 with no body, so it goes through postForData.
    static func dismissSchoolFocusIdea(sessionId: String) async throws {
        _ = try await APIClient.shared.postForData(
            "/api/audio-sessions/\(sessionId)/school-focus-idea/dismiss",
            body: SchoolFocusIdeaBody(priorityId: nil)
        )
    }

    private struct SchoolFocusIdeaBody: Encodable {
        let priorityId: String?
    }

    private struct SchoolFocusList: Decodable {
        let items: [SchoolFocusChoice]
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            // One odd row hides that focus, not the whole list.
            let rows = (try? c.decode([FailableDecodable<SchoolFocusChoice>].self, forKey: .items)) ?? []
            items = rows.compactMap(\.value)
        }
        enum CodingKeys: String, CodingKey { case items }
    }

    static func generateHardLook(sessionId: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/hard-look", method: "POST")
    }

    /// The written summary and the four Insights narratives. The server now
    /// writes these at the end of analysis, so this only fires for a report
    /// made before it did — without it, those older sessions read differently
    /// here than on the website, which is exactly the bug it fixes.
    static func generateClassSummary(sessionId: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/class-summary", method: "POST")
    }

    /// "Try next time" lines for a report summarised before they existed.
    private struct FocusLineBody: Encodable { let text: String; let from: String; let pauseSec: Double? }
    struct FocusLineResponse: Decodable { let key: String; let line: FocusLine }

    /// The focus said simply, written once per item and kept with the lesson.
    /// Mirrors `writeFocusLine` on the web.
    /// `pauseSec` is the lesson's Teacher Pause Time, so the line never asks
    /// for a pause the lesson already shows.
    static func writeFocusLine(sessionId: String, text: String, from: String, pauseSec: Double?) async throws -> FocusLineResponse {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/focus-line",
            method: "POST",
            body: FocusLineBody(text: text, from: from, pauseSec: pauseSec)
        )
    }

    private struct WithoutPauseBody: Encodable { let key: String; let pauseSec: Double }
    struct NextStepsResponse: Decodable { let nextSteps: AudioNextSteps? }

    /// Rewrites a stored Try next time line that asks for a pause the lesson's
    /// Teacher Pause Time already shows — mirrors rewriteNextStepWithoutPause.
    static func rewriteNextStepWithoutPause(sessionId: String, key: String, pauseSec: Double) async throws -> NextStepsResponse {
        try await APIClient.shared.request(
            "/api/audio-sessions/\(sessionId)/next-steps/without-pause",
            method: "POST",
            body: WithoutPauseBody(key: key, pauseSec: pauseSec)
        )
    }

    static func generateNextSteps(sessionId: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/next-steps", method: "POST")
    }

    /// The moment to revisit for a report that has none yet — one analysed
    /// before the server chose it by reading the transcript. Read once and
    /// kept, so this never fires twice for a lesson.
    static func generateMomentToRevisit(sessionId: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/audio-sessions/\(sessionId)/moment-to-revisit", method: "POST")
    }
}

struct SchoolFocusChoice: Decodable, Identifiable {
    let id: String
    let name: String
    /// "on", "paused", "off", "later", or nil before the teacher has answered.
    let state: String?
}

private struct FailableDecodable<T: Decodable>: Decodable {
    let value: T?
    init(from decoder: Decoder) throws {
        value = try? T(from: decoder)
    }
}
