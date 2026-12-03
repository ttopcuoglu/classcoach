import Foundation
import Security

/// Holds the signed-in user and the bearer token that authenticates every
/// `APIClient` request. The token is the same signed JWT the web app keeps
/// in its session cookie (server/src/lib/auth.ts's `signSession`) — here
/// it's persisted in the Keychain instead, since a native app has no
/// browser cookie jar to rely on.
@MainActor
final class AuthManager: ObservableObject {
    static let shared = AuthManager()

    @Published private(set) var currentUser: User? {
        // The watch has no sign-in; it learns from here whether to record
        // lessons, observations or both.
        didSet { WatchRecordingReceiver.shared.updateRole(for: currentUser) }
    }
    @Published private(set) var isRestoringSession = true

    private(set) var token: String? {
        didSet {
            if let token {
                Keychain.save(token)
            } else {
                Keychain.delete()
            }
        }
    }

    private init() {
        token = Keychain.load()
    }

    /// Call once at app launch: if a token was persisted from a previous
    /// session, confirm it's still valid against the server before showing
    /// the signed-in UI.
    func restoreSession() async {
        defer { isRestoringSession = false }
        guard token != nil else { return }
        do {
            currentUser = try await APIClient.shared.request("/api/auth/me")
        } catch {
            token = nil
            currentUser = nil
        }
    }

    func signInWithGoogle(idToken: String) async throws {
        let response: AuthResponse = try await APIClient.shared.request(
            "/api/auth/google",
            method: "POST",
            body: ["credential": idToken]
        )
        token = response.token
        currentUser = response.user
        await refreshUser()
    }

    func signInWithApple(identityToken: String) async throws {
        let response: AuthResponse = try await APIClient.shared.request(
            "/api/auth/apple",
            method: "POST",
            body: ["credential": identityToken]
        )
        token = response.token
        currentUser = response.user
        await refreshUser()
    }

    /// Apple Guideline 4.8: an app offering a third-party login (Google)
    /// must also offer an equivalent option that limits data collection —
    /// email/password satisfies that, and the server already supports it
    /// for the web app (see server/src/routes/auth.ts's `/signup`/`/login`).
    struct SignUpBody: Encodable {
        let email: String
        let password: String
        let name: String
        let termsAccepted: Bool
        let ageConfirmed: Bool
    }

    struct LogInBody: Encodable {
        let email: String
        let password: String
    }

    func signUp(email: String, password: String, name: String) async throws {
        let response: AuthResponse = try await APIClient.shared.request(
            "/api/auth/signup",
            method: "POST",
            body: SignUpBody(email: email, password: password, name: name, termsAccepted: true, ageConfirmed: true)
        )
        token = response.token
        currentUser = response.user
        await refreshUser()
    }

    func logIn(email: String, password: String) async throws {
        let response: AuthResponse = try await APIClient.shared.request(
            "/api/auth/login",
            method: "POST",
            body: LogInBody(email: email, password: password)
        )
        token = response.token
        currentUser = response.user
        await refreshUser()
    }

    func signOut() {
        token = nil
        currentUser = nil
    }

    /// Called after a successful `PUT /api/profile` or `/reset` so the
    /// rest of the app (e.g. the tab bar's signed-in state) reflects the
    /// change immediately, without a redundant `/auth/me` round-trip.
    func setCurrentUser(_ user: User) {
        // /api/profile leaves out the supervisor fields. Taking its reply as
        // it is made a supervisor briefly look like a teacher, which swapped
        // the whole tab bar out and back: opening You landed on Observe.
        // Keep what /me said until /me says otherwise.
        var merged = user
        merged.supervisesCount = user.supervisesCount ?? currentUser?.supervisesCount
        merged.observationsReceived = user.observationsReceived ?? currentUser?.observationsReceived
        merged.planReviewsReceived = user.planReviewsReceived ?? currentUser?.planReviewsReceived
        merged.alsoTeaches = user.alsoTeaches ?? currentUser?.alsoTeaches
        currentUser = merged
        // /api/profile doesn't send the supervisor counts either.
        Task { await refreshUser() }
    }

    /// Re-reads the signed-in user from `/api/auth/me`, the only reply that
    /// carries `supervisesCount`, `observationsReceived` and
    /// `planReviewsReceived`. Sign-in and profile replies leave them out, so
    /// without this a supervisor who just signed in got the teacher tabs.
    /// Also run when the app comes back to the front, since a school admin
    /// can assign or remove a supervisor at any time. A failure keeps the
    /// user as they are.
    func refreshUser() async {
        guard token != nil else { return }
        if let me: User = try? await APIClient.shared.request("/api/auth/me") {
            currentUser = me
        }
    }
}

/// Minimal Keychain read/write/delete for a single string value — no
/// third-party dependency needed for one item.
private enum Keychain {
    private static let account = "com.wivoza.app.session-token"

    static func save(_ value: String) {
        let data = Data(value.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
        var attributes = query
        attributes[kSecValueData as String] = data
        SecItemAdd(attributes as CFDictionary, nil)
    }

    static func load() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var result: AnyObject?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: account,
        ]
        SecItemDelete(query as CFDictionary)
    }
}
