---
paths:
  - "backend/src/channels/ussd/**"
  - "backend/src/channels/sms/**"
---
# USSD & SMS rules

- The USSD handler is a **translator only**. It parses `text` (e.g. `"1*2*4821*1"`), calls module use cases and renders a menu. No business rules.
- Reply format: `CON <menu>` to continue, `END <message>` to finish.
- Every rendered screen must be **≤ 160 characters**. Add a test that asserts this for each screen.
- At most 3 list items per page. `9.More 0.Back`.
- Always show job short codes (`J4821`). In a list, number each job by its code's digits (`4821. Waiter`), never by position: the list can change between presses, and the replayed path must still mean the same job. Send long details by SMS instead.
- No session store: the aggregator's `text` path is the session, replayed on every press (architecture.md §7). Writes use an idempotency key derived from (sessionId, path).
- The phone number from the aggregator identifies the user. Unknown numbers get an account on their first apply; the name is asked later under My account (a sign-up first would break the 5-screen limit).
- SMS text ≤ 160 GSM-7 characters. No emojis (they force UCS-2 and halve the length).
- Test with scripted `text` sequences in `__tests__/flows.test.ts`.
