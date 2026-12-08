# Micro Agents

Small MIT-licensed agent prototypes built with the Grapha domain-led approach. The first is a food tracker designed for WhatsApp, Photon, LangChain, OpenAI and SurrealDB.

## Current status

The local food domain and a SurrealDB storage adapter are implemented. Synthetic integration tests used SurrealDB 4.0.1 and the JavaScript SDK 2.2.2. They verified correction provenance, duplicate deliveries, scoped operations and reconnect; a corrected fixture survived a local database restart. Photon Food Tracker is a separate project, and an inbound WhatsApp text was observed in its dashboard. No agent or photo processing is connected to that channel yet. The local tests do not establish production security or deployed readiness.

Run `npm install` and `npm test` with Node.js 22 or newer. The database test is skipped unless `TEST_SURREAL_URL`, `TEST_SURREAL_USER` and `TEST_SURREAL_PASS` are set. For integration testing, use an isolated SurrealDB server with a pre-created `food_test` namespace and `demo` database; never point these tests at personal data. The application adapter expects an existing namespace and database and a trusted server-side credential. It does not authenticate end users; caller scope must be resolved by the future authenticated messaging boundary. Its current tables are schemaless and lack database-level per-user policies. The local persistent test server and fixture credentials are not deployment settings.

See [the plan](docs/PLAN.md) for the journey, boundaries and acceptance criteria. Never commit credentials, private images or real health information.
