# Feedback Box Roadmap

This roadmap turns the current local reference implementation into a safe NaatiAce pilot and then, only after pilot evidence, into a reusable SaaS platform.

The detailed task breakdown and engineering acceptance criteria live in [`BUILD_PLAN.md`](BUILD_PLAN.md).

## Roadmap principles

- Prove the full lifecycle with NaatiAce before building generalized onboarding or billing.
- Prefer safety, targeting correctness, and evidence quality over request volume.
- Keep the requester experience simple while preserving explicit human authority.
- Promote reusable features rather than generating repeated personalized patches.
- Advance a milestone only when its exit criteria are met; calendar dates do not override safety gates.

## R0 — Local reference implementation

**Status:** Complete

Outcome:

- A working local control-plane demo demonstrates the complete product model.

Delivered:

- NaatiAce Wish widget and requester history.
- Clarification, immutable contracts, policy routing, and seeded safety cases.
- Operator inbox, clusters, evidence, approvals, targeting, policies, metrics, and audit history.
- Memory and Drizzle repositories with the complete tenant data model.
- Claude/repair/Codex adapters, simulator, durable workflow, Sandbox runner, GitHub/Vercel/Flags adapters.
- Reusable-feature flow with zero duplicate generation.
- Thirty-seven unit/integration tests, two Chromium smoke tests, and a passing production build.

Exit evidence:

- Local request → contract → reused/generated preview → requester approval → engineering review flow passes.
- Protected scoring becomes spec-only.
- Subscription bypass and cross-user access are rejected.
- Study-mode controls preserve mock-exam rules.

## R1 — Connected staging

**Status:** Next

Objective:

- Replace demo boundaries with isolated staging services while keeping the same product behavior.

Scope:

- Provision Clerk, Neon/pgvector, Upstash, private Blob, AI Gateway, Workflow, Sandbox, Flags, and Vercel staging.
- Apply migrations and verify multi-tenant persistence.
- Configure a selected-repository GitHub App against a test repository or protected NaatiAce test branch.
- Exercise signed GitHub, Vercel, and host-removal webhooks.
- Add structured logs, correlation IDs, deployment records, cost attribution, and retention monitoring.
- Credential-test the implemented webhook claim/completion/retry lease and failure recovery.
- Add credential-backed integration tests.

Exit criteria:

- A wish survives application and workflow restarts.
- Real AI contract generation and embeddings are persisted and metered.
- A safe test request produces a real sandbox-validated draft PR and Vercel preview.
- Duplicate and out-of-order webhooks remain idempotent.
- Two staging tenants cannot access or target one another's data.

## R2 — NaatiAce integration and internal dogfood

**Status:** Planned

Objective:

- Run Feedback Box inside the actual NaatiAce application for internal accounts only.

Scope:

- Add the server token endpoint and lazy Wish widget to NaatiAce.
- Finalize the context/event allowlist and screenshot masking experience.
- Add the server-side feature flag adapter and kill switch.
- Add signed user/workspace removal notifications.
- Replace the example `.feedbackbox/config.yml` values with actual NaatiAce commands, protected paths, and synthetic fixture.
- Run builds only against a dedicated test branch and synthetic tenant.
- Add automated browser E2E spanning NaatiAce → Feedback Box → preview → operator review.

Exit criteria:

- Internal learners can submit and revisit only their own wishes.
- Widget or control-plane failure does not affect NaatiAce core behavior.
- Personal flags affect only the intended test identity.
- Study-mode controls never alter mock-exam timing or repeat rules.
- Host removal and the kill switch restore default behavior immediately.

## R3 — Invite-only NaatiAce pilot

**Status:** Planned

Objective:

- Validate that real wishes can become useful, correctly targeted features under controlled operational limits.

Pilot limits:

- Invite-only learners across several languages and free/paid states.
- Three wishes per user per day.
- One active build per user.
- No self-service onboarding or user billing.
- No autonomous high-risk changes or automatic merge.

Scope:

- Seed and re-run all representative acceptance scenarios.
- Establish review rotation, incident response, spend caps, and support escalation.
- Monitor preview latency, agent fallback, sandbox failures, cost, merge rate, feature usage, and target conflicts.
- Interview requesters after preview and seven days after enablement.
- Review every generated PR and every target change during the pilot.

Exit criteria:

