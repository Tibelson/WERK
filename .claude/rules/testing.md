---
paths:
  - "**/__tests__/**"
  - "**/*.test.ts"
  - "android/**/test/**"
  - "android/**/androidTest/**"
  - "ios/**/*Tests/**"
---
# Testing rules

These tests must always exist and pass:
1. **Slot limit:** accept N+1 applicants concurrently on a job with N slots → exactly N accepted.
2. **Idempotent sync:** send the same op twice → one row, identical responses.
3. **Offline apply:** client applies offline → reconnects → exactly one server application.
4. **USSD screen length:** every screen ≤ 160 chars.
5. **Payment mismatch:** poster says paid + worker says not paid → a `not_paid` report exists.

- Use seed data from `infra/seed/`. Don't invent ad-hoc fixtures for these core cases.
- Tests must not call real SMS, push or ID providers. Use the fakes in `shared/providers/fakes`.
