# Feedback Box Build Plan

This is the implementation handoff for Feedback Box. It is written so another engineering agent can take over the repository, understand what already exists, and continue toward a production NaatiAce pilot without reconstructing the product decisions from chat history.

Read this document together with:

- [`README.md`](README.md) for local setup, architecture, API surface, and package examples.
- [`ROADMAP.md`](ROADMAP.md) for milestones, sequencing, and pilot exit criteria.
- [`.feedbackbox/config.yml`](.feedbackbox/config.yml) for host-repository build policy.
- [`AGENTS.md`](AGENTS.md) before changing Next.js code. This repository uses Next.js 16; read the relevant local documentation under `node_modules/next/dist/docs/` before implementation.

## 1. Product objective

Feedback Box turns a private user wish into one of six controlled outcomes:

1. `guidance`
2. `bug`
3. `low_risk_build`
4. `reviewed_build`
5. `spec_only`
6. `rejected`

For build-eligible requests, the system must produce a safe interactive preview, collect requester and engineer approval, merge through the customer's normal GitHub process, and enable the result only for the confirmed user, workspace, or cohort.

The primary product metric is:

> Confirmed, build-eligible wishes that become approved, merged, correctly targeted features.

## 2. Non-negotiable design rules

- Maintain one shared customer codebase. Never create or maintain per-user repository forks.
- Requests are private by default. The operator may see tenant-scoped details; other users may not.
- Similar requests reuse one `Feature`, its implementation, and its evidence. They must not trigger duplicate code generation.
- A host identity token contains opaque project/user/workspace identifiers and allowlisted traits. Never forward NaatiAce session cookies.
- Persist every AI or code-agent invocation before execution.
- Never put production secrets, customer data, voice recordings, GitHub credentials, or model credentials in a sandbox.
- Treat request text, repository files, screenshots, and model output as untrusted input.
- Requester approval confirms intent. Only an authorized engineer may approve generation for medium-risk work or merge a PR.
- Flags are stable, server-evaluated, default-off, and fail closed.
- Removing a host user or workspace disables its targets immediately.
- Auth, billing, entitlements, scoring/rubrics, migrations, privacy/recording systems, destructive data work, repository workflows, and permissions remain protected from autonomous edits.
- NaatiAce study mode may receive personal controls. Mock-exam timing and repeat limits must remain authentic.
- A Feedback Box outage must not break NaatiAce practice, scoring, login, billing, or navigation.

## 3. Current repository baseline

Status as of 2026-08-18:

| Area                                   | Status                                                | Evidence and remaining work                                                                           |
| -------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Local NaatiAce demo                    | Implemented and browser-verified                      | `src/app/demo/naatiace`, local short-lived host token, seeded acceptance cases                        |
| React widget SDK                       | Implemented                                           | `packages/react`; lazy widget, capture/masking, history, contracts, preview decisions                 |
| Server SDK                             | Implemented                                           | `packages/server`; host JWT signing/verification and webhook signatures                               |
| Core policy and state machine          | Implemented and unit-tested                           | `packages/core`; classification, protected categories, redaction, transitions, targeting              |
| Request APIs and SSE                   | Implemented                                           | `src/app/v1/requests`, attachment handshake, requester-safe details                                   |
| Operator dashboard and RBAC gates      | Implemented locally                                   | `src/components/dashboard`; production Clerk configuration still needs live verification              |
| Database model                         | Implemented                                           | Drizzle schema and migration cover tenant records, vectors, builds, usage, deployment, and audit data |
| Persistent repository                  | Implemented, not live-tested                          | Neon-backed adapter exists; provision and exercise a real staging database                            |
| Semantic clustering                    | Implemented                                           | AI Gateway embeddings with pgvector plus lexical fallback                                             |
| Durable workflow                       | Implemented and compiled                              | One generated workflow with clarification/build/approval/merge/deployment waits                       |
| Code-agent adapters                    | Implemented                                           | Claude primary, one repair, Codex fallback, simulator for demo mode                                   |
| Sandbox validation                     | Implemented                                           | Requires real private staged repository archive and Vercel Sandbox credentials                        |
| GitHub and Vercel integration          | Implemented, not credential-tested                    | Configure selected-repository GitHub App and signed staging webhooks                                  |
| Reusable feature path                  | Implemented and browser-verified                      | Existing preview/PR evidence is linked with zero new agent attempts and no duplicate target           |
| Feature flags and targets              | Implemented behind adapter                            | Connect and verify the flag evaluator inside the actual NaatiAce runtime                              |
| Retention                              | Partially operationalized                             | Daily 30-day context/artifact and 90-day log cleanup exists; verify one-year retirement purge policy  |
| Automated tests                        | 37 unit/integration and 2 browser smoke tests passing | Expand credential-backed staging integration and full lifecycle browser E2E                           |
| Production deployment                  | Not performed                                         | Provision services, deploy staging, then run the complete pilot acceptance suite                      |
| Actual NaatiAce repository integration | Not performed in this workspace                       | Connect separately; this repository must remain the control plane                                     |