- All seeded scenarios route correctly with zero feature leakage.
- At least 20 organic wishes are submitted.
- At least 10 confirmed contracts are build eligible.
- At least five valid interactive previews are produced.
- At least three targeted features are merged.
- Median confirmed-request-to-preview is under one working day.
- Zero unauthorized production changes, privacy incidents, or cross-user/workspace exposure.

## R4 — Reliability and controlled expansion

**Status:** Planned after R3 evidence

Objective:

- Expand the NaatiAce cohort without increasing operational or privacy risk.

Scope:

- Resolve the dominant pilot failure modes and false classifications.
- Tune cluster reuse from labeled pilot data.
- Add dashboards and alerts for lifecycle latency, webhook backlog, spend, fallback, stale branches, conflicts, and kill-switch events.
- Add accessibility and localization regression suites.
- Automate one-year post-retirement cleanup and customer data-deletion workflows.
- Add team-approved repair proposals for post-merge CI regressions.
- Define service objectives and operational ownership.

Exit criteria:

- Pilot error budgets and response procedures are documented and met.
- Feature targeting and removal tests pass continuously in staging.
- Cost per merged feature is within the agreed operating threshold.
- Seven-day usage and requester helpfulness justify continued investment.
- Support and engineering can operate the system without its original builder.

## R5 — Feedback Box platform beta

**Status:** Future

Objective:

- Turn the proven NaatiAce system into a supported multi-customer platform.

Scope:

- Guided customer/project onboarding.
- Per-project policy editor and repository validation.
- GitHub App installation flow and environment health checks.
- Usage plans, customer billing, quotas, and spend controls.
- Customer-specific model, flag, retention, and approval policies.
- Cross-project operational tooling without cross-tenant data exposure.
- Versioned and publishable `@feedbackbox/react` and `@feedbackbox/server` packages.

Exit criteria:

- A second SaaS customer completes onboarding without NaatiAce-specific code changes in the control plane.
- Tenant isolation, deletion, billing, and support processes pass external review.
- Customer repositories and artifacts have clear ownership and export paths.
- Platform usage remains bounded by per-project policy and budget.

## R6 — Ecosystem expansion

**Status:** Deliberately deferred

Potential work, only after platform beta:

- Additional frontend frameworks.
- Additional Git and deployment providers.
- Customer-selected code agents.
- Reusable feature catalogs and deliberate core-product promotion workflows.
- Aggregated, privacy-preserving product insights.

Explicitly excluded:

- Public exposure of private requests.
- Per-user repository forks.
- Model access to production secrets or live user data.
- Automatic merging or unsupervised production repairs.
- Requests that bypass subscriptions, permissions, exam constraints, or tenant boundaries.

## Critical path

```mermaid
flowchart LR
  R0["R0 Local reference"] --> R1["R1 Connected staging"]
  R1 --> R2["R2 NaatiAce dogfood"]
  R2 --> R3["R3 Invite-only pilot"]
  R3 --> R4["R4 Reliability + expansion"]
  R4 --> R5["R5 Platform beta"]
  R5 --> R6["R6 Ecosystem"]
```

The critical path is staging infrastructure → NaatiAce host integration → real sandbox/PR/preview loop → targeting verification → invite-only pilot. General onboarding and billing do not belong on this path.

## Metrics reviewed at every milestone

### Outcome

- Confirmed build-eligible contracts.
- Valid previews.
- Preview approval rate.
- PR merge rate.
- Correctly enabled targeted features.
- Seven-day feature usage.
- Requester-reported helpfulness.

### Speed

- Request-to-contract time.
- Confirmed-contract-to-preview time.
- Preview-to-engineering-decision time.
- Merge-to-target-enabled time.

### Safety and quality

- Cross-user or cross-workspace exposure: target is always zero.
- Unauthorized production changes: target is always zero.
- Privacy/security incidents: target is always zero.
- Policy false-negative and false-positive rates.
- Sandbox and CI failure rates.
- Feature conflict and kill-switch rates.

### Cost and reliability

- Cost per confirmed contract, preview, and merged feature.
- Claude repair rate and Codex fallback rate.
- Workflow retry and terminal failure rates.
- Webhook delay/backlog.
- Stale-base regeneration rate.

## Decision gates

At the end of each milestone, make an explicit proceed/hold/stop decision:

- **Proceed** when exit criteria pass and safety metrics remain clean.
- **Hold** when the product is useful but reliability, cost, or operations need correction.
- **Stop or narrow scope** when feature leakage, unauthorized changes, or unacceptable privacy risk appears.

Do not compensate for a failed gate by increasing autonomy or widening the pilot cohort.
