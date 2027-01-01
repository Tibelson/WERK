import Foundation
import Testing
@testable import Werk

/// The tracker, the status chip and the single "next step" button all come
/// from `JobProgress`, so these pin what a worker or poster is told and offered.
@MainActor
struct JobProgressTests {
    let now = Date(timeIntervalSince1970: 1_800_000_000)

    func agreement(startsIn hours: Double = 24, minutes: Int? = 480, pay: Int = 8000, unit: String = "shift") -> Agreement {
        let a = Agreement(id: "a", jobId: "j", workerId: "w", jobTitle: "Waiter", payPesewas: pay,
                          payUnitRaw: unit, startsAt: now.addingTimeInterval(hours * 3600),
                          acceptedAt: now.addingTimeInterval(-3600))
        a.durationMinutes = minutes
        return a
    }

    // MARK: Tracker

    @Test func `a fresh agreement is accepted, with the work still to do`() {
        let steps = JobProgress.steps(for: agreement(), isWorker: true)
        #expect(steps.map(\.title) == ["Accepted", "Work done", "Paid"])
        #expect(steps.map(\.state) == [.done, .current, .todo])
    }

    @Test func `one confirmation is not enough to finish the work step`() {
        let a = agreement()
        a.workerConfirmedAt = now
        let step = JobProgress.steps(for: a, isWorker: true)[1]
        #expect(step.state == .current)
        #expect(step.detail == "You confirmed")
        #expect(JobProgress.steps(for: a, isWorker: false)[1].detail == "Worker confirmed")
    }

    @Test func `both confirmations finish the work step at the later time`() {
        let a = agreement()
        a.workerConfirmedAt = now
        a.posterConfirmedAt = now.addingTimeInterval(600)
        a.isComplete = true
        let steps = JobProgress.steps(for: a, isWorker: true)
        #expect(steps.map(\.state) == [.done, .done, .current])
        #expect(steps[1].at == now.addingTimeInterval(600))
    }

    @Test func `marked paid is a claim, only the worker's confirmation finishes the pay step`() {
        let a = agreement()
        a.workerConfirmedAt = now
        a.posterConfirmedAt = now
        a.isComplete = true
        a.posterMarkedPaidAt = now
        #expect(JobProgress.steps(for: a, isWorker: true)[2].state == .current)
        #expect(JobProgress.steps(for: a, isWorker: true)[2].detail == "Marked paid")
        a.workerConfirmedPaidAt = now
        #expect(JobProgress.steps(for: a, isWorker: true).allSatisfy { $0.state == .done })
    }

    @Test func `the bar fills a whole segment between done steps and half towards the next one`() {
        #expect(JobProgress.fill(from: .done, to: .done) == 1)
        #expect(JobProgress.fill(from: .done, to: .current) == 0.5)
        #expect(JobProgress.fill(from: .done, to: .todo) == 0.5)
        #expect(JobProgress.fill(from: .current, to: .todo) == 0)
        #expect(JobProgress.fill(from: .current, to: .done) == 0)
    }

    @Test func `an application shows applied, then waits to be accepted`() {
        let sent = JobApplication(id: "x", jobId: "j", syncState: .synced, createdAt: now)
        #expect(JobProgress.steps(for: sent).map(\.state) == [.done, .current, .todo])
        let queued = JobApplication(id: "y", jobId: "j", syncState: .pending, createdAt: now)
        #expect(JobProgress.steps(for: queued).map(\.state) == [.current, .todo, .todo])
        #expect(JobProgress.steps(for: queued)[0].detail == "Waiting to send")
    }

    @Test func `paying early never gives the tracker two current steps`() {
        let a = agreement()
        a.posterMarkedPaidAt = now
        #expect(JobProgress.steps(for: a, isWorker: false).map(\.state) == [.done, .current, .todo])
    }

    @Test func `an accepted application continues as its agreement`() {
        let app = JobApplication(id: "x", jobId: "j", status: "accepted", syncState: .synced, createdAt: now)
        #expect(JobProgress.steps(for: app).map(\.state) == [.done, .done, .current])
        #expect(JobProgress.steps(for: app, agreement: agreement()).map(\.title) == ["Accepted", "Work done", "Paid"])
    }

    @Test func `an application that ended has no tracker`() {
        for status in ["rejected", "withdrawn"] {
            let a = JobApplication(id: status, jobId: "j", status: status, syncState: .synced, createdAt: now)
            #expect(JobProgress.steps(for: a).isEmpty)
        }
        let failed = JobApplication(id: "f", jobId: "j", syncState: .failed, createdAt: now)
        #expect(JobProgress.steps(for: failed).isEmpty)
    }