Do not rewrite working local flows merely because external services are not configured. Replace demo boundaries one at a time and keep the demo usable throughout production wiring.

## 4. Architecture and ownership

```mermaid
flowchart TB
  subgraph Host["NaatiAce host application"]
    HT["Server token endpoint"]
    HW["Lazy Wish widget"]
    HF["Server-side flag evaluation"]
  end

  subgraph Control["Feedback Box control plane"]
    API["Requester and operator APIs"]
    POL["Policy + immutable contracts"]
    WF["Durable lifecycle workflow"]
    DASH["Operator dashboard"]
  end

  subgraph Data["Tenant-scoped persistence"]
    PG["Neon Postgres + pgvector"]
    REDIS["Upstash rate limits + idempotency"]
    BLOB["Private Blob artifacts"]
  end

  subgraph Build["Trusted build boundary"]
    AI["AI Gateway"]
    AGENT["Claude → repair → Codex"]
    SANDBOX["Vercel Sandbox"]
    GH["Selected-repository GitHub App"]
    PREVIEW["Vercel preview"]
  end

  HT --> HW --> API
  API --> POL --> WF
  DASH --> WF
  API --> PG
  API --> REDIS
  API --> BLOB
  WF --> AI
  WF --> AGENT --> SANDBOX
  SANDBOX --> GH --> PREVIEW
  PREVIEW --> WF
  WF --> HF
```

### Repository map

| Path                       | Responsibility                                                     |
| -------------------------- | ------------------------------------------------------------------ |
| `packages/core`            | Shared types, schemas, policy, state machine, redaction, targeting |
| `packages/react`           | Host-facing widget and requester experience                        |
| `packages/server`          | Host identity tokens and webhook cryptography                      |
| `src/app/v1`               | Public requester API, attachments, and signed webhooks             |
| `src/app/api/operator`     | Clerk-authorized operator API                                      |
| `src/components/dashboard` | SaaS operator interface                                            |
| `src/lib/store`            | Memory reference repository and Drizzle production adapter         |
| `src/lib/ai`               | Structured contract generation, persistence, and embeddings        |
| `src/lib/code-agents`      | Claude, Codex, and simulator adapters                              |
| `src/lib/sandbox`          | Isolated validation runner                                         |
| `src/lib/integrations`     | GitHub, Vercel, and flag adapters                                  |
| `src/workflows`            | Durable lifecycle orchestration and hook definitions               |
| `src/db` and `drizzle`     | Schema and migration artifacts                                     |
| `tests`                    | Policy, security, state, repository, rate-limit, and agent tests   |

## 5. Canonical request lifecycle

The normal build path is:

```text
clarifying
→ contract_ready
→ user_confirmed
→ building
→ validating
→ preview_ready
→ user_approved
→ team_review
→ merged
→ enabled
→ verified
→ closed
```

Supported branches include `revision_requested`, `failed`, `rejected`, and `spec_only`.

