import Foundation

/// A JSON value that keeps an explicit null — the observation PATCH needs
/// `teacherId: null` to unlink, which synthesized Encodable would leave out.
enum ObservationJSON: Encodable {
    case string(String)
    case int(Int)
    case bool(Bool)
    case null
    case object([String: ObservationJSON])

    static func optional(_ s: String?) -> ObservationJSON { s.map { .string($0) } ?? .null }
    static func optional(_ i: Int?) -> ObservationJSON { i.map { .int($0) } ?? .null }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .string(let s): try c.encode(s)
        case .int(let i): try c.encode(i)
        case .bool(let b): try c.encode(b)
        case .null: try c.encodeNil()
        case .object(let o): try c.encode(o)
        }
    }
}

/// Request builders for Observations — mirrors the Observation functions in
/// web/src/lib/api.ts against /api/observations.
enum ObservationService {
    // MARK: Supervisor

    static func list() async throws -> [Observation] {
        let rows: [ObsLenient<Observation>] = try await APIClient.shared.request("/api/observations")
        return rows.compactMap(\.value)
    }

    static func get(_ id: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)")
    }

    static func findTeachers(_ q: String) async throws -> [ObservableTeacher] {
        let query = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed.subtracting(CharacterSet(charactersIn: "&=+?"))) ?? ""
        let rows: [ObsLenient<ObservableTeacher>] = try await APIClient.shared.request("/api/observations/teachers\(q.isEmpty ? "" : "?q=\(query)")")
        return rows.compactMap(\.value)
    }

    static func create() async throws -> Observation {
        try await APIClient.shared.request("/api/observations", method: "POST", body: [String: ObservationJSON]())
    }

    static func update(_ id: String, _ fields: [String: ObservationJSON]) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)", method: "PATCH", body: fields)
    }

    static func attachPlan(_ id: String, text: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)/plan", method: "POST", body: ["text": text])
    }

    static func attachPlan(_ id: String, fileURL: URL) async throws -> Observation {
        let scoped = fileURL.startAccessingSecurityScopedResource()
        defer { if scoped { fileURL.stopAccessingSecurityScopedResource() } }
        // A picture of the plan goes up as a JPEG (PlanPicture).
        let file = try PlanPicture.uploadable(fileURL)
        return try await APIClient.shared.upload(
            "/api/observations/\(id)/plan",
            fileData: file.data,
            fieldName: "file",
            filename: file.filename,
            mimeType: APIClient.mimeType(forExtension: (file.filename as NSString).pathExtension)
        )
    }

    static func removePlan(_ id: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)/plan", method: "DELETE")
    }

    static func submitAnswers(_ id: String, answers: [String: String], closingNote: String, recording: Bool) async throws -> Observation {
        try await APIClient.shared.request(
            "/api/observations/\(id)/answers",
            method: "POST",
            body: [
                "answers": ObservationJSON.object(answers.mapValues { .string($0) }),
                "closingNote": .string(closingNote),
                "recording": .bool(recording),
            ]
        )
    }

    static func addNote(_ id: String, text: String, code: String?) async throws -> [ObservationNote] {
        let r: ObservationNotesResponse = try await APIClient.shared.request(
            "/api/observations/\(id)/notes", method: "POST",
            body: ["text": ObservationJSON.string(text), "code": .optional(code)]
        )
        return r.notes
    }

    static func removeNote(_ id: String, noteId: String) async throws -> [ObservationNote] {
        let r: ObservationNotesResponse = try await APIClient.shared.request("/api/observations/\(id)/notes/\(noteId)", method: "DELETE")
        return r.notes
    }

    static func regenerate(_ id: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)/generate", method: "POST")
    }

    static func saveLevel(_ id: String, code: String, level: Int?) async throws -> Observation {
        try await APIClient.shared.request(
            "/api/observations/\(id)/report", method: "PUT",
            body: ["levels": ObservationJSON.object([code: .optional(level)])]
        )
    }

    /// Agree with a level as it stands (2026-12-08).
    static func confirmLevel(_ id: String, code: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)/report", method: "PUT", body: ["confirm": [code]])
    }

    static func saveComments(_ id: String, comments: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)/report", method: "PUT", body: ["comments": comments])
    }

    static func send(_ id: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/\(id)/send", method: "POST")
    }

    static func delete(_ id: String) async throws {
        try await APIClient.shared.send("/api/observations/\(id)", method: "DELETE")
    }

    // MARK: Teacher

    static func received() async throws -> [Observation] {
        let rows: [ObsLenient<Observation>] = try await APIClient.shared.request("/api/observations/received")
        return rows.compactMap(\.value)
    }

    static func receivedOne(_ id: String) async throws -> Observation {
        try await APIClient.shared.request("/api/observations/received/\(id)")
    }

    /// The observed lesson, read-only (it comes back locked), for the
    /// teacher's Summary, Insights and Content Specialist tabs.
    static func receivedLesson(_ id: String) async throws -> AudioSessionWithSegments {
        try await APIClient.shared.request("/api/observations/received/\(id)/lesson")
    }

    // MARK: The recording

    /// Sends the recording and waits for the server to accept it. Into the
    /// observation's lesson (transcribed like a teacher's own, `mode=async`)
    /// when it has one; an observation from before lessons existed uploads
    /// the old way. A foreground upload on purpose: the caller deletes the
    /// local file only once this returns, and keeps it (with a retry) if it
    /// throws.
    static func uploadRecording(observationId: String, sessionId: String?, fileURL: URL, durationSec: Double) async throws {
        let path: String
        var fields: [(String, String)] = [("durationSec", String(Int(durationSec.rounded())))]
        if let sessionId {
            path = "/api/audio-sessions/\(sessionId)/transcribe"
            fields.insert(("mode", "async"), at: 0)
        } else {
            path = "/api/observations/\(observationId)/audio"
        }

        let upload = AudioCompressor.compressedForUpload(fileURL)
        defer { AudioCompressor.discardCopy(upload, original: fileURL) }

        let boundary = "Boundary-\(UUID().uuidString)"
        let bodyURL = FileManager.default.temporaryDirectory.appendingPathComponent("observation-\(UUID().uuidString).multipart")
        defer { try? FileManager.default.removeItem(at: bodyURL) }
        try writeMultipart(to: bodyURL, boundary: boundary, fields: fields, audioURL: upload)

        var request = URLRequest(url: APIClient.shared.uploadBaseURL.appendingPathComponent(path))
        request.httpMethod = "POST"
        request.timeoutInterval = 600
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        if let token = await AuthManager.shared.token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await URLSession.shared.upload(for: request, fromFile: bodyURL)
        } catch {
            throw APIError.transport(error)
        }
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            struct ErrorBody: Decodable { let error: String }
            let message = (try? JSONDecoder().decode(ErrorBody.self, from: data))?.error ?? "Request failed (\(status))."
            throw APIError.server(status: status, message: message)
        }
    }

    /// Streamed to disk so a long lesson is never held in memory twice.
    private static func writeMultipart(to bodyURL: URL, boundary: String, fields: [(String, String)], audioURL: URL) throws {
        FileManager.default.createFile(atPath: bodyURL.path, contents: nil)
        let out = try FileHandle(forWritingTo: bodyURL)
        defer { try? out.close() }
        func write(_ s: String) throws { try out.write(contentsOf: Data(s.utf8)) }
        for (name, value) in fields {
            try write("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(name)\"\r\n\r\n\(value)\r\n")
        }
        let ext = audioURL.pathExtension.lowercased()
        let mime = ext == "wav" ? "audio/wav" : "audio/m4a"
        try write("--\(boundary)\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"observation-audio.\(ext)\"\r\nContent-Type: \(mime)\r\n\r\n")
        let reader = try FileHandle(forReadingFrom: audioURL)
        defer { try? reader.close() }
        while let chunk = try reader.read(upToCount: 512 * 1024), !chunk.isEmpty {
            try out.write(contentsOf: chunk)
        }
        try write("\r\n--\(boundary)--\r\n")
    }
}
