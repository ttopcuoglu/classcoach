import Foundation

/// Request builders for Planning Coach — mirrors the matching functions
/// in `web/src/lib/api.ts` against `/api/lesson-plans`.
enum LessonPlanningService {
    /// Weeks are left out unless asked for: older builds have no view for them.
    static func getLessonPlans(mode: String, includeWeeks: Bool = false) async throws -> [LessonPlan] {
        try await APIClient.shared.request("/api/lesson-plans?mode=\(mode)\(includeWeeks ? "&includeWeeks=true" : "")")
    }

    static func getLessonPlan(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)")
    }

    struct WeekDayRequest: Encodable {
        let label: String
        let note: String?
    }

    private struct StartWeekBody: Encodable {
        let objective: String
        let unitName: String?
        let essentialQuestion: String?
        let standard: String?
        let subject: String?
        let gradeLevel: String?
        let additionalContext: String?
        let sourceMaterial: String?
        let durationMinutes: Int
        let days: [WeekDayRequest]
    }

    /// Plan a Week, step one: an objective for each day, saved as a week with
    /// nothing filled in yet, for the teacher to check.
    static func startWeek(
        objective: String, unitName: String?, essentialQuestion: String?, standard: String?,
        subject: String?, gradeLevel: String?, additionalContext: String?, sourceMaterial: String?,
        durationMinutes: Int, days: [WeekDayRequest]
    ) async throws -> LessonPlan {
        try await APIClient.shared.request(
            "/api/lesson-plans/week",
            method: "POST",
            body: StartWeekBody(
                objective: objective, unitName: unitName, essentialQuestion: essentialQuestion, standard: standard,
                subject: subject, gradeLevel: gradeLevel, additionalContext: additionalContext,
                sourceMaterial: sourceMaterial, durationMinutes: durationMinutes, days: days
            )
        )
    }

    private struct FillWeekBody: Encodable {
        let objectives: [String]
        let choice: String?
    }

    /// Step two: the week filled in, with the objectives as the teacher left
    /// them and the format to use (a weekly format id or "wivoza").
    static func fillWeek(id: String, objectives: [String], choice: String?) async throws -> LessonPlan {
        try await APIClient.shared.request(
            "/api/lesson-plans/\(id)/week/fill",
            method: "POST",
            body: FillWeekBody(objectives: objectives, choice: choice)
        )
    }

    private struct FeedbackBody: Encodable {
        let objective: String
        let unitName: String?
        let essentialQuestion: String?
        let standard: String?
        let subject: String?
        let gradeLevel: String?
        let planText: String
    }

    static func submitFeedback(planText: String) async throws -> LessonPlan {
        try await APIClient.shared.request(
            "/api/lesson-plans/feedback",
            method: "POST",
            body: FeedbackBody(
                objective: "", unitName: nil, essentialQuestion: nil, standard: nil,
                subject: nil, gradeLevel: nil, planText: planText
            )
        )
    }

    /// Build a Lesson. `objective` carries the topic — informal is fine, and
    /// it may be empty when `sourceMaterial` is doing the work instead.
    private struct GenerateBody: Encodable {
        let objective: String
        let unitName: String?
        let essentialQuestion: String?
        let standard: String?
        let subject: String?
        let gradeLevel: String?
        let additionalContext: String?
        let sourceMaterial: String?
        let durationMinutes: Int
        /// "full" or "ideas".
        let kind: String
        /// Opening one day of a week as a full lesson.
        let weekPlanId: String?
        let weekDay: Int?
    }

    static func generate(
        objective: String, unitName: String?, essentialQuestion: String?,
        standard: String?, subject: String?, gradeLevel: String?,
        additionalContext: String? = nil, sourceMaterial: String? = nil,
        durationMinutes: Int = 45, kind: String = "full",
        weekPlanId: String? = nil, weekDay: Int? = nil
    ) async throws -> LessonPlan {
        try await APIClient.shared.request(
            "/api/lesson-plans/generate",
            method: "POST",
            body: GenerateBody(
                objective: objective, unitName: unitName, essentialQuestion: essentialQuestion,
                standard: standard, subject: subject, gradeLevel: gradeLevel,
                additionalContext: additionalContext, sourceMaterial: sourceMaterial,
                durationMinutes: durationMinutes, kind: kind,
                weekPlanId: weekPlanId, weekDay: weekDay
            )
        )
    }

    /// What uploaded material appears to be about, so the form can be filled
    /// in for the teacher to check rather than making them retype what their
    /// own worksheet already says. Suggestions only — nothing is saved, and
    /// the server answers with all-nils rather than an error when it cannot
    /// tell, so a failed guess never blocks the form.
    struct InferredContext: Decodable {
        let topic: String?
        let subject: String?
        let gradeLevel: String?
        let followUp: String?
    }

    private struct TextBody: Encodable { let text: String }

    static func inferContext(text: String) async throws -> InferredContext {
        try await APIClient.shared.request(
            "/api/lesson-plans/infer-context",
            method: "POST",
            body: TextBody(text: text)
        )
    }

    /// Starting material for Build a Lesson — slides, a reading, a worksheet,
    /// an activity. Deliberately the same endpoint Assignment Coach uploads
    /// to: one document reader, one set of supported formats, one place where
    /// the OCR fallback lives.
    static func extractMaterial(fileURL: URL) async throws -> String {
        try await AssignmentCoachService.extractText(fileURL: fileURL)
    }

    private struct AdaptBody: Encodable {
        let action: String
        let targetMinutes: Int?
    }

    /// Drafts a revision into the plan's `pendingAdaptation`. Nothing is
    /// replaced until `applyAdaptation` is called.
    static func adapt(id: String, action: LessonAdaptation, targetMinutes: Int? = nil) async throws -> LessonPlan {
        try await APIClient.shared.request(
            "/api/lesson-plans/\(id)/adapt",
            method: "POST",
            body: AdaptBody(action: action.rawValue, targetMinutes: targetMinutes)
        )
    }

    static func applyAdaptation(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/apply-adaptation", method: "POST")
    }

    static func discardAdaptation(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/discard-adaptation", method: "POST")
    }

    /// Back to the lesson as it was first drafted, however many adaptations
    /// have been applied since.
    static func revert(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/revert", method: "POST")
    }

    /// One step back: the version the last applied adaptation replaced. The
    /// Undo after Apply Changes; `revert` is still the way to the original.
    static func undoAdaptation(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/undo-adaptation", method: "POST")
    }

    /// A school-focus idea for a lesson where the focus was considered and
    /// left out — the teacher asked anyway. Saved, so it is there next time.
    static func suggestSchoolFocusIdea(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/school-focus-idea/suggest", method: "POST")
    }

    /// "Not for this class": the idea is put away for this lesson.
    static func dismissSchoolFocusIdea(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/school-focus-idea/dismiss", method: "POST")
    }

    private struct ShareResponse: Decodable { let shareToken: String }

    /// A read-only link to the lesson. The same token every time once made.
    static func shareLink(id: String) async throws -> URL {
        let result: ShareResponse = try await APIClient.shared.request("/api/lesson-plans/\(id)/share", method: "POST")
        guard let url = URL(string: "https://www.wivoza.com/shared/lesson-plan/\(result.shareToken)") else {
            throw URLError(.badURL)
        }
        return url
    }

    /// Delivery coaching on a lesson — the same call Review Slides makes, and
    /// what Create Slides is built from.
    static func deliveryFeedback(id: String) async throws -> LessonPlan {
        try await presentationFeedback(id: id)
    }

    /// The lesson as a deck to project, with the delivery coaching in the
    /// speaker notes. The server refuses until there is delivery coaching.
    static func lessonDeck(id: String) async throws -> URL {
        let deck: GeneratedDeck = try await APIClient.shared.request("/api/lesson-plans/\(id)/lesson-deck", method: "POST")
        let data = try await APIClient.shared.postForData(
            "/api/assignment-coach/export-file",
            body: SlidesFileBody(format: "pptx", model: deck.model)
        )
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("wivoza-lesson-slides.pptx")
        try data.write(to: url, options: .atomic)
        return url
    }

    private struct DocumentFileBody: Encodable { let format: String; let model: LessonExportDoc }

    /// The lesson as a Word or PDF file, laid out here from the same sections
    /// the screen shows — no Claude call, the server only renders it.
    static func lessonDocument(_ doc: LessonExportDoc, format: String, fileName: String) async throws -> URL {
        let data = try await APIClient.shared.postForData(
            "/api/assignment-coach/export-file",
            body: DocumentFileBody(format: format, model: doc)
        )
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("\(fileName).\(format)")
        try data.write(to: url, options: .atomic)
        return url
    }

    private struct MessageBody: Encodable { let message: String }
    private struct SavedBody: Encodable { let saved: Bool }

    /// What `/extract-presentation` hands back before the review is asked for.
    struct ExtractedPresentation: Decodable {
        let text: String
        let slideCount: Int
        let fileName: String
    }

    /// Pulls the text and slide count out of a picked .pptx or .pdf. Export
    /// Google Slides or Keynote as PDF first — the server reads those two.
    static func extractPresentation(fileURL: URL) async throws -> ExtractedPresentation {
        let data = try Data(contentsOf: fileURL)
        return try await APIClient.shared.upload(
            "/api/lesson-plans/extract-presentation",
            fileData: data,
            fieldName: "file",
            filename: fileURL.lastPathComponent,
            mimeType: presentationMimeType(for: fileURL.pathExtension)
        )
    }

    private static func presentationMimeType(for ext: String) -> String {
        switch ext.lowercased() {
        case "pptx": return "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        case "pdf": return "application/pdf"
        default: return "application/octet-stream"
        }
    }

    private struct PresentationReviewBody: Encodable {
        let text: String
        let fileName: String?
        let slideCount: Int?
        let gradeLevel: String?
        let subject: String?
        let objective: String?
    }

    static func submitPresentationReview(
        text: String,
        fileName: String?,
        slideCount: Int?,
        gradeLevel: String? = nil,
        subject: String? = nil,
        objective: String? = nil
    ) async throws -> LessonPlan {
        try await APIClient.shared.request(
            "/api/lesson-plans/presentation-review",
            method: "POST",
            body: PresentationReviewBody(
                text: text, fileName: fileName, slideCount: slideCount,
                gradeLevel: gradeLevel, subject: subject, objective: objective
            )
        )
    }

    /// Delivery coaching is a second, opt-in call — the review is about the
    /// deck, this is about standing up and teaching from it.
    static func presentationFeedback(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/presentation-feedback", method: "POST")
    }

    private struct SlidesFileBody: Encodable { let format: String; let model: JSONValue }
    private struct GeneratedDeck: Decodable { let model: JSONValue }

    /// Rebuilds the reviewed deck with every recommendation applied, then
    /// renders it to a real .pptx. Two steps, like the web: Claude lays the
    /// deck out, then the server turns that layout into a file. Deliberately
    /// reuses Assignment Coach's `export-file` renderer rather than adding a
    /// second one — it already takes `{ format, model }` and knows how to
    /// write a deck.
    static func improvedSlides(id: String) async throws -> URL {
        let deck: GeneratedDeck = try await APIClient.shared.request(
            "/api/lesson-plans/\(id)/presentation-generate",
            method: "POST"
        )
        let data = try await APIClient.shared.postForData(
            "/api/assignment-coach/export-file",
            body: SlidesFileBody(format: "pptx", model: deck.model)
        )
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("wivoza-slides.pptx")
        try data.write(to: url, options: .atomic)
        return url
    }

    static func sendChat(id: String, message: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/chat", method: "POST", body: MessageBody(message: message))
    }

    static func applyRevision(id: String) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)/apply-revision", method: "POST")
    }

    static func setSaved(id: String, saved: Bool) async throws -> LessonPlan {
        try await APIClient.shared.request("/api/lesson-plans/\(id)", method: "PATCH", body: SavedBody(saved: saved))
    }
}