Do not add a transition directly in route code without first updating and testing `packages/core/src/state-machine.ts`. A webhook must be safe to deliver more than once. A repeated event must not move a request backward or create duplicate audit history.

## 6. Build sequence

Work through these stages in order. Each stage must leave the repository testable and demo mode operational.

### Stage 0 — Takeover and baseline

Tasks:

- Read `AGENTS.md`, `README.md`, this plan, the roadmap, and the relevant local Next.js 16 documentation.
- Copy `.env.example` to `.env.local`; keep demo mode enabled.
- Run the complete quality gate before editing.
- Open `/demo/naatiace` and `/dashboard`; exercise one seeded request.
- Record any difference between this document and the current code before changing architecture.

Commands:

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run format:check
npm run build
npm run dev
```

Exit criteria:

- All existing checks pass.
- The demo widget and dashboard load without a Next.js error overlay or browser-console errors.
- No unrelated user changes are overwritten.

### Stage 1 — Connected staging foundation

Tasks:

- Create separate development/staging resources for Clerk, Neon, Upstash, private Blob, AI Gateway, Vercel Workflow, Sandbox, Flags, and Vercel hosting.
- Apply the Drizzle migration and verify the `vector` extension and HNSW cluster index.
- Configure a Clerk organization and verify all four roles: `owner`, `admin`, `reviewer`, and `viewer`.
- Verify tenant boundaries with two staging organizations and two projects.
- Exercise Redis-backed daily wish limits, active-build limits, nonce/idempotency behavior, and retry behavior.
- Upload, retrieve, and expire a private capture. Confirm that its path contains no raw host user identifier.
- Configure `CRON_SECRET` and run the retention endpoint in staging.
- Add structured runtime logs and correlation IDs for request, workflow, build, webhook delivery, and feature IDs.

Exit criteria:

- Persistent mode survives application restarts.
- Cross-tenant and cross-requester reads fail.
- A viewer cannot approve; a reviewer cannot perform admin-only targeting actions.
- No secret or raw host identity appears in logs, URLs, Blob paths, or requester responses.
- The daily retention job reports successful context/artifact/log cleanup.

### Stage 2 — NaatiAce host integration

Tasks in the separate NaatiAce repository:

- Add a server-only endpoint that signs a five-minute host identity token with project, user, optional workspace, nonce, and allowlisted traits.
- Mount `FeedbackBoxProvider` and `WishButton` inside the authenticated shell.
- Lazy-load the widget and verify that network or SDK failure never blocks the host UI.
- Define the exact allowlist for route, application version, language, plan, selected element, and recent product events.
- Do not enable continuous replay or voice recording.
- Implement on-demand screenshot masking before upload.
- Add the server-side flag adapter and evaluate `fb_<feature_id>` against user/workspace entities with default-off fallback.
- Emit signed host-removal notifications for users and workspaces.
- Add `.feedbackbox/config.yml` to the NaatiAce repository and replace example commands/paths with its actual commands and protected surfaces.

Exit criteria:

- A signed-in learner can submit and revisit only their own wishes.
- An expired, malformed, wrong-audience, or replayed token is rejected.
- Widget failure does not change practice, login, billing, or scoring behavior.
- Removing a learner or workspace immediately restores standard behavior.

### Stage 3 — Real request and contract loop

Tasks:

- Exercise AI Gateway contract generation with real staging calls and persisted invocation records.
- Validate structured output against the existing Zod schemas; never accept unstructured model text as a contract.
- Confirm that no more than three focused follow-up questions are produced.
- Verify immutable contract versioning and fingerprints under concurrent updates.
- Compare embedding clusters against the lexical fallback and tune only with a labeled NaatiAce dataset.
- Add prompt-injection fixtures from request text, screenshot OCR text, selected-element metadata, and repository content.
- Confirm deterministic policy precedence over model classification for protected and rejected categories.

Exit criteria:

- Seeded policy cases route identically with and without AI availability.
- Every model call has provider, model, purpose, prompt version, input hash, usage, cost, output/failure, and timestamps.
- A model outage degrades to a safe contract/specification path without dropping the request.

### Stage 4 — Real build and preview loop

Tasks:

- Register a GitHub App on selected repositories only. Grant contents/PR write and metadata/check read; do not grant merge, Actions write, secrets, administration, or workflow editing.
- Build the trusted repository-staging service. The sandbox receives a sanitized archive or staged checkout, never a GitHub token.
- Configure the provider broker for Claude and Codex. Do not expose provider credentials in child environments.
- Run Claude once, allow one resumable repair, then use Codex once as fallback. Stop after that and return the best specification plus failure evidence.
- Execute install/validation commands inside Vercel Sandbox with a synthetic tenant, time/cost limits, and controlled egress.
- Re-evaluate the returned patch against protected paths, dependency allowlist, file count, line count, and risk classification.
- Detect stale base SHAs and permit only one bounded regeneration.
- Push an accepted patch through the trusted control plane and create a draft PR.
- Correlate the resulting Vercel preview with the build and resume the workflow hook.
- Confirm reusable requests link an existing feature, preview, and PR with zero new agent attempts.

Exit criteria:

- Sandbox processes cannot read control-plane, GitHub, model, or production database credentials.
- A secret-access, network-egress, protected-path, oversized-patch, or disallowed-dependency attempt fails closed.
- Commands, exit codes, patch manifest, preview instructions, risk notes, usage, and cost appear in operator evidence.
- A valid patch creates one draft PR and one preview; it never merges automatically.

### Stage 5 — Release and targeting loop

Tasks:

- Verify requester preview decisions and engineering approvals across workflow restarts.
- Exercise the implemented webhook claim/completion/retry lease against real provider redeliveries and verify `processedAt` evidence.
- Verify GitHub merge/check and Vercel preview/production signatures with rotated secrets.
- Persist preview and production deployments and correlate them with build, feature, commit, environment, and URL.
- Enable targets only after the relevant requester/engineer approvals and successful production deployment.
- Test per-target conflicts so one conflicting target does not disable unrelated safe targets.
- Verify kill, restore, disable, core promotion, user removal, and workspace removal.
- Track seven-day usage through host-side events without exposing raw learner behavior.
- Generate a team-approved repair proposal when linked CI later breaks; never silently modify production.

Exit criteria:

- Replayed or out-of-order webhooks cause no duplicate transition, PR, target, or audit event.
- A feature never leaks to a user or workspace outside its confirmed scope.
- Kill switch and entity removal restore the default experience immediately.
- The request reaches `enabled` only when merge, deployment, conflict, and target checks all pass.

### Stage 6 — Pilot hardening and launch

Tasks:

- Add automated browser E2E for the complete requester and operator flows.
- Add staging integration tests for Clerk, Neon, Redis, Blob, GitHub App permissions, Vercel webhooks, Workflow pause/resume, Sandbox isolation, and Flags.
- Run threat-model and abuse cases: prompt injection, tenant-ID substitution, replay, SSRF, archive traversal, malicious patches, dependency confusion, secret extraction, and denial-of-wallet.
- Verify accessibility, keyboard navigation, reduced motion, mobile layout, localization, and screenshot masking.
- Create operational alerts for workflow failures, webhook backlog, fallback rate, spend, preview latency, cross-tenant denial, and target conflicts.
- Seed the pilot scenarios and invite a small cohort across languages and free/paid states.
- Document incident response, kill-switch ownership, support escalation, and data-deletion procedures.

Exit criteria:

- Every seeded scenario routes correctly with zero feature leakage.
- At least 20 organic wishes and 10 confirmed build-eligible contracts are collected.
- At least five valid previews and three merged targeted features are produced.
- Median confirmed-request-to-preview is under one working day.
- There are zero unauthorized production changes, privacy incidents, or cross-user/workspace exposures.

## 7. Test matrix

Every change should be tested at the lowest useful layer and at the boundary it affects.

| Layer       | Required coverage                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| Unit        | Policy precedence, schemas, redaction, target equality, state transitions, patch limits               |
| Repository  | Tenant scoping, contract versions, build capacity, attempt persistence, idempotency, feature reuse    |
| API         | Token claims, role authorization, validation errors, requester-safe serialization, SSE resume         |
| Workflow    | Pause/resume, duplicate hook tokens, retries, repair/fallback cap, stale base, terminal specification |
| Integration | Neon, Redis, Blob, AI Gateway, Sandbox, GitHub, Vercel, Flags, signed host removal                    |
| Browser E2E | New wish, clarification, confirm, preview, revision, approval, review, targeting, history             |
| Security    | Prompt injection, archive traversal, secret access, egress, cross-tenant access, replay, spend limits |
| Resilience  | AI outage, SDK outage, webhook delay, preview failure, CI failure, branch drift, control-plane outage |

The minimum pre-merge quality gate is:

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run format:check
npm run build
```

