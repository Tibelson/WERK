---
name: privacy-review
description: Use when handling phone numbers, ID documents, location or any personal data in WERK - and before any feature that collects something new from a user.
---

# Privacy review

WERK collects phone numbers, ID images and location from people who often have little power in the transaction. Ghana's **Data Protection Act, 2012 (Act 843)** applies (`docs/research.md` §8). This is a real obligation, and also the thing that makes workers willing to trust the platform.

## Data minimisation — ask first
Before collecting a new field: **what decision does it enable?** If there's no answer, don't collect it. WERK does not need a worker's date of birth, email, exact home address or GPS trail to connect them with a weekend shift.

## How each sensitive type is handled
| Data | Rule |
|---|---|
| Phone number | Needed for sign-in and contact. **Masked in every log** (`+23324****321`). |
| ID number | Stored as a **hash only** (`id_number_hash`). Never the raw number, never in a log. |
| ID image | Stored by object key, **encrypted at rest**. Loaded on demand, never in a list. |
| Location | **Area + landmark**, not coordinates. Precise location is opt-in and only when the user taps "Use my location". No live GPS tracking — out of scope. |
| OTP | Hashed, short expiry, single use, never logged. |

## Consent
- Collecting an ID needs an explicit consent step explaining what it's for and who sees it — not buried in terms.
- **Assisted registration needs recorded consent.** The worker isn't holding the phone, so store the consent flag plus the agent's id and audit it.
- Consent is per purpose. Consent to verify an ID is not consent to show the photo to posters.

## Rights that need to actually work
- **Deletion.** The "Delete account" action must really delete or irreversibly anonymise — including ID images in object storage, not just the database row. Keep only what a legal/dispute record genuinely requires, and say which.
- **Access.** A user should be able to find out what WERK holds about them.

## Sharing between users
A poster sees what they need to choose a worker: name, rating, jobs completed, verified badge. **Not** the ID image, ID number or home address. A worker sees the poster's business name, area and verified status. Masked call/SMS links rather than raw numbers where possible.

## Before you finish a feature
- No PII in logs, analytics, push payloads or error messages — check the error paths, not just the happy path.
- New personal field → justified, consented, deletable.
- New ID/image path → encrypted at rest, access-controlled, audited when staff view it.
- Secrets in env vars, never committed. `.env` is gitignored and `Read` is denied in `.claude/settings.json`.

If a requested feature needs data the Act would make hard to justify, raise it rather than building it quietly.
