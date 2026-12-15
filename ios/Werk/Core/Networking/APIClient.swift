import Foundation

enum APIError: Error, Equatable, Sendable {
    /// The request never got an HTTP answer: no network, or the server is unreachable.
    case offline
    /// Not signed in, or the refresh token was refused.
    case unauthorized
    case server(status: Int, code: String?, message: String?)
    case decoding
}

/// Sends one request. Injected so tests can script the server without a
/// shared `URLProtocol` registry (and so tests can run in parallel).
typealias Transport = @Sendable (URLRequest) async throws -> (Data, URLResponse)

/// `URLSession` + `async/await` + `Codable`, nothing else (rules/ios.md).
struct APIClient: Sendable {
    let baseURL: URL
    let transport: Transport
    let sessions: SessionStore

    init(baseURL: URL, sessions: SessionStore, transport: @escaping Transport = APIClient.urlSessionTransport()) {
        self.baseURL = baseURL
        self.sessions = sessions
        self.transport = transport
    }

    static func urlSessionTransport() -> Transport {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 15
        config.waitsForConnectivity = false
        let session = URLSession(configuration: config)
        return { request in try await session.data(for: request) }
    }

    /// Info.plist `WERKAPIBaseURL` (build setting), overridden by the
    /// `WERK_API_BASE_URL` environment variable for a single run.
    static func configuredBaseURL() -> URL {
        let env = ProcessInfo.processInfo.environment["WERK_API_BASE_URL"]
        let plist = Bundle.main.object(forInfoDictionaryKey: "WERKAPIBaseURL") as? String
        for candidate in [env, plist] {
            if let candidate, !candidate.isEmpty, let url = URL(string: candidate) { return url }
        }
        return URL(string: "http://127.0.0.1:3001")!
    }

    // MARK: Endpoints

    func requestOtp(phone: String) async throws -> OtpRequestDTO {
        try await send("POST", "/v1/auth/otp/request", body: json(["phone": phone]), auth: false)
    }

    func verifyOtp(phone: String, code: String, role: String) async throws -> TokenPairDTO {
        try await send("POST", "/v1/auth/otp/verify", body: json(["phone": phone, "code": code, "role": role]), auth: false)
    }

    func refresh(refreshToken: String) async throws -> TokenPairDTO {
        try await send("POST", "/v1/auth/token/refresh", body: json(["refresh_token": refreshToken]), auth: false)
    }

    func pushOps(body: Data) async throws -> SyncPushResponseDTO {
        try await send("POST", "/v1/sync", body: body)
    }

    func pullChanges(since cursor: String?, limit: Int = 100) async throws -> ChangesDTO {
        var query = [URLQueryItem(name: "limit", value: String(limit))]
        if let cursor { query.append(URLQueryItem(name: "since", value: cursor)) }
        return try await send("GET", "/v1/sync/changes", query: query)
    }

    // MARK: Me

    func me() async throws -> MeDTO {
        try await send("GET", "/v1/me")
    }

    func updateMe(_ update: MeUpdateDTO) async throws -> MeDTO {
        try await send("PATCH", "/v1/me", body: try WireFormat.encoder().encode(update))
    }

    /// `DELETE /v1/me`: erase the account (Act 843). 204 on success; 409
    /// `ACCOUNT_HAS_ACTIVE_WORK` while accepted work is unfinished.
    func deleteMe() async throws {
        let _: EmptyDTO = try await send("DELETE", "/v1/me")
    }

    func registerDevice(token: String) async throws {
        let _: EmptyDTO = try await send("PUT", "/v1/me/devices", body: json(["platform": "ios", "token": token]))
    }

    func unregisterDevice(token: String) async throws {
        let _: EmptyDTO = try await send("DELETE", "/v1/me/devices", body: json(["token": token]))
    }

