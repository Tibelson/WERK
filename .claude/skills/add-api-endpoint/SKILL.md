---
name: add-api-endpoint
description: Use when adding or changing a WERK REST endpoint. Contract-first - openapi.yaml, then module use case, then http route, then tests.
---

# Add or change an API endpoint

1. **Contract first.** Check `openapi.yaml` for the endpoint.
   - If it's missing and this session has a `WERK_LANE` set, add a request to `docs/requests.md` (method, path, request/response shape, why), then continue against a local stub.
   - If no lane is set: add it to `openapi.yaml` with request and response schemas, error responses (`400`, `401`, `403`, `404`, `409`) and an example.
2. **Find the owning module** with the table-ownership list in `.claude/rules/backend-modules.md`. Exactly one module owns the behaviour.
3. **Write the use case** in `modules/<name>/use-cases/<verb-noun>.ts`. Validate input with zod. Throw typed domain errors.
4. **Export it** from `modules/<name>/index.ts`.
5. **Add the route** in `channels/http/` that only parses the request, calls the use case and maps domain errors to HTTP codes. No business logic.
6. **Idempotency:** if the endpoint creates or changes state from a mobile client, require the `Idempotency-Key` header and use `shared/idempotency`.
7. **Tests:** one use-case unit test plus one http integration test. If it's reachable from USSD, add a flow test as well.
8. Run `npm test` and the `module-boundary-check` skill.
