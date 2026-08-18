# NaatiAce staging pipeline

This runbook connects the Wishcraft staging control plane to NaatiAce without
changing the NaatiAce default branch. Wishcraft can create a generated branch
and a draft pull request. It cannot merge that pull request, edit repository
settings, change Actions workflows, or read repository secrets.

## Live boundaries

- Wishcraft staging: `https://wishcraft-control-staging.vercel.app`
- Supabase project: `wishcraft-staging` in Sydney
- GitHub repository: `gorock007/Naatiace`
- Default branch: `main`
- Operator tenant: the single configured NaatiAce Clerk organization
- Data mode during the auth rollout: persistent staging database with the host,
  agent, preview, and targeting integrations still in demo mode

## Pipeline

1. A signed NaatiAce host request creates a tenant-scoped wish.
2. An authenticated operator reviews and approves an immutable contract.
3. The build workflow stages an isolated NaatiAce checkout and runs the code
   agent with no GitHub, database, or production credentials.
4. Vercel Sandbox validates the returned patch against commands and policy.
5. The trusted Wishcraft control plane mints a one-hour GitHub App token scoped
   to only `Naatiace` and the approved repository permissions.
6. Wishcraft writes the accepted patch to a `feedback-box/*` branch and opens a
   draft pull request against `main`.
7. Vercel builds a preview. An authorized engineer reviews and merges manually;
   signed GitHub and Vercel webhooks move the wish through release and targeting.

## 1. Clerk operator access

Install Clerk on the `wishcraft-control-staging` Vercel project for the
Production environment. In Clerk:

1. Create an organization named `NaatiAce`.
2. Invite only approved Wishcraft operators.
3. Disable unrestricted public sign-up for this control plane.
4. Use Clerk's default roles for the first staging pass:
   - `org:admin` maps to Wishcraft `admin`.
   - `org:member` maps to Wishcraft `viewer`.
5. Add `org:reviewer`, `org:viewer`, and `org:owner` only when the Clerk plan and
   pilot access model require those custom roles.

Set these Vercel Production variables together; partial configuration fails the
health check:

```text
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
CLERK_SECRET_KEY
CLERK_NAATIACE_ORGANIZATION_ID
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
```

The dashboard redirects signed-out users to `/sign-in`. A signed-in user with
no active organization is sent to `/select-organization`. Operator APIs return
401 for no session and 403 for the wrong organization or an insufficient role.

## 2. Selected-repository GitHub App

Register a GitHub App named `Wishcraft NaatiAce Staging` under the account that
owns `gorock007/Naatiace`.

Use:

```text
Homepage URL: https://wishcraft-control-staging.vercel.app
Webhook URL:  https://wishcraft-control-staging.vercel.app/v1/webhooks/github
```

Grant only these repository permissions:

- Contents: Read and write
- Pull requests: Read and write
- Checks: Read-only
- Metadata: Read-only

Subscribe only to `Pull request` and `Check suite` events. Install the App on
**only** `gorock007/Naatiace`, generate one private key, and place these values
in Vercel Production environment variables:

```text
GITHUB_APP_ID
GITHUB_APP_PRIVATE_KEY
GITHUB_INSTALLATION_ID
GITHUB_REPOSITORY=gorock007/Naatiace
GITHUB_DEFAULT_BRANCH=main
GITHUB_WEBHOOK_SECRET
```

Never commit or paste the private key or webhook secret into tracked files.
Wishcraft further narrows every installation token to the configured repository
and permission set even when the App installation is later expanded.

## 3. Connected-build dependencies

Keep `FEEDBACKBOX_DEMO_MODE=true` until all of the following staging-only
resources are configured and verified:

- Upstash Redis for rate limits and delivery idempotency
- private Vercel Blob storage for captures and artifacts
- AI Gateway or deployment OIDC for contract and clustering calls
- the code-agent broker and an isolated repository archive/workspace
- Vercel Workflow and Sandbox
- Vercel project token and signed deployment webhook
- Flags configuration, host notification secret, and retention cron secret

Switching demo mode off before this list is complete intentionally fails the
environment health check.

## Verification gates

- A signed-out dashboard visit reaches `/sign-in`.
- A user outside the configured NaatiAce organization cannot read operator data.
- Viewer/member can read; reviewer can make wish decisions; admin can manage
  feature targeting.
- A GitHub connection check reads the `main` head through the installation token.
- An approved test wish creates exactly one `feedback-box/*` branch and one draft
  PR in `gorock007/Naatiace`.
- NaatiAce `main` remains unchanged until an authorized engineer merges the PR.
- A valid GitHub signature is required before merge or CI events change state.
- A successful Vercel preview is correlated to the generated head commit before
  the build is presented as preview-ready.
