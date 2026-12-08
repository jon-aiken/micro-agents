# Micro Agents: food tracker first slice

Status: in progress, 8 December 2026. Owner: Jonathan. Demonstrator, not a health service.

## Outcome and journey
A person sends a meal photo from WhatsApp, receives an uncertain identification, corrects it, and later asks what they ate. The reply uses the corrected record and can offer general suggestions grounded in recorded meals. Show the source and uncertainty. Prioritise a real iPhone and Photon WhatsApp, with synthetic data until boundaries are verified.

## Domain v0.1
- Person: scoped owner, timezone and optionally user-stated allergies and preferences.
- Food event: occurred time if supplied, otherwise unknown; received time is separate. Status proposed, confirmed or corrected.
- Source: original image reference, sender message and time. Images in private object storage; do not expose public URLs.
- Assessment: candidate food items, portions and calorie range, unknowns and model/version; a proposal, not fact.
- Correction: user-authored replacement, time and previous value. Never overwrite the assessment.
- Conversation and optional memory: contextual records, distinct from the authoritative event.

Competency questions: What did I record today? What was guessed versus confirmed? Which source and correction support this meal? Does an identified ingredient possibly match a stated allergy? What patterns are supported by recorded meals?

## Architecture and authority
Photon channel -> authenticated incoming delivery -> trusted API on Render -> bounded LangChain/OpenAI workflow -> validated domain operations -> SurrealDB; private image storage. A future MCP adapter calls the same operations and receives server-resolved user scope. Agent-provided identifiers never grant access. Separate model interpretation from deterministic validation, ownership and state changes. No allergy-safe claims: hidden ingredients and cross-contact are unknown. Calories are rough ranges with assumptions; absent evidence means unknown. General suggestions are not diagnosis.

## Delivery and evidence
1. Domain, plan, MIT repository and local test harness.
2. Implement meal proposal, correction and scoped retrieval, with provenance, time distinction and restart persistence in SurrealDB. Add image persistence and model interpretation behind adapters.
3. Confirm the available Photon project/channel, webhook authentication, real image payloads, deduplication and reply semantics. Do not redirect or alter Brawn's existing demo. Provision separate tracker project/channel where available.
4. Integrate LangChain/OpenAI and deploy to Render with secrets outside source control. Demonstrate the actual iPhone photo -> proposal -> correction -> later recall. Record exactly what works.
5. Add MCP after core behaviour, then extract genuinely reusable capabilities for the next agent.

Acceptance: fictional photo plus message produces a labelled proposal; correction remains distinct from the original; a fresh session returns the corrected event; unknown food and quantities stay unknown; possible allergy match warns without a safe claim; messages remain isolated to their owner; repeated delivery does not duplicate events; a failed model or channel operation is visible and recoverable. Exercise real image, retry, storage, scope and channel on the deployed environment before calling it live.

## Open decisions and constraints
Photon Beta's shared WhatsApp line is observed in the separate Brawn Demo, with a delivered reply, but no food-tracker integration or inbound image test has been verified. Dedicated project/number availability and webhook details remain to be established. Choose hosted SurrealDB, private object storage and data lifecycle before real personal data. MCP transport and deployment are later decisions. A prototype is not production, nutritional, clinical or allergy-safety validation.

## Evidence update: 8 December 2026
A separate Food Tracker project was created in Jonathan's personal Photon organisation. The user paired their number; the dashboard shows an inbound WhatsApp text on the assigned shared line. The channel has not been connected to the agent and inbound image handling, outgoing replies, delivery retries and webhook authentication are unverified.

The SurrealDB JavaScript adapter is implemented and tested locally with SDK 2.2.2 and SurrealDB 4.0.1. Synthetic tests covered creation, duplicate delivery, correction provenance, cross-owner denial, reconnect and a concurrent-correction exercise; one corrected fixture survived a local server restart. The DB uses a schemaless table and privileged test credentials; authorization is enforced by trusted application methods, not tested database grants. Persistence in hosted infrastructure, backup, deletion, real images and production isolation remain unverified. The local tests do not prove a complete agent or deployed workflow.

## Integration progress
The dedicated Earth Free `micro-agents-food-tracker` instance was observed running in the EU after user approval. A 90-day Photon project key was created after approval with messages:read, project:read and project:write. The scoped database user and service credentials still require configuration. An experimental LangChain/OpenAI image-and-text workflow and Photon Socket.IO listener are implemented; tests use simulated messages and a local SurrealDB instance. Hosted DB connectivity, the OpenAI model call, real WhatsApp image payload, end-to-end reply, and recovery have not been verified. Base64 images currently reside in SurrealDB; retention, deletion and access policies are incomplete. Do not describe this as a live working tracker until the journey is tested.

## First real photo: 8 December 2026
Photon received a real WhatsApp image. The initial listener stopped because its first download reported an unsupported type; a later read returned JPEG. A manual retry analysed the image and persisted its bytes and a proposed food event. The initial response failed with `SPACE_NOT_SENDABLE` because threaded replies were unsupported for that space. After explicit approval, the saved draft was sent as a plain message and Photon reported it delivered. The listener was restarted with the corrected send format and a bounded retry for temporarily unavailable or generic-type attachments. Automatic recovery, another photo and an end-to-end correction and recall are still unverified.

## Free hosted webhook cutover
On 8 December 2026 the separate `micro-agents-food-tracker` Render Free web service deployed successfully. Its `/health` returned 200; a synthetic invalid signature returned 401 and a valid signed event from a non-allowlisted sender returned 204 without a reply. The Photon destination is enabled for `message.received` at the service URL; the local Socket.IO listener was stopped. A real Photon delivery, agent reply, stored record and cold-start retry still need verification. Render Free sleeps after inactivity and Photon delivery may be delayed; do not infer reliable wake-up without a live test.