    /// Multipart (`Multipart` builds the body). Consent is part of the form.
    func submitVerification(_ form: Multipart) async throws -> VerificationDTO {
        try await send("POST", "/v1/verifications", body: form.body(), contentType: form.contentType)
    }

    // MARK: Jobs (poster side, online only)

    /// `GET /v1/jobs`. A poster gets their own jobs; anyone else gets open jobs matching `query`.
    func listJobs(query: [URLQueryItem] = [], cursor: String? = nil) async throws -> PageDTO<JobDTO> {
        try await send("GET", "/v1/jobs", query: query + Self.cursorItem(cursor))
    }

    func createJob(_ job: JobCreateDTO) async throws -> JobDTO {
        try await send("POST", "/v1/jobs", body: try WireFormat.encoder().encode(job))
    }

    func applicants(jobId: String, cursor: String? = nil) async throws -> PageDTO<ApplicantDTO> {
        try await send("GET", "/v1/jobs/\(jobId)/applications", query: Self.cursorItem(cursor))
    }

    private static func cursorItem(_ cursor: String?) -> [URLQueryItem] {
        cursor.map { [URLQueryItem(name: "cursor", value: $0)] } ?? []
    }

    /// Follows the opaque `next_cursor` until the last page, or `maxPages`
    /// (a stop in case a server bug never ends the list).
    static func allPages<Item: Sendable>(maxPages: Int = 10,
                                         _ fetch: (String?) async throws -> PageDTO<Item>) async throws -> [Item] {
        var items: [Item] = []
        var cursor: String?
        for _ in 0..<maxPages {
            let page = try await fetch(cursor)
            items += page.items
            guard let next = page.nextCursor, !next.isEmpty, next != cursor else { break }
            cursor = next
        }
        return items
    }

    /// The key is kept by the caller and reused when the same accept is retried.
    func accept(applicationId: String, idempotencyKey: String) async throws -> AgreementDTO {
        try await send("POST", "/v1/applications/\(applicationId)/accept", headers: ["Idempotency-Key": idempotencyKey])
    }

    func reject(applicationId: String) async throws -> ApplicationDTO {
        try await send("POST", "/v1/applications/\(applicationId)/reject")
    }

    // MARK: Plumbing

    private func json(_ object: [String: String]) -> Data {
        // A [String: String] always encodes.
        (try? JSONSerialization.data(withJSONObject: object)) ?? Data()
    }

    private func send<T: Decodable>(
        _ method: String,
        _ path: String,
        query: [URLQueryItem] = [],
        body: Data? = nil,
        contentType: String = "application/json",
        headers: [String: String] = [:],
        auth: Bool = true
    ) async throws -> T {
        var refreshed = false
        while true {
            var components = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false)!
            if !query.isEmpty { components.queryItems = query }
            var request = URLRequest(url: components.url!)
            request.httpMethod = method
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            if let body {
                request.httpBody = body
                request.setValue(contentType, forHTTPHeaderField: "Content-Type")
            }
            for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
            if auth {
                guard let token = await sessions.accessToken else { throw APIError.unauthorized }
                request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            }

            let data: Data
            let response: URLResponse
            do {
                (data, response) = try await transport(request)
            } catch {
                throw APIError.offline
            }
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0

            if status == 401, auth, !refreshed {
                refreshed = true
                let client = self
                try await sessions.refresh { token in try await client.refresh(refreshToken: token) }
                continue
            }
            if status == 401, auth { throw APIError.unauthorized }
            guard (200..<300).contains(status) else {
                let envelope = try? WireFormat.decoder().decode(ErrorEnvelopeDTO.self, from: data)
                throw APIError.server(status: status, code: envelope?.error.code, message: envelope?.error.message)
            }
            if T.self == EmptyDTO.self, let empty = EmptyDTO() as? T { return empty }
            do {
                return try WireFormat.decoder().decode(T.self, from: data)
            } catch {
                throw APIError.decoding
            }
        }
    }
}
