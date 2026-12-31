import Foundation
import SwiftData
import Testing
import UIKit
@testable import Werk

struct JobsFilterTests {
    @Test func `an empty filter sends no query and matches everything`() {
        let filter = JobsFilter()
        #expect(!filter.isActive)
        #expect(filter.queryItems.isEmpty)
        #expect(filter.matches(category: "retail", area: "Adum", payPesewas: 100))
    }

    @Test func `the query uses the contract's parameter names, with pay in pesewas`() {
        let filter = JobsFilter(category: .hospitality, area: "  Adum ", minPayCedis: 80)
        #expect(filter.activeCount == 3)
        let items = Dictionary(uniqueKeysWithValues: filter.queryItems.map { ($0.name, $0.value ?? "") })
        #expect(items == ["category": "hospitality", "area": "Adum", "min_pay_pesewas": "8000"])
    }

    @Test(arguments: [
        ("hospitality", "Adum Central", 8000, true),
        ("retail", "Adum", 8000, false),       // wrong category
        ("hospitality", "Bantama", 8000, false), // wrong area
        ("hospitality", "adum", 7999, false),    // under the minimum
    ])
    func `local matching agrees with the server's filter`(category: String, area: String, pay: Int, expected: Bool) {
        let filter = JobsFilter(category: .hospitality, area: "Adum", minPayCedis: 80)
        #expect(filter.matches(category: category, area: area, payPesewas: pay) == expected)
    }

    @Test func `a zero minimum pay is no filter`() {
        #expect(!JobsFilter(minPayCedis: 0).isActive)
        #expect(JobsFilter(minPayCedis: 0).queryItems.isEmpty)
    }
}

struct MoneyParsingTests {
    @Test(arguments: [
        ("80", 8000), ("80.5", 8050), ("80.50", 8050), ("1,200.75", 120075), (" 15 ", 1500), (".5", 50),
    ])
    func `typed cedis become integer pesewas`(text: String, pesewas: Int) {
        #expect(Money.pesewas(from: text) == pesewas)
    }

    @Test(arguments: ["", "abc", "80.555", "8.0.0", "-5", "80,5x"])
    func `anything else is rejected`(text: String) {
        #expect(Money.pesewas(from: text) == nil)
    }
}

@MainActor
struct ProfileEditModelTests {
    func model(isWorker: Bool = true) -> ProfileEditModel {
        ProfileEditModel(name: "Ama", area: "Adum", categories: ["retail"], bio: "Hi", isWorker: isWorker)
    }

    @Test func `nothing changed sends nothing`() {
        let m = model()
        #expect(!m.hasChanges)
        #expect(m.update.isEmpty)
    }

    @Test func `only changed fields are sent, trimmed`() throws {
        let m = model()
        m.area = "  Bantama "
        let json = try JSONSerialization.jsonObject(with: WireFormat.encoder().encode(m.update)) as? [String: Any]
        #expect(json?.keys.sorted() == ["area"])
        #expect(json?["area"] as? String == "Bantama")
    }

    @Test func `clearing the bio sends null`() throws {
        let m = model()
        m.bio = "   "
        let data = try WireFormat.encoder().encode(m.update)
        #expect(String(decoding: data, as: UTF8.self) == #"{"bio":null}"#)
    }

    @Test func `categories are capped at five and sent in a stable order`() {
        let m = model()
        for c in JobCategory.allCases { m.toggle(c) } // retail was on, so it turns off
        #expect(m.categories.count == 5)
        #expect(m.update.categories == ["hospitality", "events", "cleaning", "moving", "errands"])
    }

    @Test func `a poster's categories and bio are never sent`() {
        let m = model(isWorker: false)
        m.bio = "changed"
        m.toggle(.events)
        #expect(m.update.isEmpty)
    }

    @Test func `an empty name or a long bio blocks saving`() async {
        let m = model()
        m.name = " "
        #expect(m.problem == "Enter your name.")
        m.name = "Ama"
        m.bio = String(repeating: "x", count: 281)
        #expect(m.problem != nil)
        var sent = false
        let ok = await m.save { _ in sent = true }
        #expect(!ok && !sent)
    }

    @Test func `an offline save keeps the form and explains`() async {
        let m = model()
        m.name = "Ama Mensah"
        let ok = await m.save { _ in throw APIError.offline }
        #expect(!ok)
        #expect(m.error?.contains("offline") == true)
        #expect(m.name == "Ama Mensah")
    }
}

@MainActor
struct PostJobRulesTests {
    let now = Date(timeIntervalSince1970: 1_800_000_000)

    func draft() -> JobDraft {
        let d = JobDraft(startsAt: now.addingTimeInterval(86_400))
        d.title = " Weekend waiter "
        d.payText = "80.50"
        d.area = "Adum"
        d.landmark = ""
        d.slots = 2
        return d
    }

