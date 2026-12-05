# Assessment 13 — API documentation

`docs/api/openapi.json` is an OpenAPI 3.1 route inventory for shipped Phases 4–11. Import the Postman collection separately. It is a manual reference, not a safe one-click runner. Request schemas are based on Zod validators, response envelopes are generic (endpoint-specific response schemas and examples still need contract tests). Validate actual routes and status codes against the local implementation. Document any local differences.

API versioning: business API `/api/v1`; health and readiness unversioned. Additive backwards-compatible changes stay in v1; breaking changes require v2, documented migration and deprecation policy. JWT bearer for protected requests; HttpOnly refresh cookie plus trusted Origin for refresh/logout; signed raw request for Resend webhook. Never expose internal service credentials to clients. FastAPI `/openapi.json` supplies its own independent contract.

Evidence: Swagger UI screenshot; imported collection; valid and invalid authentication; validation failure; tenant denial; stale version conflict; successful representative requests; versioning policy; OpenAPI validation output. Document actual response schema for every endpoint before claiming full completion.
