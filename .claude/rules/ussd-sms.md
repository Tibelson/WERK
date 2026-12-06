---
paths:
  - "backend/src/channels/ussd/**"
  - "backend/src/channels/sms/**"
---
# USSD & SMS rules

- The USSD handler is a **translator only**. It parses `text` (e.g. `"1*2*3*1"`), calls module use cases and renders a menu. No business rules.
- Reply format: `CON <menu>` to continue, `END <message>` to finish.
- Every rendered screen must be **≤ 160 characters**. Add a test that asserts this for each screen.
- At most 3 list items per page. `9.More 0.Back`.
- Always show job short codes (`J4821`). Send long details by SMS instead.
- Session state lives in Redis under `ussd:<sessionId>` with a short TTL. Never assume a session survives.
- The phone number from the aggregator identifies the user. Unknown numbers go through a 3-screen registration.
- SMS text ≤ 160 GSM-7 characters. No emojis (they force UCS-2 and halve the length).
- Test with scripted `text` sequences in `__tests__/flows.test.ts`.
