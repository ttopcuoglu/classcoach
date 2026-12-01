import Foundation

/// The contract between the watch and the phone for one recorded lesson.
///
/// Compiled into both targets so the two halves cannot drift: WatchConnectivity
/// metadata is an untyped property-list dictionary, and a key spelled
/// differently on one side would arrive as a lesson with no duration and no
/// envelope rather than as an error anyone sees.
///
/// The watch only records. It does not create a session or talk to the server
/// — it has no sign-in of its own — so the phone creates the session when the
/// file arrives and sends it through the same upload as a phone recording.
struct WatchRecordingTransfer {
    /// Made on the watch, not the server. The watch may send the same file
    /// twice — it re-sends anything it never heard finish — and this is what
    /// lets the phone recognise the second copy instead of creating a second
    /// lesson from it.
    let recordingId: String
    let startedAt: Date
    /// Time actually spent recording, excluding pauses — the same figure the
    /// phone recorder reports, so the server sees one meaning for it.
    let durationSec: Double
    /// One loudness value a second on the same 0...1 scale as `AudioRecorder`,
    /// so a watch lesson and a phone lesson sit on the same axis.
    let levelTrace: [Double]
    /// A teacher's own lesson (Lesson Debrief) or a supervisor's classroom
    /// observation (Observations). Absent on recordings made before
    /// observations existed, which are lessons.
    let kind: Kind

    enum Kind: String, Codable {
        case lesson, observation
    }

    private enum Key {
        static let recordingId = "recordingId"
        static let startedAt = "startedAt"
        static let durationSec = "durationSec"
        static let levelTrace = "levelTrace"
        static let kind = "kind"
    }

    var metadata: [String: Any] {
        [
            Key.recordingId: recordingId,
            Key.startedAt: startedAt.timeIntervalSince1970,
            Key.durationSec: durationSec,
            Key.levelTrace: levelTrace,
            Key.kind: kind.rawValue,
        ]
    }

    init(recordingId: String, startedAt: Date, durationSec: Double, levelTrace: [Double], kind: Kind = .lesson) {
        self.recordingId = recordingId
        self.startedAt = startedAt
        self.durationSec = durationSec
        self.levelTrace = levelTrace
        self.kind = kind
    }

    init?(metadata: [String: Any]?) {
        guard let metadata,
              let recordingId = metadata[Key.recordingId] as? String,
              let startedAt = metadata[Key.startedAt] as? Double,
              let durationSec = metadata[Key.durationSec] as? Double
        else { return nil }
        self.recordingId = recordingId
        self.startedAt = Date(timeIntervalSince1970: startedAt)
        self.durationSec = durationSec
        self.levelTrace = metadata[Key.levelTrace] as? [Double] ?? []
        self.kind = (metadata[Key.kind] as? String).flatMap(Kind.init(rawValue:)) ?? .lesson
    }
}

extension WatchRecordingTransfer: Codable {
    private enum CodingKeys: String, CodingKey {
        case recordingId, startedAt, durationSec, levelTrace, kind
    }

    // By hand so a recording stored before `kind` existed (on the watch, or
    // in the phone's inbox) still decodes, as a lesson.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        recordingId = try c.decode(String.self, forKey: .recordingId)
        startedAt = try c.decode(Date.self, forKey: .startedAt)
        durationSec = try c.decode(Double.self, forKey: .durationSec)
        levelTrace = try c.decodeIfPresent([Double].self, forKey: .levelTrace) ?? []
        kind = (try? c.decodeIfPresent(Kind.self, forKey: .kind)) ?? .lesson
    }
}

/// What the phone tells the watch about the signed-in account, through
/// WatchConnectivity's application context, so the watch (which has no
/// sign-in) knows whether to record lessons, observations, or offer both.
enum WatchRole: String {
    /// A teacher, or no one signed in: lessons only, as always.
    case teacher
    /// A supervisor who doesn't teach: observations only.
    case supervisor
    /// A supervisor who also teaches: the watch asks which.
    case both

    static let contextKey = "role"
}