    // MARK: Next step

    @Test func `the next step walks confirm, payment, rating for the worker`() {
        let a = agreement()
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []) == [.confirmDone])
        a.workerConfirmedAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []) == [.recordPayment])
        a.workerConfirmedPaidAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []).isEmpty)
        a.posterConfirmedAt = now
        a.isComplete = true
        a.canRate = true
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []) == [.rate])
        a.myRatingStars = 5
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []).isEmpty)
    }

    @Test func `the poster is asked for their own confirmation and payment, not the worker's`() {
        let a = agreement()
        a.workerConfirmedAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: false, pending: []) == [.confirmDone])
        a.posterConfirmedAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: false, pending: []) == [.recordPayment])
        a.posterMarkedPaidAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: false, pending: []).isEmpty)
    }

    @Test func `an action already waiting to send is not offered again`() {
        let a = agreement()
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: ["COMPLETE"]).isEmpty)
        a.workerConfirmedAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: ["PAID"]).isEmpty)
    }

    @Test func `an open report blocks confirming, which the server would refuse, but not payment`() {
        let a = agreement()
        a.hasOpenReport = true
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []).isEmpty)
        a.workerConfirmedAt = now
        #expect(JobProgress.nextActions(for: a, isWorker: true, pending: []) == [.recordPayment])
    }

    // MARK: Status chip

    @Test func `the chip says where the job stands`() {
        func text(_ a: Agreement, worker: Bool = true) -> String {
            JobProgress.status(of: a, isWorker: worker, now: now).text
        }
        #expect(text(agreement()) == "Upcoming")
        #expect(text(agreement(startsIn: -1)) == "In progress")
        #expect(text(agreement(startsIn: -9)) == "Confirm it's done")

        let mine = agreement(startsIn: -9)
        mine.workerConfirmedAt = now
        #expect(text(mine) == "Waiting for poster")
        #expect(text(mine, worker: false) == "Confirm it's done")

        let done = agreement(startsIn: -9)
        done.workerConfirmedAt = now
        done.posterConfirmedAt = now
        done.isComplete = true
        #expect(text(done) == "Awaiting payment")
        #expect(text(done, worker: false) == "Mark as paid")
        done.posterMarkedPaidAt = now
        #expect(text(done) == "Confirm you were paid")
        #expect(text(done, worker: false) == "Marked paid")
        done.workerConfirmedPaidAt = now
        #expect(text(done) == "Completed")

        let held = agreement()
        held.hasOpenReport = true
        #expect(text(held) == "On hold")
    }

    @Test func `an action waiting on the phone isn't asked for again`() {
        let a = agreement(startsIn: -9)
        let status = JobProgress.status(of: a, isWorker: true, now: now, pending: ["COMPLETE"])
        #expect(status.text == "Waiting to send")
        #expect(status.tone == .info)
        #expect(JobProgress.status(of: a, isWorker: true, now: now, pending: ["RATE"]).text == "Confirm it's done")
    }

    // MARK: Timeline

    @Test func `the timeline is in time order and speaks to the person reading it`() {
        let a = agreement()
        a.posterMarkedPaidAt = now.addingTimeInterval(300)
        a.workerConfirmedAt = now
        let worker = JobProgress.timeline(for: a, isWorker: true)
        #expect(worker.map(\.text) == ["The poster accepted you. The terms are fixed.",
                                       "You confirmed the work is done.",
                                       "The poster marked the job as paid."])
        #expect(worker.map(\.at) == worker.map(\.at).sorted())
        #expect(JobProgress.timeline(for: a, isWorker: false).map(\.text)
            == ["You accepted the worker. The terms are fixed.",
                "The worker confirmed the work is done.",
                "You marked the job as paid."])
    }

    // MARK: Pay totals

    @Test func `agreed pay multiplies hours for hourly jobs only, in whole pesewas`() {
        #expect(PayTotals.agreed(agreement(minutes: 300, pay: 1200, unit: "hour")) == 6000)
        #expect(PayTotals.agreed(agreement(minutes: 90, pay: 1250, unit: "hour")) == 1875)
        #expect(PayTotals.agreed(agreement(minutes: 300, pay: 8000, unit: "shift")) == 8000)
        #expect(PayTotals.agreed(agreement(minutes: nil, pay: 1200, unit: "hour")) == nil)
    }

    @Test func `an hourly job with no planned length is left out and counted apart`() {
        let known = agreement(), open = agreement(minutes: nil, pay: 1200, unit: "hour")
        for a in [known, open] { a.workerConfirmedPaidAt = now }
        #expect(PayTotals.received([known, open]) == PayTotals.Total(pesewas: 8000, jobs: 1, unknown: 1))
    }

    @Test func `received counts only what the worker confirmed`() {
        let paid = agreement()
        paid.workerConfirmedPaidAt = now
        let claimed = agreement()
        claimed.posterMarkedPaidAt = now
        #expect(PayTotals.received([paid, claimed]) == PayTotals.Total(pesewas: 8000, jobs: 1))
    }

    @Test func `paid out leaves a disputed payment out`() {
        let paid = agreement()
        paid.posterMarkedPaidAt = now
        let disputed = agreement()
        disputed.posterMarkedPaidAt = now
        disputed.hasOpenReport = true
        #expect(PayTotals.paidOut([paid, disputed, agreement()]) == PayTotals.Total(pesewas: 8000, jobs: 1))
    }

    // MARK: Home

    @Test func `home shows the job that needs the user before one that is only sooner`() {
        let soon = agreement(startsIn: 1)
        let waiting = Agreement(id: "b", jobId: "j2", workerId: "w", jobTitle: "Mover", payPesewas: 5000,
                                payUnitRaw: "task", startsAt: now.addingTimeInterval(-86_400), acceptedAt: now)
        waiting.durationMinutes = 60
        let finished = agreement(startsIn: -48)
        finished.workerConfirmedAt = now
        finished.posterConfirmedAt = now
        finished.isComplete = true
        finished.workerConfirmedPaidAt = now
        #expect(JobProgress.current(among: [finished, soon, waiting], isWorker: true, now: now)?.id == "b")
        #expect(JobProgress.current(among: [finished, soon], isWorker: true, now: now)?.id == "a")
        #expect(JobProgress.current(among: [finished], isWorker: true, now: now) == nil)
        // Confirmed offline: nothing more to ask, so the next job comes first.
        #expect(JobProgress.current(among: [soon, waiting], isWorker: true, now: now, pending: ["b": ["COMPLETE"]])?.id == "a")
    }

    @Test func `an old job waiting on someone else doesn't hide tomorrow's`() {
        let unpaid = Agreement(id: "old", jobId: "j2", workerId: "w", jobTitle: "Mover", payPesewas: 5000,
                               payUnitRaw: "task", startsAt: now.addingTimeInterval(-86_400 * 5), acceptedAt: now)
        unpaid.workerConfirmedAt = now
        unpaid.posterConfirmedAt = now
        unpaid.isComplete = true
        #expect(JobProgress.current(among: [unpaid, agreement()], isWorker: true, now: now)?.id == "a")
        #expect(JobProgress.current(among: [unpaid], isWorker: true, now: now)?.id == "old")
        unpaid.isComplete = false
        unpaid.hasOpenReport = true
        #expect(JobProgress.current(among: [unpaid, agreement()], isWorker: true, now: now)?.id == "a")
    }
}

