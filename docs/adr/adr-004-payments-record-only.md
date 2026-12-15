# ADR-004: Payments Are Recorded, Not Moved

| | |
|---|---|
| **Status** | Accepted |
| **Decision** | WERK records the agreed pay and each side's payment declaration, and opens a `not_paid` report itself when they contradict; it never collects, holds or pays out money. |
| **Related docs** | `research.md` §5 (out of scope: escrow, wallet) and §8 (payments), `architecture.md` §4 (`completions`), §5 and §10, `AGENTS.md` rules 1 and 6, `openapi.yaml` `POST /v1/agreements/{id}/paid`, ADR-001 §2.2 and §7 (Payment Records module), ADR-003 (idempotent declarations) |
| **References** | Bank of Ghana, Payment Systems and Services Act, 2019 (Act 987), licensing of payment service providers and electronic money issuers; Bank of Ghana, Guidelines for E-Money Issuers in Ghana (2015) |

---

## 1. Context

Today a chop bar owner pays a casual waiter in cash or by Mobile Money at the end of the shift, and when that goes wrong nobody has a record (`research.md` §1, problem 3). WERK's job is to make the agreement and its outcome visible. `research.md` §8 states the constraint: "holding customer funds (escrow/wallet) is a regulated payment activity", so for the MVP the parties pay each other directly and WERK records what each says happened. This ADR records that choice, and what it would take to change it. Implementation: `backend/src/modules/payments/index.ts`, with the payment columns on `completions` reached through the tasks module.

## 2. Architectural drivers

1. **WERK must not perform a regulated payment activity without a licence.** Collecting, holding or disbursing other people's money in Ghana requires Bank of Ghana authorisation (`research.md` §8; `AGENTS.md` rule 6).
2. **Payment status must never be recorded twice or contradict itself silently** (ADR-001 §2.2). A contradiction must become a visible dispute.
3. **Each side can only speak for itself.** The payer says "paid"; only the payee says "received".
4. **The record works on every channel**, including USSD ("Were you paid? 1.Yes 2.No") and offline sync, through one use case.
5. **A provider failure must not block core writes** (ADR-001 §2.3). Recording a declaration cannot depend on an external service being up.
6. **Money is exact.** Amounts are integer pesewas (`pay_amount_pesewas`), frozen in the agreement when the poster accepts, and displayed as `GHS 80.00`.
7. **A student team ships it in a semester**, without contracts, KYC or reconciliation work.

## 3. Option A: Record-only declarations (selected)

The agreement snapshot holds the agreed pay. After the work, the poster declares `marked_paid`; the worker declares `confirmed_received` or `not_received`. Each declaration is appended to `payment_events` (the evidence) and summarised in `completions.poster_marked_paid_at` / `worker_confirmed_paid_at` (first value kept, via `COALESCE`). Money changes hands outside WERK, in cash or MoMo.

```mermaid
sequenceDiagram
  participant Po as Poster
  participant W as Worker (app or USSD)
  participant PAY as payments.recordPayment
  participant T as tasks module
  Po-->>W: pays GHS 80.00 directly (cash / MoMo)
  Po->>PAY: marked_paid
  PAY->>PAY: append payment_events
  PAY->>T: set poster_marked_paid_at
  Note over PAY: after commit: SMS/push "poster marked paid"
  alt worker agrees
    W->>PAY: confirmed_received
    PAY->>T: set worker_confirmed_paid_at
  else worker disagrees
    W->>PAY: not_received
    PAY->>T: openSystemReport(not_paid) if poster_marked_paid_at is set
    T-->>W: report in admin queue, completion on hold
  end
```

**Rules in `recordPayment`:**
- The actor must be the agreement's poster or worker; a stranger gets `NOT_ALLOWED`.
- Only the poster may declare `marked_paid`; only the worker may declare `confirmed_received` or `not_received`. Otherwise one side could settle the record alone.
- **Contradiction opens a dispute by itself:** `not_received` while `poster_marked_paid_at` is set opens a `not_paid` report through `tasks.openSystemReport`, which returns the existing open report rather than opening a second one.
- Every declaration is kept, including contradictory ones, so an admin can reconstruct the sequence.
- Declarations run under an idempotency key (`Idempotency-Key` on HTTP, op UUID on sync, `(sessionId, path)` on USSD; ADR-003), so a retry does not append twice.
- An open report puts the agreement on hold until an admin resolves it.

### Walkthrough: Mr. Mensah pays a weekend waiter GHS 80.00
1. Saturday's agreement froze `pay_amount_pesewas = 8000`, `pay_unit = shift`.
2. At 6 pm he hands over GHS 80.00 in cash and taps "Marked as paid" on the web. A `payment_events` row is written and the worker gets an SMS.
3. Kojo, on a feature phone, dials the USSD code, chooses 3, confirms the job done, and answers "Were you paid?" with 1. Record complete; ratings unlock once both have confirmed completion.
4. Had Kojo answered 2, the contradiction would open a `not_paid` report, the USSD screen would say WERK will review it, and the case would appear in the admin queue with both declarations as evidence.

## 4. Option B: Integrate Mobile Money collection and escrow

WERK collects the pay from the poster when they accept (MTN MoMo Collections API, or an aggregator such as Paystack or Hubtel covering MTN, Telecel and AirtelTigo), holds it until both sides confirm completion, then disburses to the worker's wallet, refunding the poster on cancellation or a no-show.

```mermaid
sequenceDiagram
  participant Po as Poster
  participant WK as WERK
  participant AG as MoMo API / aggregator
  participant W as Worker wallet
  Po->>WK: accept applicant
  WK->>AG: request-to-pay GHS 80.00 (+ fee)
  AG-->>Po: prompt on phone, PIN approval
  AG-->>WK: callback: collected (async, may be late or duplicated)
  Note over WK: funds held until completion is confirmed
  WK->>AG: disbursement to worker
  AG-->>W: GHS 80.00 credited
  alt cancelled / no-show / dispute
    WK->>AG: refund to poster, or hold pending admin decision
  end
```

