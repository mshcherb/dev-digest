-- No dedupe is needed before the unique indexes in this migration:
-- * agent_runs_ci_run_uq covers (workspace_id, ci_repo_github_id, actions_run_id, actions_run_attempt).
--   ci_repo_github_id, actions_run_id and actions_run_attempt are all new columns, so every existing
--   row holds NULLs there, and NULLs are distinct in a Postgres unique index.
-- * ci_seen_runs is a new, empty table.
-- (see server/insights.md "db:generate does not clean data before a new unique index")
CREATE TABLE "ci_seen_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"repo_github_id" bigint NOT NULL,
	"actions_run_id" bigint NOT NULL,
	"actions_run_attempt" integer NOT NULL,
	"conclusion" text,
	"reason" text,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "repo_github_id" bigint;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "agent_slug" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "status" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "workflow_version" integer;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "pr_url" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "pr_number" integer;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "branch" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "post_as" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "triggers" jsonb;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "fail_on" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "agent_version" integer;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "error" text;--> statement-breakpoint
ALTER TABLE "ci_installations" ADD COLUMN "last_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "ci_installation_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "ci_repo" text;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "ci_repo_github_id" bigint;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "external_pr_number" integer;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "actions_run_id" bigint;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "actions_run_attempt" integer;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "actions_job_url" text;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "commit_sha" text;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "runner_version" text;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "verdict" text;--> statement-breakpoint
ALTER TABLE "ci_seen_runs" ADD CONSTRAINT "ci_seen_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ci_seen_runs_uq" ON "ci_seen_runs" USING btree ("workspace_id","repo_github_id","actions_run_id","actions_run_attempt");--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_ci_installation_id_ci_installations_id_fk" FOREIGN KEY ("ci_installation_id") REFERENCES "public"."ci_installations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_runs_ci_run_uq" ON "agent_runs" USING btree ("workspace_id","ci_repo_github_id","actions_run_id","actions_run_attempt");--> statement-breakpoint
CREATE INDEX "agent_runs_ci_installation_idx" ON "agent_runs" USING btree ("ci_installation_id");