/// What Home puts first for each role.
@MainActor
struct HomeOrderTests {
    let now = Date(timeIntervalSince1970: 1_800_000_000)

    func job(_ id: String, _ category: String = "retail", inHours hours: Double, status: String = "open") -> Job {
        Job(id: id, title: id, category: category, payPesewas: 5000, payUnitRaw: "task", area: "Adum",
            startsAt: now.addingTimeInterval(hours * 3600), status: status)
    }

    @Test func `jobs for you puts the worker's kinds of work first, then the soonest`() {
        let jobs = [job("later-mine", "cleaning", inHours: 48), job("soon-other", inHours: 2),
                    job("soon-mine", "cleaning", inHours: 24)]
        let ids = WorkerHome.suggestedJobs(from: jobs, categories: ["cleaning"], appliedJobIds: [], isVerified: false, now: now).map(\.id)
        #expect(ids == ["soon-mine", "later-mine", "soon-other"])
    }

    @Test func `jobs for you leaves out started, closed and already applied jobs`() {
        let jobs = [job("started", inHours: -1), job("filled", inHours: 5, status: "filled"),
                    job("applied", inHours: 5), job("open", inHours: 5)]
        let ids = WorkerHome.suggestedJobs(from: jobs, categories: [], appliedJobIds: ["applied"], isVerified: false, now: now).map(\.id)
        #expect(ids == ["open"])
    }

    @Test func `jobs only for verified workers are suggested to them alone`() {
        let strict = job("strict", inHours: 5)
        strict.requiresVerifiedWorker = true
        func ids(_ isVerified: Bool) -> [String] {
            WorkerHome.suggestedJobs(from: [strict], categories: [], appliedJobIds: [], isVerified: isVerified, now: now).map(\.id)
        }
        #expect(ids(false).isEmpty)
        #expect(ids(true) == ["strict"])
    }