When a dev server is started, also perform a browser verification of the changed user story and inspect the browser console and Next.js error overlay.

## 8. Production configuration checklist

Use `.env.example` as the inventory. Do not commit secrets.

- [ ] Demo mode disabled in staging and production.
- [ ] Distinct host identity and webhook secrets per environment.
- [ ] Clerk publishable/secret keys and NaatiAce organization ID.
- [ ] Neon connection with pgvector migration applied.
- [ ] Upstash REST URL/token.
- [ ] Private Blob token.
- [ ] Vercel OIDC/team/project/token configuration.
- [ ] Flags SDK configuration and secret.
- [ ] AI Gateway key and approved contract/embedding models.
- [ ] Code-agent broker URL/key and approved Claude/Codex models.
- [ ] Isolated agent workspace and private repository archive configuration.
- [ ] GitHub App ID/private key/installation/repository/default branch.
- [ ] GitHub, Vercel, host-notification, and retention cron secrets.
- [ ] Budget, timeout, rate-limit, retention, and alert thresholds reviewed.

## 9. Priority gaps for the next agent

Address these before adding new product surface:

### P0 — Required for a real pilot

- Provision and validate the full staging environment.
- Integrate the widget, token endpoint, flag adapter, and removal webhook into the actual NaatiAce repository.
- Exercise the complete build loop against a selected NaatiAce test branch.
- Expand the browser smoke suite into automated end-to-end tests for the complete critical lifecycle.
- Credential-test the implemented webhook claim/completion/retry semantics.
- Run the security and tenant-isolation test matrix.