    @Test func `a complete draft becomes a JobCreate with pesewas and no empty optionals`() throws {
        let request = try #require(PostJobRules.request(from: draft(), now: now))
        #expect(request.title == "Weekend waiter")
        #expect(request.payAmountPesewas == 8050)
        #expect(request.landmark == nil)
        #expect(request.slots == 2)
        let json = try JSONSerialization.jsonObject(with: WireFormat.encoder().encode(request)) as? [String: Any]
        #expect(json?["pay_amount_pesewas"] as? Int == 8050)
        #expect(json?["pay_unit"] as? String == "shift")
        #expect(json?["requires_verified_worker"] as? Bool == false)
        #expect((json?["starts_at"] as? String)?.hasSuffix("Z") == true)
    }

    @Test func `missing pieces are listed and block posting`() {
        let d = draft()
        d.title = ""
        d.payText = "0"
        d.startsAt = now.addingTimeInterval(-60)
        d.slots = 51
        let problems = PostJobRules.problems(d, now: now)
        #expect(problems.count == 4)
        #expect(PostJobRules.request(from: d, now: now) == nil)
    }

    @Test func `offline posting says the draft is kept`() {
        #expect(PostJobRules.message(for: APIError.offline).contains("draft is saved"))
    }
}

struct MultipartTests {
    @Test func `fields and the file are framed by the boundary`() {
        var form = Multipart(boundary: "B")
        form.add("consent", "true")
        form.add(file: "image", filename: "id.jpg", mimeType: "image/jpeg", data: Data("JPEG".utf8))
        let text = String(decoding: form.body(), as: UTF8.self)
        #expect(form.contentType == "multipart/form-data; boundary=B")
        #expect(text == "--B\r\nContent-Disposition: form-data; name=\"consent\"\r\n\r\ntrue\r\n"
            + "--B\r\nContent-Disposition: form-data; name=\"image\"; filename=\"id.jpg\"\r\nContent-Type: image/jpeg\r\n\r\nJPEG\r\n"
            + "--B--\r\n")
    }
}

@MainActor
struct VerificationModelTests {
    /// A noisy 3000×2000 photo: hard to compress, like a real camera shot.
    static func bigPhoto() -> UIImage {
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: CGSize(width: 3000, height: 2000), format: format).image { ctx in
            var rng = SystemRandomNumberGenerator()
            for x in stride(from: 0, to: 3000, by: 20) {
                for y in stride(from: 0, to: 2000, by: 20) {
                    UIColor(red: .random(in: 0...1, using: &rng), green: .random(in: 0...1, using: &rng),
                            blue: .random(in: 0...1, using: &rng), alpha: 1).setFill()
                    ctx.fill(CGRect(x: x, y: y, width: 20, height: 20))
                }
            }
        }
    }

    @Test func `a large photo is compressed under 150 KB`() throws {
        let data = try #require(ImageCompressor.jpeg(Self.bigPhoto()))
        #expect(data.count <= 150 * 1024)
        let image = try #require(UIImage(data: data))
        #expect(max(image.size.width, image.size.height) <= 1280)
    }

    @Test func `nothing is sent without consent, a number and a photo`() {
        let m = VerificationModel()
        #expect(m.problem == "Agree to the consent statement first.")
        m.consented = true
        #expect(m.problem == "Enter your ID number.")
        m.idNumber = "GHA-123456789-0"
        #expect(m.problem == "Add a photo of your ID.")
        #expect(m.form() == nil)
    }

    @Test func `the form carries type, number, consent and a JPEG`() throws {
        let m = VerificationModel()
        m.consented = true
        m.idNumber = " GHA-123456789-0 "
        m.setPhoto(Self.bigPhoto())
        let form = try #require(m.form(boundary: "B"))
        let text = String(decoding: form.body(), as: UTF8.self)
        #expect(text.contains("name=\"id_type\"\r\n\r\nghana_card\r\n"))
        #expect(text.contains("name=\"id_number\"\r\n\r\nGHA-123456789-0\r\n"))
        #expect(text.contains("name=\"consent\"\r\n\r\ntrue\r\n"))
        #expect(text.contains("filename=\"id.jpg\"\r\nContent-Type: image/jpeg"))
    }

    @Test func `after sending, the ID number is cleared from memory`() async {
        let m = VerificationModel()
        m.consented = true
        m.idNumber = "GHA-123456789-0"
        m.setPhoto(Self.bigPhoto())
        let ok = await m.submit { _ in }
        #expect(ok)
        #expect(m.idNumber.isEmpty)
    }

    @Test func `a too-large answer is explained`() async {
        let m = VerificationModel()
        m.consented = true
        m.idNumber = "GHA-123456789-0"
        m.setPhoto(Self.bigPhoto())
        _ = await m.submit { _ in throw APIError.server(status: 413, code: "IMAGE_TOO_LARGE", message: nil) }
        #expect(m.error == "The photo is too large. Try another one.")
    }
}