/// Lesson plan formats — a teacher's own, and their school's. Mirrors the
/// `/api/lesson-templates` functions and `layoutLessonPlan` in
/// `web/src/lib/api.ts`.
enum LessonFormatService {
    static func list() async throws -> LessonTemplates {
        try await APIClient.shared.request("/api/lesson-templates")
    }

    /// Has Wivoza read the sections of an uploaded form. Saves nothing: the
    /// teacher checks what came back, then `create` saves it.
    static func read(fileURL: URL) async throws -> ReadTemplate {
        // A photo of the form goes up as a JPEG (PlanPicture).
        let file = try PlanPicture.uploadable(fileURL)
        return try await APIClient.shared.upload(
            "/api/lesson-templates/read",
            fileData: file.data,
            fieldName: "file",
            filename: file.filename,
            mimeType: APIClient.mimeType(forExtension: (file.filename as NSString).pathExtension)
        )
    }

    private struct CreateBody: Encodable {
        let scope: String
        let name: String
        let cadence: String
        let sections: [TemplateSection]
        let sourceFileName: String?
    }

    /// `scope` is "personal" for everyone; "school" only for a school's Wivoza
    /// admins, which the server enforces.
    static func create(scope: String, name: String, cadence: String, sections: [TemplateSection], sourceFileName: String?) async throws -> LessonTemplate {
        try await APIClient.shared.request(
            "/api/lesson-templates",
            method: "POST",
            body: CreateBody(scope: scope, name: name, cadence: cadence, sections: sections, sourceFileName: sourceFileName)
        )
    }

    /// Only the fields given are changed — nil ones are left out of the body.
    private struct UpdateBody: Encodable {
        let name: String?
        let cadence: String?
        let sections: [TemplateSection]?
        let isDefault: Bool?
    }

    static func update(id: String, name: String? = nil, cadence: String? = nil, sections: [TemplateSection]? = nil, isDefault: Bool? = nil) async throws -> LessonTemplate {
        try await APIClient.shared.request(
            "/api/lesson-templates/\(id)",
            method: "PATCH",
            body: UpdateBody(name: name, cadence: cadence, sections: sections, isDefault: isDefault)
        )
    }

    static func delete(id: String) async throws {
        try await APIClient.shared.send("/api/lesson-templates/\(id)", method: "DELETE")
    }

    private struct LayoutBody: Encodable { let choice: String? }

    /// The lesson laid out in its format. Pass `choice` (a format id or
    /// "wivoza") to change the format; leave it nil to get the current layout,
    /// which costs nothing when nothing has changed.
    static func layout(id: String, choice: String? = nil) async throws -> LessonLayoutResult {
        try await APIClient.shared.request(
            "/api/lesson-plans/\(id)/layout",
            method: "POST",
            body: LayoutBody(choice: choice)
        )
    }
}