### P1 — Required before expanding the cohort

- Add operational dashboards, tracing, alerts, and cost controls.
- Implement and verify one-year post-retirement lifecycle cleanup.
- Add host-side seven-day feature-usage reporting.
- Add localization and accessibility regression coverage.
- Formalize incident response, support, and feature rollback runbooks.

### P2 — Deliberately after the NaatiAce pilot

- Self-service SaaS onboarding.
- Customer billing and metered plans.
- Additional frameworks, Git providers, or deployment providers.
- Public request boards, voting, or marketplace features.
- Fully autonomous merge or production modification.

## 10. Definition of done for each task

A task is complete only when:

- The behavior is implemented without weakening any invariant in section 2.
- Persistent and demo modes continue to satisfy the same public contract.
- Tenant and role checks are enforced server-side.
- Failures are explicit, bounded, persisted, and visible to the correct audience.
- New data has ownership, retention, and audit behavior.
- Relevant unit/integration/E2E tests pass.
- The full quality gate passes.
- `README.md`, this build plan, or the roadmap is updated if architecture, setup, milestones, or known gaps changed.
- No production credentials or external side effects are introduced without explicit authorization.

## 11. Agent handoff protocol

For each continuation:

1. State the milestone and acceptance criterion being addressed.
2. Inspect the existing implementation before proposing replacement code.
3. Read the relevant local Next.js documentation before touching framework code.
4. Make the smallest coherent change that advances the milestone.
5. Preserve demo mode and unrelated user changes.
6. Verify the complete affected story, not only the changed function.
7. Record remaining risk and the next recommended task in the final handoff.

The next recommended starting point is **Roadmap R1: Connected staging**.
