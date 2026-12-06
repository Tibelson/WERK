---
name: auth-otp
description: Use when working on WERK phone/OTP sign-in, tokens, roles or verification tiers - on the backend or any client. Covers OTP handling, PII masking and authorisation checks.
---

# Auth, OTP and verification

Identity is owned by the **identity** module. Sign-in is phone number + SMS OTP; there are no passwords.

## OTP rules
- Store a **hash** of the code, never the code itself. Short expiry (~5 min), single use, deleted or marked consumed on success.
- Rate-limit per phone number *and* per IP. Cap attempts per code, then force a resend.
- A wrong code must not reveal whether the phone number exists. Same response either way.
- **Never log the OTP, the phone number or an ID number in plain text.** Mask phones as `+23324****321`. This applies to error paths and analytics too, not just the happy path.
- Sending goes through the SMS provider interface in `shared/providers/` from a background job. OTP delivery failing must return a useful error to the client, not a 500.

## Tokens
- Short-lived access token + longer refresh token. Refresh rotates.
- Clients store tokens in **EncryptedSharedPreferences/Keystore** (Android) and the **Keychain** (iOS). Never in plain `SharedPreferences`, `UserDefaults` or `localStorage`.
- A token carries the user id and role. It does **not** carry the verification tier — that changes after an admin acts, so read it from the identity module.

## Roles and tiers — two separate checks
| Concept | Values | Question it answers |
|---|---|---|
| Role | worker, poster, agent, admin | What kind of user is this? |
| Verification tier | phone verified → ID submitted → ID verified | How much do we trust them? |

Authorise on **both** where it matters, and check at the **use-case boundary**, not in the channel — USSD, http and sync must all get the same answer. Agent mode additionally requires a valid invite code.

## Client flows
- Android: SMS Retriever API for autofill — **no READ_SMS permission**.
- iOS: `.textContentType(.oneTimeCode)` for QuickType autofill.
- Both: resend timer, and an honest error when offline. Sign-in is the one flow that genuinely cannot work offline — say so rather than queueing it.
- Assisted registration (agent, offline) creates the user on sync; the server then sends the worker a confirmation SMS.

## Test
Wrong code, expired code, reused code, rate limit hit, and an authorisation test proving a worker cannot call a poster-only or admin-only use case. Use the provider fakes — never a real SMS send.
