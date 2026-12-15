import Foundation

/// The Filter sheet's state. The same filter drives the server query
/// (`GET /v1/jobs?category=&area=&min_pay_pesewas=`) and the local list,
/// so the screen still filters offline from what sync already pulled.
struct JobsFilter: Equatable, Sendable {
    var category: JobCategory?
    var area = ""
    /// Whole cedis, as typed. Converted to pesewas only for the query.
    var minPayCedis: Int?

    var isActive: Bool { category != nil || !trimmedArea.isEmpty || (minPayCedis ?? 0) > 0 }

    var activeCount: Int {
        [category != nil, !trimmedArea.isEmpty, (minPayCedis ?? 0) > 0].filter { $0 }.count
    }

    private var trimmedArea: String { area.trimmingCharacters(in: .whitespacesAndNewlines) }

    var minPayPesewas: Int? {
        guard let minPayCedis, minPayCedis > 0 else { return nil }
        return minPayCedis * 100
    }

    var queryItems: [URLQueryItem] {
        var items: [URLQueryItem] = []
        if let category { items.append(URLQueryItem(name: "category", value: category.rawValue)) }
        if !trimmedArea.isEmpty { items.append(URLQueryItem(name: "area", value: trimmedArea)) }
        if let pay = minPayPesewas { items.append(URLQueryItem(name: "min_pay_pesewas", value: String(pay))) }
        return items
    }

    /// `queryItems` plus `from`, for a worker browsing: only jobs that have
    /// not started yet (the server defaults to now too; sending it keeps the
    /// server and the local list on the same instant).
    func browseQueryItems(now: Date) -> [URLQueryItem] {
        queryItems + [URLQueryItem(name: "from", value: WireFormat.timestamp(now))]
    }

    /// A job a worker can still take: it starts at or after `now`.
    static func isUpcoming(startsAt: Date, now: Date) -> Bool {
        startsAt >= now
    }

    /// The Jobs list: open jobs that haven't started (the `@Query` already
    /// keeps only open ones), matching this filter.
    func browsable(_ jobs: [Job], now: Date) -> [Job] {
        jobs.filter { Self.isUpcoming(startsAt: $0.startsAt, now: now) && matches($0) }
    }

    func matches(category jobCategory: String, area jobArea: String, payPesewas: Int) -> Bool {
        if let category, category.rawValue != jobCategory { return false }
        if !trimmedArea.isEmpty, !jobArea.localizedCaseInsensitiveContains(trimmedArea) { return false }
        if let min = minPayPesewas, payPesewas < min { return false }
        return true
    }

    func matches(_ job: Job) -> Bool {
        matches(category: job.category, area: job.area, payPesewas: job.payPesewas)
    }
}