/// The Jobs list hides jobs that have already started (the top of the list
/// used to be weeks-old open jobs).
@MainActor
struct UpcomingJobsTests {
    let now = Date(timeIntervalSince1970: 1_800_000_000)

    func job(_ id: String, startsIn seconds: TimeInterval, category: String = "hospitality") -> Job {
        Job(id: id, title: "Waiter", category: category, payPesewas: 8000, payUnitRaw: "shift",
            area: "Adum", startsAt: now.addingTimeInterval(seconds))
    }

    @Test(arguments: [(-86_400.0 * 21, false), (-1.0, false), (0.0, true), (60.0, true)])
    func `only jobs starting at or after now are upcoming`(offset: TimeInterval, expected: Bool) {
        #expect(JobsFilter.isUpcoming(startsAt: now.addingTimeInterval(offset), now: now) == expected)
    }

    @Test func `the list drops started jobs and still applies the filter`() throws {
        let container = try WerkSchema.container(inMemory: true)
        let jobs = [job("old", startsIn: -86_400 * 21), job("started", startsIn: -60),
                    job("soon", startsIn: 3_600), job("retail", startsIn: 3_600, category: "retail")]
        jobs.forEach(container.mainContext.insert)
        #expect(JobsFilter().browsable(jobs, now: now).map(\.id) == ["soon", "retail"])
        #expect(JobsFilter(category: .hospitality).browsable(jobs, now: now).map(\.id) == ["soon"])
    }

    @Test func `now is re-read, so a job leaves the list once it starts`() throws {
        let container = try WerkSchema.container(inMemory: true)
        let soon = job("soon", startsIn: 600)
        container.mainContext.insert(soon)
        #expect(JobsFilter().browsable([soon], now: now).count == 1)
        #expect(JobsFilter().browsable([soon], now: now.addingTimeInterval(601)).isEmpty)
    }

    @Test func `browsing asks the server for jobs from now`() {
        let items = JobsFilter(category: .retail).browseQueryItems(now: now)
        let query = Dictionary(uniqueKeysWithValues: items.map { ($0.name, $0.value ?? "") })
        #expect(query == ["category": "retail", "from": WireFormat.timestamp(now)])
        #expect(WireFormat.parseDate(query["from"] ?? "") == now)
    }

    @Test func `a worker's filtered fetch sends from on GET v1 jobs`() async throws {
        let server = TestServer()
        let app = AppModel(container: try WerkSchema.container(inMemory: true), baseURL: URL(string: "http://werk.test")!,
                           initialSession: Session(accessToken: "a", refreshToken: "r", userId: "u1",
                                                   phone: "+233241234567", role: "worker"),
                           persist: { _ in }, transport: { try await server.handle($0) })
        await server.on("GET /v1/jobs", 200, #"{"items":[],"next_cursor":null}"#)
        try await app.fetchJobs(matching: JobsFilter(area: "Adum"), now: now)
        let request = try #require(await server.requests("GET /v1/jobs").first)
        let items = URLComponents(url: try #require(request.url), resolvingAgainstBaseURL: false)?.queryItems ?? []
        #expect(items.first { $0.name == "from" }?.value == WireFormat.timestamp(now))
        #expect(items.first { $0.name == "area" }?.value == "Adum")
    }
}

/// SwiftUI cancels a pull-to-refresh when the page redraws under it, which the
/// sync itself causes. That must not look like a lost connection.
@MainActor
struct RefreshTests {
    @Test func `a cancelled refresh still finishes and is never called offline`() async throws {
        let server = TestServer()
        await server.on("GET /v1/sync/changes", 200, Fixtures.changes(jobs: [Fixtures.job]))
        await server.on("GET /v1/me", 200, Fixtures.me)
        let session = Session(accessToken: "a", refreshToken: "r", userId: "u1", phone: "+233241234567", role: "worker")
        let app = AppModel(container: try WerkSchema.container(inMemory: true), baseURL: URL(string: "http://werk.test")!,
                           initialSession: session, persist: { _ in },
                           transport: { request in
                               // Throws when cancelled, as URLSession does.
                               try await Task.sleep(for: .milliseconds(60))
                               return try await server.handle(request)
                           })
        let pull = Task { await app.sync() }
        try await Task.sleep(for: .milliseconds(15))
        pull.cancel()
        await pull.value
        #expect(!app.isServerUnreachable)
        #expect(app.lastSyncedAt != nil)
    }
}
