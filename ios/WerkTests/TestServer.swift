import Foundation
@testable import Werk

/// A fake WERK server routed by "METHOD /path". Each route answers from a
/// queue (the last answer repeats); unknown routes answer 404. A handler can
/// throw to simulate no network. Records every request.
actor TestServer {
    typealias Answer = @Sendable (URLRequest) throws -> (Int, String)

    private var routes: [String: [Answer]] = [:]
    private(set) var requests: [URLRequest] = []

    func on(_ route: String, _ status: Int, _ body: String = "") {
        routes[route, default: []].append { _ in (status, body) }
    }

    func onOffline(_ route: String) {
        routes[route, default: []].append { _ in throw URLError(.notConnectedToInternet) }
    }

    func handle(_ request: URLRequest) throws -> (Data, URLResponse) {
        requests.append(request)
        let key = "\(request.httpMethod ?? "GET") \(request.url?.path ?? "")"
        var queue = routes[key] ?? []
        let notFound: Answer = { @Sendable _ in (404, #"{"error":{"code":"NOT_FOUND"}}"#) }
        let answer: Answer = queue.isEmpty ? notFound : queue.removeFirst()
        if queue.isEmpty, routes[key] != nil { queue = [answer] } // repeat the last answer
        routes[key] = queue
        let (status, body) = try answer(request)
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
        return (Data(body.utf8), response)
    }

    func requests(_ route: String) -> [URLRequest] {
        requests.filter { "\($0.httpMethod ?? "GET") \($0.url?.path ?? "")" == route }
    }

    nonisolated func client(userId: String = "u1", role: String = "worker") -> APIClient {
        let session = Session(accessToken: "a", refreshToken: "r", userId: userId, phone: "+233241234567", role: role)
        return APIClient(baseURL: URL(string: "http://werk.test")!,
                         sessions: SessionStore(initial: session, persist: { _ in }),
                         transport: { try await self.handle($0) })
    }
}

extension URLRequest {
    var jsonBody: [String: Any] {
        (try? JSONSerialization.jsonObject(with: httpBody ?? Data())) as? [String: Any] ?? [:]
    }
}

enum Fixtures {
    static let me = #"{"id":"u1","phone":"+233241234567","name":"Ama","role":"worker","verification_tier":"phone","area":"Adum","categories":["retail"],"bio":"Hi","rating_avg":4.5,"jobs_completed":3}"#

    static func agreement(id: String = "ag1", worker: String = "u1", poster: String = "p1",
                          posterConfirmed: String? = nil, workerConfirmed: String? = nil,
                          markedPaid: String? = nil, canRate: Bool = false) -> String {
        func q(_ v: String?) -> String { v.map { "\"\($0)\"" } ?? "null" }
        return #"{"id":"\#(id)","job_id":"j1","worker_id":"\#(worker)","poster_id":"\#(poster)","job_title":"Weekend waiter","pay_amount_pesewas":8000,"pay_unit":"shift","starts_at":"2026-12-12T08:00:00.000Z","accepted_at":"2026-12-07T08:00:00.000Z","can_rate":\#(canRate),"completion":{"worker_confirmed_at":\#(q(workerConfirmed)),"poster_confirmed_at":\#(q(posterConfirmed)),"poster_marked_paid_at":\#(q(markedPaid)),"worker_confirmed_paid_at":null,"is_complete":\#(workerConfirmed != nil && posterConfirmed != nil),"has_open_report":false}}"#
    }

    static func application(id: String, job: String = "j1", worker: String = "u1", status: String) -> String {
        #"{"id":"\#(id)","job_id":"\#(job)","worker_id":"\#(worker)","status":"\#(status)","agreement_id":null,"created_at":"2026-12-07T10:00:00.000Z"}"#
    }

    static func changes(jobs: [String] = [], applications: [String] = [], agreements: [String] = []) -> String {
        #"{"jobs":[\#(jobs.joined(separator: ","))],"applications":[\#(applications.joined(separator: ","))],"agreements":[\#(agreements.joined(separator: ","))],"next_cursor":"c1","has_more":false}"#
    }

    static let job = #"{"id":"j1","title":"Weekend waiter","category":"hospitality","description":"Serve tables","pay_amount_pesewas":8000,"pay_unit":"shift","area":"Adum","starts_at":"2026-12-12T08:00:00.000Z","slots":2,"slots_remaining":2,"status":"open","short_code":"J4821"}"#
}
