# Feedback Box

Feedback Box is a NaatiAce-first “wish-to-working-feature” control plane. A learner submits a private wish from inside the host product; Feedback Box turns it into a confirmed contract, routes it through policy, and either answers it, records a bug, safely generates a preview, reuses an existing feature, produces an engineering specification, or rejects it.

The implementation keeps one shared customer codebase. Personalization is represented by stable feature flags and user/workspace targets—never by per-user repository forks.

## Project handoff

- [`BUILD_PLAN.md`](BUILD_PLAN.md) is the implementation plan for an engineering agent taking over the repository.
- [`ROADMAP.md`](ROADMAP.md) defines the path from the current local reference implementation through connected staging, the NaatiAce pilot, and a future platform beta.

## Local pilot

Requirements: Node.js 22.13 or newer.

```bash
cp .env.example .env.local
npm install
npm run dev
```

The default environment runs entirely in pilot/demo mode with seeded NaatiAce data:

- Operator control plane: [http://localhost:3000/dashboard](http://localhost:3000/dashboard)
- NaatiAce integration: [http://localhost:3000/demo/naatiace](http://localhost:3000/demo/naatiace)

The demo uses an in-memory tenant, simulated repository patch evidence, local previews, and short-lived host tokens. It does not call Clerk, Neon, GitHub, Vercel, Claude, or Codex.

## System shape

```mermaid
flowchart LR
  U["NaatiAce learner"] --> W["Wish widget"]
  W --> A["Feedback Box API"]
  A --> C["Clarification + immutable contract"]
  C --> P{"Policy decision"}
  P -->|"guidance / bug / spec / reject"| D["Private history + operator inbox"]
  P -->|"build eligible"| F{"Reusable Feature exists?"}
  F -->|"yes"| T["Link preview + add approved target"]
  F -->|"no"| O["Durable build workflow"]
  O --> S["Isolated sandbox validation"]
  S --> G["Draft GitHub PR"]
  G --> V["Vercel preview"]
  V --> R["Requester + engineer approval"]
  R --> M["Merge + production deployment"]
  M --> T
  T --> X["Server-side default-off flag"]
```

The production path uses Clerk Organizations for operator RBAC, tenant-scoped Neon/Drizzle storage, pgvector clustering, private Vercel Blob captures, Upstash idempotency/rate limits, Vercel Workflow, Vercel Sandbox, AI Gateway, a selected-repository GitHub App, Vercel preview/deployment webhooks, and a Vercel Flags adapter.

## What is implemented

- NaatiAce-branded **Wish** widget with text requests, selected-element context, one-time screenshot capture and masking, allowlisted recent events, up to three clarification questions, resumable private history, contract confirmation, previews, revision requests, milestones, and a personal feature library.
- Immutable request contracts with target scope, examples, acceptance checks, constraints, risk, fulfillment type, fingerprint, and version history.
- Policy enforcement before generation and against returned patches. Auth, billing, entitlements, scoring/rubrics, migrations, privacy/recording systems, destructive work, subscription bypass, permission bypass, and cross-user access are protected.
- NaatiAce invariants that allow personal study-mode controls while preserving mock-exam timing and repeat rules.
- Durable generation, preview, human-review, merge, and deployment waits. Claude gets one repair cycle; Codex is the single fallback; failures end as an engineering-ready specification.
- Every AI or code-agent invocation is persisted before execution with provider, contract/prompt version, base SHA, budget, usage, cost, output, and structured failure evidence.
- Isolated sandbox validation using a synthetic tenant, capped runtime, no production credentials, and deny-by-default egress after the allowlisted install phase.
- Semantic request clusters and reusable `Feature` records. An existing feature links its prior preview/PR evidence and creates no code-agent attempt or duplicate target.
- Draft PR creation without placing GitHub credentials in a sandbox. The app requests only repository contents/PR write plus metadata/check read permissions.
- Stable `fb_<feature_id>` flags, server-side user/workspace/cohort/core targeting, default-off behavior, conflict detection, kill switches, promotion controls, and immediate disablement when a host user or workspace is removed.
- Operator dashboard with inbox, clusters, contracts, build evidence, approvals, targeting, feature lifecycle, policy summary, metrics, and audit history. Reviewer and admin actions are role-gated.
- Tenant-scoped PostgreSQL schema for organizations, projects, host entities, requests, contracts, context, messages, events, clusters, features, targets, builds, attempts, artifacts, approvals, deployments, usage, AI invocations, webhooks, and audit events.

## Host integration

Issue the identity token on the NaatiAce server. Never send NaatiAce cookies or a long-lived Feedback Box credential to the browser.

```ts
import { createHostIdentityToken } from "@feedbackbox/server";

const token = await createHostIdentityToken(
  {
    project: "project_naatiace",
    user: session.user.id,
    workspace: session.workspaceId,
    traits: { plan: session.plan, language: session.language },
    nonce: crypto.randomUUID(),
  },
  {
    secret: process.env.HOST_IDENTITY_SECRET!,
    expiresIn: "5m",
    allowedTraitKeys: ["plan", "language"],
  },
);
```

Mount the lazy client widget inside the authenticated product shell:

```tsx
import { FeedbackBoxProvider, WishButton } from "@feedbackbox/react";

<FeedbackBoxProvider
  token={token}
  apiBase="https://feedbackbox.example"
  productName="NaatiAce"
  brandName="Wish"
  context={() => ({
    route: window.location.pathname,
    appVersion: "2026.08",
    language: "English",
    plan: "paid",
  })}
>
  {children}
  <WishButton />
</FeedbackBoxProvider>;
```

The host repository policy is defined in [`.feedbackbox/config.yml`](.feedbackbox/config.yml): validation commands, protected paths, dependency allowlist, patch limits, safe/spec-only/rejected categories, the synthetic preview fixture, and flag settings.

## API

All requester endpoints require a short-lived bearer identity token. Operator endpoints require the active Clerk organization and role.

| Method     | Endpoint                             | Purpose                                                |
| ---------- | ------------------------------------ | ------------------------------------------------------ |
| `POST`     | `/v1/requests`                       | Create and classify a private wish                     |
| `POST`     | `/v1/requests/{id}/messages`         | Answer clarification or request a new contract version |
| `POST`     | `/v1/requests/{id}/confirm`          | Confirm the current immutable contract                 |
| `POST`     | `/v1/requests/{id}/preview-decision` | Approve, revise, or reject a preview                   |
| `GET`      | `/v1/requests/{id}`                  | Fetch requester-safe details                           |
| `GET`      | `/v1/requests/{id}/events`           | Resume status streaming with server-sent events        |
| `GET/POST` | `/v1/attachments/upload`             | Negotiate and authorize a private capture upload       |
| `POST`     | `/v1/webhooks/github`                | Signed, deduplicated merge/check events                |
| `POST`     | `/v1/webhooks/vercel`                | Signed preview and production deployment events        |
| `POST`     | `/v1/webhooks/host`                  | Signed host user/workspace removal events              |
| `GET`      | `/api/health`                        | Runtime configuration and database readiness           |

## Production setup

1. Copy [`.env.example`](.env.example) and provide Clerk, Neon, Upstash, Blob, Workflow/Sandbox, AI Gateway, broker, GitHub App, Vercel, Flags, and webhook credentials.
2. Set `NEXT_PUBLIC_FEEDBACKBOX_DEMO_MODE=false` and `FEEDBACKBOX_DEMO_MODE=false`.
3. Run `npm run db:migrate` against the tenant database. The migration enables pgvector.
4. Point `FEEDBACKBOX_AGENT_WORKSPACE` at a trusted, isolated staged checkout. It must not be this control-plane checkout.
5. Provide the trusted private repository archive and synthetic fixture used by Vercel Sandbox.
6. Install the GitHub App only on selected repositories and configure matching GitHub, Vercel, and host webhook secrets.
7. Deploy the control plane, then integrate the server and React packages into NaatiAce.

Connected mode fails startup validation when required service credentials are missing, example secrets are still present, or the agent workspace points at this control-plane checkout. Webhook deliveries use a five-minute processing lease and are only marked complete after the handler succeeds; failed and abandoned deliveries can be safely reclaimed.

Provider credentials are brokered by the control plane. Production secrets, live user data, customer voice, GitHub tokens, and model credentials are not passed into code-agent or sandbox environments.

## Verification

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run format:check
npm run build
```

The automated suite includes 37 unit/integration tests and two Chromium smoke tests. It covers request policy, protected categories, NaatiAce invariants, contract versioning, tenant and requester isolation, JWT/signature validation, redaction, rate limits, semantic clustering, feature reuse, targeting, state transitions, retryable webhook claims, idempotency, persisted attempts, agent fallback normalization, patch limits, secret filtering, removed-entity behavior, and the primary learner/operator pages.

GitHub Actions runs the complete quality and browser gates on pushes to `main` and on pull requests.

The seeded pilot covers personal themes/layout, reusable vocabulary filtering, study-mode audio controls, a microphone UI bug, protected scoring changes, bypass/cross-user rejection, kill switches, and host removal.

## Retention and ownership

Context snapshots and capture artifacts carry 30-day expiry metadata; build evidence is retained for 90 days; contracts, audit history, and feature lifecycle records are retained for one year after retirement. Blob objects stay private. Generated customer code remains in, and owned through, the customer repository.
