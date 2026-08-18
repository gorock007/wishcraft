CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TABLE "ai_invocations" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text,
	"purpose" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_hash" text NOT NULL,
	"status" text NOT NULL,
	"persisted_before_execution" boolean NOT NULL,
	"usage" jsonb,
	"estimated_cost_usd_micros" bigint,
	"output" jsonb,
	"failure_code" text,
	"failure_message" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"build_id" text,
	"stage" text NOT NULL,
	"decision" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_role" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "artifacts" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"build_id" text,
	"kind" text NOT NULL,
	"storage_key" text NOT NULL,
	"private" boolean DEFAULT true NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "build_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"build_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"provider" text NOT NULL,
	"prompt_version" text NOT NULL,
	"contract_id" text NOT NULL,
	"base_commit" text NOT NULL,
	"status" text NOT NULL,
	"budget_usd_cents" integer NOT NULL,
	"sandbox_budget_minutes" integer NOT NULL,
	"persisted_before_execution" boolean NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"usage" jsonb,
	"cost_usd_micros" bigint,
	"output" jsonb,
	"failure_code" text,
	"failure_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "build_commands" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"attempt_id" text NOT NULL,
	"evidence" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "builds" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"feature_id" text,
	"status" text NOT NULL,
	"base_commit" text NOT NULL,
	"head_commit" text,
	"attempt_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"patch_manifest" jsonb,
	"preview_url" text,
	"pull_request_url" text,
	"pull_request_number" integer,
	"stale_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "context_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"host_user_id" text NOT NULL,
	"route" text NOT NULL,
	"app_version" text NOT NULL,
	"language" text NOT NULL,
	"plan" text NOT NULL,
	"selected_element" jsonb,
	"attachment_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"recent_events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contract_versions" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"version" integer NOT NULL,
	"problem" text NOT NULL,
	"desired_behavior" text NOT NULL,
	"target_scope" jsonb NOT NULL,
	"examples" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"acceptance_checks" jsonb NOT NULL,
	"constraints" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"risk" text NOT NULL,
	"risk_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fulfillment" text NOT NULL,
	"fingerprint" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deployments" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"feature_id" text,
	"build_id" text NOT NULL,
	"provider_deployment_id" text NOT NULL,
	"environment" text NOT NULL,
	"status" text NOT NULL,
	"url" text,
	"commit_sha" text,
	"deployed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feature_targets" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"feature_id" text NOT NULL,
	"scope" jsonb NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"disabled_reason" text,
	"last_evaluation" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "features" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"status" text NOT NULL,
	"source_request_ids" jsonb NOT NULL,
	"pull_request_url" text,
	"deployment_id" text,
	"files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tests" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"target_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"seven_day_active_users" integer DEFAULT 0 NOT NULL,
	"killed_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_users" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"external_id" text NOT NULL,
	"workspace_id" text,
	"traits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "host_workspaces" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"external_id" text NOT NULL,
	"display_name" text,
	"active" boolean DEFAULT true NOT NULL,
	"removed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"clerk_organization_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug"),
	CONSTRAINT "organizations_clerk_organization_id_unique" UNIQUE("clerk_organization_id")
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"clerk_user_id" text NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"opaque_key" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"host_name" text NOT NULL,
	"repository" text,
	"default_branch" text DEFAULT 'main' NOT NULL,
	"daily_wish_limit" integer DEFAULT 3 NOT NULL,
	"active_build_limit" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_opaque_key_unique" UNIQUE("opaque_key")
);
--> statement-breakpoint
CREATE TABLE "request_clusters" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"label" text NOT NULL,
	"summary" text NOT NULL,
	"embedding" vector(1536),
	"request_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reusable_feature_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_events" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"label" text NOT NULL,
	"detail" text,
	"actor_type" text NOT NULL,
	"actor_id" text,
	"idempotency_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text NOT NULL,
	"role" text NOT NULL,
	"body" text NOT NULL,
	"visible_to_requester" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requests" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"source" text NOT NULL,
	"host_user_id" text NOT NULL,
	"host_workspace_id" text,
	"title" text NOT NULL,
	"initial_prompt" text NOT NULL,
	"summary" text NOT NULL,
	"status" text NOT NULL,
	"fulfillment" text NOT NULL,
	"risk" text NOT NULL,
	"risk_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"preference" boolean DEFAULT false NOT NULL,
	"build_eligible" boolean DEFAULT false NOT NULL,
	"current_contract_version" integer,
	"current_contract_id" text,
	"context_snapshot_id" text NOT NULL,
	"cluster_id" text,
	"feature_id" text,
	"unread_by_team" boolean DEFAULT true NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_records" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"request_id" text,
	"build_id" text,
	"attempt_id" text,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"purpose" text NOT NULL,
	"usage" jsonb NOT NULL,
	"estimated_cost_usd_micros" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"provider" text NOT NULL,
	"delivery_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payload_hash" text NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ai_invocations_tenant_idx" ON "ai_invocations" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "approvals_request_idx" ON "approvals" USING btree ("project_id","request_id");--> statement-breakpoint
CREATE INDEX "artifacts_retention_idx" ON "artifacts" USING btree ("project_id","expires_at");--> statement-breakpoint
CREATE INDEX "audit_tenant_created_idx" ON "audit_events" USING btree ("organization_id","project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "attempt_build_ordinal_unique" ON "build_attempts" USING btree ("project_id","build_id","ordinal");--> statement-breakpoint
CREATE INDEX "builds_request_idx" ON "builds" USING btree ("project_id","request_id");--> statement-breakpoint
CREATE INDEX "context_tenant_user_idx" ON "context_snapshots" USING btree ("project_id","host_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "contract_request_version_unique" ON "contract_versions" USING btree ("project_id","request_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "contract_fingerprint_unique" ON "contract_versions" USING btree ("project_id","fingerprint");--> statement-breakpoint
CREATE UNIQUE INDEX "deployment_provider_unique" ON "deployments" USING btree ("project_id","provider_deployment_id");--> statement-breakpoint
CREATE INDEX "feature_targets_feature_idx" ON "feature_targets" USING btree ("project_id","feature_id");--> statement-breakpoint
CREATE UNIQUE INDEX "features_key_unique" ON "features" USING btree ("project_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "host_users_external_unique" ON "host_users" USING btree ("organization_id","project_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "host_workspaces_external_unique" ON "host_workspaces" USING btree ("organization_id","project_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_members_unique" ON "project_members" USING btree ("organization_id","project_id","clerk_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_org_slug_unique" ON "projects" USING btree ("organization_id","slug");--> statement-breakpoint
CREATE INDEX "clusters_embedding_hnsw_idx" ON "request_clusters" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "events_request_created_idx" ON "request_events" USING btree ("project_id","request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "events_idempotency_unique" ON "request_events" USING btree ("project_id","idempotency_key") WHERE "request_events"."idempotency_key" is not null;--> statement-breakpoint
CREATE INDEX "messages_request_idx" ON "request_messages" USING btree ("project_id","request_id");--> statement-breakpoint
CREATE INDEX "requests_tenant_status_idx" ON "requests" USING btree ("organization_id","project_id","status");--> statement-breakpoint
CREATE INDEX "requests_tenant_user_idx" ON "requests" USING btree ("project_id","host_user_id");--> statement-breakpoint
CREATE INDEX "usage_tenant_created_idx" ON "usage_records" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "webhook_delivery_unique" ON "webhook_deliveries" USING btree ("project_id","provider","delivery_id");
