# Micro Agents

Small MIT-licensed agent prototypes built with the Grapha domain-led approach. The first is a food tracker designed for WhatsApp, Photon, LangChain, OpenAI and SurrealDB.

## Current status

The local food domain and a SurrealDB storage adapter are implemented. Synthetic integration tests used SurrealDB 4.0.1 and the JavaScript SDK 2.2.2. They verified correction provenance, duplicate deliveries, scoped operations and reconnect; a corrected fixture survived a local database restart. Photon Food Tracker is a separate project, and an inbound WhatsApp text was observed in its dashboard. No agent or photo processing is connected to that channel yet. The local tests do not establish production security or deployed readiness.

Run `npm install` and `npm test` with Node.js 22 or newer. The database test is skipped unless `TEST_SURREAL_URL`, `TEST_SURREAL_USER` and `TEST_SURREAL_PASS` are set. For integration testing, use an isolated SurrealDB server with a pre-created `food_test` namespace and `demo` database; never point these tests at personal data. The application adapter expects an existing namespace and database and a trusted server-side credential. It does not authenticate end users; caller scope must be resolved by the future authenticated messaging boundary. Its current tables are schemaless and lack database-level per-user policies. The local persistent test server and fixture credentials are not deployment settings.

See [the plan](docs/PLAN.md) for the journey, boundaries and acceptance criteria. Never commit credentials, private images or real health information.

## Experimental WhatsApp worker

`agents/food-tracker/src/worker.js` is an experimental single-worker Socket.IO integration. It restricts messages to one configured Photon sender and project; downloads supported JPEG, PNG or WebP attachments; stores a private image copy and meal proposal in SurrealDB; calls OpenAI through LangChain; and sends a reply with a stable Photon idempotency key. Text is interpreted against recent stored meals. Cursor and prepared replies are stored in SurrealDB. The worker stops on processing failures instead of advancing the cursor. Run only one worker per project; there is no distributed lease. Credentials and end-user identity are not yet provisioned automatically.

Copy `.env.example` to `.env`, fill in credentials and the authorized Photon user ID, then run `node --env-file=.env agents/food-tracker/src/worker.js`. The database user must be an editor scoped to the chosen database. The first subscription starts from Photon's current position, so start the worker before sending a new message. The application stores image bytes in the database as base64 for this early demo; retention, deletion and private object storage are not yet implemented. Do not run with real health data until you understand where the image and messages are sent and stored. Image payload formats, model behaviour, outgoing delivery, hosted database access and the complete phone journey remain unverified.

The worker also stores one explicitly user-stated goal, preference and allergy per person in the `user_memory` table. For this early version send `remember goal: ...`, `remember preference: ...`, or `remember allergy: ...`; send `what do you remember?` to see them, and `forget goal`, `forget preference`, or `forget allergy` to remove one. A new statement of the same kind replaces the prior one. This is application-owned memory in SurrealDB, not the separate SurrealDB Agent Memory service. It does not infer or automatically remember information from ordinary conversation. Allergy warnings cannot establish food is safe.

## Experimental free Render webhook service

`node agents/food-tracker/src/webhook-server.js` runs a signed Photon webhook receiver at `/webhooks/photon` and health check at `/health`. It stores accepted deliveries in SurrealDB before acknowledgement and retries pending jobs while the process is alive or after restart. Set `PHOTON_WEBHOOK_SECRET` to the destination's signing secret. Only a single instance is supported: concurrent instances, crash recovery and real cold-start delivery have not yet been verified. Render Free sleeps after inactivity; Photon retries failed deliveries, so the first message may be delayed. Test this behaviour before relying on it. Keep the existing Socket.IO worker stopped when the webhook is active to avoid competing responses.