### Walkthrough: same job
1. On acceptance Mr. Mensah gets a MoMo prompt for GHS 80.00 plus fees and approves it with his PIN. If his wallet is short, or the prompt times out, the acceptance waits or the slot must be released again.
2. The aggregator's callback arrives, perhaps minutes later, perhaps twice. WERK records the collection idempotently.
3. After both completion confirmations, WERK requests a disbursement; the worker receives GHS 80.00 less any payout fee.
4. If Kojo does not show up, WERK must refund; if he says he worked and the poster disagrees, WERK is holding money that an admin now has to award.

**What it buys:** the worker is sure the money exists before working, and "not paid" disputes largely disappear.

**Why it is out of scope:**
- **Licensing.** Holding customer funds between collection and payout is the escrow/wallet activity that `research.md` §5 and §8 exclude; it requires Bank of Ghana authorisation or operating strictly under a licensed partner's model, with KYC on both parties.
- **Escrow liability.** Money held overnight belongs to someone; safeguarding, reconciliation against the provider's statements, and audit become WERK's job.
- **Refunds and disputes** turn admins from mediators into people who decide where money goes, with legal exposure.
- **Provider dependence.** Acceptance (the slot transaction of ADR-001) would depend on an external callback, against driver 5; USSD users would face a second interactive prompt mid-flow.
- **Cost and access.** Production API access needs a registered business, contracts and per-transaction fees; sandboxes do not prove the real flow.

## 5. Comparison

| Design consideration | A: Record-only | B: MoMo collection + escrow |
|---|---|---|
| Regulatory exposure | None beyond Act 843 data handling | Bank of Ghana licensing or a licensed partner; KYC |
| Who holds the money | Nobody; parties pay directly | WERK (or its partner) between collection and payout |
| Worker certainty of being paid | Low; a record and a dispute path | High once collected |
| Contradictory status | Detected and turned into a `not_paid` report | Largely prevented; refund disputes instead |
| Depends on an external provider | No | Yes, for acceptance and payout |
| Works on USSD | Yes (one Yes/No screen) | Partly; MoMo prompt is a second session |
| Idempotency surface | Declarations only (ADR-003) | Declarations + collection and payout callbacks |
| Reconciliation | None | Daily, against provider statements |
| Cost per job | None | Provider fees per collection and payout |
| Fit for a semester project | Good | Poor |

## 6. Decision

WERK uses **Option A**. It stores the agreed pay as integer pesewas in the agreement, records `marked_paid`, `confirmed_received` and `not_received` declarations in an append-only `payment_events` log with summary timestamps on `completions`, and opens a `not_paid` report automatically when the worker says not received after the poster said paid. It never collects, holds or moves money.

## 7. Rationale

- **Driver 1** rules out Option B for the MVP outright: it is a regulated activity, and `research.md` lists escrow and wallets as out of scope.
- **Drivers 2 and 3** are met by the role rules and the automatic dispute: neither side can settle the record alone, and a contradiction cannot sit silently.
- **Driver 4:** USSD, HTTP and sync all call `recordPayment`; a feature-phone worker needs one Yes/No screen.
- **Driver 5:** recording a declaration touches only PostgreSQL; the "poster marked paid" notification goes out after commit and its failure changes nothing.
- **Driver 7:** no contracts, KYC, callbacks or reconciliation.
- It solves the stated problem (no record) without pretending to solve one it cannot (guaranteeing payment).

## 8. Consequences

**Positive**
- No licensing, safeguarding or reconciliation obligations.
- Every claim is kept as evidence, so admins resolve disputes from a history rather than the latest value.
- Payment recording never fails because a provider is down.
- The model is identical on app, web, USSD and offline sync.

**Negative**
- **WERK cannot guarantee a worker is paid.** It can only make non-payment visible and reviewable; the worker still carries the risk.
- **Declarations are claims, not proof.** A poster can mark paid without paying; a worker can deny a payment they received. The admin has two statements and little else.
- **Only one order raises a dispute by itself.** If the worker says `not_received` before the poster marks paid, the later `marked_paid` does not open a report; the worker is told to report it if it stays unpaid. `architecture.md` §10's "a mismatch automatically creates a `not_paid` report" is broader than what is built.
- **Declarations are not tied to completion.** Pay can be marked or confirmed before both sides confirm the work done.
- **Repeated declarations accumulate.** A different idempotency key per tap means the same declaration can appear several times in `payment_events`; the summary columns keep the first.

## 9. Constraints & follow-up

- WERK code never calls a payment API, stores wallet numbers for payout, or holds a balance (`AGENTS.md` rule 6). A pull request that adds one is a scope change and is raised against `research.md`, not merged.
- Money stays integer pesewas end to end; formatting to `GHS 80.00` happens only at display (`formatGhs` in notifications, the clients' formatters).
- `payment_events` is append-only: no update or delete path.
- Every declaration route takes an idempotency key (ADR-003).
- Follow-up: open the `not_paid` report also when `marked_paid` arrives after a `not_received` (and add the test the payment-mismatch suite lacks for that order).
- **Revisit this decision** if WERK partners with a licensed payment service provider that holds the funds under its own licence, so WERK only initiates and records (the "Mobile money payout through an aggregator" item in the `research.md` parking lot); if interviews (`research.md` §6, A3) show that unpaid work, not finding work, is the main reason workers leave; or if the project moves from a course submission to a registered business that can sign provider contracts. A revisit supersedes this ADR rather than editing it.