    @Test func `a job is past once its time is over, whatever the server still calls it`() {
        let ended = job("ended", inHours: -5, status: "filled")
        ended.durationMinutes = 240
        #expect(!ended.isActive(now: now))
        ended.durationMinutes = 480
        #expect(ended.isActive(now: now))
        #expect(job("no length", inHours: -5).isActive(now: now))
        #expect(!job("cancelled", inHours: 5, status: "cancelled").isActive(now: now))
        #expect(job("old", inHours: -30).posterStatus(now: now).text == "Ended")
    }

    @Test func `the day names follow the clock they are given`() {
        let start = now.addingTimeInterval(86_400)
        #expect(start.jobDay(now: now) == "Tomorrow")
        #expect(start.jobDay(now: start) == "Today")
    }

    @Test func `a poster sees jobs with applicants waiting first and past jobs last`() {
        let jobs = [job("past", inHours: -50, status: "completed"), job("open", inHours: 5), job("waiting", inHours: 9)]
        #expect(PosterHome.neediestFirst(jobs, waiting: ["waiting": 2], now: now).map(\.id) == ["waiting", "open", "past"])
    }

    @Test(arguments: [("Kwesi Boateng", "KB"), ("Auntie Ama Chop Bar", "AB"), ("Kofi (WERK agent)", "KA"), ("Esi", "E"), ("", ""), ("123", "")])
    func `initials come from real words only`(name: String, expected: String) {
        #expect(Avatar.initials(name) == expected)
    }
}

struct JobSearchTests {
    @Test(arguments: [("waiter", true), ("ADUM", true), ("hospitality", true), ("J8146", true), ("j8146", true),
                      ("j81", true), ("plumber", false), ("  ", true)])
    func `search matches title, area, category and the job code people read out`(term: String, expected: Bool) {
        let job = Job(id: "1", title: "Weekend waiter", category: "hospitality", payPesewas: 8000,
                      payUnitRaw: "shift", area: "Adum", startsAt: .now)
        job.shortCode = "J8146"
        #expect(JobSearch.matches(job, term) == expected)
    }
}

/// WCAG contrast of every text colour on the surface it is used on. 4.5:1 is
/// the floor for body text; the tracker and icons need 3:1.
struct PaletteContrastTests {
    @Test(arguments: [
        ("ink on page", WerkPalette.ink, WerkPalette.page), ("ink on card", WerkPalette.ink, WerkPalette.card),
        ("ink on tint", WerkPalette.ink, WerkPalette.tint), ("white on ink", WerkPalette.onInk, WerkPalette.ink),
        ("muted on page", WerkPalette.muted, WerkPalette.page), ("muted on card", WerkPalette.muted, WerkPalette.card),
        ("muted on tint", WerkPalette.muted, WerkPalette.tint), ("muted on ink", WerkPalette.mutedOnInk, WerkPalette.ink),
        ("muted on a disabled button", WerkPalette.muted, WerkPalette.line),
        ("ok chip", WerkPalette.ok, WerkPalette.okSoft), ("pending chip", WerkPalette.pending, WerkPalette.pendingSoft),
        ("danger chip", WerkPalette.danger, WerkPalette.dangerSoft), ("info chip", WerkPalette.info, WerkPalette.infoSoft),
        ("ok on card", WerkPalette.ok, WerkPalette.card), ("pending on card", WerkPalette.pending, WerkPalette.card),
        ("danger on card", WerkPalette.danger, WerkPalette.card), ("info on card", WerkPalette.info, WerkPalette.card),
        ("danger on page", WerkPalette.danger, WerkPalette.page),
        ("copper icon on its disc", WerkPalette.copperDeep, WerkPalette.copperSoft), ("copper icon on the selected tab", WerkPalette.copper, WerkPalette.ink),
    ])
    func `text is readable where it is used`(name: String, text: UInt32, background: UInt32) {
        #expect(contrast(text, background) >= 4.5, "\(name): \(contrast(text, background))")
    }

    @Test(arguments: [WerkPalette.page, WerkPalette.card])
    func `the outline of an input can be seen`(background: UInt32) {
        #expect(contrast(WerkPalette.field, background) >= 3)
    }

    private func contrast(_ a: UInt32, _ b: UInt32) -> Double {
        let (la, lb) = (luminance(a), luminance(b))
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    private func luminance(_ hex: UInt32) -> Double {
        func channel(_ shift: UInt32) -> Double {
            let c = Double((hex >> shift) & 0xFF) / 255
            return c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
    }
}
